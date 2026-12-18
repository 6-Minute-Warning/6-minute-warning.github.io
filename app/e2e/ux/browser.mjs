/* One headless Chromium holding a page per tester; testers drive their page through hqb.mjs, and every action counts against a budget. */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { launch, signIn } from './lib.mjs';

const SIZES = {
  laptop: { viewport: { width: 1280, height: 800 } },
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
};

/* Every text a person can read in the window, top to bottom, with controls marked as [button: Save] or [field "Amount" = 500]. */
export function windowText(whole = false) {
  const H = innerHeight, W = innerWidth, out = [];
  const inView = b => b.width > 0 && b.height > 0 && (whole || (b.bottom > 0 && b.top < H && b.right > 0 && b.left < W));
  const kind = el => {
    const c = el.closest('button, a[href], [role=button], [role=tab], [role=link], [role=menuitem], summary, [onclick]');
    if (!c) {
      for (let p = el, i = 0; p && i < 5; p = p.parentElement, i++) if (getComputedStyle(p).cursor === 'pointer') return 'clickable';
      return '';
    }
    const r = c.getAttribute('role');
    return r || (c.tagName === 'A' ? 'link' : c.tagName === 'SUMMARY' ? 'toggle' : 'button');
  };
  const REGIONS = ['TOP BAR', 'PAGE'];
  const region = el => (el.closest('#chrome') ? 0 : 1);
  const walk = el => {
    for (const c of el.childNodes) {
      if (c.nodeType === 3) {
        const t = c.textContent.replace(/\s+/g, ' ').trim();
        if (!t) continue;
        const range = document.createRange(); range.selectNodeContents(c);
        const b = range.getBoundingClientRect();
        if (!inView(b)) continue;
        const k = kind(c.parentElement);
        out.push({ r: region(c.parentElement), y: Math.round(b.top), x: Math.round(b.left), t: k ? `[${k}: ${t}]` : t });
      } else if (c.nodeType === 1) {
        const s = getComputedStyle(c);
        if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0) continue;
        const b = c.getBoundingClientRect();
        if (['INPUT', 'SELECT', 'TEXTAREA'].includes(c.tagName)) {
          if (!inView(b) || c.type === 'hidden') continue;
          const label = (c.labels && c.labels[0] && c.labels[0].innerText.split('\n')[0]) || c.getAttribute('aria-label') || c.placeholder || c.name || '';
          const value = c.tagName === 'SELECT' ? (c.options[c.selectedIndex] || {}).text || '' : c.type === 'checkbox' || c.type === 'radio' ? (c.checked ? 'ticked' : 'not ticked') : c.value;
          const k = c.tagName === 'SELECT' ? 'dropdown' : c.type === 'checkbox' ? 'checkbox' : c.type === 'radio' ? 'radio' : 'field';
          const options = c.tagName === 'SELECT' ? ` options: ${[...c.options].map((o) => `"${o.text}"`).join(' | ')}` : '';
          out.push({ r: region(c), y: Math.round(b.top), x: Math.round(b.left), t: `[${k} "${label.trim()}" = "${String(value).slice(0, 120)}"${options}]` });
          continue;
        }
        const named = c.getAttribute('aria-label') || c.getAttribute('title');
        if (named && !(c.innerText || c.textContent || "").trim() && inView(b) && (c.tagName === 'BUTTON' || c.tagName === 'A' || c.getAttribute('role'))) {
          out.push({ r: region(c), y: Math.round(b.top), x: Math.round(b.left), t: `[button: ${named}]` });
          continue;
        }
        if (c.tagName === 'DETAILS' && !c.open) {
          const summary = [...c.children].find(k => k.tagName === 'SUMMARY');
          if (summary) walk(summary);
          continue;
        }
        walk(c);
      }
    }
  };
  walk(document.body);
  const lines = [];
  for (let r = 0; r < REGIONS.length; r++) {
    const mine = out.filter(o => o.r === r).sort((a, b) => (Math.abs(a.y - b.y) < 6 ? a.x - b.x : a.y - b.y));
    if (!mine.length) continue;
    lines.push({ t: [`--- ${REGIONS[r]} ---`] });
    let row = null;
    for (const o of mine) {
      if (row && Math.abs(o.y - row.y) < 6) row.t.push(o.t);
      else { row = { y: o.y, t: [o.t] }; lines.push(row); }
    }
  }
  const text = lines.map(l => l.t.join('  ')).join('\n');
  return whole ? text : text.slice(0, 6000);
}

