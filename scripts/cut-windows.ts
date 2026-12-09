import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { windowsSigning } from './windows-signing.js';
import { artifactNames, feedNames, feedProblems } from './release-targets.js';
import { packagedWindowsProblems } from './windows-arch.js';
import { builderReleaseArgs, releaseOptions } from './release-channel.js';
import { commitCount, stamp } from './version.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = join(root, 'apps/studio');
const release = join(root, 'release');
const args = process.argv.slice(2);
const { channel, version: requestedVersion } = releaseOptions(args, true);
const requestedArch = args.includes('--arch') ? args[args.indexOf('--arch') + 1] : process.arch;
const arch = requestedArch === 'arm64' ? 'arm64' : 'x64';
if (process.platform !== 'win32' || requestedArch !== arch || arch !== process.arch) throw new Error('Build Windows x64 or arm64 on a Windows runner of the same architecture (--arch x64|arm64)');
const manifest = JSON.parse(readFileSync(join(app, 'package.json'), 'utf8')) as { version: string; productName: string };
const officialBuild = process.env['STUDIO_CLOUD_BUILD'] === '1';
const productName = officialBuild ? manifest.productName : 'Hyper UI';
const version = requestedVersion ?? (channel === undefined ? manifest.version : stamp(manifest.version, commitCount(root), channel));
const signing = windowsSigning(process.env);
const sdkRequire = createRequire(createRequire(join(app, 'package.json')).resolve('@anthropic-ai/claude-agent-sdk'));
sdkRequire.resolve(`@anthropic-ai/claude-agent-sdk-win32-${arch}/claude.exe`);
const scratch = mkdtempSync(join(tmpdir(), 'onlook-win-cut-'));
const config = join(scratch, 'windows.json');
writeFileSync(config, JSON.stringify({
  extends: join(app, officialBuild ? 'electron-builder.official.yml' : 'electron-builder.yml'),
  forceCodeSigning: signing.forceCodeSigning,
  win: signing.win,
}));

function run(argv: string[]): void {
  const result = spawnSync(process.execPath, argv, { cwd: app, stdio: 'inherit', windowsHide: true, env: { ...process.env, STUDIO_CLOUD_BUILD: officialBuild ? '1' : '0' } });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Windows cut failed (${String(result.status)})`);
}

console.log(signing.unsigned ? 'EXPLICIT UNSIGNED WINDOWS BUILD, for review only: it is never staged or published, and SmartScreen will not recognize a verified publisher.' : 'Windows build requires Azure Trusted Signing. Signing failures abort the cut.');
run(['run', 'build']);
run(['x', '--no-install', 'electron-builder', '--win', `--${arch}`, '--config', config, ...builderReleaseArgs(channel, version, officialBuild), '--publish', 'never', ...(args.includes('--dir') ? ['--dir'] : [])]);
const unpacked = (target: string): string => join(release, target === 'x64' ? 'win-unpacked' : 'win-arm64-unpacked');
const problems = packagedWindowsProblems(unpacked(arch), productName, arch);
if (existsSync(unpacked(arch === 'x64' ? 'arm64' : 'x64'))) problems.push('Built an architecture other than the one requested');
if (problems.length) throw new Error(problems.join('\n'));
if (!args.includes('--dir')) {
  for (const name of artifactNames(productName, version, 'win', arch)) {
    if (!existsSync(join(release, name))) throw new Error(`Missing Windows payload: ${name}`);
  }
  const feedProblemsFound = officialBuild ? feedProblems(readFileSync(join(release, feedNames('win', channel)[0]!), 'utf8'), productName, version, 'win') : [];
  if (feedProblemsFound.length) throw new Error(feedProblemsFound.join('\n'));
}
writeFileSync(join(release, 'signing-win.txt'), signing.unsigned ? 'unsigned' : 'signed');
console.log('Windows cut complete. Nothing was uploaded or published.');
