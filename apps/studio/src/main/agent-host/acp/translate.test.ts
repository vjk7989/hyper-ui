import { describe, expect, it } from 'bun:test';
import type { SessionUpdate } from '@agentclientprotocol/sdk';
import type { StudioEvent } from '@studio/events';

import { EventLog } from '../event-log.js';
import { AcpPresentation, createAcpTranslator, turnOutcome } from './translate.js';

function setup() {
  const events: StudioEvent[] = [];
  const presentation = new AcpPresentation();
  const log = new EventLog({ sessionId: 's', cwd: '/tmp/p', emit: (event) => void events.push(event), presentation });
  log.beginTurn();
  const translator = createAcpTranslator(log, presentation);
  const types = (): string[] => events.map((event) => event.type);
  return { events, log, translator, types };
}

const message = (text: string): SessionUpdate => ({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } });
const thought = (text: string): SessionUpdate => ({ sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text } });
const permissionRequest = {
  sessionId: 's1',
  toolCall: { toolCallId: 't1', title: 'Write b.txt', kind: 'edit' as const, rawInput: { path: 'b.txt' } },
  options: [
    { optionId: 'ao', name: 'Allow once', kind: 'allow_once' as const },
    { optionId: 'aa', name: 'Allow always', kind: 'allow_always' as const },
    { optionId: 'ra', name: 'Reject always', kind: 'reject_always' as const },
  ],
};

describe('acp translate: text and thinking', () => {
  it('opens a text block once and streams deltas into it', () => {
    const { translator, events, types } = setup();
    translator.update(message('Hello'));
    translator.update(message(' world'));
    translator.endTurn();
    expect(types()).toEqual(['text.start', 'text.delta', 'text.delta', 'text.end']);
    const end = events.at(-1);
    expect(end?.type === 'text.end' && end.text).toBe('Hello world');
  });

  it('closes the open block when the kind changes', () => {
    const { translator, types } = setup();
    translator.update(thought('hmm'));
    translator.update(message('ok'));
    translator.endTurn();
    expect(types()).toEqual(['thinking.start', 'thinking.delta', 'thinking.end', 'text.start', 'text.delta', 'text.end']);
  });

  it('closes an open text block when a thought starts', () => {
    const { translator, types } = setup();
    translator.update(message('ok'));
    translator.update(thought('hmm'));
    expect(types()).toEqual(['text.start', 'text.delta', 'text.end', 'thinking.start', 'thinking.delta']);
  });

  it('counts a non-text chunk as unmapped instead of emitting', () => {
    const { translator, log, types } = setup();
    translator.update({ sessionUpdate: 'agent_message_chunk', content: { type: 'image', data: '', mimeType: 'image/png' } });
    expect(types()).toEqual([]);
    expect(log.unmappedTypes.get('text:image')).toBe(1);
  });

  it('counts an unknown session update as unmapped', () => {
    const { translator, log } = setup();
    translator.update({ sessionUpdate: 'plan', entries: [] });
    expect(log.unmappedTypes.get('plan')).toBe(1);
  });
});

describe('acp translate: tools', () => {
  it('maps tool_call and updates to start, update and end', () => {
    const { translator, events, types } = setup();
    translator.update({ sessionUpdate: 'tool_call', toolCallId: 't1', title: 'Read a.txt', kind: 'read', status: 'pending', rawInput: { path: 'a.txt' } });
    translator.update({ sessionUpdate: 'tool_call_update', toolCallId: 't1', status: 'in_progress' });
    translator.update({ sessionUpdate: 'tool_call_update', toolCallId: 't1', status: 'completed', content: [{ type: 'content', content: { type: 'text', text: 'a' } }, { type: 'content', content: { type: 'text', text: 'b' } }] });
    expect(types()).toEqual(['tool.start', 'tool.update', 'tool.end']);
    const start = events[0];
    expect(start).toMatchObject({ toolCallId: 't1', name: 'Read a.txt', title: 'Read a.txt', kind: 'read', status: 'pending', input: { path: 'a.txt' }, source: 'stream' });
    expect(events[1]).toMatchObject({ status: 'in_progress' });
    expect(events[2]).toMatchObject({ status: 'completed', result: 'a\nb' });
  });

  it('ends a failed tool as failed', () => {
    const { translator, events } = setup();
    translator.update({ sessionUpdate: 'tool_call', toolCallId: 't1', title: 'Run', kind: 'execute' });
    translator.update({ sessionUpdate: 'tool_call_update', toolCallId: 't1', status: 'failed' });
    expect(events.at(-1)).toMatchObject({ type: 'tool.end', status: 'failed', isError: true });
  });

  it('starts a tool from an update that arrives first and ignores updates after the end', () => {
    const { translator, types } = setup();
    translator.update({ sessionUpdate: 'tool_call_update', toolCallId: 't9', title: 'Late', status: 'completed' });
    translator.update({ sessionUpdate: 'tool_call_update', toolCallId: 't9', status: 'in_progress' });
    expect(types()).toEqual(['tool.start', 'tool.end']);
  });

  it('closes a text block before a tool starts', () => {
    const { translator, types } = setup();
    translator.update(message('before'));
    translator.update({ sessionUpdate: 'tool_call', toolCallId: 't1', title: 'Run', kind: 'execute' });
    expect(types()).toEqual(['text.start', 'text.delta', 'text.end', 'tool.start']);
  });

  it('maps switch_mode to other', () => {
    const { translator, events } = setup();
    translator.update({ sessionUpdate: 'tool_call', toolCallId: 't1', title: 'Mode', kind: 'switch_mode' });
    expect(events[0]).toMatchObject({ kind: 'other' });
  });
});

