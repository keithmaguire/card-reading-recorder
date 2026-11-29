import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gatePlan, main, runCommands, journeys } from './quality-gates.mjs';

const quiet = () => {};
const command = source => ({ command: process.execPath, args: ['--max-old-space-size=256', '-e', source] });

test('plans bound Node concurrency and cover actual private-fixture journeys', () => {
  const plan = gatePlan('deterministic');
  assert.deepEqual(plan[0].args, ['--max-old-space-size=256', '--test', '--test-concurrency=1']);
  assert.ok(plan.every(step => step.command === process.execPath));
  assert.ok(plan.some(step => step.args.includes('--check')));
  const browser = gatePlan('browser');
  assert.deepEqual(browser.map(step => step.args), journeys.map(name => [`scripts/${name}.mjs`]));
  for (const mode of ['browser', 'all']) {
    assert.equal(gatePlan(mode).filter(step => step.args[0] === 'scripts/practice-query-journey.mjs').length, 1);
  }

  assert.ok(gatePlan('browser').some(step => step.args[0] === 'scripts/dialog-accessibility-journey.mjs'));
  assert.ok(!plan.some(step => step.args.some(arg => arg.includes('journey'))));
  assert.throws(() => gatePlan('typo'), /Unknown gate/);
});

test('practice journey retains 31 checks including unconditional API absence and introduced archive text', async () => {
  const source = await readFile(new URL('./practice-query-journey.mjs', import.meta.url), 'utf8');
  assert.equal(source.match(/^  equal\(/gm).length, 31);
  assert.match(source, /^  equal\(\(await fetch\(`\$\{origin\}\/api\/decks`\)\)\.status, 404,/m);
  assert.match(source, /assert\.equal\(checks, 31,/);
  assert.match(source, /Real archive includes introduced and untouched legacy enquiry text/);
});

test('real owned commands run sequentially and stop on exact first failure status', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'quality-gate-test-'));
  try {
    const status = await runCommands([
      command("require('node:fs').writeFileSync('trace', 'first')"),
      command("const fs=require('node:fs'); if(fs.readFileSync('trace','utf8')!=='first')process.exit(99); fs.appendFileSync('trace', ':fail'); process.exit(7)"),
      command("require('node:fs').appendFileSync('trace', ':unexpected')"),
    ], { cwd, log: quiet });
    assert.equal(status, 7);
    assert.equal(await readFile(join(cwd, 'trace'), 'utf8'), 'first:fail');
    assert.equal(await runCommands([command('process.exit(0)')], { cwd, log: quiet }), 0);
    assert.equal(await runCommands([{ command: join(cwd, 'missing') }], { cwd, log: quiet }), 1);
    assert.equal(await runCommands([command('setInterval(()=>{},1000)')], { cwd, log: quiet, timeout: 100 }), 124);
    assert.equal(await runCommands([command("process.kill(process.pid, 'SIGTERM')")], { cwd, log: quiet }), 1);
  } finally { await rm(cwd, { recursive: true, force: true }); }
});

test('POSIX command completion kills an owned background descendant', { skip: process.platform !== 'linux' }, async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'quality-gate-descendant-'));
  let pid;
  try {
    const source = `const {spawn}=require('node:child_process'); const fs=require('node:fs');
      const child=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});
      fs.writeFileSync('pid',String(child.pid)); child.unref();`;
    assert.equal(await runCommands([command(source)], { cwd, log: quiet }), 0);
    pid = Number(await readFile(join(cwd, 'pid'), 'utf8'));
    // A killed orphan can briefly remain a zombie until init reaps it.
    let alive = true;
    for (let attempt = 0; attempt < 50; attempt++) {
      try {
        const stat = await readFile(`/proc/${pid}/stat`, 'utf8');
        if (stat.includes(') Z ')) { alive = false; break; }
      } catch (error) { if (error.code === 'ENOENT' || error.code === 'ESRCH') { alive = false; break; } throw error; }
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.equal(alive, false, 'descendant must not keep running');
  } finally {
    if (pid) { try { process.kill(pid, 'SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') throw error; } }
    await rm(cwd, { recursive: true, force: true });
  }
});

test('optional missing browser is an explicit skip; CI requirement fails closed', async () => {
  const logs = [];
  const options = { available: async () => false, run: async () => assert.fail('must not launch'), log: message => logs.push(message) };
  assert.equal(await main(['browser'], options), 0);
  assert.match(logs.pop(), /^SKIP browser:/);
  assert.equal(await main(['browser', '--require-browser'], options), 1);
  assert.match(logs.pop(), /^FAIL browser:/);
});

test('all stops before browser detection after deterministic failure; available browser executes plan', async () => {
  assert.equal(await main(['all'], {
    run: async () => 9, available: async () => assert.fail('stop first'),
  }), 9);
  assert.equal(await main(['browser', '--require-browser'], {
    available: async () => true,
    run: async plan => { assert.deepEqual(plan, gatePlan('browser')); return 5; },
  }), 5);
  await assert.rejects(main(['browser', '--typo']), /Usage/);
});
