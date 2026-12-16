(() => {
  "use strict";

  const RAMP = " .,:;irsXA253hMHGS#9B&@";
  const RAMP_MAX = RAMP.length - 1;
  const MIST_CHARS = [".", ",", ":", "·", "'", "`"];
  const FONT_FAMILY =
    'ui-monospace, "Cascadia Mono", "SFMono-Regular", Consolas, "Liberation Mono", Menlo, monospace';
  const REVEAL_DURATION = 2.8;
  const AURA_RADIUS = 5.5;
  const PULSE_DURATION = 1.35;
  const PULSE_SPEED = 48;

  const DEFAULTS = {
    contrast: 1.16,
    brightness: 0.01,
    saturation: 1.0,
    threshold: 0.025,
    density: 180,
    shimmer: 1.0,
    aura: 0.78,
    rim: 0.45,
    tone: "photo",
  };

  const state = { ...DEFAULTS };

  // 6-bit-per-channel quantized RGB LUT (zero per-cell string allocations in rAF)
  const COLOR_CACHE = new Array(262144);
  function getRgbStyle(r, g, b) {
    const r6 = clamp(r | 0, 0, 255) >> 2;
    const g6 = clamp(g | 0, 0, 255) >> 2;
    const b6 = clamp(b | 0, 0, 255) >> 2;
    const key = (r6 << 12) | (g6 << 6) | b6;
    let cached = COLOR_CACHE[key];
    if (!cached) {
      const qr = Math.min(255, r6 * 4 + (r6 >> 4));
      const qg = Math.min(255, g6 * 4 + (g6 >> 4));
      const qb = Math.min(255, b6 * 4 + (b6 >> 4));
      cached = `rgb(${qr},${qg},${qb})`;
      COLOR_CACHE[key] = cached;
    }
    return cached;
  }

  const TONE_GLOW_RGBA = {
    photo: "255,214,170",
    golden: "255,205,135",
    rose: "255,185,195",
    noir: "255,255,255",
  };

  const canvas = document.getElementById("ascii-canvas");
  const ctx = canvas.getContext("2d", { alpha: false });
  const bloomCanvas = document.createElement("canvas");
  const bloomCtx = bloomCanvas.getContext("2d", { alpha: false });

  const panel = document.getElementById("tuning-panel");
  const cornerToggle = document.getElementById("corner-toggle");
  const resetBtn = document.getElementById("reset-btn");
  const toneBtns = Array.from(document.querySelectorAll(".tone-btn"));

  const controls = {
    contrast: {
      input: document.getElementById("ctrl-contrast"),
      val: document.getElementById("val-contrast"),
      fmt: (v) => v.toFixed(2),
    },
    brightness: {
      input: document.getElementById("ctrl-brightness"),
      val: document.getElementById("val-brightness"),
      fmt: (v) => (v >= 0 ? `+${v.toFixed(2)}` : v.toFixed(2)),
    },
    saturation: {
      input: document.getElementById("ctrl-saturation"),
      val: document.getElementById("val-saturation"),
      fmt: (v) => v.toFixed(2),
    },
    threshold: {
      input: document.getElementById("ctrl-threshold"),
      val: document.getElementById("val-threshold"),
      fmt: (v) => v.toFixed(3),
    },
    density: {
      input: document.getElementById("ctrl-density"),
      val: document.getElementById("val-density"),
      fmt: (v) => String(Math.round(v)),
    },
    shimmer: {
      input: document.getElementById("ctrl-shimmer"),
      val: document.getElementById("val-shimmer"),
      fmt: (v) => v.toFixed(2),
    },
    aura: {
      input: document.getElementById("ctrl-aura"),
      val: document.getElementById("val-aura"),
      fmt: (v) => v.toFixed(2),
    },
    rim: {
      input: document.getElementById("ctrl-rim"),
      val: document.getElementById("val-rim"),
      fmt: (v) => v.toFixed(2),
    },
  };

  // Portrait source pixel buffer
  let srcPixels = null;
  let imgW = 0;
  let imgH = 0;
  let loadErrorMsg = "";

  // Grid geometry & cached color/luminance maps
  let cols = state.density;
  let rows = 0;
  let charRatio = 0.6;
  const lineRatio = 1.02;
  let cellW = 0;
  let cellH = 0;
  let fontSize = 10;
  let gridW = 0;
  let gridH = 0;

  let baseR = null;
  let baseG = null;
  let baseB = null;
  let baseLum = null;

  let adjR = null;
  let adjG = null;
  let adjB = null;
  let adjLum = null;

  let edgeMag = null;
  let silDist = null;
  let auraR = null;
  let auraG = null;
  let auraB = null;

  let cellHash = null;
  let colStagger = null;
  let activeMinRow = 0;
  let activeMaxRow = 0;

  // Viewport & HiDPI state
  let viewW = window.innerWidth;
  let viewH = window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 3);
  let bloomW = 160;
  let bloomH = 90;

  // Animation & interaction state
  let revealStart = 0;
  let lastFrameTime = performance.now();

  let zoom = 1;
  let targetZoom = 1;
  let panX = 0;
  let panY = 0;
  let targetPanX = 0;
  let targetPanY = 0;

  let isDragging = false;
  let pointerDownX = 0;
  let pointerDownY = 0;
  let dragLastX = 0;
  let dragLastY = 0;
  let dragDistance = 0;

  let mouseClientX = -9999;
  let mouseClientY = -9999;
  let pointerInside = false;
  let hoverAlpha = 0;
  let parallaxX = 0;
  let parallaxY = 0;

  const pulseWaves = [];
  let cornerHideTimer = 0;
  let keyHToggledDown = false;

  // Ambient floating aura motes framing the portrait
  const motes = Array.from({ length: 58 }, (_, i) => {
    const a = (Math.sin(i * 78.233) * 43758.5453) % 1;
    const b = (Math.sin(i * 19.913) * 24634.6345) % 1;
    const c = (Math.sin(i * 45.164) * 18423.1923) % 1;
    return {
      x: Math.abs(a),
      y: Math.abs(b),
      z: 0.35 + Math.abs(c) * 0.65,
      speed: 0.012 + Math.abs(a * b) * 0.022,
      phase: Math.abs(c) * Math.PI * 2,
      size: 0.7 + Math.abs(b) * 1.35,
    };
  });

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function hash2D(c, r) {
    const n = Math.sin(c * 127.1 + r * 311.7) * 43758.5453123;
    return n - Math.floor(n);
  }

  function measureFontRatio() {
    const refSize = 40;
    ctx.font = `500 ${refSize}px ${FONT_FAMILY}`;
    const w = ctx.measureText("M").width;
    if (w > 0) charRatio = w / refSize;
  }

  function resizeCanvas() {
    viewW = window.innerWidth;
    viewH = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);

    bloomW = Math.max(120, Math.round(viewW / 6));
    bloomH = Math.max(80, Math.round(viewH / 6));
    bloomCanvas.width = bloomW;
    bloomCanvas.height = bloomH;

    layoutGrid();
  }

  function layoutGrid() {
    if (!imgW || !imgH || !cols || !rows) return;
    const maxW = viewW * 0.9;
    const maxH = viewH * 0.92;
    fontSize = Math.min(maxW / (cols * charRatio), maxH / (rows * lineRatio));
    cellW = fontSize * charRatio;
    cellH = fontSize * lineRatio;
    gridW = cols * cellW;
    gridH = rows * cellH;
  }

  function samplePortraitGrid() {
    if (!srcPixels) return;
    cols = Math.round(state.density);
    const cellAspect = charRatio / lineRatio;
    rows = Math.max(1, Math.round(cols * cellAspect * (imgH / imgW)));

    const total = cols * rows;
    baseR = new Float32Array(total);
    baseG = new Float32Array(total);
    baseB = new Float32Array(total);
    baseLum = new Float32Array(total);

    adjR = new Float32Array(total);
    adjG = new Float32Array(total);
    adjB = new Float32Array(total);
    adjLum = new Float32Array(total);

    edgeMag = new Float32Array(total);
    silDist = new Float32Array(total);
    auraR = new Float32Array(total);
    auraG = new Float32Array(total);
    auraB = new Float32Array(total);

    cellHash = new Float32Array(total);
    colStagger = new Float32Array(cols);

    for (let c = 0; c < cols; c++) {
      colStagger[c] =
        0.065 * Math.sin(c * 0.085) +
        0.04 * Math.cos(c * 0.21 + 0.9) +
        0.025 * Math.sin(c * 0.43 - 0.5);
    }

    activeMinRow = rows - 1;
    activeMaxRow = 0;

    for (let r = 0; r < rows; r++) {
      const y0 = Math.floor((r * imgH) / rows);
      const y1 = Math.max(y0 + 1, Math.floor(((r + 1) * imgH) / rows));

      for (let c = 0; c < cols; c++) {
        const x0 = Math.floor((c * imgW) / cols);
        const x1 = Math.max(x0 + 1, Math.floor(((c + 1) * imgW) / cols));

        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let count = 0;
        for (let y = y0; y < y1; y++) {
          const rowOffset = y * imgW * 4;
          for (let x = x0; x < x1; x++) {
            const p = rowOffset + x * 4;
            const a = srcPixels[p + 3] / 255;
            if (a > 0) {
              sumR += (srcPixels[p] / 255) * a;
              sumG += (srcPixels[p + 1] / 255) * a;
              sumB += (srcPixels[p + 2] / 255) * a;
            }
            count++;
          }
        }

        const idx = r * cols + c;
        const inv = count > 0 ? 1 / count : 0;
        const rAvg = sumR * inv;
        const gAvg = sumG * inv;
        const bAvg = sumB * inv;
        const lumAvg = 0.2126 * rAvg + 0.7152 * gAvg + 0.0722 * bAvg;

        baseR[idx] = rAvg;
        baseG[idx] = gAvg;
        baseB[idx] = bAvg;
        baseLum[idx] = lumAvg;
        cellHash[idx] = hash2D(c, r);

        if (lumAvg > 0.02) {
          if (r < activeMinRow) activeMinRow = r;
          if (r > activeMaxRow) activeMaxRow = r;
        }
      }
    }

    if (activeMaxRow <= activeMinRow) {
      activeMinRow = 0;
      activeMaxRow = rows - 1;
    }

    updateAdjustedColors();
    layoutGrid();
  }

  function computeSilhouetteAndEdges() {
    const dx = charRatio / lineRatio;
    const dy = 1.0;
    const dDiag = Math.hypot(dx, dy);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        if (adjLum[idx] > 0.01) {
          silDist[idx] = 0;
          auraR[idx] = adjR[idx];
          auraG[idx] = adjG[idx];
          auraB[idx] = adjB[idx];
        } else {
          silDist[idx] = 999;
          auraR[idx] = 0;
          auraG[idx] = 0;
          auraB[idx] = 0;
        }

        if (r === 0 || r === rows - 1 || c === 0 || c === cols - 1 || adjLum[idx] <= 0) {
          edgeMag[idx] = 0;
          continue;
        }

        const tl = adjLum[(r - 1) * cols + (c - 1)];
        const tc = adjLum[(r - 1) * cols + c];
        const tr = adjLum[(r - 1) * cols + (c + 1)];
        const ml = adjLum[r * cols + (c - 1)];
        const mr = adjLum[r * cols + (c + 1)];
        const bl = adjLum[(r + 1) * cols + (c - 1)];
        const bc = adjLum[(r + 1) * cols + c];
        const br = adjLum[(r + 1) * cols + (c + 1)];

        const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
        const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
        edgeMag[idx] = clamp(Math.hypot(gx, gy) * 0.55, 0, 1);
      }
    }

    const relax = (idx, nIdx, stepCost) => {
      const nd = silDist[nIdx] + stepCost;
      if (nd < silDist[idx]) {
        silDist[idx] = nd;
        auraR[idx] = auraR[nIdx];
        auraG[idx] = auraG[nIdx];
        auraB[idx] = auraB[nIdx];
      }
    };

    // Propagate distance and nearest-edge photo color outward for colored aura mist
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        if (silDist[idx] === 0) continue;
        if (c > 0) relax(idx, idx - 1, dx);
        if (r > 0) {
          relax(idx, idx - cols, dy);
          if (c > 0) relax(idx, idx - cols - 1, dDiag);
          if (c < cols - 1) relax(idx, idx - cols + 1, dDiag);
        }
      }
    }

    for (let r = rows - 1; r >= 0; r--) {
      for (let c = cols - 1; c >= 0; c--) {
        const idx = r * cols + c;
        if (silDist[idx] === 0) continue;
        if (c < cols - 1) relax(idx, idx + 1, dx);
        if (r < rows - 1) {
          relax(idx, idx + cols, dy);
          if (c > 0) relax(idx, idx + cols - 1, dDiag);
          if (c < cols - 1) relax(idx, idx + cols + 1, dDiag);
        }
      }
    }
  }

  function updateAdjustedColors() {
    if (!baseLum) return;
    const { contrast, brightness, saturation, threshold, tone } = state;
    const invSpan = 1 / Math.max(0.01, 1 - threshold);

    for (let i = 0; i < baseLum.length; i++) {
      const rawL = baseLum[i];
      if (rawL <= 0.004) {
        adjLum[i] = 0;
        adjR[i] = 0;
        adjG[i] = 0;
        adjB[i] = 0;
        continue;
      }

      // Blend lightly with warm highlight channel so rose-gold skin reads crisply without flattening eyes/lashes
      const warmCh = clamp(baseR[i] * 0.44 + baseG[i] * 0.48 + baseB[i] * 0.08, 0, 1);
      const glyphLum = rawL * 0.6 + warmCh * 0.4;
      const edgeGate = clamp((rawL - 0.004) / 0.03, 0, 1);
      let v = (glyphLum - 0.5) * contrast + 0.5 + brightness * edgeGate;
      v = clamp(v, 0, 1);

      if (v <= threshold) {
        adjLum[i] = 0;
        adjR[i] = 0;
        adjG[i] = 0;
        adjB[i] = 0;
        continue;
      }

      const outL = clamp((v - threshold) * invSpan, 0, 1);
      adjLum[i] = outL;

      if (tone === "noir") {
        adjR[i] = outL;
        adjG[i] = outL;
        adjB[i] = outL;
        continue;
      }

      // Scale original photo RGB cleanly to match lifted luminance while keeping warm hues faithful
      const scale = outL / Math.max(rawL, 1e-4);
      let r = baseR[i] * scale;
      let g = baseG[i] * scale;
      let b = baseB[i] * scale;

      // Soft proportional shoulder if a bright warm channel exceeds 1.0 (avoids orange/cyan shifts)
      const maxC = Math.max(r, g, b);
      if (maxC > 1.0) {
        const s = 1.0 / maxC;
        const knee = clamp((maxC - 1.0) * 0.25, 0, 0.35);
        r = r * s * (1 - knee) + outL * knee;
        g = g * s * (1 - knee) + outL * knee;
        b = b * s * (1 - knee) + outL * knee;
      }

      // Apply saturation slider around adjusted luminance
      r = clamp(outL + (r - outL) * saturation, 0, 1);
      g = clamp(outL + (g - outL) * saturation, 0, 1);
      b = clamp(outL + (b - outL) * saturation, 0, 1);

      // Optional subtle artistic photo-tint modes
      if (tone === "golden") {
        r = clamp(r * 1.08 + outL * 0.04, 0, 1);
        g = clamp(g * 1.01 + outL * 0.01, 0, 1);
        b = clamp(b * 0.84, 0, 1);
      } else if (tone === "rose") {
        r = clamp(r * 1.08 + outL * 0.05, 0, 1);
        g = clamp(g * 0.93, 0, 1);
        b = clamp(b * 1.01 + outL * 0.03, 0, 1);
      }

      adjR[i] = r;
      adjG[i] = g;
      adjB[i] = b;
    }

    computeSilhouetteAndEdges();
  }

  function triggerReveal() {
    revealStart = performance.now();
  }

  function spawnPulse(clientX, clientY) {
    const halfGridW = gridW * 0.5;
    const halfGridH = gridH * 0.5;
    const centerX = viewW * 0.5 + panX + parallaxX;
    const centerY = viewH * 0.5 + panY + parallaxY;
    const col = ((clientX - centerX) / zoom + halfGridW) / cellW;
    const row = ((clientY - centerY) / zoom + halfGridH) / cellH;

    pulseWaves.push({
      col,
      row,
      start: performance.now(),
    });
    if (pulseWaves.length > 6) pulseWaves.shift();
  }

  function syncControlsUI() {
    for (const key of Object.keys(controls)) {
      const { input, val, fmt } = controls[key];
      if (!input || !val) continue;
      input.value = String(state[key]);
      val.textContent = fmt(state[key]);
    }
    for (const btn of toneBtns) {
      btn.classList.toggle("active", btn.dataset.tone === state.tone);
    }
  }

  function bindControls() {
    for (const key of Object.keys(controls)) {
      const { input, val, fmt } = controls[key];
      if (!input || !val) continue;
      input.addEventListener("input", () => {
        const num = parseFloat(input.value);
        state[key] = num;
        val.textContent = fmt(num);
        if (key === "density") {
          samplePortraitGrid();
        } else if (
          key === "contrast" ||
          key === "brightness" ||
          key === "saturation" ||
          key === "threshold"
        ) {
          updateAdjustedColors();
        }
      });
    }

    for (const btn of toneBtns) {
      btn.addEventListener("click", () => {
        state.tone = btn.dataset.tone;
        for (const b of toneBtns) {
          b.classList.toggle("active", b === btn);
        }
        updateAdjustedColors();
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        Object.assign(state, DEFAULTS);
        syncControlsUI();
        samplePortraitGrid();
      });
    }
  }

  function resetView() {
    targetZoom = 1;
    targetPanX = 0;
    targetPanY = 0;
  }

  function zoomAt(clientX, clientY, nextZoom) {
    nextZoom = clamp(nextZoom, 0.5, 6.0);
    const offsetX = clientX - viewW / 2;
    const offsetY = clientY - viewH / 2;
    const ratio = nextZoom / targetZoom;
    targetPanX = offsetX - (offsetX - targetPanX) * ratio;
    targetPanY = offsetY - (offsetY - targetPanY) * ratio;
    targetZoom = nextZoom;
  }

  function togglePanel(forceOpen) {
    if (!panel) return;
    const isHidden = panel.hasAttribute("hidden") || panel.style.display === "none";
    const shouldOpen = forceOpen !== undefined ? forceOpen : isHidden;
    if (shouldOpen) {
      panel.removeAttribute("hidden");
      panel.style.display = "flex";
      panel.setAttribute("aria-hidden", "false");
      if (cornerToggle) {
        cornerToggle.classList.remove("visible");
        cornerToggle.setAttribute("hidden", "");
      }
    } else {
      panel.setAttribute("hidden", "");
      panel.style.display = "none";
      panel.setAttribute("aria-hidden", "true");
      if (cornerToggle) cornerToggle.removeAttribute("hidden");
    }
  }

  function flashCornerToggle() {
    if (!cornerToggle || !panel || !panel.hasAttribute("hidden")) return;
    cornerToggle.classList.add("visible");
    clearTimeout(cornerHideTimer);
    cornerHideTimer = setTimeout(() => {
      if (!cornerToggle.matches(":hover")) {
        cornerToggle.classList.remove("visible");
      }
    }, 2200);
  }

  function bindInteractions() {
    canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        let dy = e.deltaY;
        if (e.deltaMode === 1) dy *= 16;
        else if (e.deltaMode === 2) dy *= 400;
        const sensitivity = e.ctrlKey ? 0.009 : 0.0022;
        const factor = Math.exp(-dy * sensitivity);
        zoomAt(e.clientX, e.clientY, targetZoom * factor);
      },
      { passive: false }
    );

    canvas.addEventListener("dblclick", (e) => {
      if (targetZoom > 1.25 || Math.hypot(targetPanX, targetPanY) > 40) {
        resetView();
      } else {
        zoomAt(e.clientX, e.clientY, 2.4);
      }
    });

    canvas.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      canvas.focus({ preventScroll: true });
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;
      dragDistance = 0;
      isDragging = true;
      dragLastX = e.clientX;
      dragLastY = e.clientY;
      canvas.classList.add("dragging");
      canvas.setPointerCapture(e.pointerId);
    });

    canvas.addEventListener("pointermove", (e) => {
      mouseClientX = e.clientX;
      mouseClientY = e.clientY;
      pointerInside = true;
      flashCornerToggle();

      if (isDragging) {
        const dx = e.clientX - dragLastX;
        const dy = e.clientY - dragLastY;
        dragDistance = Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY);
        const maxPanX = Math.max(viewW * 0.4, gridW * targetZoom * 0.55);
        const maxPanY = Math.max(viewH * 0.4, gridH * targetZoom * 0.55);
        targetPanX = clamp(targetPanX + dx, -maxPanX, maxPanX);
        targetPanY = clamp(targetPanY + dy, -maxPanY, maxPanY);
        dragLastX = e.clientX;
        dragLastY = e.clientY;
      }
    });

    const endDrag = (e) => {
      if (!isDragging) return;
      if (e.button === 0 && dragDistance < 6) {
        spawnPulse(e.clientX, e.clientY);
      }
      isDragging = false;
      canvas.classList.remove("dragging");
      if (canvas.hasPointerCapture(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }
    };

    canvas.addEventListener("pointerup", endDrag);
    canvas.addEventListener("pointercancel", endDrag);

    canvas.addEventListener("pointerleave", () => {
      pointerInside = false;
    });

    if (cornerToggle) {
      cornerToggle.addEventListener("click", () => togglePanel(true));
    }

    window.addEventListener(
      "keydown",
      (e) => {
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        const key = (e.key || "").toLowerCase();

        if (e.code === "KeyH" || key === "h") {
          if (e.repeat) return;
          e.preventDefault();
          keyHToggledDown = true;
          togglePanel();
        } else if (key === "escape" && panel && !panel.hasAttribute("hidden")) {
          togglePanel(false);
        } else if (e.code === "KeyR" || key === "r") {
          if (e.repeat) return;
          triggerReveal();
        } else if (key === "+" || key === "=" || e.code === "NumpadAdd") {
          e.preventDefault();
          zoomAt(viewW * 0.5, viewH * 0.5, targetZoom * 1.25);
        } else if (key === "-" || key === "_" || e.code === "NumpadSubtract") {
          e.preventDefault();
          zoomAt(viewW * 0.5, viewH * 0.5, targetZoom * 0.8);
        } else if (key === "0" || e.code === "Numpad0") {
          if (e.repeat) return;
          resetView();
        }
      },
      true
    );

    window.addEventListener(
      "keyup",
      (e) => {
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        const key = (e.key || "").toLowerCase();
        if (e.code === "KeyH" || key === "h") {
          if (keyHToggledDown) {
            keyHToggledDown = false;
            return;
          }
          e.preventDefault();
          togglePanel();
        }
      },
      true
    );

    window.addEventListener("resize", resizeCanvas);
  }

  function renderMotes(now, dt, revealProgress, centerX, centerY, glowRgb) {
    const aura = state.aura;
    if (aura <= 0.02) return;

    const parallaxScale = 1 / Math.max(1, zoom);
    const fadeIn = clamp(revealProgress * 1.4, 0, 1);

    for (let i = 0; i < motes.length; i++) {
      const m = motes[i];
      m.y -= m.speed * dt;
      if (m.y < -0.05) m.y = 1.05;

      const driftX = Math.sin(now * 0.00055 + m.phase) * 0.014;
      const px =
        (m.x + driftX) * viewW +
        parallaxX * (0.6 + m.z * 1.1) * parallaxScale;
      const py = m.y * viewH + parallaxY * (0.6 + m.z * 1.1) * parallaxScale;

      const dxFace = (px - centerX) / (gridW * 0.22 * zoom || 180);
      const dyFace = (py - (centerY - gridH * 0.12 * zoom)) / (gridH * 0.24 * zoom || 200);
      const faceClear = clamp(Math.hypot(dxFace, dyFace), 0, 1);
      if (faceClear < 0.55) continue;

      const twinkle = 0.45 + 0.55 * Math.sin(now * 0.002 + m.phase * 3.1);
      const alpha = clamp(0.11 + 0.22 * twinkle, 0, 0.4) * aura * fadeIn * faceClear * m.z;
      if (alpha < 0.02) continue;

      ctx.fillStyle = `rgba(${glowRgb},${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(px, py, m.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function render(now) {
    requestAnimationFrame(render);

    const dt = Math.min(0.05, (now - lastFrameTime) * 0.001);
    lastFrameTime = now;

    const camEase = 1 - Math.exp(-dt * 12);
    zoom += (targetZoom - zoom) * camEase;
    panX += (targetPanX - panX) * camEase;
    panY += (targetPanY - panY) * camEase;
    if (Math.abs(targetZoom - zoom) < 0.0005) zoom = targetZoom;
    if (Math.abs(targetPanX - panX) < 0.1) panX = targetPanX;
    if (Math.abs(targetPanY - panY) < 0.1) panY = targetPanY;

    const hoverTarget = pointerInside ? 1 : 0;
    hoverAlpha += (hoverTarget - hoverAlpha) * (1 - Math.exp(-dt * 8));

    const pScale = pointerInside ? 1 / Math.max(1, zoom) : 0;
    const targetPx = pointerInside ? ((mouseClientX / viewW - 0.5) * 14) * pScale : 0;
    const targetPy = pointerInside ? ((mouseClientY / viewH - 0.5) * 10) * pScale : 0;
    const pEase = 1 - Math.exp(-dt * 6);
    parallaxX += (targetPx - parallaxX) * pEase;
    parallaxY += (targetPy - parallaxY) * pEase;

    for (let i = pulseWaves.length - 1; i >= 0; i--) {
      if ((now - pulseWaves[i].start) * 0.001 > PULSE_DURATION) {
        pulseWaves.splice(i, 1);
      }
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, viewW, viewH);

    if (!adjLum || !rows || !cols) {
      if (loadErrorMsg) {
        ctx.fillStyle = "#b0b0b0";
        ctx.font = `14px ${FONT_FAMILY}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(loadErrorMsg, viewW * 0.5, viewH * 0.5);
      }
      return;
    }

    const glowRgb = TONE_GLOW_RGBA[state.tone] || TONE_GLOW_RGBA.photo;
    const halfGridW = gridW * 0.5;
    const halfGridH = gridH * 0.5;
    const centerX = viewW * 0.5 + panX + parallaxX;
    const centerY = viewH * 0.5 + panY + parallaxY;

    const revealElapsed = (now - revealStart) * 0.001;
    const revealProgress = clamp(revealElapsed / REVEAL_DURATION, 0, 1);
    const isRevealing = revealProgress < 1;

    // Warm golden-hour studio spotlight glow behind portrait
    if (state.aura > 0.01) {
      const spotR = Math.max(gridW, gridH) * 0.64 * zoom;
      const spotX = centerX - parallaxX * 0.5;
      const spotY = centerY - gridH * 0.06 * zoom - parallaxY * 0.5;
      const grad = ctx.createRadialGradient(spotX, spotY, 0, spotX, spotY, spotR);
      const spotAlpha = (0.06 * state.aura * clamp(revealProgress * 1.3, 0, 1)).toFixed(3);
      grad.addColorStop(0, `rgba(${glowRgb},${spotAlpha})`);
      grad.addColorStop(0.55, `rgba(${glowRgb},${(spotAlpha * 0.35).toFixed(3)})`);
      grad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, viewW, viewH);
    }

    renderMotes(now, dt, revealProgress, centerX, centerY, glowRgb);

    const minLocalX = (0 - centerX) / zoom;
    const maxLocalX = (viewW - centerX) / zoom;
    const minLocalY = (0 - centerY) / zoom;
    const maxLocalY = (viewH - centerY) / zoom;

    const cStart = Math.max(0, Math.floor((minLocalX + halfGridW) / cellW) - 1);
    const cEnd = Math.min(cols - 1, Math.ceil((maxLocalX + halfGridW) / cellW) + 1);
    const rStart = Math.max(0, Math.floor((minLocalY + halfGridH) / cellH) - 1);
    const rEnd = Math.min(rows - 1, Math.ceil((maxLocalY + halfGridH) / cellH) + 1);

    if (cStart > cEnd || rStart > rEnd) return;

    const mouseCol = ((mouseClientX - centerX) / zoom + halfGridW) / cellW;
    const mouseRow = ((mouseClientY - centerY) / zoom + halfGridH) / cellH;
    const cellAspect = cellW / cellH;
    const hoverRadius = 15;

    const rowSpan = Math.max(1, activeMaxRow - activeMinRow);
    const shimmerSpeed = state.shimmer;
    const t = now * 0.001 * shimmerSpeed;
    const rippleTime = now * 0.007;
    const auraLevel = state.aura;
    const rimLevel = state.rim;
    const auraTime = now * 0.0015;
    const mistLen = MIST_CHARS.length;

    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.scale(zoom, zoom);
    ctx.font = `500 ${fontSize}px ${FONT_FAMILY}`;
    ctx.textBaseline = "top";
    ctx.textAlign = "left";

    let prevStyle = "";

    for (let r = rStart; r <= rEnd; r++) {
      const y = -halfGridH + r * cellH;
      const rowNorm = clamp((r - activeMinRow) / rowSpan, 0, 1);
      const dRow = r - mouseRow;

      for (let c = cStart; c <= cEnd; c++) {
        const idx = r * cols + c;
        const baseL = adjLum[idx];

        let pulseBoost = 0;
        for (let p = 0; p < pulseWaves.length; p++) {
          const pw = pulseWaves[p];
          const age = (now - pw.start) * 0.001;
          const radius = age * PULSE_SPEED;
          const distP = Math.hypot((c - pw.col) * cellAspect, r - pw.row);
          const diff = distP - radius;
          if (Math.abs(diff) < 5.0) {
            pulseBoost += Math.exp(-(diff * diff) / 6.0) * (1 - age / PULSE_DURATION);
          }
        }

        // Photo-colored ethereal aura mist drifting around her silhouette
        if (baseL <= 0) {
          if (auraLevel <= 0.02) continue;
          const sd = silDist[idx];
          if (sd <= 0 || sd > AURA_RADIUS) continue;

          let mistReveal = 1;
          if (isRevealing) {
            const cellStart = clamp(rowNorm * 0.78 + 0.06 + colStagger[c], 0, 0.85);
            const rp = clamp((revealProgress - cellStart) / 0.18, 0, 1);
            if (rp <= 0) continue;
            mistReveal = rp * rp * (3 - 2 * rp);
          }

          const mistFlow =
            Math.sin(c * 0.28 + r * 0.36 + auraTime * 1.7 + cellHash[idx] * 6.28) +
            Math.cos(c * 0.17 - r * 0.44 + auraTime * 2.3);
          if (mistFlow < 0.28 && pulseBoost < 0.15) continue;

          const falloff = Math.exp(-sd * 0.62);
          const mistGain =
            ((0.12 + (mistFlow * 0.5 + 0.5) * 0.24) * auraLevel * mistReveal + pulseBoost * 0.55) *
            falloff;

          const mr = clamp(Math.round((auraR[idx] * 0.75 + 0.25) * mistGain * 255), 0, 175);
          const mg = clamp(Math.round((auraG[idx] * 0.75 + 0.22) * mistGain * 255), 0, 165);
          const mb = clamp(Math.round((auraB[idx] * 0.75 + 0.18) * mistGain * 255), 0, 155);
          if (mr < 10 && mg < 10 && mb < 10) continue;

          const style = getRgbStyle(mr, mg, mb);
          if (style !== prevStyle) {
            ctx.fillStyle = style;
            prevStyle = style;
          }
          const mIdx =
            Math.floor(Math.abs(Math.sin(cellHash[idx] * 31.7 + auraTime * 0.8)) * mistLen) %
            mistLen;
          ctx.fillText(MIST_CHARS[mIdx], -halfGridW + c * cellW, y);
          continue;
        }

        let lum = baseL;
        let revealFactor = 1;
        let revealCharOffset = 0;

        if (isRevealing) {
          const cellStart = clamp(rowNorm * 0.78 + 0.06 + colStagger[c], 0, 0.85);
          const p = clamp((revealProgress - cellStart) / 0.15, 0, 1);
          if (p <= 0) continue;
          revealFactor = p * p * (3 - 2 * p);

          if (p < 0.75) {
            const crest = Math.sin((p / 0.75) * Math.PI);
            lum = clamp(lum + crest * 0.2, 0, 1);
            revealCharOffset = Math.floor(
              Math.sin(now * 0.025 + cellHash[idx] * 40) * 3 * (1 - p)
            );
          }
        }

        let rampShift = 0;
        let modMul = 1.0;

        // Sculptural rim light along hair, jawline, bangles, and embroidery edges
        if (rimLevel > 0.01) {
          const edge = edgeMag[idx];
          if (edge > 0.06) {
            const rimBreath = 0.55 + 0.45 * Math.sin(r * 0.08 - auraTime * 1.4 + c * 0.04);
            const rimAdd = edge * rimBreath * 0.17 * rimLevel;
            lum = clamp(lum + rimAdd, 0, 1);
            modMul += rimAdd * 0.9;
          }
        }

        // Subtle organic living shimmer
        if (shimmerSpeed > 0) {
          const h = cellHash[idx];
          const w =
            Math.sin(c * 0.16 + t * 1.35) * Math.cos(r * 0.19 - t * 1.05) +
            0.5 * Math.sin(c * 0.11 - r * 0.13 + t * 1.9 + h * 6.28318);
          lum = clamp(lum + w * 0.05, 0.02, 1);
          modMul += w * 0.065;
          if (w > 0.94) rampShift = 1;
          else if (w < -0.94) rampShift = -1;
        }

        // Interactive mouse-hover luminance wave
        let warmLift = 0;
        if (hoverAlpha > 0.01) {
          const dCol = (c - mouseCol) * cellAspect;
          const dist = Math.hypot(dCol, dRow);
          if (dist < hoverRadius) {
            const falloff = Math.cos((dist / hoverRadius) * (Math.PI * 0.5));
            const strength = falloff * falloff * hoverAlpha;
            const ripple = 0.72 + 0.28 * Math.sin(dist * 0.6 - rippleTime);
            const boost = strength * ripple * 0.26;
            lum = clamp(lum + boost, 0, 1);
            modMul += boost * 0.85;
            warmLift += boost * 0.22;
            if (boost > 0.14) rampShift += 1;
          }
        }

        // Click shockwave pulse excitation
        if (pulseBoost > 0.01) {
          lum = clamp(lum + pulseBoost * 0.32, 0, 1);
          modMul += pulseBoost * 0.8;
          warmLift += pulseBoost * 0.28;
          if (pulseBoost > 0.35) rampShift += 2;
          else if (pulseBoost > 0.15) rampShift += 1;
        }

        let rampIdx = Math.round(lum * RAMP_MAX) + rampShift + revealCharOffset;
        rampIdx = clamp(rampIdx, 1, RAMP_MAX);

        // Compensate for sparse ASCII glyph coverage while preserving exact warm hue ratios
        const fillComp = 1.24 - 0.14 * baseL;
        const gain = fillComp * modMul * revealFactor;

        let rOut = (adjR[idx] * gain + warmLift * revealFactor) * 255;
        let gOut = (adjG[idx] * gain + warmLift * 0.9 * revealFactor) * 255;
        let bOut = (adjB[idx] * gain + warmLift * 0.72 * revealFactor) * 255;
        const peak = Math.max(rOut, gOut, bOut);
        if (peak > 255) {
          const s = 255 / peak;
          rOut *= s;
          gOut *= s;
          bOut *= s;
        }
        rOut = clamp(Math.round(rOut), 0, 255);
        gOut = clamp(Math.round(gOut), 0, 255);
        bOut = clamp(Math.round(bOut), 0, 255);

        if (rOut < 10 && gOut < 10 && bOut < 10) continue;

        const style = getRgbStyle(rOut, gOut, bOut);
        if (style !== prevStyle) {
          ctx.fillStyle = style;
          prevStyle = style;
        }

        ctx.fillText(RAMP[rampIdx], -halfGridW + c * cellW, y);
      }
    }

    ctx.restore();

    // Full-color optical phosphor bloom pass
    if (auraLevel > 0.02) {
      bloomCtx.clearRect(0, 0, bloomW, bloomH);
      bloomCtx.filter = "blur(5px)";
      bloomCtx.drawImage(canvas, 0, 0, bloomW, bloomH);
      bloomCtx.filter = "none";

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = clamp(0.28 * auraLevel, 0, 0.55);
      ctx.drawImage(bloomCanvas, 0, 0, viewW, viewH);
      ctx.restore();
    }
  }

  function loadPortrait() {
    const img = new Image();
    img.onload = () => {
      try {
        imgW = img.naturalWidth;
        imgH = img.naturalHeight;

        const off = document.createElement("canvas");
        off.width = imgW;
        off.height = imgH;
        const offCtx = off.getContext("2d");
        offCtx.drawImage(img, 0, 0);
        srcPixels = offCtx.getImageData(0, 0, imgW, imgH).data;
        loadErrorMsg = "";

        measureFontRatio();
        resizeCanvas();
        samplePortraitGrid();
        triggerReveal();
      } catch (err) {
        loadErrorMsg =
          "Run via a local dev server (e.g. npx serve or Live Server) so canvas pixel sampling is allowed.";
      }
    };
    img.onerror = () => {
      loadErrorMsg = "Unable to load portrait.png. Serve files from a local dev server.";
    };
    img.src = "portrait.png";
  }

  bindInteractions();
  syncControlsUI();
  bindControls();
  resizeCanvas();
  loadPortrait();
  canvas.focus({ preventScroll: true });
  requestAnimationFrame(render);
})();
