import { spawn } from 'node:child_process';
import { access } from 'node:fs/promises';
import { constants } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

export const chromePath = '/usr/bin/google-chrome'; // Shared fixture's actual launch contract.
export const journeys = [
  'chosen-reading-journey', 'chosen-reading-offline', 'chosen-input-journey',
  'html-file-journey', 'plain-text-email-journey', 'unfinished-draft-journey',
  'reading-import-journey', 'ui-residual-journey', 'reduced-motion-journey',
  'practice-query-journey', 'dialog-accessibility-journey', 'saved-interpretation-journey', 'pages-artifact-journey',
];
const node = (...args) => ({ command: process.execPath, args });
export function gatePlan(mode) {
  const deterministic = [
    node('--max-old-space-size=256', '--test', '--test-concurrency=1'),
    { command: 'go', args: ['test', '-p', '1', './...'] },
    node('scripts/design-check.mjs'),
    node('scripts/design-brand.mjs', '--check'),
    node('scripts/deck-catalog.mjs', '--check'),
  ];
  const browser = [...journeys.map(name => node(`scripts/${name}.mjs`)), node('scripts/practice-query-journey.mjs', '--static')];
  if (mode === 'deterministic') return deterministic;
  if (mode === 'browser') return browser;
  if (mode === 'all') return [...deterministic, ...browser];
  throw new Error(`Unknown gate: ${mode}`);
}

/** Serial execution; preserve exit status and terminate the owned process group on abort/timeout. */
export async function runCommands(commands, {
  cwd = fileURLToPath(new URL('../', import.meta.url)),
  env = process.env, log = console.log, timeout = 300000,
} = {}) {
  for (const { command, args = [] } of commands) {
    log(`RUN ${command} ${args.join(' ')}`);
    const status = await new Promise(resolveStatus => {
      const grouped = process.platform !== 'win32';
      const child = spawn(command, args, { cwd, env, stdio: 'inherit', detached: grouped });
      let forced;
      const kill = () => {
        try { grouped ? process.kill(-child.pid, 'SIGKILL') : child.kill('SIGKILL'); }
        catch (error) { if (error.code !== 'ESRCH') console.error(error.message); }
      };
      const interrupt = () => { forced = 130; kill(); };
      const terminate = () => { forced = 143; kill(); };
      process.once('SIGINT', interrupt);
      process.once('SIGTERM', terminate);
      const timer = setTimeout(() => { forced = 124; log('FAIL command timeout'); kill(); }, timeout);
      child.once('error', error => { log(`FAIL launch: ${error.message}`); forced = 1; });
      child.once('close', (code, signal) => {
        clearTimeout(timer);
        process.removeListener('SIGINT', interrupt);
        process.removeListener('SIGTERM', terminate);
        // Also reap any descendants left behind after a command completes.
        if (child.pid) kill();
        resolveStatus(forced ?? code ?? (signal ? 1 : 0));
      });
    });
    if (status !== 0) { log(`FAIL status=${status}`); return status; }
  }
  return 0;
}

export async function main(args = process.argv.slice(2), { available = async () => {
  try { await access(chromePath, constants.X_OK); return true; } catch { return false; }
}, run = runCommands, log = console.log } = {}) {
  const [mode = 'deterministic', ...flags] = args;
  if (flags.some(flag => flag !== '--require-browser')) throw new Error('Usage: quality-gates.mjs [deterministic|browser|all] [--require-browser]');
  gatePlan(mode); // Validate before any command runs.
  if (mode !== 'browser') {
    const status = await run(gatePlan('deterministic'));
    if (status) return status;
  }
  if (mode !== 'deterministic') {
    if (!await available()) {
      log(`${flags.includes('--require-browser') ? 'FAIL' : 'SKIP'} browser: executable ${chromePath} unavailable; fixture requires this path`);
      return flags.includes('--require-browser') ? 1 : 0;
    }
    return run(gatePlan('browser'));
  }
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(code => { process.exitCode = code; }).catch(error => { console.error(error.message); process.exitCode = 1; });
}
