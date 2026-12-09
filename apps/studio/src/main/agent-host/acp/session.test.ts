import { afterAll, afterEach, describe, expect, it } from 'bun:test';
import { cleanupTempFixtures, makeStateRoot } from '@studio/fixtures';
import type { AgentConnection, SessionErrorCode, StudioEvent } from '@studio/events';
import { setLocale, t, type StringKey } from '@studio/i18n';
import { en } from '@studio/i18n/strings';
import { placeholderMismatch } from '@studio/i18n/placeholders';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import type { BackendState } from '../backend.js';
import type { SessionEndSummary, TurnSummary } from '../event-log.js';
import { inertToolSinks } from '../appserver/tools.js';
import { studioToolDefinitions, type StudioToolSinks } from '../studio-tools.js';
import { fixtureLaunch, type FixtureScript } from './fake-agent.test-support.js';
import { AcpSession } from './session.js';

const cwd = tmpdir();
const open: AcpSession[] = [];

afterEach(async () => {
  await Promise.all(open.splice(0).map((session) => session.close()));
});

function start(script: FixtureScript, over: { bin?: string; model?: string; authMethodId?: string; tools?: StudioToolSinks; resume?: string; restored?: StudioEvent[]; env?: Record<string, string> } = {}) {
  const events: StudioEvent[] = [];
  const connections: AgentConnection[] = [];
  const states: BackendState[] = [];
  const turns: TurnSummary[] = [];
  const ends: SessionEndSummary[] = [];
  const errors: SessionErrorCode[] = [];
  let exited = 0;
  const sessionIds: string[] = [];
  const launch = fixtureLaunch(script, over.env);
  const session = new AcpSession({
    cwd,
    acpAgent: 'gemini',
    launch: async () => ({ ...launch, cwd, ...(over.bin === undefined ? {} : { bin: over.bin }) }),
    ...(over.model === undefined ? {} : { model: over.model }),
    ...(over.authMethodId === undefined ? {} : { authMethodId: over.authMethodId }),
    ...(over.tools === undefined ? {} : { tools: over.tools }),
    ...(over.resume === undefined ? {} : { resumeSessionId: over.resume }),
    ...(over.restored === undefined ? {} : { restoredEvents: over.restored }),
    onSessionId: (sessionId) => void sessionIds.push(sessionId),
    onEvent: (event) => void events.push(event),
    onState: (state) => void states.push(state),
    onConnection: (connection) => void connections.push(connection),
    onTurnEnded: (summary) => void turns.push(summary),
    onEnded: (end) => void ends.push(end),
    onError: (code) => void errors.push(code),
    onExited: () => void (exited += 1),
  });
  open.push(session);
  session.open();
  const types = (): string[] => events.map((event) => event.type);
  const find = <T extends StudioEvent['type']>(type: T) => events.find((event) => event.type === type) as Extract<StudioEvent, { type: T }> | undefined;
  return { session, sessionIds, events, connections, states, turns, ends, errors, exited: () => exited, types, find };
}

