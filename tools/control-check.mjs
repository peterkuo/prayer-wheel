// R243/R244/R343: control reachability, real-backdrop chooser, fade-out first-click & obstruction counterexample.
function rendered(el) {
  if (el.closest('dialog:not([open])')) return false;
  for (let d = el.parentElement?.closest('details'); d; d = d.parentElement?.closest('details')) {
    if (!d.open && !d.querySelector(':scope > summary')?.contains(el)) return false;
  }
  return true;
}

// Clicks #help directly whenever visibly on screen (never pre-waking via Tab when visible!).
// Only wakes via Tab if #chrome has already finished hiding (visibility: hidden or <0.15 tail).
export async function clickHelpWithoutMasking(page, stepLabel = 'help', timeoutMs = 15000) {
  const help = page.locator('#help');
  const state = await page.evaluate(() => {
    const bar = document.getElementById('chrome');
    const btn = document.getElementById('help');
    if (!bar || !btn) return null;
    const bs = getComputedStyle(bar);
    const hs = getComputedStyle(btn);
    return {
      immersive: bar.classList.contains('is-immersive'),
      opacity: Number(bs.opacity),
      visibility: hs.visibility
    };
  });
  if (!state) throw Error(`[${stepLabel}] missing #chrome or #help`);
  if (!state.immersive || (state.visibility === 'visible' && state.opacity >= 0.15)) {
    await help.click({ timeout: timeoutMs });
    return 'direct-visible';
  }
  await help.waitFor({ state: 'hidden', timeout: 2500 });
  const hiddenHit = await page.evaluate(() => {
    const btn = document.getElementById('help');
    const r = btn.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return btn.contains(hit) ? 'help' : (hit?.id || hit?.tagName || 'none');
  });
  if (hiddenHit === 'help') {
    throw Error(`[${stepLabel}] hidden #help still intercepts elementFromPoint`);
  }
  await page.keyboard.press('Tab');
  await help.waitFor({ state: 'visible', timeout: timeoutMs });
  await page.waitForFunction(() => {
    const bar = document.getElementById('chrome');
    return bar && !bar.classList.contains('is-immersive') && getComputedStyle(bar).opacity === '1';
  }, null, { timeout: timeoutMs });
  const blocker = await help.evaluate(btn => {
    const r = btn.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return btn.contains(hit) ? null : `${hit?.tagName || 'none'}#${hit?.id || ''}`;
  });
  if (blocker) throw Error(`[${stepLabel}] OCCLUDED CONTROL #help after Tab: ${blocker}`);
  await help.click({ timeout: timeoutMs });
  return 'woken-from-hidden';
}

export async function checkBackdropFiles(page, label) {
  let step = 'probe-inputs';
  const files = await page.$$('body > input[type=file][accept="image/*"]');
  if (!files.length) return [];
  if (files.length !== 2) throw Error(`[backdrop:${label}:${step}] expected 2 file inputs, got ${files.length}`);
  const mobile = await page.evaluate(() => ('ontouchstart' in window) || navigator.maxTouchPoints > 0);
  const dialog = page.locator('#helpDialog');
  const wasOpen = await dialog.isVisible();
  const actions = dialog.locator('#realBackdropSection .rb-actions > button');
  const remove = actions.nth(3);
  const opts = { timeout: 15000 };

  try {
    if (!wasOpen) {
      step = 'open-help';
      await clickHelpWithoutMasking(page, `${label}:${step}`, opts.timeout);
    }
    step = 'wait-dialog';
    await dialog.waitFor({ state: 'visible', ...opts });
    step = 'check-action-buttons';
    if (await actions.count() !== 4) throw Error('photo controls missing');
    if (await actions.nth(1).isVisible() !== mobile) throw Error('incorrect camera availability');

    const image = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 320;
      c.height = 240;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#8bd8e0';
      ctx.fillRect(0, 0, 320, 240);
      ctx.fillStyle = '#24404c';
      ctx.fillRect(0, 140, 320, 100);
      return c.toDataURL('image/png').split(',')[1];
    });

    const covered = [];
    for (const file of files) {
      const capture = await file.getAttribute('capture');
      if (capture !== null && capture !== 'environment') throw Error('unexpected capture attribute');
      const camera = capture === 'environment';
      const kind = camera ? 'camera' : 'picker';
      if (camera && !mobile) {
        step = 'desktop-camera-hidden';
        if (!(await actions.nth(1).evaluate(e => e.hidden))) throw Error('camera exposed on non-touch desktop');
        continue;
      }
      step = `${kind}:filechooser`;
      const trigger = actions.nth(camera ? 1 : 0);
      const [chooser] = await Promise.all([page.waitForEvent('filechooser', opts), trigger.click(opts)]);
      if (!(await chooser.element().evaluate((e, f) => e === f, file))) throw Error(`wrong photo input for ${kind}`);
      step = `${kind}:set-files`;
      await chooser.setFiles({ name: 'test.png', mimeType: 'image/png', buffer: Buffer.from(image, 'base64') });
      await remove.waitFor({ state: 'visible', ...opts });
      step = `${kind}:enter-framing`;
      await actions.nth(2).click(opts);
      await page.locator('.rb-hud').waitFor({ state: 'visible', ...opts });
      step = `${kind}:lock-framing`;
      await page.locator('.rb-hud .rb-primary').click(opts);
      await page.locator('.rb-hud').waitFor({ state: 'hidden', ...opts });
      step = `${kind}:reopen-help-after-lock`;
      await clickHelpWithoutMasking(page, `${label}:${step}`, opts.timeout);
      await dialog.waitFor({ state: 'visible', ...opts });
      step = `${kind}:remove-photo`;
      await remove.click(opts);
      await remove.waitFor({ state: 'hidden', ...opts });
      covered.push(kind);
    }
    step = 'verify-coverage';
    if (covered.sort().join(',') !== (mobile ? 'camera,picker' : 'picker')) {
      throw Error(`incomplete chooser coverage: ${covered.join(',')}`);
    }
    return files;
  } catch (err) {
    throw Error(`[backdrop:${label}:${step}] ${err.message.split('\n')[0]}`);
  } finally {
    if (!wasOpen && await dialog.isVisible().catch(() => false)) {
      await page.locator('#close').click(opts);
      await dialog.waitFor({ state: 'hidden', ...opts });
    }
  }
}