describe('acp translate: permissions', () => {
  it('announces an unseen tool, requests permission and resolves on respond', async () => {
    const { translator, events, types } = setup();
    const answer = translator.permission(permissionRequest);
    expect(types()).toEqual(['tool.start', 'permission.requested']);
    expect(events[0]).toMatchObject({ source: 'permission', status: 'pending' });
    const requested = events[1];
    if (requested?.type !== 'permission.requested') throw new Error('expected a request');
    expect(requested).toMatchObject({ toolCallId: 't1', toolName: 'Write b.txt', input: { path: 'b.txt' } });
    expect(requested.options.map((option) => option.kind)).toEqual(['allow_once', 'allow_always', 'reject_once']);

    expect(translator.respond(requested.requestId, 'ao')).toBe(true);
    expect(await answer).toEqual({ outcome: { outcome: 'selected', optionId: 'ao' } });
    expect(events.at(-1)).toMatchObject({ type: 'permission.resolved', outcome: 'allow_once', optionId: 'ao' });
  });

  it('does not start a tool that was already announced', () => {
    const { translator, types } = setup();
    translator.update({ sessionUpdate: 'tool_call', toolCallId: 't1', title: 'Write b.txt', kind: 'edit' });
    void translator.permission(permissionRequest);
    expect(types()).toEqual(['tool.start', 'permission.requested']);
  });

  it('keeps a lone reject_always as reject_once and denies the tool', async () => {
    const { translator, events } = setup();
    const answer = translator.permission(permissionRequest);
    const requested = events[1];
    if (requested?.type !== 'permission.requested') throw new Error('expected a request');
    translator.respond(requested.requestId, 'ra');
    expect(await answer).toEqual({ outcome: { outcome: 'selected', optionId: 'ra' } });
    expect(events.map((event) => event.type).slice(-2)).toEqual(['permission.resolved', 'tool.end']);
    expect(events.at(-2)).toMatchObject({ outcome: 'deny' });
    expect(events.at(-1)).toMatchObject({ status: 'denied' });
  });

  it('offers reject_always only when no reject_once stands beside it', () => {
    const { translator, events } = setup();
    void translator.permission({ ...permissionRequest, options: [...permissionRequest.options, { optionId: 'ro', name: 'Reject once', kind: 'reject_once' as const }] });
    const requested = events[1];
    if (requested?.type !== 'permission.requested') throw new Error('expected a request');
    expect(requested.options.map((option) => option.optionId)).toEqual(['ao', 'aa', 'ro']);
  });

  it('answers a request once: a second respond is refused and nothing is parked', async () => {
    const { translator, events } = setup();
    void translator.permission(permissionRequest);
    const requested = events[1];
    if (requested?.type !== 'permission.requested') throw new Error('expected a request');
    expect(translator.pending).toBe(1);
    translator.respond(requested.requestId, 'ao');
    expect(translator.respond(requested.requestId, 'ao')).toBe(false);
    expect(translator.pending).toBe(0);
  });

  it('cancels nothing when nothing is parked', () => {
    const { translator, events } = setup();
    translator.cancelPending();
    expect(events).toEqual([]);
  });

  it('rejects an unknown request or option', () => {
    const { translator, events } = setup();
    void translator.permission(permissionRequest);
    const requested = events[1];
    if (requested?.type !== 'permission.requested') throw new Error('expected a request');
    expect(translator.respond('nope', 'ao')).toBe(false);
    expect(translator.respond(requested.requestId, 'zzz')).toBe(false);
  });

  it('cancels every parked request', async () => {
    const { translator, events } = setup();
    const first = translator.permission(permissionRequest);
    const second = translator.permission({ ...permissionRequest, toolCall: { ...permissionRequest.toolCall, toolCallId: 't2' } });
    translator.cancelPending();
    expect(await first).toEqual({ outcome: { outcome: 'cancelled' } });
    expect(await second).toEqual({ outcome: { outcome: 'cancelled' } });
    const resolved = events.filter((event) => event.type === 'permission.resolved');
    expect(resolved).toHaveLength(2);
    expect(resolved.every((event) => event.type === 'permission.resolved' && event.outcome === 'canceled')).toBe(true);
    expect(events.filter((event) => event.type === 'tool.end' && event.status === 'canceled')).toHaveLength(2);
  });
});

describe('acp translate: turn end', () => {
  it('cancels tools still open and closes blocks', () => {
    const { translator, types } = setup();
    translator.update(message('x'));
    translator.update({ sessionUpdate: 'tool_call', toolCallId: 't1', title: 'Run', kind: 'execute' });
    translator.update(message('y'));
    translator.endTurn();
    expect(types().slice(-2)).toEqual(['text.end', 'tool.end']);
  });

  it('maps stop reasons', () => {
    expect(turnOutcome('end_turn')).toEqual({ stopReason: 'completed', isError: false });
    expect(turnOutcome('cancelled')).toEqual({ stopReason: 'interrupted', isError: false });
    for (const reason of ['max_tokens', 'max_turn_requests', 'refusal'] as const) {
      expect(turnOutcome(reason)).toEqual({ stopReason: 'error', isError: true });
    }
  });
});
