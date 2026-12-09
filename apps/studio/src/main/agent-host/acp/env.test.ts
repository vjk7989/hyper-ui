import { describe, expect, it } from 'bun:test';

import { buildAcpEnv } from './env.js';

const base = { PATH: '/usr/bin', HOME: '/home/user' };

describe('buildAcpEnv', () => {
  it('passes a Gemini key as GEMINI_API_KEY and never sets a base URL', () => {
    const env = buildAcpEnv(base, 'gemini', { kind: 'gemini', secret: 'g-secret' }, 'linux');
    expect(env['GEMINI_API_KEY']).toBe('g-secret');
    expect(env['GOOGLE_GEMINI_BASE_URL']).toBeUndefined();
    expect(env['PATH']).toBe('/usr/bin');
  });

  it('keeps the OpenCode key out of the config JSON', () => {
    const env = buildAcpEnv(base, 'opencode', { kind: 'openai-compatible', secret: 'oc-secret', baseUrl: 'https://llm.example/v1', model: 'm' }, 'linux');
    expect(env['HYPERUI_OPENAI_COMPAT_KEY']).toBe('oc-secret');
    const raw = env['OPENCODE_CONFIG_CONTENT']!;
    expect(raw).not.toContain('oc-secret');
    expect(JSON.parse(raw)).toEqual({
      provider: { hyperui: { npm: '@ai-sdk/openai-compatible', name: 'Hyper UI', options: { baseURL: 'https://llm.example/v1', apiKey: '{env:HYPERUI_OPENAI_COMPAT_KEY}' }, models: { m: { name: 'm' } } } },
      model: 'hyperui/m',
    });
  });

  it('names no model in the OpenCode config when the key has none', () => {
    const env = buildAcpEnv(base, 'opencode', { kind: 'openai-compatible', secret: 'oc-secret', baseUrl: 'https://llm.example/v1' }, 'linux');
    const config = JSON.parse(env['OPENCODE_CONFIG_CONTENT']!);
    expect([config.model, config.provider.hyperui.models]).toEqual([undefined, undefined]);
  });

  it('passes Pi the key of its own kind only', () => {
    expect(buildAcpEnv(base, 'pi', { kind: 'openai', secret: 's' }, 'linux')['OPENAI_API_KEY']).toBe('s');
    expect(buildAcpEnv(base, 'pi', { kind: 'anthropic', secret: 's' }, 'linux')['ANTHROPIC_API_KEY']).toBe('s');
    expect(buildAcpEnv(base, 'pi', { kind: 'openai-compatible', secret: 's' }, 'linux')).toEqual(base);
  });

  it('ignores a key the agent does not accept', () => {
    expect(buildAcpEnv(base, 'qwen', { kind: 'openai', secret: 's' }, 'linux')).toEqual(base);
    expect(buildAcpEnv(base, 'gemini', { kind: 'openai', secret: 's' }, 'linux')).toEqual(base);
  });

  it('scrubs the Studio session variables', () => {
    const env = buildAcpEnv({ ...base, CLAUDE_CODE_MESSAGING_TOKEN: 'x' }, 'gemini', undefined, 'linux');
    expect(env['CLAUDE_CODE_MESSAGING_TOKEN']).toBeUndefined();
  });

  it('adds the APPDATA npm directory once on Windows and not elsewhere', () => {
    const win = { Path: 'C:\\Windows', APPDATA: 'C:\\Users\\user\\AppData\\Roaming' };
    const once = buildAcpEnv(win, 'gemini', undefined, 'win32');
    expect(once['Path']).toBe('C:\\Windows;C:\\Users\\user\\AppData\\Roaming\\npm');
    expect(buildAcpEnv(once, 'gemini', undefined, 'win32')['Path']).toBe(once['Path']);
    expect(buildAcpEnv(win, 'gemini', undefined, 'linux')['Path']).toBe('C:\\Windows');
  });
});
