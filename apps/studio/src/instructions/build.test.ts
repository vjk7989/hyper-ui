import { describe, expect, it } from 'bun:test';
import { startBuildBrief } from './build.js';

const brief = startBuildBrief();
const step = (n: number): string => {
  const line = brief.split('\n').find((row) => row.startsWith(`${String(n)}. `));
  if (line === undefined) throw new Error(`expected step ${String(n)}`);
  return line;
};

describe('startBuildBrief()', () => {
  it('is the same non-empty text on every call, whatever the harness', () => {
    expect(brief.trim().length).toBeGreaterThan(0);
    expect(startBuildBrief()).toBe(brief);
  });

  it('numbers five steps in order, one per line', () => {
    const numbered = brief.split('\n').filter((row) => /^\d+\. /.test(row)).map((row) => Number.parseInt(row, 10));
    expect(numbered).toEqual([1, 2, 3, 4, 5]);
  });

  it('opens with a study of the canvas through the canvas tools', () => {
    const study = step(1);
    for (const tool of ['list_pages', 'list_frames', 'read_frame', 'capture_frame']) expect(study).toContain(tool);
    expect(study).toMatch(/artifacts/i);
    expect(study).toMatch(/sketches/i);
    expect(study).toMatch(/summar/i);
    expect(brief.indexOf('list_pages')).toBeLessThan(brief.indexOf('list_frames'));
  });

  it('asks what to build when the canvas has nothing to build from', () => {
    expect(step(1)).toMatch(/nothing to build from/i);
    expect(step(1)).toMatch(/ask/i);
  });

  it('asks for the stack before any code, recommends one with a reason, offers 2-3 alternatives and waits', () => {
    const stack = step(2);
    expect(stack).toMatch(/before you write any code/i);
    expect(stack).toMatch(/tech stack/i);
    expect(stack).toMatch(/recommend one/i);
    expect(stack).toMatch(/reason/i);
    expect(stack).toContain('2-3 alternatives');
    expect(stack).toContain('AskUserQuestion');
    expect(stack).toContain('request-user-input');
    expect(stack).toMatch(/end your turn/i);
    expect(stack).toMatch(/do not build until I confirm/i);
  });

  it('builds in a new subfolder, app/ by default, matching the designs', () => {
    const build = step(3);
    expect(build).toMatch(/after I confirm/i);
    expect(build).toMatch(/subfolder/i);
    expect(build).toContain('app/');
    for (const facet of ['layout', 'copy', 'colors', 'spacing']) expect(build).toContain(facet);
  });

  it('installs, builds, reports the server with server_running and shows it in a frame', () => {
    const run = step(4);
    expect(run).toMatch(/install/i);
    expect(run).toMatch(/build or typecheck/i);
    expect(run).toContain('server_running');
    expect(run).toMatch(/frame/i);
    expect(run).toMatch(/fix errors/i);
  });

  it('ends with a summary of the stack, how to run it and what is left', () => {
    const summary = step(5);
    expect(summary).toMatch(/summary/i);
    expect(summary).toMatch(/stack/i);
    expect(summary).toMatch(/how to run/i);
    expect(summary).toMatch(/what is left/i);
  });

  it('places the stack question before the build step', () => {
    expect(brief.indexOf(step(2))).toBeLessThan(brief.indexOf(step(3)));
    expect(brief.indexOf(step(4))).toBeLessThan(brief.indexOf(step(5)));
  });
});