async function until(condition: () => boolean, ms = 8000): Promise<void> {
  const deadline = Date.now() + ms;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error('condition not met in time');
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

describe('AcpSession', () => {
  it('runs a text turn to completion', async () => {
    const run = start('ok-text');
    expect(run.session.harness).toBe('acp');
    expect(run.session.midTurn).toBe('refuse');
    expect(run.find('session.started')).toMatchObject({ harnessId: 'acp', acpAgent: 'gemini' });
    expect(run.connections[0]).toEqual({ status: 'ok', harness: 'acp', acpAgent: 'gemini' });

    expect(run.session.prompt('hello')).toBe(true);
    expect(run.session.isStreaming).toBe(true);
    expect(run.session.prompt('again')).toBe(false);
    await until(() => run.types().includes('turn.ended'));

    expect(run.find('turn.ended')).toMatchObject({ stopReason: 'completed', isError: false });
    expect(run.find('text.end')?.text).toBe('Hello world');
    expect(run.turns[0]).toMatchObject({ stopReason: 'completed', origin: 'user' });
    expect(run.session.isStreaming).toBe(false);
    expect(run.states.at(-1)).toMatchObject({ isStreaming: false, isTurnLive: false, midTurn: 'refuse' });
  });

  it('streams thinking and a tool call', async () => {
    const run = start('thought-tool');
    run.session.prompt('go');
    await until(() => run.types().includes('turn.ended'));
    expect(run.types()).toEqual(expect.arrayContaining(['thinking.end', 'tool.start', 'tool.update', 'tool.end', 'text.end']));
    expect(run.find('tool.end')).toMatchObject({ status: 'completed', result: 'file body' });
  });

  it('parks a permission request and resumes on respond', async () => {
    const run = start('permission');
    run.session.prompt('write');
    await until(() => run.types().includes('permission.requested'));
    expect(run.session.needsAttention).toBe(true);
    expect(run.session.respond('nope', 'ao')).toBe(false);
    const requested = run.find('permission.requested')!;
    expect(run.session.respond(requested.requestId, 'ao')).toBe(true);
    await until(() => run.types().includes('turn.ended'));
    expect(run.find('permission.resolved')).toMatchObject({ outcome: 'allow_once' });
    expect(run.find('text.end')?.text).toBe('outcome:ao');
    expect(run.session.needsAttention).toBe(false);
  });

  it('interrupt cancels a parked request and ends the turn interrupted', async () => {
    const run = start('permission');
    run.session.prompt('write');
    await until(() => run.types().includes('permission.requested'));
    await run.session.interrupt();
    await until(() => run.types().includes('turn.ended'));
    expect(run.find('permission.resolved')).toMatchObject({ outcome: 'canceled' });
    expect(run.find('turn.ended')).toMatchObject({ stopReason: 'interrupted', isError: false });
    expect(run.session.isStreaming).toBe(false);
  });

  it('reports unauthenticated when session/new needs a sign-in', async () => {
    const run = start('auth-required');
    await until(() => run.errors.includes('unauthenticated'));
    expect(run.connections.at(-1)).toMatchObject({ status: 'unauthenticated', acpAgent: 'gemini' });
    run.session.prompt('hi');
    await until(() => run.types().includes('turn.ended'));
    expect(run.find('turn.ended')).toMatchObject({ isError: true });
  });

  it('reports cli_missing for an absent binary', async () => {
    const run = start('ok-text', { bin: 'hyperui-no-such-agent' });
    await until(() => run.errors.includes('cli_missing'));
    expect(run.connections.at(-1)).toMatchObject({ status: 'cli_missing' });
  });

  it('ends the turn as an error and tells the host when the agent crashes', async () => {
    const run = start('crash-mid-turn');
    run.session.prompt('go');
    await until(() => run.types().includes('turn.ended'));
    expect(run.find('turn.ended')).toMatchObject({ stopReason: 'provider_error', isError: true });
    await until(() => run.exited() === 1);
    expect(run.errors).toContain('spawn_failed');
    expect(run.types().filter((type) => type === 'turn.ended')).toHaveLength(1);
  });

  it('publishes the model catalog and sets the model through a config option', async () => {
    const run = start('models');
    await until(() => run.events.some((event) => event.type === 'session.settings' && event.models !== undefined));
    const catalog = run.events.find((event) => event.type === 'session.settings' && event.models !== undefined);
    expect(catalog).toMatchObject({ models: [{ value: 'm1' }, { value: 'm2' }], modelSelection: { kind: 'default', resolved: 'm1' } });
    expect(await run.session.setModel('m2')).toEqual({ accepted: true });
    expect(run.events.at(-1)).toMatchObject({ type: 'session.settings', modelSelection: { kind: 'picked', model: 'm2' } });
    expect(await run.session.setModel('unknown')).toEqual({ accepted: false });
  });

  it('applies a requested model at start', async () => {
    const run = start('models', { model: 'm2' });
    await until(() => run.events.some((event) => event.type === 'session.settings' && event.modelSelection?.kind === 'picked'));
  });

  it('refuses a model change when the agent offers no model option', async () => {
    const run = start('ok-text');
    run.session.prompt('hi');
    await until(() => run.types().includes('turn.ended'));
    expect(await run.session.setModel('m2')).toEqual({ accepted: false });
  });

  it('close ends the process, reports the session end and refuses prompts', async () => {
    const run = start('ok-text');
    run.session.prompt('hi');
    await until(() => run.types().includes('turn.ended'));
    await run.session.close();
    expect(run.ends).toHaveLength(1);
    expect(run.ends[0]).toMatchObject({ reason: 'completed', turnCount: 1 });
    expect(run.session.prompt('late')).toBe(false);
    expect(run.exited()).toBe(0);
  });

  it('refuses the unsupported controls', async () => {
    const run = start('ok-text');
    expect(await run.session.setPermissionMode('default')).toBe(true);
    expect(await run.session.setPermissionMode('auto')).toBe(false);
    expect(run.session.answerQuestion()).toBe(false);
    expect(await run.session.dismissQuestion()).toBe(false);
  });
});

describe('AcpSession tools', () => {
  afterAll(() => cleanupTempFixtures());

  it('offers the Project tools of this session and applies a call to its own sinks', async () => {
    process.env['STUDIO_STATE_ROOT'] = makeStateRoot({ name: 'acp-tools' });
    const seen: string[] = [];
    const tools: StudioToolSinks = { ...inertToolSinks(), onListFrames: async () => (seen.push('mine'), [{ id: 'f1', name: 'Home' }]) };
    const run = start('tools', { tools });
    run.session.prompt('look');
    await until(() => run.types().includes('turn.ended'), 15000);
    const reply = JSON.parse(run.find('text.end')!.text) as { names: string[]; text: string };
    expect(reply.names.sort()).toEqual(studioToolDefinitions(tools).map((definition) => definition.name).sort());
    expect(reply.text).toContain('Home');
    expect(seen).toEqual(['mine']);
  });

  it('gives a session with no tools no server', async () => {
    const run = start('tools');
    run.session.prompt('look');
    await until(() => run.types().includes('turn.ended'));
    expect(run.find('text.end')?.text).toBe('no-mcp-server');
  });
});

describe('AcpSession resume', () => {
  async function earlierChat(): Promise<StudioEvent[]> {
    const first = start('load-session');
    first.session.prompt('hello');
    await until(() => first.types().includes('turn.ended'));
    return [...first.events];
  }

  it('loads the stored session, hides what the agent replays and keeps the visible chat', async () => {
    const rows = await earlierChat();
    const run = start('load-session', { resume: 's1', restored: rows });
    await until(() => run.sessionIds.length === 1);
    expect(run.sessionIds).toEqual(['s1']);
    expect(run.events.some((event) => event.type === 'message.user' && event.text === 'hello')).toBe(true);
    expect(run.events.some((event) => event.type === 'session.welcome')).toBe(false);
    run.session.prompt('again');
    await until(() => run.events.filter((event) => event.type === 'turn.ended').length === 2);
    expect(JSON.stringify(run.events)).not.toContain('earlier answer');
    expect(run.events.some((event) => event.type === 'session.boundary')).toBe(false);
  });

  it('starts a fresh session and marks the reset when the agent cannot load', async () => {
    const rows = await earlierChat();
    const run = start('ok-text', { resume: 's1', restored: rows });
    await until(() => run.sessionIds.length === 1);
    expect(run.find('session.boundary')).toMatchObject({ threadId: 's1' });
    expect(run.events.some((event) => event.type === 'message.user' && event.text === 'hello')).toBe(true);
  });

  it('starts fresh, with the note, when the agent no longer holds the session', async () => {
    const run = start('load-session', { resume: 'gone', restored: await earlierChat() });
    await until(() => run.sessionIds.length === 1);
    expect(run.find('session.boundary')).toMatchObject({ threadId: 'gone' });
  });

  it('marks a lost session once across relaunches', async () => {
    const rows = await earlierChat();
    const second = start('ok-text', { resume: 's1', restored: rows });
    await until(() => second.sessionIds.length === 1);
    const third = start('ok-text', { resume: 's1', restored: [...second.events] });
    await until(() => third.sessionIds.length === 1);
    expect(third.events.filter((event) => event.type === 'session.boundary')).toHaveLength(1);
  });

  it('passes the new session id to onSessionId after a fallback, not the stored one', async () => {
    const run = start('load-session', { resume: 'gone', restored: await earlierChat() });
    await until(() => run.sessionIds.length === 1);
    expect(run.sessionIds).toEqual(['s1']);
  });

  it('reports unauthenticated when session/load needs a sign-in, and starts no fresh session', async () => {
    const rows = await earlierChat();
    const run = start('load-auth', { resume: 's1', restored: rows });
    await until(() => run.errors.includes('unauthenticated'));
    expect(run.connections.at(-1)).toMatchObject({ status: 'unauthenticated', acpAgent: 'gemini' });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(run.sessionIds).toEqual([]);
    expect(run.events.some((event) => event.type === 'session.boundary')).toBe(false);
    expect(run.errors).toEqual(['unauthenticated']);
  });

  it('a first start has no note and welcomes', async () => {
    const run = start('load-session');
    await until(() => run.sessionIds.length === 1);
    expect(run.events.some((event) => event.type === 'session.boundary')).toBe(false);
  });
});

describe('AcpSession strings', () => {
  afterEach(() => setLocale(undefined));

  const locales = join(dirname(Bun.resolveSync('@studio/i18n', import.meta.dir)), 'locales');
  const catalog = (language: string): Record<string, string> => JSON.parse(readFileSync(join(locales, language, 'acp.json'), 'utf8')) as Record<string, string>;
  const english = catalog('en');

  it('has every acp key in English, Japanese and Chinese with the same placeholders', () => {
    const keys = Object.keys(en).filter((key) => key.startsWith('acp.')).sort();
    expect(Object.keys(english).sort()).toEqual(keys);
    for (const language of ['ja', 'zh-CN']) {
      const translated = catalog(language);
      expect(Object.keys(translated).sort()).toEqual(keys);
      expect(keys.filter((key) => placeholderMismatch(english[key]!, translated[key]!) !== null)).toEqual([]);
    }
  });

  it('uses only acp keys the catalog holds', () => {
    const source = readFileSync(join(import.meta.dir, 'session.ts'), 'utf8');
    const used = [...source.matchAll(/\bt\('([^']+)'/g)].map((match) => match[1]!);
    expect(used.length).toBeGreaterThan(0);
    expect(used.filter((key) => english[key] === undefined)).toEqual([]);
  });

  for (const [reason, key] of [
    ['max_tokens', 'acp.error.stopped.maxTokens'],
    ['max_turn_requests', 'acp.error.stopped.maxTurnRequests'],
    ['refusal', 'acp.error.stopped.refusal'],
  ] as const) {
    it(`maps the ${reason} stop to its own message`, async () => {
      const run = start('stop-reason', { env: { FAKE_ACP_STOP: reason } });
      run.session.prompt('go');
      await until(() => run.types().includes('turn.ended'));
      expect(run.find('turn.ended')).toMatchObject({ stopReason: 'error', isError: true });
      expect(run.find('session.error')).toMatchObject({ code: 'unknown', message: t(key) });
    });
  }

  it('gives the three stops three different messages', () => {
    const messages = ['acp.error.stopped.maxTokens', 'acp.error.stopped.maxTurnRequests', 'acp.error.stopped.refusal'].map((key) => english[key]);
    expect(new Set(messages).size).toBe(3);
  });

  it('reports no error for an end_turn or cancelled stop', async () => {
    for (const reason of ['end_turn', 'cancelled']) {
      const run = start('stop-reason', { env: { FAKE_ACP_STOP: reason } });
      run.session.prompt('go');
      await until(() => run.types().includes('turn.ended'));
      expect(run.find('session.error')).toBeUndefined();
    }
  });

  it('sends every session.error message through the catalog', async () => {
    setLocale('pseudo');
    const catalogMessages = new Set(Object.keys(english).map((key) => t(key as StringKey)));
    const runs = [
      start('auth-required'),
      start('ok-text', { bin: 'hyperui-no-such-agent' }),
      start('crash-mid-turn'),
      start('load-auth', { resume: 's1' }),
      ...(['max_tokens', 'max_turn_requests', 'refusal'] as const).map((reason) => start('stop-reason', { env: { FAKE_ACP_STOP: reason } })),
    ];
    for (const run of runs) run.session.prompt('go');
    await until(() => runs.every((run) => run.types().includes('session.error')));
    await until(() => runs[2]!.exited() === 1);
    const messages = runs.flatMap((run) => run.events.flatMap((event) => (event.type === 'session.error' ? [event.message] : [])));
    expect(messages.length).toBeGreaterThanOrEqual(runs.length);
    for (const message of messages) {
      expect(message).toStartWith('⟦');
      expect(catalogMessages.has(message)).toBe(true);
    }
  });
});

describe('AcpSession identity', () => {
  it('gives two sessions created together distinct ids, so their tool directories and tokens differ', () => {
    const options = { cwd, acpAgent: 'gemini' as const, launch: async () => ({ ...fixtureLaunch('ok-text'), cwd }), onEvent: () => {}, onState: () => {}, onConnection: () => {} };
    const ids = Array.from({ length: 20 }, () => new AcpSession(options).id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
