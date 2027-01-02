import {
  clickHelpWithoutMasking,
  checkState,
  checkVisibilityAndReachability,
  checkVisibleButtonsLiveness
} from './control-check.mjs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isAllowedPreviewFile } from './preview.mjs';
import { loadProfile } from './test-profile.mjs';
import { offlineMatch, isolateShare } from './offline-check.mjs';

const offlineStateReason = ''; // R241: per-product approved basis only. Strict by default.

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
  '.data': 'application/octet-stream'
};

async function checkRemoteUrl(baseUrl) {
  const expected = readFileSync(new URL('../version.js', import.meta.url), 'utf8').match(/RELEASE\s*=\s*'([^']+)'/)?.[1] || '';
  const target = baseUrl.endsWith('/') ? baseUrl : baseUrl + '/';
  const [home, ver, offline] = await Promise.all([
    fetch(target),
    fetch(target + 'version.js'),
    fetch(target + 'offline.html')
  ]);
  const issues = [];
  if (!home.ok) issues.push(`index HTTP ${home.status}`);
  if (!ver.ok) issues.push(`version.js HTTP ${ver.status}`);
  if (!offline.ok) issues.push(`offline.html HTTP ${offline.status}`);
  const verText = ver.ok ? await ver.text() : '';
  if (expected && !verText.includes(expected)) issues.push(`version mismatch: expected ${expected}`);
  if (issues.length) {
    console.error('FAIL pages-smoke:', issues.join('; '));
    process.exit(1);
  }
  console.log(`PASS pages-smoke: ${target} (${expected || 'ok'}, index/version/offline 200)`);
}

async function attachListenerTracker(page) {
  await page.addInitScript(() => {
    window.__smokeWired = new WeakSet();
    const orig = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (type, listener, options) {
      if (this instanceof Element && (type === 'click' || type === 'pointerdown' || type === 'pointerup' || type === 'change' || type === 'input')) {
        window.__smokeWired.add(this);
      }
      return orig.call(this, type, listener, options);
    };
  });
}

async function checkExtremeLocales(page, failures) {
  const select = page.locator('#language');
  if (!(await select.count())) return 0;
  const dialog = page.locator('#helpDialog');
  let openedDialog = false;
  if (!(await select.isVisible().catch(() => false))) {
    await clickHelpWithoutMasking(page, 'locale:open-help', 15000);
    await dialog.waitFor({ state: 'visible', timeout: 10000 });
    await select.waitFor({ state: 'visible', timeout: 10000 });
    openedDialog = true;
  }
  let tested = 0;
  for (const lang of ['de', 'ar']) {
    const hasOpt = await select.evaluate((el, code) => [...el.options].some(o => o.value === code), lang);
    if (!hasOpt) continue;
    await select.selectOption(lang);
    const { overflow, dir } = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      dir: document.documentElement.dir
    }));
    if (overflow) failures.push(`[locale:${lang}] horizontal overflow detected`);
    if (lang === 'ar' && dir !== 'rtl') failures.push(`[locale:ar] expected dir="rtl", got "${dir}"`);
    tested++;
  }
  await select.selectOption('en').catch(() => {});
  if (openedDialog) {
    await page.locator('#close').click({ timeout: 10000 });
    await dialog.waitFor({ state: 'hidden', timeout: 10000 });
  }
  if (tested !== 2) failures.push('[locale] German or Arabic missing');
  return tested;
}

async function checkCorruptStorageResilience(page, failures) {
  await page.evaluate(() => {
    try {
      const keys = Object.keys(localStorage);
      for (const k of keys) localStorage.setItem(k, '{corrupt');
      localStorage.setItem('__smoke_corrupt__', '{corrupt');
    } catch { /* ignore restricted storage */ }
  });
  await page.reload({ waitUntil: 'networkidle' });
  const hasVisibleBody = await page.evaluate(() => document.body && document.body.innerText.trim().length > 0);
  if (!hasVisibleBody) failures.push('[storage] blank screen after corrupt localStorage reload');
  await page.evaluate(() => { try { localStorage.clear(); } catch {} });
}

