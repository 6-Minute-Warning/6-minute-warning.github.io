/* Hands each job to a fresh tester on the local Backstage and judges where it ended: node e2e/ux/run.mjs --serve [--seed] */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { startBrowser, windowText, ACCOUNT } from './browser.mjs';
import { brief, SYSTEM } from './brief.mjs';
import { seed } from './seed.mjs';
import JOBS from './jobs.mjs';

const UX = path.dirname(new URL(import.meta.url).pathname);
const args = process.argv.slice(2);
const flag = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; };
const actions = Number(flag('actions', 2)), model = flag('model', 'haiku'), only = (flag('job', '') || '').split(',').filter(Boolean);
const url = flag('url', process.env.UX_URL || 'http://localhost:5173');
const probe = flag('probe', '');
const label = flag('label', `a${actions}`);
const waitMinutes = Number(flag('wait', 15));
const jobs = JOBS.filter(j => !only.length || only.includes(j.id));
const serve = args.includes('--serve');
const runDir = path.join(UX, 'runs', `${new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16)}-${probe ? 'probe' : label}`);

const check = args.includes('--check');
if (args.includes('--help') || (!serve && !check && !probe && !args.includes('--agents'))) {
  console.log(`node e2e/ux/run.mjs --serve [--seed] [--url ${url}] [--job T1,T2] [--actions 2] [--label name] [--wait 15]
  --serve   writes <run>/Tn/brief.md and an hq command per job, then waits for each tester to say done and judges where it ended
  --agents  launches each tester with the claude command instead (needs claude signed in)
  --check   no agents: follows each job's path from Home and reports whether the answer shows, and in how many actions
  --probe /,/gigs   prints what the window shows at each path as Taylor sees it, to write a job's done.see
  --seed    resets the emulator to the OSAC tour first`);
  process.exit(0);
}

if (args.includes('--seed')) await seed();
fs.mkdirSync(runDir, { recursive: true });
const host = await startBrowser({ url, runDir });

if (probe) {
  const t = await host.open({ id: 'probe', budget: 0 });
  for (const p of probe.split(',')) {
    await t.page.goto(new URL(p, url).href);
    await t.page.waitForTimeout(1500);
    console.log(`=== ${p} ===\n${(await t.page.evaluate(windowText, args.includes('--whole'))).replace(/’/g, "'")}`);
  }
  await host.finish('probe');
  await host.close();
  process.exit(0);
}

if (check) {
  const rows = [];
  for (const job of jobs) {
    const t = await host.open({ id: job.id, budget: 99 });
    for (const [cmd, a, b] of job.path || []) await host.act(job.id, cmd, a, b);
    const r = await host.finish(job.id);
    const missed = judge(job, r.end);
    rows.push({ id: job.id, ok: !missed && r.used <= actions });
    const over = !missed && r.used > actions;
    console.log(`${missed ? 'MISS' : over ? 'OVER' : 'ok  '} ${job.id}: ${r.used} actions today (${actions} allowed), ended ${r.end.address} ${missed}`);
    if (t.errors.length) console.log('    page errors:', t.errors.join(' | '));
  }
  await host.close();
  process.exit(rows.every(r => r.ok) ? 0 : 1);
}

function judge(job, end) {
  const onScreen = job.done.screens.includes(end.screen);
  const seen = new RegExp(job.done.see, 'i').test(end.window);
  return onScreen && seen ? '' : onScreen ? `right screen, window never showed /${job.done.see}/` : `ended on ${end.screen}`;
}

function writeTester(job, t) {
  const hq = path.join(t.dir, 'hq');
  fs.writeFileSync(hq, `#!/bin/sh\nexec node ${JSON.stringify(path.join(UX, 'hqb.mjs'))} ${host.port} ${job.id} "$@"\n`, { mode: 0o755 });
  const prompt = brief({ job, me: t.me, hq, actions });
  fs.writeFileSync(path.join(t.dir, 'brief.md'), prompt);
  return { hq, prompt };
}

function agent(job, t) {
  const { hq, prompt } = writeTester(job, t);
  const cli = ['-p', '--model', model, '--setting-sources', 'project', '--system-prompt', SYSTEM, '--no-session-persistence',
    '--tools', 'Bash,Read', '--allowedTools', `Bash(${hq}:*)`, 'Bash(./hq:*)', `Read(/${t.dir}/**)`, 'Read(./**)', '--permission-mode', 'dontAsk',
    '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}', '--disable-slash-commands', '--max-budget-usd', '0.5', '--output-format', 'json', prompt];
  const env = { ...process.env, CLAUDE_CODE_DISABLE_CLAUDE_MDS: '1', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' };
  return new Promise(done => {
    const child = spawn('claude', cli, { cwd: t.dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { err += d; });
    const timer = setTimeout(() => child.kill('SIGTERM'), 6 * 60 * 1000);
    child.on('close', () => {
      clearTimeout(timer);
      fs.writeFileSync(path.join(t.dir, 'agent.json'), out || err);
      let r = {};
      try { r = JSON.parse(out); } catch { r = { result: err || out }; }
      let said = {};
      const m = String(r.result || '').match(/\{[\s\S]*\}/);
      try { said = m ? JSON.parse(m[0]) : {}; } catch { said = {}; }
      done({ cost: r.total_cost_usd || 0, said });
    });
  });
}

async function waitForDone(t) {
  const logFile = path.join(t.dir, 'log.txt');
  const until = Date.now() + waitMinutes * 60 * 1000;
  while (Date.now() < until && !(fs.existsSync(logFile) && /^DONE /m.test(fs.readFileSync(logFile, 'utf8')))) await new Promise(r => setTimeout(r, 1000));
}

const opened = [];
for (const job of jobs) opened.push([job, await host.open({ id: job.id, as: ACCOUNT, device: 'phone', budget: actions })]);

if (serve) {
  console.log(`Briefs for ${opened.length} testers, one hq command each, in ${runDir}:`);
  for (const [job, t] of opened) console.log(`  ${job.id}  ${writeTester(job, t).hq.replace(/hq$/, 'brief.md')}`);
  console.log('Waiting for each tester to run "hq done PASS|FAIL ..." (Ctrl-C to stop).');
}

const results = await Promise.all(opened.map(async ([job, t]) => {
  let said = { said: {}, cost: 0 };
  if (serve) await waitForDone(t); else said = await agent(job, t);
  const r = await host.finish(job.id);
  const missed = judge(job, r.end);
  console.log(`${missed ? 'FAIL' : 'PASS'} ${job.id} (${r.used} actions, ended ${r.end.address}) ${missed}`);
  for (const l of r.trail.filter(l => l.startsWith('ACT'))) console.log('   ', l);
  if (said.said.blocked) console.log('    blocked:', said.said.blocked);
  return { id: job.id, ask: job.ask, pass: !missed, missed, trail: r.trail, said: said.said, cost: said.cost, end: r.end.address, errors: r.errors };
}));
await host.close();
fs.writeFileSync(path.join(runDir, 'results.json'), JSON.stringify(results, null, 2));
console.log(`\n${results.filter(r => r.pass).length} of ${results.length} passed with ${actions} actions, $${results.reduce((s, r) => s + r.cost, 0).toFixed(3)}. ${runDir}`);