export const ACCOUNT = { name: 'Taylor Fawcett', email: 'taylor@example.test' };

const SCREENS = [[/^\/$/, 'home'], [/^\/gigs$/, 'gigs'], [/^\/gigs\/new$/, 'new-gig'], [/^\/gigs\/[^/]+$/, 'gig'], [/^\/rehearsals$/, 'rehearsals'], [/^\/tours\/new$/, 'new-tour'], [/^\/tours\/[^/]+$/, 'tour'], [/^\/roster$/, 'roster'], [/^\/(activity|broadcast|access|install|sign-in|no-access)$/, null]];
export const screenOf = path => { const hit = SCREENS.find(([re]) => re.test(path)); return hit ? hit[1] || path.slice(1) : path; };

export async function startBrowser({ url, runDir, port = 0 }) {
  const browser = await launch();
  const testers = new Map();

  async function open({ id, device = 'phone', as = ACCOUNT, budget = 2 }) {
    const dir = path.join(runDir, id);
    fs.mkdirSync(dir, { recursive: true });
    const context = await browser.newContext({ ...SIZES[device], deviceScaleFactor: 1 });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await signIn(page, url, as.email);
    await page.waitForTimeout(800);
    const t = { id, device, budget, page, context, dir, me: as, errors, used: 0, looks: 0, trail: [], verdict: null };
    testers.set(id, t);
    return t;
  }

  const where = async t => {
    const address = await t.page.evaluate(() => location.pathname + location.search);
    return { screen: screenOf(address.split('?')[0]), address };
  };
  const log = (t, line) => { t.trail.push(line); fs.appendFileSync(path.join(t.dir, 'log.txt'), line + '\n'); };

  /* Only what sits inside the window can be clicked: the tester never saw anything else. */
  async function inWindow(loc) {
    const vp = loc.page().viewportSize();
    const n = await loc.count();
    const hits = [];
    for (let i = 0; i < n && hits.length < 20; i++) {
      const el = loc.nth(i);
      if (!(await el.isVisible().catch(() => false))) continue;
      const b = await el.boundingBox().catch(() => null);
      if (b && b.y + b.height > 0 && b.y < vp.height && b.x + b.width > 0 && b.x < vp.width) hits.push(el);
    }
    return hits;
  }

  async function act(t, cmd, a, b) {
    const page = t.page;
    switch (cmd) {
      case 'click': {
        a = String(a || '').replace(/'/g, '\u2019');
        const roles = ['button', 'link', 'tab', 'menuitem', 'option', 'checkbox', 'radio'];
        let hits = [];
        for (const exact of [true, false]) {
          for (const role of roles) hits.push(...await inWindow(page.getByRole(role, { name: a, exact })));
          if (!hits.length) hits = await inWindow(page.getByText(a, { exact }));
          if (hits.length) break;
        }
        if (!hits.length) throw new Error(`nothing in the window says "${a}"`);
        const pick = b ? Math.max(0, Number(b) - 1) : 0;
        await hits[Math.min(pick, hits.length - 1)].click({ timeout: 4000 });
        return hits.length > 1 ? `clicked match ${Math.min(pick, hits.length - 1) + 1} of ${hits.length}` : 'clicked';
      }
      case 'fill': case 'select': case 'tick': {
        if (cmd === 'select' && b) {
          const sel = await inWindow(page.getByLabel(a, { exact: false }));
          if (sel.length) {
            const labels = await sel[0].evaluate(e => [...e.options].map(o => o.text));
            const want = String(b).replace(/'/g, '\u2019').toLowerCase();
            b = labels.find(l => l.toLowerCase() === want) || labels.find(l => l.toLowerCase().includes(want)) || b;
          }
        }
        let hits = await inWindow(page.getByLabel(a, { exact: false }));
        if (!hits.length) hits = await inWindow(page.getByPlaceholder(a, { exact: false }));
        if (!hits.length) throw new Error(`no field in the window is labelled "${a}"`);
        if (cmd === 'fill') await hits[0].fill(b || '');
        else if (cmd === 'select') await hits[0].selectOption({ label: b });
        else await hits[0].check();
        return cmd === 'tick' ? 'ticked' : cmd === 'fill' ? 'typed it in' : 'chose it';
      }
      case 'type': await page.keyboard.type(a || ''); return 'typed';
      case 'key': await page.keyboard.press(a || 'Enter'); return 'pressed';
      case 'scroll': {
        const vp = page.viewportSize();
        await page.mouse.move(vp.width / 2, vp.height / 2);
        await page.mouse.wheel(0, (a === 'up' ? -1 : 1) * vp.height * 0.8);
        return `scrolled ${a === 'up' ? 'up' : 'down'}`;
      }
      case 'back': await page.goBack(); return 'went back';
      default: throw new Error(`unknown action "${cmd}": use look, click, fill, select, tick, type, key, scroll, back or done`);
    }
  }

  async function look(t) {
    t.looks++;
    const file = path.join(t.dir, `look-${String(t.looks).padStart(2, '0')}.png`);
    await t.page.screenshot({ path: file });
    const w = await where(t);
    log(t, `LOOK ${t.looks} on ${w.screen} ${w.address}`);
    const text = (await t.page.evaluate(windowText)).replace(/\u2019/g, "'");
    fs.writeFileSync(file.replace(/\.png$/, '.txt'), text);
    return { screenshot: file, window: text, actionsLeft: t.budget - t.used };
  }

  async function handle({ id, cmd, a, b }) {
    const t = testers.get(id);
    if (!t) throw new Error(`no tester called ${id}`);
    if (cmd === 'look') return look(t);
    if (cmd === 'done') {
      t.verdict = { said: String(a || '').toUpperCase().startsWith('PASS') ? 'PASS' : 'FAIL', note: b || '' };
      log(t, `DONE ${t.verdict.said} ${t.verdict.note}`);
      return { ok: 'thanks, that is the end of the test' };
    }
    if (t.verdict) throw new Error('you already said done');
    if (t.used >= t.budget) throw new Error(`no actions left: you had ${t.budget}. Say done PASS or done FAIL now`);
    t.used++;
    try {
      const out = await act(t, cmd, a, b);
      await t.page.waitForTimeout(400);
      const w = await where(t);
      log(t, `ACT ${t.used} ${cmd} ${JSON.stringify(a || '')}${b ? ' ' + JSON.stringify(b) : ''} -> ${out}, now on ${w.screen} ${w.address}`);
      return { ok: out, actionsLeft: t.budget - t.used };
    } catch (e) {
      const msg = /Timeout/.test(e.message) ? 'it is in the window but something is on top of it (an open panel or menu)' : e.message.split('\n')[0];
      log(t, `ACT ${t.used} ${cmd} ${JSON.stringify(a || '')}${b ? ' ' + JSON.stringify(b) : ''} -> missed: ${msg}`);
      return { error: msg, actionsLeft: t.budget - t.used };
    }
  }

  /* Where the tester ended: the screen, the window's text, and a picture of it. */
  async function finish(id) {
    const t = testers.get(id);
    const file = path.join(t.dir, 'end.png');
    await t.page.screenshot({ path: file });
    const end = { ...(await where(t)), window: (await t.page.evaluate(windowText)).replace(/\u2019/g, "'"), picture: file };
    await t.context.close();
    testers.delete(id);
    return { me: t.me, used: t.used, looks: t.looks, trail: t.trail, verdict: t.verdict, errors: t.errors, end };
  }

  const server = http.createServer(async (req, res) => {
    let body = '';
    for await (const c of req) body += c;
    let out;
    try { out = await handle(JSON.parse(body || '{}')); } catch (e) { out = { error: e.message.split('\n')[0] }; }
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(out));
  });
  await new Promise(ok => server.listen(port, '127.0.0.1', ok));
  return {
    port: server.address().port, open, finish, act: (id, cmd, a, b) => handle({ id, cmd, a, b }),
    close: async () => { server.close(); await browser.close(); },
  };
}