async function checkFiles(page, failures, label) {
  const tested = await checkBackdropFiles(page, label);
  for (const button of await page.$$('[data-smoke-file]')) {
    if (await button.evaluate(rendered) && await button.isVisible() &&
        !(await button.evaluate(e => document.getElementById(e.dataset.smokeFile)?.type === 'file'))) {
      failures.push(`[${label}] UNKNOWN FILE TRIGGER`);
    }
  }
  for (const file of await page.$$('input[type=file]:not(:disabled)')) {
    if (await file.evaluate((e, inputs) => inputs.includes(e), tested)) continue;
    if (!(await file.evaluate(rendered))) continue;
    const hidden = await file.evaluate(el => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return el.hidden || !r.width || !r.height || s.opacity === '0' || s.visibility === 'hidden' || r.width <= 1 || r.height <= 1;
    });
    if (!hidden) continue;
    const id = await file.getAttribute('id');
    const triggers = await page.$$('label,[data-smoke-file]');
    let count = 0;
    for (const trigger of triggers) {
      if (!(await trigger.evaluate((e, f) => e.control === f || (!!f.id && e.dataset.smokeFile === f.id), file)) ||
          !(await trigger.evaluate(rendered)) || !(await trigger.isVisible())) continue;
      count++;
      if (await trigger.evaluate(e => window.__testedFileTriggers?.has(e))) continue;
      try {
        const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 2500 }), trigger.click({ timeout: 2000 })]);
        if (!(await chooser.element().evaluate((e, f) => e === f, file))) throw Error('wrong file input');
        await chooser.setFiles([]);
        await trigger.evaluate(e => { window.__testedFileTriggers.add(e); });
      } catch (e) {
        failures.push(`[${label}] FILE TRIGGER #${id}: ${e.message.split('\n')[0]}`);
      }
    }
    if (!count) failures.push(`[${label}] MISSING FILE TRIGGER #${id}`);
  }
}

