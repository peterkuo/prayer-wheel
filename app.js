'use strict';

(() => {
  const el = id => document.getElementById(id);
  const langStorageKey = 'prayer-wheel.language';
  const soundStorageKey = 'prayer-wheel.sound';

  const stage = el('stage');
  let __swGLCache = null;
  let __swPaceId = 0;
  function __isSwGL() {
    if (__swGLCache !== null) return __swGLCache;
    try {
      const c = document.createElement('canvas');
      const g = c.getContext('webgl2') || c.getContext('webgl');
      if (!g) { __swGLCache = true; return true; }
      const dbg = g.getExtension('WEBGL_debug_renderer_info');
      const r = String((dbg && g.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) || g.getParameter(g.RENDERER) || '');
      const lose = g.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
      __swGLCache = /swiftshader|subzero|llvmpipe|software|basic render|warp/i.test(r);
    } catch { __swGLCache = false; }
    return __swGLCache;
  }
  function __scheduleNextTick(fn) {
    if (__isSwGL()) {
      if (!__swPaceId) {
        __swPaceId = setTimeout(() => {
          __swPaceId = 0;
          if (!document.hidden && document.visibilityState !== 'hidden' && !rafId) rafId = requestAnimationFrame(fn);
        }, 28);
      }
      return 0;
    }
    return requestAnimationFrame(fn);
  }
  const chrome = el('chrome');
  const language = el('language');
  const dialog = el('helpDialog');
  const toast = el('toast');
  const spinBtn = el('spinBtn');
  const calmBtn = el('calmBtn');
  const soundBtn = el('soundBtn');
  const soundState = el('soundState');
  const soundWave1 = el('soundWave1');
  const soundWave2 = el('soundWave2');
  const soundSlash = el('soundSlash');
  const fullscreenBtn = el('fullscreenBtn');
  const fullscreenLabel = el('fullscreenLabel');
  const shareBtn = el('share');

  // --- Toast (Top Layer R098) ---
  let toastTimer = 0;
  function showToast(message, durationMs = 1800) {
    if (!toast) return;
    clearTimeout(toastTimer);
    toast.textContent = String(message ?? '');
    if (typeof toast.showPopover === 'function') {
      try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
      try { toast.showPopover(); } catch {}
    }
    toast.classList.add('show');
    toastTimer = setTimeout(() => {
      toast.classList.remove('show');
      if (typeof toast.hidePopover === 'function') {
        try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
      }
    }, durationMs);
  }

  // --- Preferences & Language (R233 / R042 / R100) ---
  let choice = matchLanguage(new URLSearchParams(location.search).get('lang'));
  if (!choice) {
    try { choice = matchLanguage(localStorage.getItem(langStorageKey)); } catch {}
  }

  let soundEnabled = true;
  try {
    const savedSound = localStorage.getItem(soundStorageKey);
    if (savedSound === '0') soundEnabled = false;
    else if (savedSound === '1') soundEnabled = true;
  } catch {}

  const verText = typeof RELEASE === 'string' ? RELEASE : 'v001';
  el('version').textContent = verText;
  const dialogVersion = el('dialogVersion');
  if (dialogVersion) dialogVersion.textContent = verText;

  language.add(new Option('', 'auto'));
  for (const [code, text] of Object.entries(messages)) {
    language.add(new Option(text.name, code));
  }

  function currentLang() {
    return choice || detectLanguage(navigator.languages, navigator.language);
  }

  function isFullscreenActive() {
    return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
  }

  function syncSoundUI() {
    const t = messages[currentLang()] || messages.en;
    soundBtn.setAttribute('aria-pressed', soundEnabled ? 'true' : 'false');
    soundState.dataset.text = soundEnabled ? 'soundOn' : 'soundOff';
    soundState.textContent = soundEnabled ? t.soundOn : t.soundOff;
    if (soundWave1) soundWave1.toggleAttribute('hidden', !soundEnabled);
    if (soundWave2) soundWave2.toggleAttribute('hidden', !soundEnabled);
    if (soundSlash) soundSlash.toggleAttribute('hidden', soundEnabled);
  }

  function syncFullscreenUI() {
    if (!fullscreenBtn) return;
    const supported = Boolean(document.fullscreenEnabled || document.webkitFullscreenEnabled);
    fullscreenBtn.hidden = !supported;
    if (!supported) return;
    const t = messages[currentLang()] || messages.en;
    const active = isFullscreenActive();
    fullscreenLabel.dataset.text = active ? 'fullscreenExit' : 'fullscreenEnter';
    fullscreenLabel.textContent = active ? t.fullscreenExit : t.fullscreenEnter;
  }

  function translate() {
    const code = currentLang();
    const t = messages[code] || messages.en;
    document.documentElement.lang = code;
    document.documentElement.dir = code === 'ar' ? 'rtl' : 'ltr';
    document.title = t.title;
    language.options[0].textContent = t.auto;
    language.value = choice || 'auto';
    for (const id of ['language', 'help', 'close']) {
      const node = el(id);
      if (node && t[id]) node.setAttribute('aria-label', t[id]);
    }
    if (stage && t.title) stage.setAttribute('aria-label', t.title);
    for (const node of document.querySelectorAll('[data-text]')) {
      const key = node.dataset.text;
      if (t[key]) node.textContent = t[key];
    }
    syncSoundUI();
    syncFullscreenUI();
    const moreApps = el('moreApps');
    if (moreApps) moreApps.setAttribute('aria-label', t.moreAppsAria);
    const fb = el('feedback');
    if (fb) {
      const params = new URLSearchParams({ app: 'prayer-wheel', v: verText, lang: code });
      fb.setAttribute('href', 'https://peterkuo.github.io/webApps/feedback/?' + params.toString());
    }
  }

  language.onchange = () => {
    choice = matchLanguage(language.value);
    try {
      if (choice) localStorage.setItem(langStorageKey, choice);
      else localStorage.removeItem(langStorageKey);
    } catch {}
    if (location.protocol !== 'file:') {
      const url = new URL(location.href);
      url.searchParams.delete('lang');
      history.replaceState(null, '', url);
    }
    translate();
  };
  window.addEventListener('languagechange', () => { if (!choice) translate(); });

  // --- Immersive Auto-Fade Chrome (Creator Approved Exception + R243/R244 Accessible) ---
  let chromeTimer = 0;
  function canAutoHideChrome() {
    if (dialog && dialog.open) return false;
    if (chrome && chrome.contains(document.activeElement)) return false;
    return true;
  }
  function hideChrome() {
    clearTimeout(chromeTimer);
    if (!canAutoHideChrome()) return;
    chrome.classList.add('is-immersive');
  }
  function scheduleChromeHide(delayMs = 3000) {
    clearTimeout(chromeTimer);
    chromeTimer = setTimeout(() => {
      if (canAutoHideChrome()) chrome.classList.add('is-immersive');
    }, delayMs);
  }
  let stageWakeSuppressUntil = 0;
  function wakeChrome(delayMs = 3200) {
    if (chrome.classList.contains('is-immersive')) stageWakeSuppressUntil = performance.now() + 140;
    chrome.classList.remove('is-immersive');
    scheduleChromeHide(delayMs);
  }

  chrome.addEventListener('focusin', () => {
    chrome.classList.remove('is-immersive');
    clearTimeout(chromeTimer);
  });
  chrome.addEventListener('focusout', () => {
    scheduleChromeHide(3000);
  });

  const helpBtn = el('help');
  let helpOpenedByKeyboard = false;

  helpBtn.addEventListener('pointerdown', () => {
    helpOpenedByKeyboard = false;
    helpBtn.dataset.pointerOpen = '1';
    clearTimeout(chromeTimer);
    chrome.classList.remove('is-immersive');
  });
  helpBtn.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') {
      helpOpenedByKeyboard = true;
    }
  });

  helpBtn.onclick = e => {
    if (e && e.detail > 0 && helpBtn.dataset.pointerOpen !== '1' && performance.now() < stageWakeSuppressUntil) {
      return;
    }
    delete helpBtn.dataset.pointerOpen;
    clearTimeout(chromeTimer);
    chrome.classList.remove('is-immersive');
    dialog.showModal();
  };

  dialog.addEventListener('close', () => {
    if (!helpOpenedByKeyboard && document.activeElement === helpBtn) {
      helpBtn.blur();
    }
    scheduleChromeHide(2600);
    requestFrame();
  });

  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    const inside = event.clientX >= r.left && event.clientX <= r.right &&
      event.clientY >= r.top && event.clientY <= r.bottom;
    if (!inside) dialog.close();
  });

  // --- Real Photo Optical Backdrop & Framing Lock (v002) ---
  const backdrop = typeof createRealBackdrop === 'function' ? createRealBackdrop({
    slug: 'prayer-wheel',
    mode: 'webgl',
    dialog,
    stageEl: stage,
    showToast,
    onChange: () => requestFrame(),
    onEnterFraming: () => hideChrome(),
    onExitFraming: () => scheduleChromeHide(2600)
  }) : null;

  // --- Procedural Web Audio: Warm Brass-Spindle Hum & Per-Revolution Micro-Bell Chime (R192 / R194) ---
  let audioCtx = null;
  let audioUnlocked = false;
  let audioSuspendTimer = 0;
  let spindleNodes = null;
  let lastChimeAtMs = -1000;

  function buildSpindleLoop(ctx) {
    const dur = 2.0;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    // Smooth brown-pink micro-grain loop with seamless crossfade
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.992 * b0 + white * 0.045;
      b1 = 0.965 * b1 + white * 0.075;
      b2 = 0.890 * b2 + white * 0.095;
      ch[i] = (b0 + b1 * 0.65 + b2 * 0.35);
    }
    // Crossfade head/tail over 4096 samples for click-free loop
    const fadeN = Math.min(4096, Math.floor(len * 0.1));
    for (let i = 0; i < fadeN; i++) {
      const t = i / fadeN;
      ch[i] = ch[i] * t + ch[len - fadeN + i] * (1 - t);
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const woodFilter = ctx.createBiquadFilter();
    woodFilter.type = 'bandpass';
    woodFilter.frequency.value = 210;
    woodFilter.Q.value = 3.1;

    const brassFilter = ctx.createBiquadFilter();
    brassFilter.type = 'bandpass';
    brassFilter.frequency.value = 690;
    brassFilter.Q.value = 1.9;

    const woodGain = ctx.createGain();
    woodGain.gain.value = 0.72;
    const brassGain = ctx.createGain();
    brassGain.gain.value = 0.28;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0.0;

    src.connect(woodFilter);
    woodFilter.connect(woodGain);
    woodGain.connect(masterGain);

    src.connect(brassFilter);
    brassFilter.connect(brassGain);
    brassGain.connect(masterGain);

    masterGain.connect(ctx.destination);
    src.start();

    return { src, woodFilter, brassFilter, masterGain };
  }

  function ensureAudioUnlocked() {
    audioUnlocked = true;
    if (!soundEnabled) return null;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) {
      try { audioCtx = new Ctx(); } catch { return null; }
    }
    if (!spindleNodes && audioCtx) {
      try { spindleNodes = buildSpindleLoop(audioCtx); } catch { spindleNodes = null; }
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    scheduleAudioIdleSuspend();
    return audioCtx;
  }

  function updateSpindleAudio(absOmega, angle) {
    if (!spindleNodes || !audioCtx || audioCtx.state !== 'running') return;
    const now = audioCtx.currentTime;
    if (!soundEnabled || !audioUnlocked || absOmega < 0.08) {
      spindleNodes.masterGain.gain.setTargetAtTime(0.0, now, 0.05);
      return;
    }
    const speedNorm = Math.min(1, absOmega / 14.0);
    // Gentle rotational pulse modulates spindle bearing whisper once per turn
    const pulse = 0.84 + 0.16 * Math.sin(angle);
    const targetGain = (0.0035 + Math.pow(speedNorm, 0.88) * 0.028) * pulse;
    spindleNodes.woodFilter.frequency.setTargetAtTime(175 + speedNorm * 145, now, 0.06);
    spindleNodes.brassFilter.frequency.setTargetAtTime(560 + speedNorm * 520, now, 0.06);
    spindleNodes.masterGain.gain.setTargetAtTime(targetGain, now, 0.045);
  }

  function triggerBronzeMicroChime(absOmega) {
    if (!soundEnabled || !audioUnlocked) return;
    // Only chime in serene natural turning speed range and with gentle spacing so fast flicks never machine-gun
    if (absOmega < 0.45 || absOmega > 16.5) return;
    const nowMs = performance.now();
    if (nowMs - lastChimeAtMs < 290) return;
    const ctx = ensureAudioUnlocked();
    if (!ctx || ctx.state !== 'running') return;
    lastChimeAtMs = nowMs;

    const t0 = ctx.currentTime;
    const velNorm = Math.min(1, Math.max(0.18, (absOmega - 0.35) / 11.5));
    const amp = 0.016 + velNorm * 0.030;

    // Subtle antique Himalayan bronze micro-bell partials with 3.4 Hz beating shimmer
    const partials = [
      [1318.5, 1.00, 1.45],
      [1321.9, 0.54, 1.32],
      [2486.0, 0.30, 0.82],
      [3952.0, 0.13 * velNorm, 0.42]
    ];
    for (let i = 0; i < partials.length; i++) {
      const [freq, weight, decay] = partials[i];
      const peak = amp * weight;
      if (peak < 0.0003) continue;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(peak, t0 + 0.0035);
      g.gain.exponentialRampToValueAtTime(0.00008, t0 + decay);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + decay + 0.02);
    }
  }

  function scheduleAudioIdleSuspend() {
    clearTimeout(audioSuspendTimer);
    audioSuspendTimer = setTimeout(() => {
      if (!audioCtx || audioCtx.state !== 'running') return;
      if (activePointers.size === 0 && !isMotionActive()) {
        if (spindleNodes) {
          spindleNodes.masterGain.gain.setValueAtTime(0.0, audioCtx.currentTime);
        }
        audioCtx.suspend().catch(() => {});
      } else {
        scheduleAudioIdleSuspend();
      }
    }, 2000);
  }

  soundBtn.onclick = () => {
    soundEnabled = !soundEnabled;
    try { localStorage.setItem(soundStorageKey, soundEnabled ? '1' : '0'); } catch {}
    syncSoundUI();
    const t = messages[currentLang()] || messages.en;
    if (soundEnabled) {
      const ctx = ensureAudioUnlocked();
      if (ctx) {
        if (ctx.state === 'running') triggerBronzeMicroChime(4.2);
        else ctx.resume().then(() => triggerBronzeMicroChime(4.2)).catch(() => {});
      }
      showToast(t.soundToastOn);
    } else {
      if (audioCtx && audioCtx.state === 'running') {
        if (spindleNodes) spindleNodes.masterGain.gain.setValueAtTime(0.0, audioCtx.currentTime);
        audioCtx.suspend().catch(() => {});
      }
      showToast(t.soundToastOff);
    }
  };

  if (fullscreenBtn) {
    syncFullscreenUI();
    fullscreenBtn.onclick = async () => {
      try {
        if (isFullscreenActive()) {
          if (document.exitFullscreen) await document.exitFullscreen();
          else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
        } else {
          const root = document.documentElement;
          if (root.requestFullscreen) await root.requestFullscreen();
          else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen();
        }
      } catch {}
      syncFullscreenUI();
    };
    document.addEventListener('fullscreenchange', syncFullscreenUI);
    document.addEventListener('webkitfullscreenchange', syncFullscreenUI);
  }

  if (shareBtn) {
    shareBtn.onclick = async () => {
      const t = messages[currentLang()] || messages.en;
      const url = /^https?:$/.test(location.protocol) ? location.origin + location.pathname : '';
      const title = t.title || document.title;
      const text = t.shareText || title;
      const summary = url ? `${text} ${url}` : text;
      if (typeof navigator.share === 'function') {
        try {
          await navigator.share(url ? { title, text, url } : { title, text });
          return;
        } catch (err) {
          if (err && err.name === 'AbortError') return;
        }
      }
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        try {
          await navigator.clipboard.writeText(summary);
          showToast(t.shareCopied);
          return;
        } catch {}
      }
      try {
        const area = document.createElement('textarea');
        area.value = summary;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.append(area);
        area.select();
        const ok = document.execCommand('copy');
        area.remove();
        showToast(ok ? t.shareCopied : t.shareFailed);
      } catch {
        showToast(t.shareFailed);
      }
    };
  }

  // --- Prayer Wheel 3D Geometry & Coupled Flywheel + 2-DOF Centrifugal Governor Physics ---
  const R_DRUM = 0.422;
  const R_LUG = 0.476;
  const Y_LUG = 0.14;
  const L_CORD = 0.255;
  const R_BEAD = 0.052;
  const LUG_LOCAL_OFFSET = -Math.PI / 8; // Positioned cleanly between two equatorial medallions
  const MAX_OMEGA = 18.0;
  const G_EFF = 30.0;
  const FLYWHEEL_VISC = 0.128;
  const FLYWHEEL_AERO = 0.0042;
  const FLYWHEEL_DRY = 0.086;

  const reducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Initial angle places the brass lug & copper governor weight prominently on the front-right silhouette
  let wheelAngle = -0.73;
  let wheelOmega = reducedMotion ? 0.0 : 3.2;
  let beadElev = reducedMotion ? 0.0 : 0.16; // psi: 0 = straight down (-Y), >0 = swung radially outward
  let beadElevVel = 0.0;
  let beadLag = reducedMotion ? 0.0 : -0.06; // phi: tangential lag/swing angle
  let beadLagVel = 0.0;

  // Pointer drag tracking
  const activePointers = new Map();
  let drumHeldBy = -1;
  let pointerTargetOmega = 0;

  function governorPositions() {
    const lugAz = wheelAngle + LUG_LOCAL_OFFSET;
    const erX = -Math.sin(lugAz);
    const erZ = Math.cos(lugAz);
    const etX = -Math.cos(lugAz);
    const etZ = -Math.sin(lugAz);

    const lugX = R_LUG * erX;
    const lugY = Y_LUG;
    const lugZ = R_LUG * erZ;

    const sp = Math.sin(beadElev);
    const cp = Math.cos(beadElev);
    const sf = Math.sin(beadLag);
    const cf = Math.cos(beadLag);

    const uX = sp * cf * erX + sf * etX;
    const uY = -cp * cf;
    const uZ = sp * cf * erZ + sf * etZ;

    const beadX = lugX + L_CORD * uX;
    const beadY = lugY + L_CORD * uY;
    const beadZ = lugZ + L_CORD * uZ;

    // Natural subtle leather-cord catenary sag at low centrifugal tension, pulling taut at high omega
    const tension01 = Math.min(1, (wheelOmega * wheelOmega) / 64.0 + sp * 0.65);
    const sag = (1 - tension01) * 0.016 * sp;
    const midX = (lugX + beadX) * 0.5;
    const midY = (lugY + beadY) * 0.5 - sag;
    const midZ = (lugZ + beadZ) * 0.5;

    return {
      lug: [lugX, lugY, lugZ],
      mid: [midX, midY, midZ],
      bead: [beadX, beadY, beadZ],
      dir: [uX, uY, uZ]
    };
  }

  function stepPhysics(dt) {
    if (!Number.isFinite(dt)) return;
    const clampedDt = Math.min(0.05, Math.max(0, dt));
    if (clampedDt <= 0) return;

    const substeps = Math.max(8, Math.ceil(clampedDt / 0.0018));
    const h = clampedDt / substeps;
    const prevTurnIndex = Math.floor((wheelAngle + LUG_LOCAL_OFFSET) / (Math.PI * 2));

    for (let s = 0; s < substeps; s++) {
      let alphaW = 0;
      if (drumHeldBy !== -1) {
        // Direct finger contact on brass drum: track finger tangential velocity or brake smoothly when held still
        const diff = pointerTargetOmega - wheelOmega;
        alphaW = diff * 36.0;
        wheelOmega += alphaW * h;
        // Decay target velocity quickly between pointermove events so holding finger still brakes the drum
        pointerTargetOmega *= Math.exp(-h * 26.0);
      } else {
        // Heavy brass flywheel coasting on precision lubricated copper-wood spindle (true Coulomb stiction stop)
        const w = wheelOmega;
        if (w !== 0) {
          const drySign = w > 0 ? 1 : -1;
          alphaW = -FLYWHEEL_VISC * w - FLYWHEEL_AERO * w * Math.abs(w) - FLYWHEEL_DRY * drySign;
          const nextW = w + alphaW * h;
          wheelOmega = (w > 0 && nextW <= 0) || (w < 0 && nextW >= 0) ? 0 : nextW;
        }
      }

      wheelOmega = Math.max(-MAX_OMEGA, Math.min(MAX_OMEGA, wheelOmega));
      wheelAngle += wheelOmega * h;

      // 2-DOF Centrifugal Governor Weight (radial elevation psi + tangential inertia lag/pendulum phi)
      const sp = Math.sin(beadElev);
      const cp = Math.cos(beadElev);
      const sf = Math.sin(beadLag);
      const cf = Math.cos(beadLag);

      const effAzRate = wheelOmega + 0.35 * beadLagVel;
      const rOrbit = R_LUG + L_CORD * sp * cf;

      // Radial outward centrifugal torque vs gravity restoring torque
      const accElev = ((effAzRate * effAzRate * rOrbit * cp - G_EFF * sp) * cf) / L_CORD - 4.6 * beadElevVel;
      beadElevVel += accElev * h;
      beadElev += beadElevVel * h;

      // Inner drum cushion stop at psi = 0 (vertical hang beside drum) and upper limit < 84 deg
      if (beadElev < 0) {
        beadElev = 0;
        beadElevVel = beadElevVel < -0.18 ? -beadElevVel * 0.16 : 0;
      } else if (beadElev > 1.46) {
        beadElev = 1.46;
        if (beadElevVel > 0) beadElevVel = 0;
      }

      // Tangential Euler inertia lag (-alphaW) + gravity/centrifugal pendulum restoring force
      const w2 = wheelOmega * wheelOmega;
      const restorePhi = (G_EFF / L_CORD) * cp + w2 * (R_LUG / L_CORD) * sp + 7.5 * w2 * sp * sp;
      const accLag = -((R_LUG + L_CORD * sp) / L_CORD) * 0.55 * alphaW - restorePhi * sf - 2.65 * beadLagVel;
      beadLagVel += accLag * h;
      beadLag += beadLagVel * h;
      if (beadLag > 0.92) {
        beadLag = 0.92;
        if (beadLagVel > 0) beadLagVel *= -0.25;
      } else if (beadLag < -0.92) {
        beadLag = -0.92;
        if (beadLagVel < 0) beadLagVel *= -0.25;
      }
    }

    // Per-turn gentle bronze micro-bell chime when governor passes the front reference phase
    const newTurnIndex = Math.floor((wheelAngle + LUG_LOCAL_OFFSET) / (Math.PI * 2));
    if (newTurnIndex !== prevTurnIndex && drumHeldBy === -1) {
      triggerBronzeMicroChime(Math.abs(wheelOmega));
    }

    // Snap sub-pixel micro-residual to pure rest so rAF sleeps at 0% CPU/GPU
    if (drumHeldBy === -1 &&
        Math.abs(wheelOmega) < 0.0012 &&
        beadElev < 0.0008 &&
        Math.abs(beadElevVel) < 0.0012 &&
        Math.abs(beadLag) < 0.0008 &&
        Math.abs(beadLagVel) < 0.0012) {
      wheelOmega = 0;
      beadElev = 0;
      beadElevVel = 0;
      beadLag = 0;
      beadLagVel = 0;
    }

    updateSpindleAudio(Math.abs(wheelOmega), wheelAngle);
  }

  function isMotionActive() {
    if (activePointers.size > 0 || drumHeldBy !== -1) return true;
    if (Math.abs(wheelOmega) > 0.0008) return true;
    if (beadElev > 0.0006 || Math.abs(beadElevVel) > 0.0008) return true;
    if (Math.abs(beadLag) > 0.0006 || Math.abs(beadLagVel) > 0.0008) return true;
    return false;
  }

  function impulseClockwise(targetBoost = 5.6, minFloor = 8.4, withToast = false) {
    ensureAudioUnlocked();
    activePointers.clear();
    drumHeldBy = -1;
    stage.classList.remove('is-dragging');
    const base = wheelOmega > 0 ? wheelOmega + targetBoost : Math.max(minFloor, wheelOmega + targetBoost * 1.35);
    wheelOmega = Math.min(MAX_OMEGA, Math.max(minFloor, base));
    // Natural initial tangential lag kick from rapid acceleration
    beadLagVel = Math.max(-4.8, beadLagVel - 2.1);
    requestFrame();
    if (withToast) {
      const t = messages[currentLang()] || messages.en;
      showToast(t.spinToast);
    }
  }

  function calmWheel(withToast = false) {
    activePointers.clear();
    drumHeldBy = -1;
    pointerTargetOmega = 0;
    wheelOmega = 0;
    beadElev = 0;
    beadElevVel = 0;
    beadLag = 0;
    beadLagVel = 0;
    stage.classList.remove('is-dragging');
    updateSpindleAudio(0, wheelAngle);
    drawScene();
    scheduleAudioIdleSuspend();
    if (withToast) {
      const t = messages[currentLang()] || messages.en;
      showToast(t.calmDone);
    }
  }

  spinBtn.onclick = () => {
    if (dialog && dialog.open) dialog.close();
    hideChrome();
    impulseClockwise(5.8, 9.4, true);
  };

  calmBtn.onclick = () => {
    if (dialog && dialog.open) dialog.close();
    hideChrome();
    calmWheel(true);
  };

  globalThis.webAppCanReload = () => activePointers.size === 0 && !(backdrop && backdrop.isFraming());

  // --- Camera Setup (Studio 88mm Medium-Telephoto Elevated Product Perspective) ---
  let viewWidth = window.innerWidth || 1280;
  let viewHeight = window.innerHeight || 800;
  let pixelRatio = 1;

  const camState = {
    pos: [0, 1.8, 10],
    right: [1, 0, 0],
    up: [0, 1, 0],
    fwd: [0, 0, -1],
    tanHalfFov: 0.235,
    aspect: 1.6
  };

  function normalize3(v) {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  }
  function cross3(a, b) {
    return [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0]
    ];
  }

  function updateCamera() {
    const aspect = Math.max(0.25, viewWidth / Math.max(1, viewHeight));
    camState.aspect = aspect;

    // 7.5 deg yaw, 15.6 deg elevated pitch reveals the clockwise-spinning 12-petal lotus dome & stepped plinth
    const yaw = 7.5 * (Math.PI / 180);
    const pitch = 15.6 * (Math.PI / 180);
    const target = [0.0, aspect > 1.75 ? 0.17 : 0.15, 0.0];

    const tanHalfFov = 0.235;
    camState.tanHalfFov = tanHalfFov;

    const minWorldW = aspect < 0.72 ? 2.54 : aspect < 1.0 ? 2.66 : 2.86;
    const minWorldH = aspect > 1.75 ? 3.16 : 3.04;
    const distForH = (minWorldH * 0.5) / tanHalfFov;
    const distForW = (minWorldW * 0.5) / (tanHalfFov * aspect);
    const dist = Math.max(distForH, distForW);

    const dirX = Math.sin(yaw) * Math.cos(pitch);
    const dirY = Math.sin(pitch);
    const dirZ = Math.cos(yaw) * Math.cos(pitch);

    const pos = [
      target[0] + dirX * dist,
      target[1] + dirY * dist,
      target[2] + dirZ * dist
    ];
    const fwd = normalize3([target[0] - pos[0], target[1] - pos[1], target[2] - pos[2]]);
    const right = normalize3(cross3(fwd, [0, 1, 0]));
    const up = normalize3(cross3(right, fwd));

    camState.pos = pos;
    camState.right = right;
    camState.up = up;
    camState.fwd = fwd;
  }

  function worldToScreen(wx, wy, wz) {
    const dx = wx - camState.pos[0];
    const dy = wy - camState.pos[1];
    const dz = wz - camState.pos[2];
    const zCam = dx * camState.fwd[0] + dy * camState.fwd[1] + dz * camState.fwd[2];
    if (zCam <= 0.05) return [0, 0, 1];
    const xCam = dx * camState.right[0] + dy * camState.right[1] + dz * camState.right[2];
    const yCam = dx * camState.up[0] + dy * camState.up[1] + dz * camState.up[2];
    const ndcX = xCam / (zCam * camState.tanHalfFov * camState.aspect);
    const ndcY = yCam / (zCam * camState.tanHalfFov);
    const sx = (ndcX * 0.5 + 0.5) * viewWidth;
    const sy = (0.5 - ndcY * 0.5) * viewHeight;
    const pxPerUnit = (viewHeight * 0.5) / (zCam * camState.tanHalfFov);
    return [sx, sy, pxPerUnit];
  }

  function hitTestsDrum(clientX, clientY, pointerType) {
    const rect = stage.getBoundingClientRect();
    const [ox, oy] = backdrop ? backdrop.toObjectClient(clientX, clientY, rect) : [clientX, clientY];
    const px = ox - rect.left;
    const py = oy - rect.top;
    const poseScale = (backdrop && backdrop.isActive()) ? Math.max(0.25, backdrop.getPose().objScale || 1) : 1;
    const [cx, topY, scaleTop] = worldToScreen(0, 0.88, 0.15);
    const [, botY, scaleBot] = worldToScreen(0, -0.50, 0.15);
    const [bayLeftX] = worldToScreen(-0.92, 0.18, 0.0);
    const [bayRightX] = worldToScreen(0.92, 0.18, 0.0);
    const scale = (scaleTop + scaleBot) * 0.5;
    const pad = (pointerType === 'touch' ? 28 : 16) / poseScale;
    const halfW = Math.max(48 / poseScale, R_DRUM * scale * 1.24 + pad);
    const minY = Math.min(topY, botY) - pad * 0.7;
    const maxY = Math.max(topY, botY) + pad * 0.7;
    const inBayY = py >= minY - 24 / poseScale && py <= maxY + 24 / poseScale;
    const bayMinX = Math.min(bayLeftX, bayRightX) - pad;
    const bayMaxX = Math.max(bayLeftX, bayRightX) + pad;
    return {
      hit: Math.abs(px - cx) <= halfW && py >= minY && py <= maxY,
      inFrameBay: inBayY && px >= bayMinX && px <= bayMaxX,
      px,
      cx,
      drumRadiusPx: Math.max(36, R_DRUM * scale * poseScale)
    };
  }

  // --- Tactile Pointer, Wheel & Keyboard Interaction ---
  stage.addEventListener('pointerdown', event => {
    if (event.button !== undefined && event.button !== 0) return;
    ensureAudioUnlocked();

    const check = hitTestsDrum(event.clientX, event.clientY, event.pointerType);
    const now = performance.now();
    if (check.hit && drumHeldBy === -1) {
      event.preventDefault();
      try { stage.setPointerCapture(event.pointerId); } catch {}
      drumHeldBy = event.pointerId;
      pointerTargetOmega = 0;
      activePointers.set(event.pointerId, {
        isDrum: true,
        drumRadiusPx: check.drumRadiusPx,
        lastX: event.clientX,
        lastT: now,
        velOmega: 0,
        moved: false,
        startX: event.clientX,
        startY: event.clientY,
        downAt: now
      });
      stage.classList.add('is-dragging');
      hideChrome();
      requestFrame();
    } else {
      activePointers.set(event.pointerId, {
        isDrum: false,
        moved: false,
        startX: event.clientX,
        startY: event.clientY,
        downAt: now
      });
    }
  });

  stage.addEventListener('pointermove', event => {
    if (event.pointerType === 'mouse' && activePointers.size === 0 && event.clientY < 68) {
      wakeChrome(3200);
    }

    const drag = activePointers.get(event.pointerId);
    if (!drag) return;

    const dxTotal = event.clientX - drag.startX;
    const dyTotal = event.clientY - drag.startY;
    const dist = Math.hypot(dxTotal, dyTotal);
    if (dist > 7) drag.moved = true;

    // PW-02: If user began inside the rosewood frame's open bay and swipes horizontally toward/across the drum, seamlessly engage the wheel!
    if (!drag.isDrum && drumHeldBy === -1 && Math.abs(dxTotal) > 14 && Math.abs(dxTotal) > Math.abs(dyTotal) * 1.25) {
      const checkNow = hitTestsDrum(event.clientX, event.clientY, event.pointerType);
      const checkStart = hitTestsDrum(drag.startX, drag.startY, event.pointerType);
      const crossesCenter = (checkStart.px - checkNow.cx) * (checkNow.px - checkNow.cx) <= 0;
      if (checkNow.hit || checkNow.inFrameBay || checkStart.inFrameBay || (crossesCenter && checkNow.inFrameBay)) {
        try { stage.setPointerCapture(event.pointerId); } catch {}
        drumHeldBy = event.pointerId;
        drag.isDrum = true;
        drag.drumRadiusPx = checkNow.drumRadiusPx;
        drag.lastX = drag.startX;
        drag.lastT = Math.max(drag.downAt, performance.now() - 32);
        drag.velOmega = 0;
        stage.classList.add('is-dragging');
        hideChrome();
      }
    }

    if (!drag.isDrum || drumHeldBy !== event.pointerId) return;

    const now = performance.now();
    const dt = Math.max(0.004, (now - drag.lastT) * 0.001);
    const dx = event.clientX - drag.lastX;
    drag.lastX = event.clientX;
    drag.lastT = now;

    // 1:1 surface tracking: front face (+Z) moves -X for +omega (clockwise from above), +X for -omega
    const instOmega = Math.max(-MAX_OMEGA, Math.min(MAX_OMEGA, (-dx / drag.drumRadiusPx) / dt));
    drag.velOmega = drag.velOmega * 0.42 + instOmega * 0.58;
    pointerTargetOmega = drag.velOmega;
    requestFrame();
  });

  function finishPointer(event, cancelled = false) {
    const drag = activePointers.get(event.pointerId);
    if (!drag) return;
    activePointers.delete(event.pointerId);

    if (drag.isDrum) {
      if (drumHeldBy === event.pointerId) {
        const staleMs = performance.now() - drag.lastT;
        if (!cancelled && staleMs < 95 && Math.abs(drag.velOmega) > 0.35) {
          // Flick momentum boost: feels weighty yet responsive to repeated flicks
          wheelOmega = Math.max(-MAX_OMEGA, Math.min(MAX_OMEGA, drag.velOmega * 1.12));
        } else if (staleMs >= 110) {
          wheelOmega *= 0.25;
        }
        drumHeldBy = -1;
        pointerTargetOmega = 0;
      }
      if (activePointers.size === 0) stage.classList.remove('is-dragging');
      scheduleAudioIdleSuspend();
      requestFrame();
    } else if (!cancelled && !drag.moved && performance.now() - drag.downAt < 360) {
      if (chrome.classList.contains('is-immersive')) {
        wakeChrome(3500);
      } else {
        hideChrome();
      }
    }
  }

  stage.addEventListener('pointerup', event => finishPointer(event, false));
  stage.addEventListener('pointercancel', event => finishPointer(event, true));

  // Mouse wheel & two-finger trackpad horizontal/vertical swipe gently spins the prayer wheel
  stage.addEventListener('wheel', event => {
    if (dialog && dialog.open) return;
    event.preventDefault();
    ensureAudioUnlocked();
    const primaryDelta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    const impulse = Math.max(-4.5, Math.min(4.5, primaryDelta * 0.022));
    if (Math.abs(impulse) > 0.01) {
      // Positive scroll / right-to-left trackpad swipe encourages clockwise spin
      wheelOmega = Math.max(-MAX_OMEGA, Math.min(MAX_OMEGA, wheelOmega + (impulse > 0 ? impulse : impulse)));
      hideChrome();
      requestFrame();
    }
  }, { passive: false });

  // Capture-phase keyboard handler wakes chrome before Tab focus traversal & provides keyboard wheel controls
  window.addEventListener('keydown', event => {
    if (event.key === 'Tab') {
      chrome.classList.remove('is-immersive');
      scheduleChromeHide(4500);
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (dialog && dialog.open) return;

    const activeTag = document.activeElement ? document.activeElement.tagName : '';
    const inControl = activeTag === 'BUTTON' || activeTag === 'SELECT' || activeTag === 'INPUT' || activeTag === 'A';

    if (event.key === '?' || (event.key === '/' && event.shiftKey)) {
      event.preventDefault();
      helpOpenedByKeyboard = true;
      wakeChrome();
      dialog.showModal();
      return;
    }
    if (event.key === 'Escape') {
      wakeChrome(3800);
      return;
    }
    if (event.key === 'm' || event.key === 'M') {
      event.preventDefault();
      soundBtn.click();
      return;
    }
    if (event.key === 'r' || event.key === 'R' || event.key === '0') {
      event.preventDefault();
      calmWheel(true);
      return;
    }
    if ((event.key === ' ' || event.key === 'Enter') && !inControl) {
      event.preventDefault();
      hideChrome();
      impulseClockwise(5.4, 8.8, false);
      return;
    }
    if (['1', '2', '3'].includes(event.key)) {
      event.preventDefault();
      hideChrome();
      const level = Number(event.key);
      const speeds = [0, 4.8, 9.6, 15.2];
      ensureAudioUnlocked();
      activePointers.clear();
      drumHeldBy = -1;
      wheelOmega = Math.max(wheelOmega + level * 2.6, speeds[level]);
      wheelOmega = Math.min(MAX_OMEGA, wheelOmega);
      beadLagVel = Math.max(-4.5, beadLagVel - 1.8);
      requestFrame();
    }
  }, { capture: true });

  // --- WebGL 2 Studio Repoussé Bronze & Rosewood Raytracer (with Canvas 2D Fallback) ---
  const VERT_SRC = `#version 300 es
  const vec2 POS[3] = vec2[3](
    vec2(-1.0, -1.0),
    vec2( 3.0, -1.0),
    vec2(-1.0,  3.0)
  );
  void main() {
    gl_Position = vec4(POS[gl_VertexID], 0.0, 1.0);
  }`;

  const FRAG_SRC = `#version 300 es
  precision highp float;

  uniform vec2 uRes;
  uniform vec3 uCamPos;
  uniform vec3 uCamRight;
  uniform vec3 uCamUp;
  uniform vec3 uCamFwd;
  uniform float uTanHalfFov;
  uniform float uWheelAngle;
  uniform vec3 uLugPos;
  uniform vec3 uMidCordPos;
  uniform vec3 uBeadPos;
  uniform vec3 uCordDir;
  uniform int uHasBg;
  uniform sampler2D uBgSharp;
  uniform sampler2D uBgBlur;
  uniform float uBgBlurAmt;
  uniform vec4 uBgUv;
  uniform vec4 uObjTrans;
  uniform vec3 uEnvAvg;
  uniform vec3 uEnvTop;
  uniform vec3 uEnvBot;

  out vec4 fragColor;

  const float PI = 3.14159265359;
  const float TAU = 6.28318530718;
  const float Y_DESK = -1.06;
  const float R_BEAD = 0.052;

  const int MAT_SKY = 0;
  const int MAT_DESK = 1;
  const int MAT_WOOD = 2;
  const int MAT_FOOT = 3;
  const int MAT_BRASS_STATIC = 4;
  const int MAT_DRUM = 5;
  const int MAT_COPPER_BEAD = 6;
  const int MAT_CORD = 7;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float hash13(vec3 p3) {
    p3 = fract(p3 * 0.1031);
    p3 += dot(p3, p3.zyx + 31.32);
    return fract((p3.x + p3.y) * p3.z);
  }

  float vnoise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash12(i);
    float b = hash12(i + vec2(1.0, 0.0));
    float c = hash12(i + vec2(0.0, 1.0));
    float d = hash12(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float vnoise3(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash13(i + vec3(0,0,0)), hash13(i + vec3(1,0,0)), f.x),
          mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x),
          mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x), f.y),
      f.z
    );
  }

  vec2 rayAABB(vec3 ro, vec3 rd, vec3 bmin, vec3 bmax) {
    vec3 invD = 1.0 / rd;
    vec3 t0s = (bmin - ro) * invD;
    vec3 t1s = (bmax - ro) * invD;
    vec3 tsmaller = min(t0s, t1s);
    vec3 tbigger = max(t0s, t1s);
    float tmin = max(max(tsmaller.x, tsmaller.y), max(tsmaller.z, 0.0));
    float tmax = min(min(tbigger.x, tbigger.y), tbigger.z);
    return vec2(tmin, tmax);
  }

  vec2 rayFiniteCylinder(vec3 ro, vec3 rd, float rad, float yMin, float yMax) {
    float a = dot(rd.xz, rd.xz);
    float b = dot(ro.xz, rd.xz);
    float c = dot(ro.xz, ro.xz) - rad * rad;
    float tMin = 0.0;
    float tMax = 1e9;
    if (a > 1e-7) {
      float disc = b * b - a * c;
      if (disc < 0.0) return vec2(1e9, -1e9);
      float sq = sqrt(disc);
      tMin = max(tMin, (-b - sq) / a);
      tMax = min(tMax, (-b + sq) / a);
    } else if (c > 0.0) {
      return vec2(1e9, -1e9);
    }
    if (abs(rd.y) > 1e-7) {
      float ty0 = (yMin - ro.y) / rd.y;
      float ty1 = (yMax - ro.y) / rd.y;
      tMin = max(tMin, min(ty0, ty1));
      tMax = min(tMax, max(ty0, ty1));
    } else if (ro.y < yMin || ro.y > yMax) {
      return vec2(1e9, -1e9);
    }
    return vec2(tMin, tMax);
  }

  float raySphere(vec3 ro, vec3 rd, vec3 ce, float ra) {
    vec3 oc = ro - ce;
    float b = dot(oc, rd);
    float c = dot(oc, oc) - ra * ra;
    float h = b * b - c;
    if (h < 0.0) return -1.0;
    h = sqrt(h);
    float t = -b - h;
    return t > 0.0005 ? t : -1.0;
  }

  float rayCapsule(vec3 ro, vec3 rd, vec3 pa, vec3 pb, float r, out vec3 outNorm, out float outAxial) {
    vec3 ba = pb - pa;
    vec3 oa = ro - pa;
    float baba = dot(ba, ba);
    float bard = dot(ba, rd);
    float baoa = dot(ba, oa);
    float rdoa = dot(rd, oa);
    float oaoa = dot(oa, oa);
    float a = baba - bard * bard;
    float b = baba * rdoa - baoa * bard;
    float c = baba * oaoa - baoa * baoa - r * r * baba;
    float h = b * b - a * c;
    outNorm = vec3(0.0, 1.0, 0.0);
    outAxial = 0.0;
    if (h >= 0.0) {
      float t = (-b - sqrt(h)) / max(a, 1e-7);
      float y = baoa + t * bard;
      if (y > 0.0 && y < baba && t > 0.0005) {
        outAxial = y / baba;
        vec3 hit = ro + rd * t;
        outNorm = normalize(hit - (pa + ba * outAxial));
        return t;
      }
      vec3 oc = (y <= 0.0) ? oa : ro - pb;
      b = dot(rd, oc);
      c = dot(oc, oc) - r * r;
      h = b * b - c;
      if (h > 0.0) {
        float tCap = -b - sqrt(h);
        if (tCap > 0.0005) {
          outAxial = (y <= 0.0) ? 0.0 : 1.0;
          vec3 hit = ro + rd * tCap;
          outNorm = normalize(hit - ((y <= 0.0) ? pa : pb));
          return tCap;
        }
      }
    }
    return -1.0;
  }

  float sdRoundBox(vec3 p, vec3 b, float r) {
    vec3 q = abs(p) - (b - vec3(r));
    return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r;
  }

  // --- Stepped Aged Rosewood Sumeru Plinth & Felt Feet ---
  float sdPlinth(vec3 p, out int subMat) {
    float dLow = sdRoundBox(p - vec3(0.0, -0.955, 0.0), vec3(1.03, 0.075, 0.51), 0.024);
    float dWaist = sdRoundBox(p - vec3(0.0, -0.865, 0.0), vec3(0.95, 0.024, 0.44), 0.008);
    float dTop = sdRoundBox(p - vec3(0.0, -0.812, 0.0), vec3(0.99, 0.034, 0.47), 0.018);
    float dWood = min(dLow, min(dWaist, dTop));

    vec3 fp = vec3(abs(p.x) - 0.85, p.y - (-1.044), abs(p.z) - 0.39);
    vec2 fd = abs(vec2(length(fp.xz), fp.y)) - vec2(0.078, 0.016);
    float dFoot = min(max(fd.x, fd.y), 0.0) + length(max(fd, 0.0)) - 0.004;

    if (dFoot < dWood) {
      subMat = MAT_FOOT;
      return dFoot;
    }
    subMat = MAT_WOOD;
    return dWood;
  }

  vec3 calcPlinthNormal(vec3 p) {
    int dm;
    const vec2 e = vec2(0.0008, 0.0);
    return normalize(vec3(
      sdPlinth(p + e.xyy, dm) - sdPlinth(p - e.xyy, dm),
      sdPlinth(p + e.yxy, dm) - sdPlinth(p - e.yxy, dm),
      sdPlinth(p + e.yyx, dm) - sdPlinth(p - e.yyx, dm)
    ));
  }

  // --- Turned Rosewood Upright Pillar + Brass Ferrules ---
  float sdSinglePillar(vec3 p, float sideX, out int subMat) {
    vec2 qxz = vec2(p.x - sideX, p.z);
    float r = length(qxz);
    float yy = clamp(p.y, -0.785, 1.045);
    float taper = 0.052 - 0.005 * smoothstep(-0.6, 0.9, yy);
    float beadBot = 0.010 * exp(-pow((yy + 0.63) * 18.0, 2.0));
    float beadTop = 0.009 * exp(-pow((yy - 0.88) * 18.0, 2.0));
    float rWood = taper + beadBot + beadTop;
    vec2 wd = abs(vec2(r, p.y - 0.13)) - vec2(rWood, 0.915);
    float dWood = min(max(wd.x, wd.y), 0.0) + length(max(wd, 0.0)) - 0.003;

    // Bottom & top machined brass collar ferrules
    float rFerBot = 0.068 + 0.010 * smoothstep(-0.71, -0.775, p.y);
    vec2 fb = abs(vec2(r, p.y - (-0.742))) - vec2(rFerBot, 0.036);
    float dFerBot = min(max(fb.x, fb.y), 0.0) + length(max(fb, 0.0)) - 0.005;

    vec2 ft = abs(vec2(r, p.y - 0.992)) - vec2(0.065, 0.030);
    float dFerTop = min(max(ft.x, ft.y), 0.0) + length(max(ft, 0.0)) - 0.005;

    float dBrass = min(dFerBot, dFerTop);
    if (dBrass < dWood) {
      subMat = MAT_BRASS_STATIC;
      return dBrass;
    }
    subMat = MAT_WOOD;
    return dWood;
  }

  vec3 calcPillarNormal(vec3 p, float sideX) {
    int dm;
    const vec2 e = vec2(0.0007, 0.0);
    return normalize(vec3(
      sdSinglePillar(p + e.xyy, sideX, dm) - sdSinglePillar(p - e.xyy, sideX, dm),
      sdSinglePillar(p + e.yxy, sideX, dm) - sdSinglePillar(p - e.yxy, sideX, dm),
      sdSinglePillar(p + e.yyx, sideX, dm) - sdSinglePillar(p - e.yyx, sideX, dm)
    ));
  }

  // --- Sculpted Rosewood Arch Top Crossbeam ---
  float sdTopBeam(vec3 p) {
    float archY = 1.074 + 0.020 * (1.0 - min(1.2, p.x * p.x * 0.85)) + 0.012 * smoothstep(0.86, 1.06, abs(p.x));
    return sdRoundBox(vec3(p.x, p.y - archY, p.z), vec3(1.05, 0.050, 0.080), 0.018);
  }

  vec3 calcTopBeamNormal(vec3 p) {
    const vec2 e = vec2(0.0008, 0.0);
    return normalize(vec3(
      sdTopBeam(p + e.xyy) - sdTopBeam(p - e.xyy),
      sdTopBeam(p + e.yxy) - sdTopBeam(p - e.yxy),
      sdTopBeam(p + e.yyx) - sdTopBeam(p - e.yyx)
    ));
  }

  // --- Central Prayer Wheel Repoussé Relief Heightfield & Goldsmith Motifs ---
  // Returns height in [0.0, 0.016], plus material/patina channels:
  // metalMix: 0 = antique brass, 1 = Tibetan silver inlay
  // gemKind: 0 = metal, 1 = antique Tibetan turquoise, 2 = aged cinnabar coral
  float evalRepousseMotif(float thetaLocal, float y, out float metalMix, out int gemKind, out float cavityAO) {
    metalMix = 0.0;
    gemKind = 0;
    cavityAO = 1.0;

    // Micro-hammered fish-roe stipple ground across the drum cylinder
    vec2 groundUV = vec2(thetaLocal * 0.422, y) * 155.0;
    float hammer = (vnoise2(groundUV) - 0.5) * 0.0011;
    float h = 0.0022 + hammer;
    cavityAO = 0.78;

    // 1. Two 48-pearl Tibetan Silver Guard Rings (y = -0.105 and y = +0.425)
    for (int k = 0; k < 2; k++) {
      float ry = (k == 0) ? -0.105 : 0.425;
      float dy = y - ry;
      if (abs(dy) < 0.026) {
        float band = exp(-pow(dy / 0.016, 2.0)) * 0.0065;
        float sector = TAU / 48.0;
        float aCell = mod(thetaLocal + sector * 0.5, sector) - sector * 0.5;
        float du = aCell * 0.435;
        float r2 = du * du + dy * dy;
        float rPearl = 0.0128;
        float pearl = (r2 < rPearl * rPearl) ? sqrt(rPearl * rPearl - r2) * 0.72 : 0.0;
        float notchAO = smoothstep(0.0, 0.005, pearl);
        h = max(h, band + pearl);
        metalMix = smoothstep(0.024, 0.017, abs(dy));
        cavityAO = mix(0.28, 1.0, notchAO);
        return h;
      }
    }

    // 2. Outer 40-bead Brass Rim Pearl Moldings (y = -0.350 and y = +0.650)
    for (int k = 0; k < 2; k++) {
      float ry = (k == 0) ? -0.350 : 0.650;
      float dy = y - ry;
      if (abs(dy) < 0.024) {
        float sector = TAU / 40.0;
        float aCell = mod(thetaLocal + sector * 0.5, sector) - sector * 0.5;
        float du = aCell * 0.440;
        float rPearl = 0.0122;
        float r2 = du * du + dy * dy;
        float pearl = (r2 < rPearl * rPearl) ? sqrt(rPearl * rPearl - r2) * 0.62 : 0.0;
        h = max(h, 0.005 + pearl);
        cavityAO = mix(0.32, 1.0, smoothstep(0.0, 0.004, pearl));
        return h;
      }
    }

    // 3. Lower Ascending Lotus Petals (仰蓮, y in [-0.326, -0.130], 16 double-tier plump petals)
    if (y >= -0.328 && y <= -0.128) {
      float v = (y - (-0.328)) / 0.200; // 0 at base -> 1 at upward tip
      float sector = TAU / 16.0;
      float u = (mod(thetaLocal + sector * 0.5, sector) - sector * 0.5) / (sector * 0.5); // [-1, 1]
      float au = abs(u);

      // Ogee pointed lotus petal silhouette width shrinks smoothly toward v = 0.94
      float halfW = clamp((1.0 - pow(clamp(v, 0.0, 1.0), 1.65)) * 1.12 + 0.14 * sin(v * PI), 0.02, 1.02);
      float inside = halfW - au;

      if (inside > 0.0 && v < 0.96) {
        float normU = au / max(halfW, 0.04);
        // Plump repoussé pillow belly + raised outer double lip + crisp central midrib
        float belly = sqrt(max(0.0, 1.0 - normU * normU)) * sin(clamp(v, 0.0, 0.96) * PI * 0.94);
        float rimLip = exp(-pow((normU - 0.80) / 0.11, 2.0)) * sin(v * PI);
        float midRib = exp(-pow(normU / 0.10, 2.0)) * 0.35 * sin(v * PI);
        float pH = (belly * 0.0088 + rimLip * 0.0038 + midRib * 0.0024);
        h = 0.0018 + pH;
        cavityAO = mix(0.24, 1.0, smoothstep(0.0, 0.18, inside) * smoothstep(0.0, 0.004, pH));
      } else {
        // Secondary tucked inner lotus tip peeking between primary petals near top
        float uShift = 1.0 - au;
        float vInner = (v - 0.42) / 0.52;
        float wInner = clamp(1.0 - vInner * 1.35, 0.0, 0.55);
        if (vInner > 0.0 && vInner < 0.95 && uShift < wInner) {
          float nu = uShift / max(wInner, 0.04);
          float innerBelly = sqrt(max(0.0, 1.0 - nu * nu)) * sin(vInner * PI);
          h = 0.0016 + innerBelly * 0.0062;
          cavityAO = mix(0.24, 0.92, innerBelly);
        } else {
          cavityAO = mix(0.22, 0.58, smoothstep(0.0, 0.22, -inside));
        }
      }
      return h;
    }

    // 4. Upper Descending Lotus Petals (覆蓮, y in [+0.448, +0.626], 16 petals pointing downward)
    if (y >= 0.448 && y <= 0.628) {
      float v = (0.628 - y) / 0.180; // 0 at top shoulder -> 1 at downward tip
      float sector = TAU / 16.0;
      float u = (mod(thetaLocal + sector * 0.5, sector) - sector * 0.5) / (sector * 0.5);
      float au = abs(u);
      float halfW = clamp((1.0 - pow(clamp(v, 0.0, 1.0), 1.65)) * 1.12 + 0.14 * sin(v * PI), 0.02, 1.02);
      float inside = halfW - au;

      if (inside > 0.0 && v < 0.96) {
        float normU = au / max(halfW, 0.04);
        float belly = sqrt(max(0.0, 1.0 - normU * normU)) * sin(clamp(v, 0.0, 0.96) * PI * 0.94);
        float rimLip = exp(-pow((normU - 0.80) / 0.11, 2.0)) * sin(v * PI);
        float midRib = exp(-pow(normU / 0.10, 2.0)) * 0.35 * sin(v * PI);
        float pH = (belly * 0.0085 + rimLip * 0.0036 + midRib * 0.0022);
        h = 0.0018 + pH;
        cavityAO = mix(0.24, 1.0, smoothstep(0.0, 0.18, inside) * smoothstep(0.0, 0.004, pH));
      } else {
        float uShift = 1.0 - au;
        float vInner = (v - 0.42) / 0.52;
        float wInner = clamp(1.0 - vInner * 1.35, 0.0, 0.55);
        if (vInner > 0.0 && vInner < 0.95 && uShift < wInner) {
          float nu = uShift / max(wInner, 0.04);
          float innerBelly = sqrt(max(0.0, 1.0 - nu * nu)) * sin(vInner * PI);
          h = 0.0016 + innerBelly * 0.0058;
          cavityAO = mix(0.24, 0.92, innerBelly);
        } else {
          cavityAO = mix(0.22, 0.58, smoothstep(0.0, 0.22, -inside));
        }
      }
      return h;
    }

    // 5. Central Main Band: 8 Tibetan Silver & Brass BaoXiangHua Rosette Medallions + Scrolling Vine Relief
    if (y > -0.080 && y < 0.400) {
      float sector = TAU / 8.0;
      float bayIdx = floor((thetaLocal + sector * 0.5) / sector);
      float aCell = mod(thetaLocal + sector * 0.5, sector) - sector * 0.5;
      float du = aCell * 0.422; // [-0.1657, +0.1657]
      float dv = y - 0.160;     // [-0.240, +0.240]

      // Narrow framed border fillets at top and bottom of central band
      float borderDist = min(abs(dv - 0.212), abs(dv + 0.212));
      if (borderDist < 0.012) {
        float rib = exp(-pow(borderDist / 0.0055, 2.0)) * 0.0055;
        h = max(h, 0.0016 + rib);
        cavityAO = mix(0.32, 1.0, smoothstep(0.0, 0.004, rib));
        return h;
      }

      float rMed = length(vec2(du, dv));
      float angMed = atan(dv, du);
      float lobe8 = cos(angMed * 8.0);
      float outerScallop = 0.106 + 0.011 * lobe8;

      if (rMed < outerScallop + 0.008) {
        // Center mineral cabochon (r < 0.021) inside raised Tibetan silver bezel cup (0.021 .. 0.033)
        if (rMed < 0.022) {
          float dome = sqrt(max(0.0, 1.0 - pow(rMed / 0.022, 2.0)));
          h = 0.0065 + dome * 0.0078;
          gemKind = (mod(abs(bayIdx), 2.0) < 0.5) ? 1 : 2;
          cavityAO = mix(0.45, 1.0, dome);
          return h;
        }
        if (rMed < 0.034) {
          float bezel = exp(-pow((rMed - 0.0275) / 0.0048, 2.0));
          h = 0.0032 + bezel * 0.0086;
          metalMix = 1.0;
          cavityAO = mix(0.26, 1.0, bezel);
          return h;
        }
        // Inner 8-petal burnished brass corolla (0.034 .. 0.068)
        if (rMed < 0.068) {
          float vr = (rMed - 0.034) / 0.034;
          float petalWave = max(0.0, cos(angMed * 8.0));
          float corolla = pow(petalWave, 0.65) * sin(vr * PI);
          h = 0.0020 + corolla * 0.0088;
          metalMix = 0.0;
          cavityAO = mix(0.24, 1.0, corolla);
          return h;
        }
        // Outer 8-lobed Tibetan silver filigree halo & pearl dots (0.068 .. outerScallop)
        if (rMed <= outerScallop) {
          float rimD = outerScallop - rMed;
          float silverRim = exp(-pow((rimD - 0.007) / 0.0055, 2.0));
          float radialFiligree = pow(max(0.0, cos(angMed * 16.0)), 1.6) * sin(((rMed - 0.068) / max(0.01, outerScallop - 0.068)) * PI);
          float fH = max(silverRim * 0.0085, radialFiligree * 0.0068);
          h = 0.0020 + fH;
          metalMix = smoothstep(0.0025, 0.0055, fH);
          cavityAO = mix(0.24, 1.0, clamp(fH / 0.0075, 0.0, 1.0));
          return h;
        }
        cavityAO = 0.22;
      }

      // Continuous Tang-style Scrolling Vine & Volute Leaves weaving between medallions!
      float phase = (du / 0.1657) * PI;
      float stemY = 0.088 * sin(phase);
      float dStem = abs(dv - stemY);
      float stemH = exp(-pow(dStem / 0.011, 2.0)) * 0.0076;

      // Twin upper/lower curled acanthus volutes in the interstitial zone (|du| > 0.095)
      vec2 vTop = vec2(abs(du) - 0.132, abs(dv) - 0.128);
      float rVol = length(vTop);
      float aVol = atan(vTop.y, vTop.x);
      float spiralD = abs(rVol - (0.036 - 0.0055 * aVol));
      float voluteH = exp(-pow(spiralD / 0.0095, 2.0)) * smoothstep(0.062, 0.020, rVol) * 0.0074;

      // Tiny Tibetan silver dewdrop pearl at each interstitial junction
      float junctionPearlD = length(vec2(abs(du) - 0.1657, abs(dv) - 0.156));
      float jPearlH = (junctionPearlD < 0.014) ? sqrt(max(0.0, 0.014 * 0.014 - junctionPearlD * junctionPearlD)) * 0.62 : 0.0;

      float motifH = max(max(stemH, voluteH), jPearlH);
      if (jPearlH > stemH && jPearlH > voluteH && jPearlH > 0.002) {
        metalMix = 1.0;
      }
      h = max(h, 0.0021 + motifH);
      // Deep dark bronze patina inside tight crevices around medallions & vines, warm satin antique bronze in open hammered field
      float nearMed = smoothstep(outerScallop, outerScallop + 0.022, rMed);
      float nearVine = smoothstep(0.010, 0.030, min(dStem, spiralD));
      float fieldCrevice = min(nearMed, nearVine);
      float fieldAO = mix(0.22, 0.76, fieldCrevice);
      cavityAO = mix(fieldAO, 1.0, smoothstep(0.0008, 0.0068, motifH));
      return h;
    }

    // 6. Upper Dome Radiating 12-Petal Lotus Relief (y in [0.668, 0.858])
    if (y >= 0.668 && y <= 0.858) {
      float u = clamp((y - 0.668) / 0.190, 0.0, 1.0);
      float crownFade = sin(u * PI);
      float petal12 = abs(cos(thetaLocal * 6.0));
      float ridge = pow(petal12, 0.72) * crownFade;
      float groove = exp(-pow((1.0 - petal12) / 0.09, 2.0)) * crownFade;
      h = 0.0024 + ridge * 0.0052 - groove * 0.0020;
      cavityAO = mix(0.34, 1.0, clamp(0.35 + 0.65 * ridge, 0.0, 1.0));
      return h;
    }

    return h;
  }

  // Axisymmetric lathe profile of central assembly (spindle, bearings, drum body, lotus dome, top finial)
  float evalCentralBaseRadius(float y, out bool isRotatingDrum, out bool isFinialGem) {
    isRotatingDrum = false;
    isFinialGem = false;
    float r = (y >= -0.785 && y <= 1.160) ? 0.036 : 0.001;

    // Static lower lotus bearing pedestal on plinth (-0.780 .. -0.575), smooth C1 bell curve
    if (y >= -0.782 && y <= -0.560) {
      float u = clamp((y - (-0.782)) / 0.222, 0.0, 1.0);
      float bell = 0.036 + 0.168 * pow(1.0 - u, 1.75) * smoothstep(0.0, 0.07, u) + 0.032 * exp(-pow((u - 0.78) / 0.14, 2.0));
      r = max(r, bell);
    }

    // Smooth lower thrust collar (-0.515 .. -0.470)
    if (y >= -0.525 && y <= -0.465) {
      float collar = 0.036 + 0.044 * exp(-pow((y - (-0.492)) / 0.016, 2.0));
      r = max(r, collar);
    }

    // Rotating prayer wheel drum + lower flared end-cap + smooth cosine lotus dome (-0.476 .. +0.880)
    if (y >= -0.476 && y <= 0.880) {
      float rDrum = 0.036;
      if (y < -0.362) {
        float u = clamp((y - (-0.476)) / 0.114, 0.0, 1.0);
        rDrum = 0.038 + 0.402 * smoothstep(0.0, 1.0, pow(u, 0.62));
      } else if (y <= 0.662) {
        rDrum = 0.422;
        rDrum += 0.018 * exp(-pow((y + 0.350) / 0.018, 2.0));
        rDrum += 0.013 * exp(-pow((y + 0.105) / 0.018, 2.0));
        rDrum += 0.013 * exp(-pow((y - 0.425) / 0.018, 2.0));
        rDrum += 0.018 * exp(-pow((y - 0.650) / 0.018, 2.0));
      } else {
        // Smooth C1 ogee-cosine dome (bounded slope everywhere -> zero crown overshoot!)
        float u = clamp((y - 0.662) / 0.218, 0.0, 1.0);
        float domeCurve = 0.5 + 0.5 * cos(pow(u, 1.38) * PI);
        rDrum = 0.038 + 0.402 * domeCurve;
      }
      if (rDrum >= r) {
        r = rDrum;
        isRotatingDrum = (y <= 0.868);
      }
    }

    // Static upper brass bearing sleeve under top rosewood beam (0.930 .. 1.036), smooth C1 profile
    if (y >= 0.925 && y <= 1.040) {
      float u = clamp((y - 0.925) / 0.115, 0.0, 1.0);
      float rUpper = 0.036 + (0.040 + 0.052 * smoothstep(0.18, 0.86, u)) * sin(pow(u, 0.55) * PI * 0.96);
      if (rUpper > r) {
        r = rUpper;
        isRotatingDrum = false;
      }
    }

    // Top turned brass Stupa / Lotus Finial above top crossbeam (1.120 .. 1.352)
    if (y >= 1.120 && y <= 1.352) {
      float rFin = 0.002;
      if (y < 1.160) {
        float u = clamp((y - 1.120) / 0.040, 0.0, 1.0);
        rFin = 0.034 + 0.076 * sin(u * PI);
      } else if (y < 1.258) {
        float u = clamp((y - 1.160) / 0.098, 0.0, 1.0);
        rFin = 0.032 + 0.056 * sin(u * PI);
        if (abs(y - 1.208) < 0.010) {
          rFin += 0.0035;
          isFinialGem = true;
        }
      } else {
        float u = clamp((y - 1.258) / 0.094, 0.0, 1.0);
        rFin = 0.034 * pow(max(0.0, 1.0 - u), 1.25);
      }
      if (rFin > r) {
        r = rFin;
        isRotatingDrum = false;
      }
    }

    return r;
  }

  float sdCentralSmooth(vec3 p) {
    if (p.y < -0.786) return -0.786 - p.y + max(0.0, length(p.xz) - 0.20);
    if (p.y > 1.354) return p.y - 1.354 + max(0.0, length(p.xz) - 0.008);
    bool rot, fg;
    float baseR = evalCentralBaseRadius(p.y, rot, fg);
    float lip = (p.y >= -0.35 && p.y <= 0.65) ? 0.68 : 0.36;
    return (length(p.xz) - baseR) * lip;
  }

  float sdCentralAssembly(vec3 p) {
    if (p.y < -0.786) return -0.786 - p.y + max(0.0, length(p.xz) - 0.20);
    if (p.y > 1.354) return p.y - 1.354 + max(0.0, length(p.xz) - 0.008);
    bool rot, fg;
    float baseR = evalCentralBaseRadius(p.y, rot, fg);
    float rad = length(p.xz);
    float lip = (p.y >= -0.35 && p.y <= 0.65) ? 0.64 : 0.34;
    // Fast outer shell bound: repoussé relief height is strictly <= 0.0165, skip motif eval when far from shell!
    if (!rot) return (rad - baseR) * lip;
    if (rad > baseR + 0.020) return (rad - (baseR + 0.0168)) * lip;
    float th = atan(-p.x, p.z) - uWheelAngle;
    float mm, ao;
    int gk;
    float disp = evalRepousseMotif(th, p.y, mm, gk, ao);
    return (rad - (baseR + disp)) * lip;
  }

  vec3 calcCentralNormal(vec3 p) {
    const vec2 e = vec2(0.0008, 0.0);
    return normalize(vec3(
      sdCentralSmooth(p + e.xyy) - sdCentralSmooth(p - e.xyy),
      sdCentralSmooth(p + e.yxy) - sdCentralSmooth(p - e.yxy),
      sdCentralSmooth(p + e.yyx) - sdCentralSmooth(p - e.yyx)
    ));
  }

  vec3 sampleRealBg(vec2 suv, float extraBlur) {
    vec2 iuv = clamp(suv * uBgUv.xy + uBgUv.zw, 0.001, 0.999);
    vec3 s = textureLod(uBgSharp, iuv, 0.0).rgb;
    vec3 b = textureLod(uBgBlur, iuv, 0.0).rgb;
    return mix(s, b, clamp(uBgBlurAmt + extraBlur, 0.0, 1.0));
  }

  // --- Studio Photography Softbox HDR Environment ---
  vec3 evalStudioEnv(vec3 rd) {
    float up = clamp(rd.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 sky = mix(vec3(0.15, 0.142, 0.132), vec3(0.45, 0.43, 0.395), smoothstep(0.40, 0.90, up));
    sky = mix(vec3(0.25, 0.23, 0.205), sky, smoothstep(0.14, 0.44, up));
    float horizonFlag = exp(-pow((rd.y + 0.02) * 7.5, 2.0));
    sky *= (1.0 - 0.66 * horizonFlag);

    // Warm overhead-left main rectangular studio softbox
    if (rd.y > 0.06) {
      vec2 uvTop = rd.xz / rd.y;
      vec2 sb = abs(uvTop - vec2(-0.28, 0.42)) - vec2(0.76, 0.50);
      float mask = 1.0 - smoothstep(-0.06, 0.18, max(sb.x, sb.y));
      float center = 1.0 - 0.22 * clamp(length((uvTop - vec2(-0.28, 0.42)) * vec2(0.9, 1.2)), 0.0, 1.0);
      sky += vec3(3.25, 3.10, 2.86) * mask * center;
    }

    // Tall vertical stripboxes Left & Right — critical for sweeping specular highlights across repoussé relief on vertical cylinder!
    float vBand = smoothstep(-0.55, -0.20, rd.y) * (1.0 - smoothstep(0.52, 0.84, rd.y));
    vec2 azDir = normalize(vec2(rd.x, rd.z) + vec2(1e-6));
    float leftStrip = smoothstep(0.82, 0.95, dot(azDir, normalize(vec2(-0.66, 0.75))));
    float rightStrip = smoothstep(0.85, 0.96, dot(azDir, normalize(vec2(0.76, 0.65))));
    sky += vec3(2.35, 2.26, 2.10) * vBand * leftStrip;
    sky += vec3(1.55, 1.48, 1.38) * vBand * rightStrip;

    return sky;
  }

  // Roughness-aware studio + real-photo environment sampling (single texture-fetch site for instant ANGLE HLSL link!)
  vec3 sampleRoughStudioEnv(vec3 reflDir, vec3 n, float rough) {
    vec3 sharp = evalStudioEnv(reflDir);
    vec3 broad1 = evalStudioEnv(normalize(mix(reflDir, n, 0.42)));
    vec3 glossy = mix(sharp, (sharp * 0.52 + broad1 * 0.48), smoothstep(0.08, 0.48, rough));
    vec3 irrad = mix(vec3(0.20, 0.18, 0.155), vec3(0.68, 0.64, 0.58), clamp(n.y * 0.5 + 0.5, 0.0, 1.0));
    vec3 studio = mix(glossy, irrad, smoothstep(0.28, 0.85, rough));
    if (uHasBg == 1) {
      float rx = dot(reflDir, uCamRight);
      float ry = dot(reflDir, uCamUp);
      vec2 ruv = clamp(vec2(0.5 + 0.44 * rx, 0.5 + 0.44 * ry), 0.02, 0.98);
      vec2 envUv = clamp(ruv * uBgUv.xy + uBgUv.zw, 0.002, 0.998);
      vec3 photoSrgb = mix(textureLod(uBgSharp, envUv, 0.0).rgb, textureLod(uBgBlur, envUv, 0.0).rgb, clamp(0.45 + rough * 0.9, 0.45, 0.98));
      vec3 photoLin = pow(max(photoSrgb, vec3(0.0)), vec3(2.2)) * 1.42;
      vec3 envTint = mix(vec3(1.0), clamp(uEnvAvg * 1.75 + uEnvTop * 0.12 + uEnvBot * 0.08, 0.64, 1.46), 0.30);
      return photoLin * envTint * (1.0 - rough * 0.32) + studio * 0.46;
    }
    return studio;
  }

  // Aged Purple-Walnut Rosewood (紫檀／老紅木) 3D Procedural Grain (longitudinal along timber axis!)
  vec3 evalRosewoodAlbedo(vec3 p, out float rough) {
    bool isVerticalPillar = (abs(p.x) > 0.78 && p.y > -0.72 && p.y < 0.98);
    float rings, pores;
    if (isVerticalPillar) {
      // Vertical straight wood fibers running along the upright turned column (Y axis)
      float sx = sign(p.x) * 0.90;
      vec3 q = vec3(p.x - sx, p.y, p.z);
      float n1 = vnoise3(vec3(q.x * 14.0, q.y * 1.15, q.z * 14.0));
      float n2 = vnoise3(vec3(q.x * 38.0, q.y * 3.4, q.z * 38.0));
      float finePore = vnoise3(vec3(q.x * 115.0, q.y * 4.2, q.z * 115.0));
      vec2 rc = vec2(q.x * 3.4 + 0.085 + sin(q.y * 1.35 + n1 * 1.4) * 0.022, q.z * 3.2 - 0.065) + 0.045 * n1 + 0.015 * n2;
      rings = 0.5 + 0.5 * sin(length(rc) * 34.0 + n1 * 2.8);
      pores = smoothstep(0.68, 0.96, finePore);
    } else {
      // Horizontal longitudinal cathedral grain across the Sumeru plinth & top crossbeam (X axis)
      float n1 = vnoise3(p * vec3(2.2, 8.5, 6.4));
      float n2 = vnoise3(p * vec3(6.5, 26.0, 20.0));
      float finePore = vnoise3(p * vec3(4.0, 96.0, 92.0));
      float cathedral = (p.x * p.x) * 0.26 + sin(p.x * 2.1 + n1 * 1.8) * 0.14;
      vec2 rc = vec2(p.y * 3.1 + 0.35, (p.z - 0.55) * 1.25 + cathedral) + 0.18 * n1 + 0.05 * n2;
      rings = 0.5 + 0.5 * sin(length(rc) * 29.0 + n1 * 3.6);
      pores = smoothstep(0.68, 0.96, finePore);
    }

    vec3 deepZitan = vec3(0.054, 0.022, 0.016);
    vec3 warmHeart = vec3(0.112, 0.048, 0.031);
    vec3 goldenStreak = vec3(0.148, 0.070, 0.042);
    vec3 darkVessel = vec3(0.024, 0.010, 0.008);

    vec3 col = mix(deepZitan, warmHeart, smoothstep(0.14, 0.78, rings));
    col = mix(col, goldenStreak, smoothstep(0.75, 0.98, rings) * 0.48);
    col = mix(col, darkVessel, pores * 0.44);
    rough = mix(0.22, 0.38, pores * 0.65 + (1.0 - rings) * 0.35);
    return col;
  }

  float deskShadowAndAO(vec3 p) {
    vec3 lDir = normalize(vec3(-0.26, 1.0, 0.30));
    // Plinth shadow
    float tPlinth = (-0.90 - p.y) / lDir.y;
    vec3 sp = p + lDir * tPlinth;
    vec2 bd = abs(sp.xz) - vec2(1.01, 0.49);
    float dBox = length(max(bd, 0.0)) + min(max(bd.x, bd.y), 0.0);
    float plinthSh = smoothstep(-0.18, 0.24, dBox);

    // Central drum soft shadow
    float tDrum = (0.15 - p.y) / lDir.y;
    vec3 dp = p + lDir * tDrum;
    float drumSh = smoothstep(0.28, 0.62, length(dp.xz));

    // Orbiting governor copper bead dynamic shadow on desk!
    float tBead = max(0.0, (uBeadPos.y - p.y) / lDir.y);
    vec3 bp = p + lDir * tBead;
    float beadSh = smoothstep(0.02, 0.12, length(bp.xz - uBeadPos.xz));

    // Crisp contact crevice directly under the 0.030 gap beneath plinth
    vec2 ud = abs(p.xz) - vec2(1.00, 0.48);
    float dUnder = length(max(ud, 0.0)) + min(max(ud.x, ud.y), 0.0);
    float crevice = smoothstep(-0.16, 0.13, dUnder);

    return mix(0.56, 1.0, plinthSh * mix(0.76, 1.0, drumSh) * mix(0.84, 1.0, beadSh)) * mix(0.14, 1.0, crevice);
  }

  vec3 shadeMetalPBR(vec3 n, vec3 vDir, vec3 f0, vec3 patinaCol, float wear, float rough, float cavAO) {
    float ndv = max(0.0, dot(n, vDir));
    vec3 reflDir = reflect(-vDir, n);
    vec3 envSpec = sampleRoughStudioEnv(reflDir, n, rough);

    vec3 keyL = normalize(vec3(-0.34, 0.78, 0.52));
    vec3 rimL = normalize(vec3(0.68, 0.42, 0.60));
    vec3 hKey = normalize(keyL + vDir);
    vec3 hRim = normalize(rimL + vDir);

    float specPow = mix(140.0, 14.0, rough);
    float specNorm = (specPow + 2.0) * 0.042;
    float glintKey = pow(max(0.0, dot(n, hKey)), specPow) * specNorm * (1.0 - rough * 0.7);
    float glintRim = pow(max(0.0, dot(n, hRim)), specPow * 0.7) * specNorm * 0.45 * (1.0 - rough * 0.7);

    // Metallic Fresnel on burnished high-relief areas
    vec3 fres = f0 + (1.0 - f0) * pow(1.0 - ndv, 5.0);
    vec3 metalLit = envSpec * fres + f0 * (vec3(1.0, 0.96, 0.88) * glintKey + vec3(0.92, 0.90, 0.86) * glintRim);

    // Oxidized dark antique bronze/niello patina inside recessed cavities
    float diffKey = max(0.0, dot(n, keyL)) * 0.75 + 0.35 * clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 roomTint = uHasBg == 1 ? mix(vec3(1.0), clamp(uEnvAvg * 1.55, 0.74, 1.30), 0.24) : vec3(1.0);
    vec3 patinaLit = patinaCol * diffKey * 1.9 * roomTint + vec3(0.22, 0.19, 0.15) * pow(max(0.0, dot(n, hKey)), 12.0) * 0.12;

    return mix(patinaLit, metalLit, wear) * cavAO;
  }

  vec3 shadeCabochonGem(vec3 p, vec3 n, vec3 vDir, int gemKind, float cavAO) {
    float ndv = max(0.0, dot(n, vDir));
    vec3 keyL = normalize(vec3(-0.34, 0.78, 0.52));
    vec3 hKey = normalize(keyL + vDir);
    vec3 reflDir = reflect(-vDir, n);

    vec3 baseCol;
    if (gemKind == 1) {
      // Muted antique Tibetan turquoise with natural dark spiderweb matrix veins
      float matrixVein = smoothstep(0.66, 0.84, vnoise3(p * 165.0));
      baseCol = mix(vec3(0.095, 0.285, 0.265), vec3(0.032, 0.026, 0.020), matrixVein * 0.75);
    } else {
      // Aged deep Himalayan oxblood-cinnabar coral
      float subtleBand = vnoise3(p * 120.0);
      baseCol = mix(vec3(0.36, 0.098, 0.078), vec3(0.45, 0.135, 0.105), subtleBand);
    }

    float diff = max(0.0, dot(n, keyL)) * 0.78 + 0.34;
    // Subsurface waxy mineral glow + dielectric Fresnel clear sheen
    float sss = pow(clamp(dot(-vDir, -keyL) * 0.5 + 0.5, 0.0, 1.0), 2.0) * 0.18;
    float fres = 0.045 + 0.45 * pow(1.0 - ndv, 5.0);
    vec3 env = sampleRoughStudioEnv(reflDir, n, 0.16);
    float spec = pow(max(0.0, dot(n, hKey)), 72.0) * 0.42;

    return (baseCol * (diff + sss) + env * fres * 0.55 + vec3(1.0, 0.98, 0.95) * spec) * cavAO;
  }

  vec3 acesTonemap(vec3 x) {
    const float a = 2.51;
    const float b = 0.03;
    const float c = 2.43;
    const float d = 0.59;
    const float e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }

  void main() {
    float objScale = max(0.25, uObjTrans.z);
    vec2 objFrag = (gl_FragCoord.xy - (vec2(0.5) + uObjTrans.xy) * uRes) / objScale + 0.5 * uRes;
    vec2 uv = (objFrag - 0.5 * uRes) / uRes.y;
    vec3 rd = normalize(uCamFwd + (uv.x * 2.0 * uTanHalfFov) * uCamRight + (uv.y * 2.0 * uTanHalfFov) * uCamUp);
    vec3 ro = uCamPos;

    float bestT = 1e9;
    int bestMat = MAT_SKY;
    vec3 bestN = vec3(0.0, 1.0, 0.0);
    float bestAux = 0.0;

    // Coarse scene bounding box skips 70%+ background pixels in 1 test!
    vec2 tScene = rayAABB(ro, rd, vec3(-1.10, -1.07, -0.80), vec3(1.10, 1.36, 0.80));
    if (tScene.x < tScene.y) {
      // 1. Central Prayer Wheel Drum, Spindle, Bearings, Lotus Dome & Finial (analytical cylinder bound!)
      vec2 tc = rayFiniteCylinder(ro, rd, 0.478, -0.788, 1.356);
      if (tc.x < tc.y && tc.x < bestT) {
        float t = max(0.001, tc.x);
        for (int s = 0; s < 40; s++) {
          if (t > tc.y || t >= bestT) break;
          vec3 p = ro + rd * t;
          float d = sdCentralAssembly(p);
          if (d < 0.0005) {
            t += d;
            bestT = t;
            bestMat = MAT_DRUM;
            break;
          }
          t += d;
        }
        if (bestMat == MAT_DRUM) {
          bestN = calcCentralNormal(ro + rd * bestT);
        }
      }

      // 2. Stepped Rosewood Plinth & Felt Feet
      vec2 tp = rayAABB(ro, rd, vec3(-1.07, -1.065, -0.55), vec3(1.07, -0.76, 0.55));
      if (tp.x < tp.y && tp.x < bestT) {
        float t = max(0.001, tp.x);
        int subM = MAT_WOOD;
        bool hitPlinth = false;
        for (int s = 0; s < 28; s++) {
          if (t > tp.y || t >= bestT) break;
          vec3 p = ro + rd * t;
          float d = sdPlinth(p, subM);
          if (d < 0.00055) {
            bestT = t;
            bestMat = subM;
            hitPlinth = true;
            break;
          }
          t += d;
        }
        if (hitPlinth) bestN = calcPlinthNormal(ro + rd * bestT);
      }

      // 3. Left & Right Upright Rosewood Pillars + Brass Ferrules (two independent tight AABBs -> zero grazing starvation!)
      for (int side = 0; side < 2; side++) {
        float sx = (side == 0) ? -0.90 : 0.90;
        vec2 tl = rayAABB(ro, rd, vec3(sx - 0.10, -0.79, -0.10), vec3(sx + 0.10, 1.05, 0.10));
        if (tl.x < tl.y && tl.x < bestT) {
          float t = max(0.001, tl.x);
          int subM = MAT_WOOD;
          bool hitPil = false;
          for (int s = 0; s < 24; s++) {
            if (t > tl.y || t >= bestT) break;
            vec3 p = ro + rd * t;
            float d = sdSinglePillar(p, sx, subM);
            if (d < 0.00055) {
              bestT = t;
              bestMat = subM;
              hitPil = true;
              break;
            }
            t += d;
          }
          if (hitPil) bestN = calcPillarNormal(ro + rd * bestT, sx);
        }
      }

      // 4. Top Sculpted Rosewood Crossbeam
      vec2 tb = rayAABB(ro, rd, vec3(-1.08, 1.00, -0.10), vec3(1.08, 1.17, 0.10));
      if (tb.x < tb.y && tb.x < bestT) {
        float t = max(0.001, tb.x);
        bool hitBeam = false;
        for (int s = 0; s < 24; s++) {
          if (t > tb.y || t >= bestT) break;
          vec3 p = ro + rd * t;
          float d = sdTopBeam(p);
          if (d < 0.00055) {
            bestT = t;
            bestMat = MAT_WOOD;
            hitBeam = true;
            break;
          }
          t += d;
        }
        if (hitBeam) bestN = calcTopBeamNormal(ro + rd * bestT);
      }

      // 5. Dynamic Centrifugal Governor System: Brass Eyelet Lug + Braided Leather Cord + Turned Red-Copper Weight!
      float tLug = raySphere(ro, rd, uLugPos, 0.022);
      if (tLug > 0.0 && tLug < bestT) {
        bestT = tLug;
        bestMat = MAT_BRASS_STATIC;
        bestN = normalize((ro + rd * tLug) - uLugPos);
      }

      float tBead = raySphere(ro, rd, uBeadPos, R_BEAD);
      if (tBead > 0.0 && tBead < bestT) {
        bestT = tBead;
        bestMat = MAT_COPPER_BEAD;
        bestN = normalize((ro + rd * tBead) - uBeadPos);
      }
      vec3 neckCenter = uBeadPos - uCordDir * (R_BEAD * 0.92);
      float tNeck = raySphere(ro, rd, neckCenter, 0.021);
      if (tNeck > 0.0 && tNeck < bestT) {
        bestT = tNeck;
        bestMat = MAT_BRASS_STATIC;
        bestN = normalize((ro + rd * tNeck) - neckCenter);
      }

      vec3 capN;
      float capAx;
      float tCord1 = rayCapsule(ro, rd, uLugPos, uMidCordPos, 0.0092, capN, capAx);
      if (tCord1 > 0.0 && tCord1 < bestT) {
        bestT = tCord1;
        bestMat = MAT_CORD;
        bestN = capN;
        bestAux = capAx * 0.5;
      }
      float tCord2 = rayCapsule(ro, rd, uMidCordPos, neckCenter, 0.0092, capN, capAx);
      if (tCord2 > 0.0 && tCord2 < bestT) {
        bestT = tCord2;
        bestMat = MAT_CORD;
        bestN = capN;
        bestAux = 0.5 + capAx * 0.5;
      }
    }

    // 6. Seamless Warm Studio Desk Plane
    if (rd.y < -0.0004) {
      float td = (Y_DESK - ro.y) / rd.y;
      if (td > 0.001 && td < bestT && td < 45.0) {
        bestT = td;
        bestMat = MAT_DESK;
        bestN = vec3(0.0, 1.0, 0.0);
      }
    }

    // --- Shade Primary Hit ---
    vec3 vDir = -rd;
    vec2 screenNorm = (gl_FragCoord.xy / uRes) - vec2(0.5, 0.53);
    float vig = clamp(length(screenNorm * vec2(0.95, 1.05)), 0.0, 1.0);
    vec3 sweepCol = mix(vec3(0.61, 0.575, 0.525), vec3(0.365, 0.34, 0.31), smoothstep(0.05, 0.94, vig));
    vec3 col = sweepCol;

    // Unified deferred surface parameters -> single PBR / Gem / Clearcoat evaluation (prevents HLSL branch explosion!)
    int shadeKind = 0; // 0 = direct col, 1 = metal PBR, 2 = cabochon gem, 3 = rosewood clearcoat
    vec3 hitP = ro + rd * bestT;
    vec3 sN = bestN;
    vec3 sF0 = vec3(0.84, 0.64, 0.34);
    vec3 sPatina = vec3(0.085, 0.056, 0.034);
    float sWear = 0.88;
    float sRough = 0.20;
    float sCavAO = 0.94;
    float sMult = 1.0;
    int sGemKind = 1;
    vec3 woodBase = vec3(0.0);
    float clearFres = 0.0;

    if (bestMat == MAT_DESK && uHasBg == 0) {
      float occ = deskShadowAndAO(hitP);
      float grain = (hash12(floor(hitP.xz * 250.0)) - 0.5) * 0.010;
      float fade = smoothstep(1.8, 6.2, length(hitP.xz));
      col = mix((sweepCol + grain) * occ, sweepCol, fade);
    } else if (bestMat == MAT_FOOT) {
      float ndl = max(0.0, dot(bestN, normalize(vec3(-0.3, 0.8, 0.4))));
      col = vec3(0.032, 0.030, 0.028) * (0.4 + 0.8 * ndl);
    } else if (bestMat == MAT_WOOD) {
      float rough;
      vec3 alb = evalRosewoodAlbedo(hitP, rough);
      vec3 keyL = normalize(vec3(-0.28, 0.86, 0.42));
      float centerAO = mix(0.42, 1.0, smoothstep(0.14, 0.44, length(hitP.xz))) *
                       mix(0.48, 1.0, smoothstep(0.05, 0.22, length(vec2(abs(hitP.x) - 0.90, hitP.z))));
      float diff = max(0.0, dot(bestN, keyL)) * 0.85 + 0.34 * clamp(bestN.y * 0.5 + 0.5, 0.0, 1.0);
      vec3 hKey = normalize(keyL + vDir);
      float spec = pow(max(0.0, dot(bestN, hKey)), 42.0) * (1.0 - rough) * 0.40;
      vec3 woodRoomTint = uHasBg == 1 ? mix(vec3(1.0), clamp(uEnvAvg * 1.55, 0.74, 1.30), 0.24) : vec3(1.0);
      woodBase = alb * diff * centerAO * 2.15 * woodRoomTint + vec3(0.95, 0.88, 0.78) * spec * centerAO;
      float ndv = max(0.0, dot(bestN, vDir));
      clearFres = (0.032 + 0.17 * pow(1.0 - ndv, 5.0)) * smoothstep(-0.15, 0.75, bestN.y);
      shadeKind = 3;
    } else if (bestMat == MAT_BRASS_STATIC) {
      float microTurn = sin(hitP.y * 280.0) * 0.5 + 0.5;
      sF0 = vec3(0.84, 0.64, 0.34);
      sPatina = vec3(0.085, 0.056, 0.034);
      sWear = 0.88;
      sRough = mix(0.16, 0.26, microTurn * 0.45);
      sCavAO = 0.94;
      shadeKind = 1;
    } else if (bestMat == MAT_DRUM) {
      bool rot, finialGem;
      evalCentralBaseRadius(hitP.y, rot, finialGem);

      if (finialGem) {
        sGemKind = 1;
        sCavAO = 0.95;
        shadeKind = 2;
      } else if (!rot) {
        float lathe = sin(hitP.y * 320.0) * 0.5 + 0.5;
        sF0 = vec3(0.86, 0.66, 0.35);
        sPatina = vec3(0.082, 0.054, 0.032);
        float grooveWear = smoothstep(-0.5, 0.3, sin(hitP.y * 55.0));
        sWear = mix(0.68, 0.94, grooveWear);
        sRough = mix(0.14, 0.24, lathe * 0.4);
        sCavAO = 0.92;
        shadeKind = 1;
      } else {
        float th = atan(-hitP.x, hitP.z) - uWheelAngle;
        float metalMix, cavAO;
        int gemKind;
        float h0 = evalRepousseMotif(th, hitP.y, metalMix, gemKind, cavAO);

        float dTh = 0.0014;
        float dY = 0.0006;
        float m1, ao1, m2, ao2;
        int g1, g2;
        float hTh = evalRepousseMotif(th + dTh, hitP.y, m1, g1, ao1);
        float hY = evalRepousseMotif(th, hitP.y + dY, m2, g2, ao2);
        vec3 radDir = normalize(vec3(hitP.x, 0.0, hitP.z) + vec3(1e-6, 0.0, 0.0));
        vec3 tanTheta = vec3(-radDir.z, 0.0, radDir.x);
        float du = dTh * max(0.12, length(hitP.xz));
        sN = normalize(bestN - ((hTh - h0) / du) * 0.88 * tanTheta - ((hY - h0) / dY) * 0.88 * vec3(0.0, 1.0, 0.0));

        if (gemKind != 0) {
          sGemKind = gemKind;
          sCavAO = cavAO;
          shadeKind = 2;
        } else {
          float wear = mix(0.24, 0.96, smoothstep(0.0024, 0.0082, h0)) * smoothstep(0.20, 0.52, cavAO);
          if (hitP.y < -0.360) {
            wear = 0.84;
            cavAO = 0.88;
          }
          vec3 brassF0 = mix(vec3(0.58, 0.40, 0.20), vec3(0.88, 0.67, 0.35), smoothstep(0.25, 0.85, wear));
          vec3 silverF0 = vec3(0.83, 0.80, 0.75);
          sF0 = mix(brassF0, silverF0, metalMix);
          sPatina = mix(vec3(0.115, 0.075, 0.044), vec3(0.068, 0.065, 0.062), metalMix);
          sWear = wear;
          sRough = mix(0.54, 0.135, smoothstep(0.15, 0.92, wear));
          sCavAO = cavAO;
          float dToBead = length(hitP - uBeadPos);
          sMult = mix(0.58, 1.0, smoothstep(R_BEAD * 1.05, R_BEAD * 3.1, dToBead));
          shadeKind = 1;
        }
      }
    } else if (bestMat == MAT_COPPER_BEAD) {
      vec3 localP = hitP - uBeadPos;
      float axial = dot(localP, uCordDir) / R_BEAD;
      float groove1 = exp(-pow((abs(axial) - 0.18) / 0.065, 2.0));
      float groove2 = exp(-pow(axial / 0.045, 2.0));
      float groove = clamp(max(groove1 * 0.75, groove2), 0.0, 1.0);
      sN = normalize(bestN + uCordDir * (axial * groove * 0.38));
      sF0 = vec3(0.90, 0.52, 0.35);
      sPatina = vec3(0.095, 0.045, 0.030);
      sWear = 1.0 - groove * 0.85;
      sRough = mix(0.14, 0.60, groove);
      sCavAO = mix(0.96, 0.38, groove);
      shadeKind = 1;
    } else if (bestMat == MAT_CORD) {
      float twist = 0.5 + 0.5 * sin(bestAux * 95.0 + atan(bestN.z, bestN.x) * 3.0);
      vec3 keyL = normalize(vec3(-0.34, 0.78, 0.52));
      float diff = max(0.0, dot(bestN, keyL)) * 0.8 + 0.35;
      vec3 hKey = normalize(keyL + vDir);
      float sheen = pow(max(0.0, dot(bestN, hKey)), 18.0) * 0.22 * twist;
      vec3 cordBase = mix(vec3(0.045, 0.028, 0.018), vec3(0.115, 0.072, 0.044), twist);
      col = cordBase * diff * 1.8 + vec3(0.85, 0.72, 0.55) * sheen;
    }

    if (shadeKind == 1) {
      col = shadeMetalPBR(sN, vDir, sF0, sPatina, sWear, sRough, sCavAO) * sMult;
    } else if (shadeKind == 2) {
      col = shadeCabochonGem(hitP, sN, vDir, sGemKind, sCavAO);
    } else if (shadeKind == 3) {
      vec3 reflEnv = sampleRoughStudioEnv(reflect(rd, sN), sN, 0.26);
      col = mix(woodBase, reflEnv * 0.48, clearFres);
    }

    vec3 finalSrgb;
    if (uHasBg == 1) {
      // Bypass ACES tonemapping + gamma on real background photo so imported colors stay 100% faithful!
      vec2 screenUV = gl_FragCoord.xy / uRes;
      if (bestMat == MAT_SKY) {
        finalSrgb = sampleRealBg(screenUV, 0.0);
      } else if (bestMat == MAT_DESK) {
        vec3 realBg = sampleRealBg(screenUV, 0.0);
        vec3 hitP = ro + rd * bestT;
        float occ = deskShadowAndAO(hitP);
        float fade = smoothstep(1.8, 5.4, length(hitP.xz));
        occ = mix(occ, 1.0, fade);
        finalSrgb = realBg * mix(1.0, occ, 0.92);
      } else {
        finalSrgb = pow(acesTonemap(col * 1.05), vec3(1.0 / 2.2));
      }
    } else {
      // ACES Filmic Tone Mapping + sRGB Gamma + Sub-LSB Dither
      col = acesTonemap(col * 1.05);
      finalSrgb = pow(col, vec3(1.0 / 2.2));
    }
    float dither = (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
    fragColor = vec4(clamp(finalSrgb + dither, 0.0, 1.0), 1.0);
  }`;

  let gl = null;
  let glProg = null;
  let glVao = null;
  let glUniforms = null;
  let glIsSoftware = false;
  let ctx2d = null;

  function compileShader(context, type, src) {
    const sh = context.createShader(type);
    context.shaderSource(sh, src);
    context.compileShader(sh);
    if (!context.getShaderParameter(sh, context.COMPILE_STATUS)) {
      context.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function initRenderer() {
    try {
      gl = stage.getContext('webgl2', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: false
      });
    } catch {
      gl = null;
    }

    if (gl) {
      try {
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        const rendererStr = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
        glIsSoftware = /SwiftShader|Software|llvmpipe|Basic Render/i.test(rendererStr);
      } catch {
        glIsSoftware = false;
      }
      const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
      if (vs && fs) {
        const prog = gl.createProgram();
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.linkProgram(prog);
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        if (gl.getProgramParameter(prog, gl.LINK_STATUS)) {
          glProg = prog;
          glVao = gl.createVertexArray();
          glUniforms = {
            uRes: gl.getUniformLocation(prog, 'uRes'),
            uCamPos: gl.getUniformLocation(prog, 'uCamPos'),
            uCamRight: gl.getUniformLocation(prog, 'uCamRight'),
            uCamUp: gl.getUniformLocation(prog, 'uCamUp'),
            uCamFwd: gl.getUniformLocation(prog, 'uCamFwd'),
            uTanHalfFov: gl.getUniformLocation(prog, 'uTanHalfFov'),
            uWheelAngle: gl.getUniformLocation(prog, 'uWheelAngle'),
            uLugPos: gl.getUniformLocation(prog, 'uLugPos'),
            uMidCordPos: gl.getUniformLocation(prog, 'uMidCordPos'),
            uBeadPos: gl.getUniformLocation(prog, 'uBeadPos'),
            uCordDir: gl.getUniformLocation(prog, 'uCordDir'),
            uHasBg: gl.getUniformLocation(prog, 'uHasBg'),
            uBgSharp: gl.getUniformLocation(prog, 'uBgSharp'),
            uBgBlur: gl.getUniformLocation(prog, 'uBgBlur'),
            uBgBlurAmt: gl.getUniformLocation(prog, 'uBgBlurAmt'),
            uBgUv: gl.getUniformLocation(prog, 'uBgUv'),
            uObjTrans: gl.getUniformLocation(prog, 'uObjTrans'),
            uEnvAvg: gl.getUniformLocation(prog, 'uEnvAvg'),
            uEnvTop: gl.getUniformLocation(prog, 'uEnvTop'),
            uEnvBot: gl.getUniformLocation(prog, 'uEnvBot')
          };
          return;
        }
        gl.deleteProgram(prog);
      }
      gl = null;
    }
    ctx2d = stage.getContext('2d');
  }

  stage.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  });
  stage.addEventListener('webglcontextrestored', () => {
    initRenderer();
    resizeStage();
    requestFrame();
  });

  function resizeStage() {
    viewWidth = Math.max(1, window.innerWidth || document.documentElement.clientWidth || 1280);
    viewHeight = Math.max(1, window.innerHeight || document.documentElement.clientHeight || 800);
    const rawDpr = Math.min(window.devicePixelRatio || 1, glIsSoftware ? 1 : 2);
    // Guard total pixel area strictly <= 8.0 MP (R186)
    const maxScale = Math.sqrt((glIsSoftware ? 1_100_000 : 8_000_000) / (viewWidth * viewHeight));
    pixelRatio = Math.min(rawDpr, maxScale);
    const pw = Math.max(1, Math.round(viewWidth * pixelRatio));
    const ph = Math.max(1, Math.round(viewHeight * pixelRatio));
    if (stage.width !== pw || stage.height !== ph) {
      stage.width = pw;
      stage.height = ph;
    }
    updateCamera();
  }

  function renderWebGL() {
    const gov = governorPositions();
    gl.viewport(0, 0, stage.width, stage.height);
    gl.useProgram(glProg);
    gl.bindVertexArray(glVao);
    gl.uniform2f(glUniforms.uRes, stage.width, stage.height);
    gl.uniform3fv(glUniforms.uCamPos, camState.pos);
    gl.uniform3fv(glUniforms.uCamRight, camState.right);
    gl.uniform3fv(glUniforms.uCamUp, camState.up);
    gl.uniform3fv(glUniforms.uCamFwd, camState.fwd);
    gl.uniform1f(glUniforms.uTanHalfFov, camState.tanHalfFov);
    gl.uniform1f(glUniforms.uWheelAngle, wheelAngle);
    gl.uniform3fv(glUniforms.uLugPos, gov.lug);
    gl.uniform3fv(glUniforms.uMidCordPos, gov.mid);
    gl.uniform3fv(glUniforms.uBeadPos, gov.bead);
    gl.uniform3fv(glUniforms.uCordDir, gov.dir);
    if (backdrop) {
      backdrop.bindWebGLTextures(gl, 0, 1);
      const bu = backdrop.getWebGLUniforms(viewWidth, viewHeight);
      gl.uniform1i(glUniforms.uHasBg, bu.active);
      gl.uniform1i(glUniforms.uBgSharp, 0);
      gl.uniform1i(glUniforms.uBgBlur, 1);
      gl.uniform1f(glUniforms.uBgBlurAmt, bu.blur);
      gl.uniform4fv(glUniforms.uBgUv, bu.uvTrans);
      gl.uniform4fv(glUniforms.uObjTrans, bu.objTrans);
      gl.uniform3fv(glUniforms.uEnvAvg, bu.envAvg);
      gl.uniform3fv(glUniforms.uEnvTop, bu.envTop);
      gl.uniform3fv(glUniforms.uEnvBot, bu.envBot);
    } else {
      gl.uniform1i(glUniforms.uHasBg, 0);
      gl.uniform4f(glUniforms.uObjTrans, 0, 0, 1, 0);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function renderCanvas2DFallback() {
    if (!ctx2d) return;
    ctx2d.save();
    ctx2d.scale(pixelRatio, pixelRatio);

    const hasRealBg = Boolean(backdrop && backdrop.draw2DBackground(ctx2d, viewWidth, viewHeight, false));
    if (!hasRealBg) {
      const bgGrad = ctx2d.createRadialGradient(
        viewWidth * 0.48, viewHeight * 0.45, viewHeight * 0.06,
        viewWidth * 0.5, viewHeight * 0.5, Math.max(viewWidth, viewHeight) * 0.76
      );
      bgGrad.addColorStop(0, '#dbd4c8');
      bgGrad.addColorStop(1, '#a59d91');
      ctx2d.fillStyle = bgGrad;
      ctx2d.fillRect(0, 0, viewWidth, viewHeight);
    } else {
      const pose = backdrop.getPose();
      ctx2d.translate(viewWidth * (0.5 + pose.objX), viewHeight * (0.5 + pose.objY));
      ctx2d.scale(pose.objScale, pose.objScale);
      ctx2d.translate(-viewWidth * 0.5, -viewHeight * 0.5);
    }

    const gov = governorPositions();
    const beadBehind = gov.bead[2] < -0.05;

    const drawGovernor2D = () => {
      const [lx, ly] = worldToScreen(gov.lug[0], gov.lug[1], gov.lug[2]);
      const [mx, my] = worldToScreen(gov.mid[0], gov.mid[1], gov.mid[2]);
      const [bx, by, bScale] = worldToScreen(gov.bead[0], gov.bead[1], gov.bead[2]);
      ctx2d.strokeStyle = '#3b2618';
      ctx2d.lineWidth = 3;
      ctx2d.lineCap = 'round';
      ctx2d.beginPath();
      ctx2d.moveTo(lx, ly);
      ctx2d.quadraticCurveTo(mx, my, bx, by);
      ctx2d.stroke();

      const br = Math.max(6, R_BEAD * bScale);
      const cg = ctx2d.createRadialGradient(bx - br * 0.3, by - br * 0.32, br * 0.1, bx, by, br);
      cg.addColorStop(0, '#f3bfa0');
      cg.addColorStop(0.45, '#b86843');
      cg.addColorStop(1, '#432012');
      ctx2d.fillStyle = cg;
      ctx2d.beginPath();
      ctx2d.arc(bx, by, br, 0, Math.PI * 2);
      ctx2d.fill();
    };

    if (beadBehind) drawGovernor2D();

    // Rosewood stand & plinth
    const [pL, pT] = worldToScreen(-1.0, -0.78, 0.45);
    const [pR, pB] = worldToScreen(1.0, -1.03, 0.45);
    ctx2d.fillStyle = 'rgba(20, 16, 12, 0.25)';
    ctx2d.beginPath();
    ctx2d.roundRect(pL - 10, pT + 8, (pR - pL) + 20, Math.max(24, pB - pT + 10), 14);
    ctx2d.fill();

    ctx2d.fillStyle = '#3f2017';
    ctx2d.beginPath();
    ctx2d.roundRect(pL, pT, pR - pL, Math.max(22, pB - pT), 10);
    ctx2d.fill();

    for (const sx of [-0.90, 0.90]) {
      const [x0, y0] = worldToScreen(sx, 1.05, 0);
      const [x1, y1] = worldToScreen(sx, -0.78, 0);
      ctx2d.strokeStyle = '#47251a';
      ctx2d.lineWidth = 12;
      ctx2d.beginPath();
      ctx2d.moveTo(x0, y0);
      ctx2d.lineTo(x1, y1);
      ctx2d.stroke();
    }
    const [tL, tY] = worldToScreen(-1.04, 1.08, 0);
    const [tR] = worldToScreen(1.04, 1.08, 0);
    ctx2d.strokeStyle = '#4b271c';
    ctx2d.lineWidth = 14;
    ctx2d.beginPath();
    ctx2d.moveTo(tL, tY);
    ctx2d.lineTo(tR, tY);
    ctx2d.stroke();

    // Central spindle & antique brass prayer drum
    const [spX, spTop] = worldToScreen(0, 1.33, 0);
    const [, spBot] = worldToScreen(0, -0.78, 0);
    ctx2d.strokeStyle = '#b98f49';
    ctx2d.lineWidth = 8;
    ctx2d.beginPath();
    ctx2d.moveTo(spX, spTop);
    ctx2d.lineTo(spX, spBot);
    ctx2d.stroke();

    const [dL, dTop] = worldToScreen(-R_DRUM, 0.66, 0.2);
    const [dR, dBot] = worldToScreen(R_DRUM, -0.36, 0.2);
    const dg = ctx2d.createLinearGradient(dL, 0, dR, 0);
    dg.addColorStop(0, '#4f361b');
    dg.addColorStop(0.28, '#d4aa5d');
    dg.addColorStop(0.52, '#a47937');
    dg.addColorStop(0.82, '#694a24');
    dg.addColorStop(1, '#392612');
    ctx2d.fillStyle = dg;
    ctx2d.beginPath();
    ctx2d.roundRect(dL, dTop, dR - dL, dBot - dTop, 12);
    ctx2d.fill();

    // Rotating medallion accents in 2D fallback
    const midY = (dTop + dBot) * 0.5;
    const halfW = (dR - dL) * 0.5;
    const cx = (dL + dR) * 0.5;
    for (let k = 0; k < 8; k++) {
      const a = wheelAngle + (k * Math.PI * 2) / 8;
      if (Math.cos(a) > 0.08) {
        const mx = cx - Math.sin(a) * halfW * 0.88;
        ctx2d.fillStyle = k % 2 === 0 ? '#3a7a72' : '#8b3a2e';
        ctx2d.beginPath();
        ctx2d.arc(mx, midY, Math.max(4, 9 * Math.cos(a)), 0, Math.PI * 2);
        ctx2d.fill();
      }
    }

    if (!beadBehind) drawGovernor2D();
    ctx2d.restore();
  }

  function drawScene() {
    if (gl && glProg) renderWebGL();
    else renderCanvas2DFallback();
  }

  // --- Animation Loop with True Idle Power Sleep (0% CPU/GPU at Rest) ---
  let rafId = 0;
  let lastFrameMs = 0;

  function tick(nowMs) {
    rafId = 0;
    if (document.visibilityState === 'hidden') {
      lastFrameMs = 0;
      return;
    }
    const dt = lastFrameMs > 0 ? (nowMs - lastFrameMs) * 0.001 : 1 / 60;
    lastFrameMs = nowMs;

    stepPhysics(dt);
    drawScene();

    if (isMotionActive()) {
      rafId = __scheduleNextTick(tick);
    } else {
      lastFrameMs = 0;
      scheduleAudioIdleSuspend();
    }
  }

  function requestFrame() {
    if (rafId || document.visibilityState === 'hidden') return;
    rafId = requestAnimationFrame(tick);
  }

  window.addEventListener('resize', () => {
    resizeStage();
    drawScene();
    requestFrame();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      lastFrameMs = 0;
      if (audioCtx && audioCtx.state === 'running') {
        if (spindleNodes) spindleNodes.masterGain.gain.setValueAtTime(0.0, audioCtx.currentTime);
        audioCtx.suspend().catch(() => {});
      }
    } else {
      resizeStage();
      drawScene();
      requestFrame();
    }
  });

  window.addEventListener('pagehide', () => {
    clearTimeout(chromeTimer);
    clearTimeout(toastTimer);
    clearTimeout(audioSuspendTimer);
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (audioCtx && audioCtx.state !== 'closed') {
      audioCtx.close().catch(() => {});
      audioCtx = null;
      spindleNodes = null;
    }
  });

  // Boot sequence
  translate();
  initRenderer();
  resizeStage();
  drawScene();
  scheduleChromeHide(3200);
  if (isMotionActive()) requestFrame();
})();
