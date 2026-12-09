// About page background option: the double-slit experiment, one particle at a time.
//
//   · A source on the left sends particles at a barrier with two slits. They are
//     detected one by one on a screen at the right, and each dot is placed by
//     sampling the true wave intensity there:
//       I(y) ∝ g(y) [ 1/r₁ + 1/r₂ + 2V cos(k(r₂ − r₁)) / √(r₁r₂) ],
//     r₁, r₂ the distances from the two slits, k = 2π/λ, V the fringe visibility,
//     g a beam profile. The wave field drawn in the middle is the same two-source
//     intensity, so its fringes end exactly where the dots pile up.
//   · A Bayesian model watches the dots. Its parameters are the slit separation d
//     and the visibility V, on a grid; each detection multiplies the posterior by
//     p(y | d, V) = I(y) / ∫ I dy. The readout shows the posterior mean ± its
//     standard deviation for d, next to the true value, and the fit it implies.
//   · Your pointer is a which-path detector. Put it next to a slit and V falls to
//     zero: the pattern washes out, and d can no longer be inferred.
// A run lasts about 40 s, then restarts with new slits. A legend and readout sit in
// the left margin on wide screens. Plain canvas, no dependencies.
// Double-slit experiment, one particle at a time (clean canvas, start/stop capable).
(function () {
  var canvas = document.querySelector("canvas.sky");
  if (!canvas) return;
  var ctx = canvas.getContext("2d");
  if (!ctx) { canvas.hidden = true; return; }

  var W = 0, H = 0, dpr = 1, dark = false, C = {}, sans = "sans-serif", side = 0;
  var LAM = 14, K = 2 * Math.PI / LAM, NB = 70, NY = 200, SV = [0, 0.25, 0.5, 0.75, 1], NMAX = 2400, MAXDOTS = 4000;
  var xs, xb, xr, L, yc, Y, barMax, dmin, dmax;
  var DG = null, ND = 0, Zs = null, Zc = null, logZ = null, lp = null;
  var aim = null, lastMove = -1e9, sDet = 0, obs = 0;
  var run = null, field = null, fieldV = -1, fieldD = -1, fieldAt = 0, _S = 0, _C = 0;
  var paused = false, resume = true, raf = 0, last = performance.now();

  // ── colours ─────────────────────────────────────────────────────
  function css(n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }
  function rgb(c, fb) {
    var m;
    if ((m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c))) {
      var h = m[1];
      if (h.length === 3) h = h.replace(/./g, "$&$&");
      return [parseInt(h.substr(0, 2), 16), parseInt(h.substr(2, 2), 16), parseInt(h.substr(4, 2), 16)];
    }
    return fb;
  }
  function rgba(c, a) {
    return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + Math.max(0, Math.min(1, a)).toFixed(3) + ")";
  }
  function theme() {
    dark = getComputedStyle(document.documentElement).colorScheme === "dark";
    sans = css("--sans") || "sans-serif";
    C = {
      ink: rgb(css("--fg"), [26, 26, 24]),
      accent: rgb(css("--accent"), [181, 84, 45]),
      blue: rgb(css("--accent-2"), [58, 111, 140]),
      gain: dark ? 1 : 0.85
    };
    fieldV = -1;
    draw(performance.now());
  }

  // ── geometry and the physics ────────────────────────────────────
  function geometry() {
    side = (W - Math.min(W, 760)) / 2;
    var wide = side >= 150;
    xb = wide ? Math.max(110, Math.min(300, side * 0.84)) : W * 0.14;
    xs = wide ? Math.max(24, xb - 150) : W * 0.04;
    var rm = wide ? Math.max(40, Math.min(130, side * 0.42)) : 30;
    xr = W - rm;
    barMax = wide ? Math.max(14, Math.min(100, rm - 16)) : 20;
    L = xr - xb;
    yc = H / 2;
    Y = H * 0.4;
    dmin = 0.2 * H;
    dmax = 0.44 * H;

    ND = Math.min(180, Math.max(24, Math.round((dmax - dmin) / 1.2)));
    DG = new Float64Array(ND);
    for (var i = 0; i < ND; i++) DG[i] = dmin + (dmax - dmin) * i / Math.max(1, ND - 1);

    Zs = new Float64Array(ND);
    Zc = new Float64Array(ND);
    var NV = SV.length;
    logZ = new Float64Array(ND * NV);

    var dy = 2 * Y / NY;
    for (i = 0; i < ND; i++) {
      var sSum = 0, cSum = 0;
      for (var j = 0; j < NY; j++) {
        sc(-Y + (j + 0.5) * dy, DG[i]);
        sSum += _S * dy;
        cSum += _C * dy;
      }
      Zs[i] = sSum;
      Zc[i] = cSum;
      for (var v = 0; v < NV; v++) {
        logZ[i * NV + v] = Math.log(Math.max(1e-300, sSum + SV[v] * cSum));
      }
    }
  }

  function sc(yr, d) {
    var r1 = Math.hypot(L, yr + d / 2);
    var r2 = Math.hypot(L, yr - d / 2);
    var z = yr / (0.62 * Y);
    var g = Math.exp(-z * z);
    _S = g * (1 / r1 + 1 / r2);
    _C = g * 2 * Math.cos(K * (r2 - r1)) / Math.sqrt(r1 * r2);
  }

  function sample(d, V) {
    var M = 4 / L, yr = 0;
    for (var t = 0; t < 400; t++) {
      yr = (Math.random() * 2 - 1) * Y;
      sc(yr, d);
      if (Math.random() * M < _S + V * _C) return yr;
    }
    return yr;
  }

  function observe(yr) {
    var NV = SV.length;
    for (var i = 0; i < ND; i++) {
      sc(yr, DG[i]);
      var base = i * NV;
      for (var v = 0; v < NV; v++) {
        var idx = base + v;
        lp[idx] += Math.log(Math.max(1e-300, _S + SV[v] * _C)) - logZ[idx];
      }
    }
  }

  function posterior() {
    var NV = SV.length, mx = -1e300, i, v;
    for (i = 0; i < lp.length; i++) if (lp[i] > mx) mx = lp[i];
    var pd = new Float64Array(ND), pv = new Float64Array(NV), tot = 0;
    for (i = 0; i < ND; i++) {
      var base = i * NV;
      for (v = 0; v < NV; v++) {
        var w = Math.exp(lp[base + v] - mx);
        pd[i] += w;
        pv[v] += w;
        tot += w;
      }
    }
    var invTot = tot > 0 ? 1 / tot : 0;
    var md = 0, mv = 0;
    for (i = 0; i < ND; i++) md += DG[i] * pd[i] * invTot;
    for (v = 0; v < NV; v++) mv += SV[v] * pv[v] * invTot;
    var vd = 0;
    for (i = 0; i < ND; i++) {
      var diff = DG[i] - md;
      vd += diff * diff * pd[i] * invTot;
    }
    var near = 0, bd = 1e9;
    for (i = 0; i < ND; i++) {
      var ad = Math.abs(DG[i] - md);
      if (ad < bd) { bd = ad; near = i; }
    }
    return { d: md, sd: Math.sqrt(vd), V: mv, i: near };
  }

  // ── the wave field in the middle (time-averaged two-source intensity) ──
  function buildField(d, V) {
    var step = 5;
    var gw = Math.max(8, Math.ceil(L / step));
    var gh = Math.ceil(H / step);
    var off = field && field.c ? field.c : document.createElement("canvas");
    if (off.width !== gw) off.width = gw;
    if (off.height !== gh) off.height = gh;
    var c = off.getContext("2d");
    var img = c.createImageData(gw, gh);
    var col = C.blue, data = img.data;
    var halfD = d / 2, invY = 1 / (0.62 * Y);

    for (var iy = 0; iy < gh; iy++) {
      var y = (iy + 0.5) * step;
      var dy1 = y - (yc - halfD);
      var dy2 = y - (yc + halfD);
      var z = (y - yc) * invY;
      var env = Math.exp(-z * z);
      for (var ix = 0; ix < gw; ix++) {
        var dx = (ix + 0.5) * step;
        var r1 = Math.hypot(dx, dy1);
        var r2 = Math.hypot(dx, dy2);
        var S = 1 / r1 + 1 / r2;
        var Cc = 2 * Math.cos(K * (r2 - r1)) / Math.sqrt(r1 * r2);
        var Iv = Math.max(0, (S + V * Cc) / (2 * S));
        var f = Math.min(1, dx / 60);
        var k = (iy * gw + ix) * 4;
        data[k] = col[0];
        data[k + 1] = col[1];
        data[k + 2] = col[2];
        data[k + 3] = Math.min(255, 255 * 0.36 * Math.pow(Iv, 1.6) * env * f);
      }
    }
    c.putImageData(img, 0, 0);
    field = { c: off, w: gw * step, h: gh * step };
    fieldD = d;
    fieldV = V;
    fieldAt = performance.now();
  }

  function compactAge(arr, now, maxAge, getTime) {
    var w = 0;
    for (var i = 0; i < arr.length; i++) {
      if (now - getTime(arr[i]) < maxAge) arr[w++] = arr[i];
    }
    arr.length = w;
  }

  // ── a run ───────────────────────────────────────────────────────
  function newRun(now) {
    lp = new Float64Array(ND * SV.length);
    run = {
      t0: now,
      d: 0.26 * H + 0.12 * H * Math.random(),
      N: 0,
      spawned: 0,
      acc: 0,
      dets: [],
      bins: new Int32Array(NB),
      pending: [],
      flights: [],
      flashes: [],
      phase: "run",
      pt: now,
      fade: 1,
      post: null
    };
    fieldV = -1;
  }

  function spawn(now) {
    var V = 1 - sDet;
    run.spawned++;
    run.pending.push({ y: sample(run.d, V), t: now + 550 });
    if (run.flights.length < 16) run.flights.push(now);
  }

  function commit(p, now) {
    var yr = p.y;
    run.N++;
    run.dets.push({ y: yr, jx: (Math.random() - 0.5) * 6 });
    if (run.dets.length > MAXDOTS) run.dets.shift();
    var b = Math.max(0, Math.min(NB - 1, Math.floor((yr + Y) / (2 * Y) * NB)));
    run.bins[b]++;
    observe(yr);
    run.flashes.push({ y: yr, t: now });
    if (run.flashes.length > 60) run.flashes.shift();
    run.post = null;
  }

  function step(now, dt) {
    var r = run;
    if (r.phase === "run") {
      r.acc += Math.min(120, 5 + 0.1 * (r.N + r.pending.length)) * dt;
      while (r.acc >= 1 && r.spawned < NMAX) {
        spawn(now);
        r.acc -= 1;
      }
    }
    while (r.pending.length && r.pending[0].t <= now) commit(r.pending.shift(), now);
    compactAge(r.flights, now, 560, function (t) { return t; });
    compactAge(r.flashes, now, 500, function (f) { return f.t; });
    if (r.phase === "run" && r.spawned >= NMAX && !r.pending.length) {
      r.phase = "hold";
      r.pt = now;
    } else if (r.phase === "hold" && now - r.pt > 5000) {
      r.phase = "fade";
      r.pt = now;
    } else if (r.phase === "fade") {
      r.fade = Math.max(0, 1 - (now - r.pt) / 1500);
      if (r.fade === 0) newRun(now);
    }
  }

  // ── drawing ─────────────────────────────────────────────────────
  function txt(s, x, y, col, al) {
    ctx.fillStyle = col;
    ctx.textAlign = al || "left";
    ctx.fillText(s, x, y);
  }

  function slitY(i) {
    return yc + (i ? 1 : -1) * run.d / 2;
  }

  function draw(now) {
    if (!W || !run) return;
    var g = C.gain, r = run, fa = r.fade, t = Math.max(0, (now - r.t0) / 1000);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    var Veff = 1 - sDet;
    if (!field || fieldD !== r.d || (Math.abs(fieldV - Veff) > 0.08 && now - fieldAt > 250)) {
      buildField(r.d, Veff);
    }
    var post = r.post || (r.post = posterior());

    // wave field, plus slowly expanding wavefronts from the slits
    ctx.globalAlpha = fa * (dark ? 1 : 0.9);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(field.c, xb, 0, field.w, field.h);
    ctx.globalAlpha = 1;

    ctx.save();
    ctx.beginPath();
    ctx.rect(xb, 0, xr - xb, H);
    ctx.clip();
    ctx.lineWidth = 1;
    for (var s = 0; s < 2; s++) {
      var sy = slitY(s);
      for (var a = 0; a < 7; a++) {
        var rad = (t * 40 + a * 75) % 525;
        ctx.strokeStyle = rgba(C.blue, (1 - rad / 525) * 0.13 * g * fa);
        ctx.beginPath();
        ctx.arc(xb, sy, rad, -1.5708, 1.5708);
        ctx.stroke();
      }
    }
    ctx.restore();

    // barrier with two slits, source, screen
    ctx.strokeStyle = rgba(C.ink, 0.55 * g);
    ctx.lineWidth = 2;
    ctx.beginPath();
    var s0 = slitY(0), s1 = slitY(1), gap = 6;
    ctx.moveTo(xb, 0); ctx.lineTo(xb, s0 - gap);
    ctx.moveTo(xb, s0 + gap); ctx.lineTo(xb, s1 - gap);
    ctx.moveTo(xb, s1 + gap); ctx.lineTo(xb, H);
    ctx.stroke();

    ctx.strokeStyle = rgba(C.ink, 0.3 * g);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(xr, yc - Y);
    ctx.lineTo(xr, yc + Y);
    ctx.stroke();

    ctx.fillStyle = rgba(C.accent, 0.9 * g);
    ctx.beginPath();
    ctx.arc(xs, yc, 3.2, 0, 6.2832);
    ctx.fill();

    var ep = (t * 0.6) % 1;
    ctx.strokeStyle = rgba(C.accent, (1 - ep) * 0.4 * g);
    ctx.beginPath();
    ctx.arc(xs, yc, 4 + 14 * ep, 0, 6.2832);
    ctx.stroke();

    for (var fIdx = 0; fIdx < r.flights.length; fIdx++) {
      var k = Math.max(0, (now - r.flights[fIdx]) / 550);
      ctx.fillStyle = rgba(C.accent, (1 - k * 0.5) * 0.85 * g * fa);
      ctx.beginPath();
      ctx.arc(xs + (xb - xs) * k, yc, 1.7, 0, 6.2832);
      ctx.fill();
    }

    // detector: your pointer next to a slit
    if (sDet > 0.04) {
      var oy = slitY(obs);
      ctx.strokeStyle = rgba(C.accent, sDet * 0.95);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(xb, oy, 15, 0, 6.2832);
      ctx.stroke();
      ctx.font = "11px " + sans;
      txt("detector", xb - 20, oy - 21, rgba(C.accent, sDet * 0.95), "right");
    }

    // dots, histogram, and the model's fit
    ctx.fillStyle = rgba(C.ink, 0.62 * g * fa);
    for (var i = 0; i < r.dets.length; i++) {
      ctx.fillRect(xr + r.dets[i].jx - 1, yc + r.dets[i].y - 1, 2, 2);
    }

    for (var flIdx = 0; flIdx < r.flashes.length; flIdx++) {
      var f = r.flashes[flIdx];
      var fk = (now - f.t) / 500;
      ctx.strokeStyle = rgba(C.accent, (1 - fk) * 0.8 * g * fa);
      ctx.beginPath();
      ctx.arc(xr, yc + f.y, 2 + 9 * fk, 0, 6.2832);
      ctx.stroke();
    }

    var maxC = 6;
    for (i = 0; i < NB; i++) if (r.bins[i] > maxC) maxC = r.bins[i];
    var bh = 2 * Y / NB;
    ctx.fillStyle = rgba(C.ink, 0.5 * g * fa);
    for (i = 0; i < NB; i++) {
      if (r.bins[i]) ctx.fillRect(xr + 5, yc - Y + i * bh, barMax * r.bins[i] / maxC, Math.max(1, bh - 1));
    }

    if (r.N >= 40) {
      var di = post.i, Vh = post.V, Z = Zs[di] + Vh * Zc[di], binW = 2 * Y / NB;
      ctx.strokeStyle = rgba(C.accent, 0.95 * g * fa);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (var stepIdx = 0; stepIdx <= 90; stepIdx++) {
        var yr = -Y + 2 * Y * stepIdx / 90;
        sc(yr, DG[di]);
        var e = r.N * (_S + Vh * _C) / Z * binW;
        var X = xr + 5 + barMax * e / maxC;
        var Yy = yc + yr;
        stepIdx ? ctx.lineTo(X, Yy) : ctx.moveTo(X, Yy);
      }
      ctx.stroke();
    }
  }

  // ── frame loop & start/stop controls ────────────────────────────
  function canRun() {
    return !paused && !document.hidden;
  }

  function cancelLoop() {
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  }

  function frame(now) {
    raf = 0;
    if (!canRun()) return;
    var dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    var live = aim && now - lastMove < 3000, target = 0;
    if (live) {
      var d0 = Math.hypot(aim.x - xb, aim.y - slitY(0));
      var d1 = Math.hypot(aim.x - xb, aim.y - slitY(1));
      if (Math.min(d0, d1) < 110) { target = 1; obs = d1 < d0 ? 1 : 0; }
    }
    sDet += (target - sDet) * (1 - Math.exp(-dt * 6));
    step(now, dt);
    draw(now);
    wake();
  }

  function wake() {
    if (!raf && canRun()) {
      if (resume) {
        last = performance.now();
        resume = false;
      }
      raf = requestAnimationFrame(frame);
    }
  }

  function stopDemo() {
    paused = true;
    cancelLoop();
    draw(performance.now());
  }

  function startDemo() {
    paused = false;
    resume = true;
    wake();
  }

  function toggleDemo() {
    if (paused) startDemo();
    else stopDemo();
  }

  function resize() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    var nw = innerWidth, nh = innerHeight;
    if (Math.abs(nw - W) < 2 && Math.abs(nh - H) < 120 && run) return;
    W = nw; H = nh;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    geometry();
    newRun(performance.now());
    field = null;
    draw(performance.now());
  }

  window.slitDemo = {
    start: startDemo,
    stop: stopDemo,
    toggle: toggleDemo,
    isRunning: canRun
  };

  addEventListener("pointermove", function (ev) {
    aim = { x: ev.clientX, y: ev.clientY };
    lastMove = performance.now();
  }, { passive: true });

  var rt;
  addEventListener("resize", function () {
    clearTimeout(rt);
    rt = setTimeout(resize, 150);
  });

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) {
      resume = true;
      cancelLoop();
    } else {
      resume = true;
      wake();
    }
  });

  addEventListener("keydown", function (ev) {
    var active = document.activeElement;
    var typing = active && /INPUT|TEXTAREA|SELECT/.test(active.tagName || "");
    if (!typing && ev.key && ev.key.toLowerCase() === "p") {
      toggleDemo();
    }
  });

  new MutationObserver(theme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", theme);

  theme();
  resize();
  wake();
})();