export async function checkState(page, failures, vpName) {
  const issues = await page.evaluate(isMobile => {
    const out = [];
    if (Math.max(document.documentElement.scrollWidth, document.scrollingElement?.scrollWidth || 0) > innerWidth + 1) {
      out.push('horizontal overflow');
    }
    const controls = [...document.querySelectorAll('summary, button, select, input:not([type="hidden"]), a[href]')];
    for (const el of controls) {
      if (el.disabled || el.hasAttribute('data-smoke-skip')) continue;
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') continue;
      if (el.closest('dialog:not([open])')) continue;
      let closed = false;
      for (let d = el.parentElement?.closest('details'); d; d = d.parentElement?.closest('details')) {
        if (!d.open && !d.querySelector(':scope > summary')?.contains(el)) { closed = true; break; }
      }
      if (closed) continue;
      const initialRect = el.getBoundingClientRect();
      if (el.type === 'file' && (initialRect.width <= 1 || initialRect.height <= 1)) continue;
      if (initialRect.width === 0 && initialRect.height === 0) continue;

      const label = `#${el.id || '(no-id)'} ("${(el.textContent || el.getAttribute('aria-label') || el.value || '').trim().slice(0, 24)}")`;
      el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      const rect = el.getBoundingClientRect();

      if (rect.left < -1 || rect.right > window.innerWidth + 1 || rect.top < -1 || rect.bottom > window.innerHeight + 1) {
        out.push(`OFFSCREEN CONTROL ${label}: rect(${Math.round(rect.left)},${Math.round(rect.top)},${Math.round(rect.right)},${Math.round(rect.bottom)}) vs viewport(${window.innerWidth}x${window.innerHeight})`);
        continue;
      }

      let cur = el.parentElement;
      while (cur && cur !== document.body && cur !== document.documentElement) {
        const cs = getComputedStyle(cur);
        const clipX = cs.overflowX === 'hidden' || cs.overflowX === 'clip';
        const clipY = cs.overflowY === 'hidden' || cs.overflowY === 'clip';
        if (clipX || clipY) {
          const cr = cur.getBoundingClientRect();
          const visW = Math.max(0, Math.min(rect.right, cr.right) - Math.max(rect.left, cr.left));
          const visH = Math.max(0, Math.min(rect.bottom, cr.bottom) - Math.max(rect.top, cr.top));
          if ((clipX && visW < rect.width * 0.9) || (clipY && visH < rect.height * 0.9)) {
            out.push(`CLIPPED CONTROL ${label}: clipped by <${cur.tagName.toLowerCase()}${cur.id ? '#' + cur.id : ''}>`);
            break;
          }
        }
        cur = cur.parentElement;
      }

      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const hit = document.elementFromPoint(cx, cy);
      if (!hit || !el.contains(hit)) {
        const blocker = hit ? `<${hit.tagName.toLowerCase()}${hit.id ? '#' + hit.id : ''}>` : 'null';
        out.push(`OCCLUDED CONTROL ${label}: center blocked by ${blocker}`);
      }

      if (isMobile && el.tagName === 'BUTTON' && (rect.width < 44 || rect.height < 44)) {
        const misses = [[0, -21.5], [0, 21.5], [-21.5, 0], [21.5, 0]].filter(([x, y]) =>
          !el.contains(document.elementFromPoint(cx + x, cy + y)));
        if (misses.length) out.push(`TINY CONTROL ${label}: missed ${JSON.stringify(misses)}`);
      }
    }
    if (document.querySelector('dialog')) {
      for (const id of ['toast', 'appToast']) {
        const toastEl = document.getElementById(id);
        if (toastEl && !toastEl.closest('dialog') && toastEl.getAttribute('popover') !== 'manual') {
          out.push(`TOAST NOT TOP-LAYER #${id}: missing popover="manual" while <dialog> is present (R098)`);
        }
      }
    }
    window.scrollTo(0, 0);
    return out;
  }, vpName === 'mobile');

  for (const msg of issues) {
    if (!failures.includes(`[${vpName}] ${msg}`)) failures.push(`[${vpName}] ${msg}`);
  }
}

export async function checkVisibilityAndReachability(page, failures, vpName) {
  await page.evaluate(() => { window.__testedFileTriggers = new WeakSet(); });
  const original = await page.evaluate(() => [scrollX, scrollY]);
  const details = await page.$$('details');
  const initial = await Promise.all(details.map(d => d.evaluate(e => e.open)));
  const check = async () => {
    await checkState(page, failures, vpName);
    await checkFiles(page, failures, vpName);
  };
  const toggle = async (d, want) => {
    if (await d.evaluate(e => e.open) === want) return;
    const summary = await d.$(':scope > summary');
    if (!summary) throw Error('missing summary');
    await summary.click({ timeout: 2000 });
    if (await d.evaluate(e => e.open) !== want) throw Error('summary did not toggle open');
  };
  const visit = async d => {
    if (!(await d.evaluate(rendered)) || !(await d.isVisible())) return;
    const opened = await d.evaluate(e => e.open);
    try {
      if (opened) { await toggle(d, false); await check(); }
      await toggle(d, true);
      await check();
      for (const child of await d.$$('details')) {
        if (await child.evaluate((e, parent) => e.parentElement.closest('details') === parent, d)) await visit(child);
      }
    } finally {
      await toggle(d, opened);
    }
  };
  try {
    await check();
    for (const d of details) {
      if (await d.evaluate(e => !e.parentElement.closest('details'))) await visit(d);
    }
  } catch (e) {
    failures.push(`[${vpName}] REACHABILITY ${e.message.slice(0, 400)}`);
  } finally {
    for (const [i, d] of details.entries()) {
      try { await toggle(d, initial[i]); } catch { failures.push(`[${vpName}] DETAILS restore ${i}`); }
    }
    await page.evaluate(([left, top]) => window.scrollTo({ left, top, behavior: 'instant' }), original);
  }
}

