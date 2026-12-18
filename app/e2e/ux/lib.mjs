/* Finds Playwright and a headless Chromium, and signs a page into the Firebase auth emulator. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const here = path.dirname(new URL(import.meta.url).pathname);

function playwright() {
  const roots = [here, process.env.UX_PLAYWRIGHT_FROM].filter(Boolean);
  for (const root of roots) {
    try { return createRequire(root.endsWith('.json') ? root : path.join(root, 'x.js'))('playwright'); } catch { /* try the next place */ }
  }
  throw new Error('Playwright is not installed here. Set UX_PLAYWRIGHT_FROM to the package.json of a project that has it, e.g. UX_PLAYWRIGHT_FROM=$HOME/Documents/dev/sc-time-tracker/package.json');
}

function headlessShell() {
  const cache = path.join(os.homedir(), '.cache', 'ms-playwright');
  if (!fs.existsSync(cache)) return undefined;
  const found = fs.readdirSync(cache).filter(d => d.startsWith('chromium_headless_shell-')).sort().reverse()
    .map(d => path.join(cache, d, 'chrome-headless-shell-linux64', 'chrome-headless-shell')).find(p => fs.existsSync(p));
  return found;
}

export const launch = () => playwright().chromium.launch({ headless: true, executablePath: headlessShell() });

export async function signIn(page, base, email) {
  try { await signInOnce(page, base, email); } catch { await signInOnce(page, base, email); }
}

async function signInOnce(page, base, email) {
  await page.goto(base);
  const popupWait = page.waitForEvent('popup');
  await page.getByRole('button', { name: /sign in with google/i }).click();
  const popup = await popupWait;
  await popup.waitForLoadState();
  await popup.getByText(/add new account/i).click();
  await popup.locator('#email-input').fill(email);
  await popup.locator('#display-name-input').fill(email.split('@')[0]);
  await popup.locator('#sign-in').click();
  await page.waitForFunction(() => location.pathname === '/' && document.body.innerText.length > 150, null, { timeout: 30000 });
}