// R343 repeatable regression: fade-onset click, mid-fade click, fully-hidden canvas pass-through,
// keyboard/pointer re-awaken, and mandatory real-obstruction failure counterexample.
async function runSingleFadeMatrixCell(browser, targetUrl, modeName, isTouch, failures) {
  const tag = `fade:${modeName}:${isTouch ? 'touch-390x844' : 'mouse-1280x800'}`;
  const page = await browser.newPage({
    viewport: isTouch ? { width: 390, height: 844 } : { width: 1280, height: 800 },
    isMobile: isTouch,
    hasTouch: isTouch,
    serviceWorkers: 'block',
    acceptDownloads: false
  });
  await isolateShare(page, tag);
  page.on('console', msg => { if (msg.type() === 'error') failures.push(`[${tag}] console.error: ${msg.text()}`); });
  page.on('pageerror', err => { failures.push(`[${tag}] pageerror: ${err.message}`); });

  await page.addInitScript(() => {
    window.__rafCount = 0;
    const origRaf = window.requestAnimationFrame;
    window.requestAnimationFrame = fn => {
      window.__rafCount++;
      return origRaf.call(window, fn);
    };
    window.__tapEvents = [];
    window.__fadeWaiters = [];
    const sampleEvent = e => {
      const btn = document.getElementById('help');
      const bar = document.getElementById('chrome');
      const r = btn.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const hit = document.elementFromPoint(cx, cy);
      return {
        type: e.type,
        trusted: e.isTrusted,
        target: btn.contains(e.target) ? 'help' : (e.target?.id || e.target?.tagName || 'other'),
        opacity: Number(getComputedStyle(bar).opacity),
        visibility: getComputedStyle(btn).visibility,
        hit: btn.contains(hit) ? 'help' : (hit?.id || hit?.tagName || 'none')
      };
    };
    document.addEventListener('transitionstart', e => {
      if (e.target?.id === 'chrome' && e.propertyName === 'opacity' && e.target.classList.contains('is-immersive')) {
        const snap = sampleEvent(e);
        while (window.__fadeWaiters.length) window.__fadeWaiters.shift()(snap);
      }
    }, true);
    for (const ev of ['pointerdown', 'click']) {
      document.addEventListener(ev, e => window.__tapEvents.push(sampleEvent(e)), true);
    }
    window.__nextFadeStart = timeoutMs => new Promise(resolve => {
      const timer = setTimeout(() => resolve(null), timeoutMs);
      window.__fadeWaiters.push(snap => { clearTimeout(timer); resolve(snap); });
    });
  });

  try {
    await page.goto(targetUrl, { waitUntil: 'load', timeout: 30000 });
    const help = page.locator('#help');
    const dialog = page.locator('#helpDialog');
    await help.waitFor({ state: 'attached', timeout: 10000 });

    const armNaturalFade = async () => {
      if (await dialog.evaluate(d => d.open)) {
        if (isTouch) await page.locator('#close').tap();
        else await page.locator('#close').click();
        await dialog.waitFor({ state: 'hidden', timeout: 5000 });
      }
      const tryOnce = async () => {
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => {
          const bar = document.getElementById('chrome');
          return bar && !bar.classList.contains('is-immersive') && getComputedStyle(bar).opacity === '1';
        }, null, { timeout: 5000 });
        const box = await help.boundingBox();
        if (!box) throw Error('missing #help boundingBox');
        const cx = box.x + box.width / 2;
        const cy = box.y + box.height / 2;
        if (!isTouch) await page.mouse.move(cx, cy);

        // Wait 2850ms into the 4200ms Escape wake window (matches FADE-901-903 2990ms protocol),
        // then start animation via Space if currently at rest so motion is active across t=4200ms.
        const fadePromise = page.evaluate(() => window.__nextFadeStart(6500));
        await page.waitForTimeout(2850);
        const r0 = await page.evaluate(() => window.__rafCount);
        await page.waitForTimeout(140);
        const r1 = await page.evaluate(() => window.__rafCount);
        await page.evaluate(() => { window.__tapEvents.length = 0; });
        if (r1 === r0) {
          await page.keyboard.press('Space');
        }
        const onset = await fadePromise;
        return onset ? { cx, cy, onset } : null;
      };
      const armed = (await tryOnce()) || (await tryOnce());
      if (!armed) throw Error('natural #chrome.is-immersive fade-out did not start');
      return armed;
    };

    // 1. Fade-out start (~97-100% opacity): stationary first click/tap MUST open #helpDialog immediately.
    {
      const { cx, cy } = await armNaturalFade();
      if (isTouch) await page.touchscreen.tap(cx, cy);
      else { await page.mouse.down(); await page.mouse.up(); }
      await page.waitForTimeout(260);
      const res = await page.evaluate(() => ({ open: document.getElementById('helpDialog').open, events: window.__tapEvents.slice() }));
      if (!res.open) {
        failures.push(`[${tag}] FADE-ONSET 1st click failed to open #helpDialog: ${JSON.stringify(res.events)}`);
      } else if (res.events[0]?.target !== 'help' || !res.events.some(e => e.type === 'click' && e.target === 'help')) {
        failures.push(`[${tag}] FADE-ONSET hit wrong target instead of #help: ${JSON.stringify(res.events)}`);
      }
      if (res.open) {
        if (isTouch) await page.locator('#close').tap();
        else await page.locator('#close').click();
        await dialog.waitFor({ state: 'hidden', timeout: 5000 });
      }
    }

    // 2. Mid-fade (~130ms into 360ms fade, still visible): first click/tap MUST open #helpDialog.
    {
      const { cx, cy } = await armNaturalFade();
      await page.waitForTimeout(130);
      const midSample = await page.evaluate(() => {
        const bar = document.getElementById('chrome');
        const btn = document.getElementById('help');
        return { opacity: Number(getComputedStyle(bar).opacity), visibility: getComputedStyle(btn).visibility };
      });
      if (midSample.visibility === 'visible' && midSample.opacity > 0.04) {
        await page.evaluate(() => { window.__tapEvents.length = 0; });
        if (isTouch) await page.touchscreen.tap(cx, cy);
        else { await page.mouse.down(); await page.mouse.up(); }
        await page.waitForTimeout(260);
        const res = await page.evaluate(() => ({ open: document.getElementById('helpDialog').open, events: window.__tapEvents.slice() }));
        if (!res.open) {
          failures.push(`[${tag}] MID-FADE (opacity=${midSample.opacity.toFixed(2)}) 1st click failed to open #helpDialog: ${JSON.stringify(res.events)}`);
        }
        if (res.open) {
          if (isTouch) await page.locator('#close').tap();
          else await page.locator('#close').click();
          await dialog.waitFor({ state: 'hidden', timeout: 5000 });
        }
      }
    }

    // 3. Completely hidden (opacity=0, visibility=hidden): MUST NOT intercept canvas operations at #help coords.
    {
      const { cx, cy } = await armNaturalFade();
      await help.waitFor({ state: 'hidden', timeout: 3000 });
      const hiddenCheck = await page.evaluate(([hx, hy]) => {
        const bar = document.getElementById('chrome');
        const title = document.getElementById('appTitle');
        const tr = title.getBoundingClientRect();
        return {
          opacity: Number(getComputedStyle(bar).opacity),
          helpHit: document.elementFromPoint(hx, hy)?.id || '',
          titleHit: document.elementFromPoint(tr.left + tr.width / 2, tr.top + tr.height / 2)?.id || ''
        };
      }, [cx, cy]);
      if (hiddenCheck.opacity !== 0 || hiddenCheck.helpHit !== 'stage' || hiddenCheck.titleHit !== 'stage') {
        failures.push(`[${tag}] FULLY-HIDDEN header intercepted canvas hit-test: ${JSON.stringify(hiddenCheck)}`);
      }
      await page.evaluate(() => { window.__tapEvents.length = 0; });
      if (isTouch) {
        await page.touchscreen.tap(cx, cy);
      } else {
        // Cursor is already stationary at (cx, cy) from armNaturalFade; pressing down+dragging must hit stage, not #help!
        await page.mouse.down();
        await page.mouse.move(cx - 18, cy + 18);
        await page.mouse.up();
      }
      await page.waitForTimeout(180);
      const afterCanvasOp = await page.evaluate(() => ({
        open: document.getElementById('helpDialog').open,
        firstDown: window.__tapEvents.find(e => e.type === 'pointerdown')?.target || ''
      }));
      if (afterCanvasOp.open || afterCanvasOp.firstDown !== 'stage') {
        failures.push(`[${tag}] FULLY-HIDDEN #help intercepted canvas gesture: ${JSON.stringify(afterCanvasOp)}`);
      }
    }

    // 4. Re-awaken via Tab & keyboard '?' and verify real-obstruction counterexample MUST FAIL.
    {
      await page.keyboard.press('Tab');
      await page.waitForFunction(() => {
        const bar = document.getElementById('chrome');
        return bar && !bar.classList.contains('is-immersive') && getComputedStyle(bar).opacity === '1';
      }, null, { timeout: 5000 });
      if (isTouch) await help.tap({ timeout: 4000 });
      else await help.click({ timeout: 4000 });
      await dialog.waitFor({ state: 'visible', timeout: 4000 });
      if (isTouch) await page.locator('#close').tap({ timeout: 4000 });
      else await page.locator('#close').click({ timeout: 4000 });
      await dialog.waitFor({ state: 'hidden', timeout: 4000 });

      if (!isTouch) {
        await page.keyboard.press('?');
        await dialog.waitFor({ state: 'visible', timeout: 4000 });
        await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'hidden', timeout: 4000 });
      }

      // Mandatory Negative Counterexample: genuine full-screen blocker MUST fail reachability & real click.
      await page.keyboard.press('Tab');
      await page.waitForFunction(() => getComputedStyle(document.getElementById('chrome')).opacity === '1', null, { timeout: 4000 });
      await page.evaluate(() => {
        const overlay = document.createElement('div');
        overlay.id = 'testObstruction';
        overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:auto;background:transparent';
        document.body.append(overlay);
      });
      const obsIssues = [];
      await checkState(page, obsIssues, tag);
      if (!obsIssues.some(m => m.includes('OCCLUDED CONTROL #help'))) {
        failures.push(`[${tag}] COUNTEREXAMPLE FAILED: checkState did not report OCCLUDED CONTROL #help when blocked`);
      }
      let blockedClickSucceeded = false;
      try {
        await help.click({ timeout: 800 });
        blockedClickSucceeded = true;
      } catch { /* expected timeout when genuinely obstructed */ }
      if (blockedClickSucceeded || await dialog.evaluate(d => d.open)) {
        failures.push(`[${tag}] COUNTEREXAMPLE FAILED: obstructed #help click unexpectedly succeeded`);
      }
      await page.evaluate(() => document.getElementById('testObstruction')?.remove());
    }
  } catch (err) {
    failures.push(`[${tag}] ${err.message.split('\n')[0]}`);
  } finally {
    await page.close();
  }
}