async function clickControl(page, button, toastMs) {
  if (Number.isFinite(toastMs) && toastMs > 0 && toastMs <= 10000) {
    const handle = await button.elementHandle({ timeout: 2000 });
    try {
      await page.waitForFunction(el => {
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return !hit?.closest('#toast,#appToast');
      }, handle, { timeout: toastMs + 250 });
    } finally {
      await handle.dispose();
    }
  }
  await button.click({ timeout: 3000 });
}

async function checkOptions(page, btn, toastMs, mark) {
  const attribute = await btn.evaluate(el => el.hasAttribute('aria-checked') ? 'aria-checked' : 'aria-pressed');
  const parent = btn.locator('xpath=..');
  const options = parent.locator(`:scope > button[${attribute}]:visible:not(:disabled)`);
  if (await options.count() < 2) return false;
  const active = parent.locator(`:scope > button[${attribute}="true"]:visible`);
  const exclusive = await parent.evaluate(el => el.matches('[role=radiogroup],[data-smoke-exclusive]') ||
    !!el.querySelector(':scope > button[role=radio]'));
  if (!exclusive) return false;
  if (await active.count() !== 1) throw Error('expected one selected option');
  const original = await active.evaluate(el => Array.from(el.parentElement.children).indexOf(el));
  const previous = parent.locator(`:scope > :nth-child(${original + 1})`);
  const choose = async target => {
    mark((await target.getAttribute('id')) || attribute);
    await clickControl(page, target, toastMs);
    if (await active.count() !== 1 || await target.getAttribute(attribute) !== 'true') {
      throw Error(`selection mismatch ${attribute}`);
    }
  };
  try {
    if (await btn.getAttribute(attribute) === 'true') {
      const other = await options.evaluateAll((els, key) => els.findIndex(e => e.getAttribute(key) === 'false'), attribute);
      if (other < 0) throw Error('no selectable alternative');
      await choose(options.nth(other));
    }
    await choose(btn);
  } finally {
    if (await previous.getAttribute(attribute) !== 'true') await choose(previous);
  }
  return true;
}

export async function checkVisibleButtonsLiveness(page, failures, label = 'liveness', mark = () => {}, toastMs = 1800) {
  const dialog = page.locator('#helpDialog');
  if (await dialog.isVisible()) throw Error(`[${label}] unexpected open #helpDialog before liveness`);

  // Verify #help opens and its internal controls are wired and live without pre-waking when visible.
  let checked = 0;
  try {
    mark('help');
    await clickHelpWithoutMasking(page, `${label}:help`, 15000);
    await dialog.waitFor({ state: 'visible', timeout: 10000 });
    checked++;

    // Exercise dialog controls (soundBtn, share, non-closing cycle controls) while dialog is open.
    const dlgBtns = dialog.locator('button:visible:not([disabled]):not([data-smoke-skip])');
    const dlgCount = await dlgBtns.count();
    for (let i = 0; i < dlgCount; i++) {
      const b = dlgBtns.nth(i);
      if (!(await b.isVisible().catch(() => false))) continue;
      if (!(await b.evaluate(rendered))) continue;
      const meta = await b.evaluate(el => ({
        id: el.id || '',
        inBackdrop: Boolean(el.closest('#realBackdropSection')),
        hasHandler: Boolean(
          el.onclick || el.getAttribute('onclick') || el.closest('form[method="dialog"]') ||
          (window.__smokeWired && window.__smokeWired.has(el))
        )
      }));
      if (meta.inBackdrop || meta.id === 'close' || meta.id === 'update' || meta.id === 'fullscreenBtn') continue;
      if (!meta.hasHandler) {
        failures.push(`[${label}] DEAD DIALOG CONTROL: #${meta.id || '(no-id)'} has no wired handler`);
      }
      if (meta.id === 'soundBtn' || meta.id === 'share') {
        mark(meta.id);
        await b.click({ timeout: 3000 });
        if (meta.id === 'soundBtn') await b.click({ timeout: 3000 }); // restore sound state
        checked++;
      }
    }
    await page.locator('#close').click({ timeout: 10000 });
    await dialog.waitFor({ state: 'hidden', timeout: 10000 });
  } catch (err) {
    failures.push(`[${label}] UNCLICKABLE button #help: ${err.message.split('\n')[0]}`);
  }
  return checked;
}