async function runBrowserSmoke(fadeOnly = false) {
  const plan = loadProfile(fileURLToPath(new URL('../', import.meta.url)));
  let playwright;
  try {
    playwright = await import('playwright');
  } catch {
    console.error('FAIL smoke: playwright not installed. Run inside GitHub Actions or install playwright.');
    process.exit(1);
  }

  const server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname;
    const file = path === '/' ? 'index.html' : path.slice(1);
    if (isAllowedPreviewFile(file)) {
      try {
        const data = await readFile(new URL('../' + file, import.meta.url));
        res.writeHead(200, { 'Content-Type': types[extname(file)] || 'text/plain; charset=utf-8' });
        res.end(data);
        return;
      } catch { /* fallthrough 404 */ }
    }
    res.writeHead(404).end();
  });

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const url = `http://127.0.0.1:${port}/`;
  const offlinePath = new URL('../offline.html', import.meta.url);
  const chromium = playwright.chromium;
  const useChrome = process.platform === 'win32' && !existsSync(chromium.executablePath());
  const browser = await chromium.launch(useChrome ? { channel: 'chrome' } : {});
  const failures = [];
  let checkedButtons = 0;
  let checkedLocales = 0;
  let checkedOffline = false;
  let offlineButtons = 0;
  const viewports = plan.viewports.length ? plan.viewports : [
    { name: 'desktop', width: 1280, height: 800 },
    { name: 'mobile', width: 390, height: 844 }
  ];

  const pageOptions = vp => ({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: vp.dpr ?? 1,
    isMobile: vp.mobile ?? false,
    hasTouch: vp.mobile ?? false,
    acceptDownloads: false
  });
  const localeView = viewports.find(v => v.mobile || v.name === 'mobile') || viewports[0];

  try {
    if (!fadeOnly) {
      for (const vp of viewports) {
        const page = await browser.newPage(pageOptions(vp));
        const mark = await isolateShare(page, vp.name);
        await attachListenerTracker(page);
        page.on('console', msg => { if (msg.type() === 'error') failures.push(`[${vp.name}] console.error: ${msg.text()}`); });
        page.on('pageerror', err => { failures.push(`[${vp.name}] pageerror: ${err.message}`); });
        page.on('response', res => { if (res.status() >= 400) failures.push(`[${vp.name}] HTTP ${res.status()}: ${res.url()}`); });
        await page.goto(url, { waitUntil: 'networkidle' });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
        if (overflow) failures.push(`[${vp.name}] horizontal overflow detected`);
        await checkVisibilityAndReachability(page, failures, vp.mobile ? 'mobile' : vp.name);
        if (vp === viewports[0]) {
          checkedButtons = await checkVisibleButtonsLiveness(page, failures, 'liveness', mark);
          await checkCorruptStorageResilience(page, failures);
        }
        if (vp === localeView) {
          checkedLocales = await checkExtremeLocales(page, failures);
        }
        await page.close();
      }

      if (existsSync(offlinePath)) {
        const page = await browser.newPage(pageOptions(viewports[0]));
        const mark = await isolateShare(page, 'file://');
        await attachListenerTracker(page);
        page.on('console', msg => { if (msg.type() === 'error') failures.push(`[offline] console.error: ${msg.text()}`); });
        page.on('pageerror', err => { failures.push(`[offline] pageerror: ${err.message}`); });
        await page.goto(offlinePath.href, { waitUntil: 'load' });
        if (!offlineMatch(offlinePath.href, page.url(), offlineStateReason)) failures.push('[offline] unexpected document URL');
        if (!(await page.evaluate(() => document.body?.innerText.trim() || document.querySelector('canvas,svg,img')))) {
          failures.push('[offline] blank document');
        }
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
        if (overflow) failures.push('[offline] horizontal overflow detected');
        await checkVisibilityAndReachability(page, failures, viewports[0].mobile ? 'mobile' : 'offline');
        offlineButtons = await checkVisibleButtonsLiveness(page, failures, 'offline-liveness', mark);
        checkedLocales += await checkExtremeLocales(page, failures);
        if (offlineStateReason.trim() && !offlineButtons) failures.push('[offline] no controls exercised for state fragment');
        if (!offlineMatch(offlinePath.href, page.url(), offlineStateReason)) failures.push('[offline] changed document URL');
        await page.close();
        checkedOffline = true;
      } else {
        failures.push('[offline] missing offline.html');
      }
    }

    // Repeatable 4-cell fade & real-obstruction matrix: (HTTP + file://offline) x (Desktop mouse + Mobile touch)
    await Promise.all([
      runSingleFadeMatrixCell(browser, url, 'http', false, failures),
      runSingleFadeMatrixCell(browser, offlinePath.href, 'offline', false, failures)
    ]);
    await Promise.all([
      runSingleFadeMatrixCell(browser, url, 'http', true, failures),
      runSingleFadeMatrixCell(browser, offlinePath.href, 'offline', true, failures)
    ]);
  } finally {
    await browser.close();
    server.close();
  }

  if (failures.length) {
    console.error(`FAIL smoke (${failures.length} issues):\n` + failures.join('\n'));
    process.exit(1);
  }
  console.log(`PASS smoke: ${viewports.length} viewports (R219 ${plan.status}), ${checkedButtons} live controls, locales(de/ar)=${checkedLocales}, offline=${checkedOffline}(${offlineButtons}), fade-matrix=4/4(http+offline x mouse+touch + obstruction-counterexample), 0 errors`);
}

const urlFlag = process.argv.indexOf('--url');
if (urlFlag !== -1 && process.argv[urlFlag + 1]) {
  await checkRemoteUrl(process.argv[urlFlag + 1]);
} else {
  await runBrowserSmoke(process.argv.includes('--fade-only'));
}
