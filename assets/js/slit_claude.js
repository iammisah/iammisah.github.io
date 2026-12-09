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
(function () {
  var canvas = document.querySelector("canvas.sky");
  if (!canvas) return;
  var ctx = canvas.getContext("2d");
  if (!ctx) { canvas.hidden = true; return; }
  var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches && canvas.dataset.motion !== "always";

  var W = 0, H = 0, dpr = 1, dark = false, C = {}, sans = "sans-serif", side = 0, panelOn = false;
  var LAM = 18, K = 2 * Math.PI / LAM, NB = 70, NY = 240, SV = [0, 0.2, 0.4, 0.6, 0.8, 1], NMAX = 2400, MAXDOTS = 4000;
  var xs, xb, xr, L, yc, Y, barMax, dmin, dmax, panelW = 0;
  var DG = [], ND = 0, Zs = null, Zc = null, lp = null;
  var aim = null, lastMove = -1e9, sDet = 0, obs = 0;
  var run = null, field = null, fieldV = -1, fieldD = -1, fieldAt = 0, _S = 0, _C = 0;

  // ── colours ─────────────────────────────────────────────────────
  function css(n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }
  function rgb(c, fb) {
    var m;
    if ((m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c))) { var h = m[1]; if (h.length === 3) h = h.replace(/./g, "$&$&"); return [parseInt(h.substr(0, 2), 16), parseInt(h.substr(2, 2), 16), parseInt(h.substr(4, 2), 16)]; }
    return fb;
  }
  function rgba(c, a) { return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + Math.max(0, Math.min(1, a)).toFixed(3) + ")"; }
  function theme() {
    dark = getComputedStyle(document.documentElement).colorScheme === "dark"; sans = css("--sans") || "sans-serif";
    C = { ink: rgb(css("--fg"), [26, 26, 24]), accent: rgb(css("--accent"), [181, 84, 45]), blue: rgb(css("--accent-2"), [58, 111, 140]), gain: dark ? 1 : 0.85 };
    fieldV = -1; draw(performance.now());
  }

  // ── geometry and the physics ────────────────────────────────────
  function geometry() {
    side = (W - Math.min(W, 760)) / 2; var wide = side >= 150;
    xb = wide ? Math.max(110, Math.min(300, side * 0.84)) : W * 0.14;
    panelW = Math.min(236, side - 30, xb - 34); panelOn = wide && panelW >= 150 && H >= 520 && canvas.dataset.labels !== "off";
    xs = wide ? Math.max(24, xb - 150) : W * 0.04;
    var rm = wide ? Math.max(40, Math.min(130, side * 0.42)) : 30;
    xr = W - rm; barMax = wide ? Math.max(14, Math.min(100, rm - 16)) : 20; L = xr - xb;
    yc = H / 2; Y = H * 0.4; dmin = 0.2 * H; dmax = 0.44 * H;
    ND = Math.min(400, Math.round((dmax - dmin) / 0.6)); DG = [];
    for (var i = 0; i < ND; i++) DG.push(dmin + (dmax - dmin) * i / (ND - 1));
    Zs = new Float64Array(ND); Zc = new Float64Array(ND);
    var dy = 2 * Y / NY;
    for (i = 0; i < ND; i++) for (var j = 0; j < NY; j++) { sc(-Y + (j + 0.5) * dy, DG[i]); Zs[i] += _S * dy; Zc[i] += _C * dy; }
  }
  function sc(yr, d) {                  // the two terms of the intensity at screen offset yr for separation d
    var r1 = Math.hypot(L, yr + d / 2), r2 = Math.hypot(L, yr - d / 2), z = yr / (0.62 * Y), g = Math.exp(-z * z);
    _S = g * (1 / r1 + 1 / r2); _C = g * 2 * Math.cos(K * (r2 - r1)) / Math.sqrt(r1 * r2);
  }
  function sample(d, V) {               // rejection sampling from the true intensity
    var M = 4 / L, yr = 0;
    for (var t = 0; t < 400; t++) { yr = (Math.random() * 2 - 1) * Y; sc(yr, d); if (Math.random() * M < _S + V * _C) return yr; }
    return yr;
  }
  function observe(yr) {                // Bayes: multiply the posterior by p(yr | d, V)
    var NV = SV.length;
    for (var i = 0; i < ND; i++) {
      sc(yr, DG[i]);
      for (var v = 0; v < NV; v++) lp[i * NV + v] += Math.log(Math.max(1e-300, _S + SV[v] * _C)) - Math.log(Zs[i] + SV[v] * Zc[i]);
    }
  }
  function posterior() {
    var NV = SV.length, mx = -1e300, i, v;
    for (i = 0; i < lp.length; i++) if (lp[i] > mx) mx = lp[i];
    var pd = new Float64Array(ND), pv = new Float64Array(NV), tot = 0;
    for (i = 0; i < ND; i++) for (v = 0; v < NV; v++) { var w = Math.exp(lp[i * NV + v] - mx); pd[i] += w; pv[v] += w; tot += w; }
    var md = 0, mv = 0; for (i = 0; i < ND; i++) md += DG[i] * pd[i] / tot; for (v = 0; v < NV; v++) mv += SV[v] * pv[v] / tot;
    var vd = 0; for (i = 0; i < ND; i++) vd += (DG[i] - md) * (DG[i] - md) * pd[i] / tot;
    var near = 0, bd = 1e9; for (i = 0; i < ND; i++) if (Math.abs(DG[i] - md) < bd) { bd = Math.abs(DG[i] - md); near = i; }
    return { d: md, sd: Math.sqrt(vd), V: mv, i: near };
  }

  // ── the wave field in the middle: fixed two-source fringes, with wavefronts travelling outward ──
  var COS = new Float32Array(1024), FW = 1.8;          // FW: wavefronts passing a point per second
  for (var ci = 0; ci < 1024; ci++) COS[ci] = Math.cos(2 * Math.PI * ci / 1024);
  function buildField(d, V) {
    var step = 4, gw = Math.max(8, Math.ceil(L / step)), gh = Math.ceil(H / step), off = document.createElement("canvas");
    off.width = gw; off.height = gh;
    var c = off.getContext("2d"), img = c.createImageData(gw, gh), col = C.blue, n = gw * gh, base = new Float32Array(n), ph0 = new Float32Array(n);
    for (var iy = 0; iy < gh; iy++) for (var ix = 0; ix < gw; ix++) {
      var dx = (ix + 0.5) * step, y = (iy + 0.5) * step, r1 = Math.hypot(dx, y - (yc - d / 2)), r2 = Math.hypot(dx, y - (yc + d / 2));
      var S = 1 / r1 + 1 / r2, Cc = 2 * Math.cos(K * (r2 - r1)) / Math.sqrt(r1 * r2), Iv = Math.max(0, (S + V * Cc) / (2 * S)), z = (y - yc) / (0.62 * Y);
      var f = Math.min(1, dx / 60), i = iy * gw + ix, k = i * 4;
      img.data[k] = col[0]; img.data[k + 1] = col[1]; img.data[k + 2] = col[2];
      base[i] = 255 * 0.5 * Math.pow(Iv, 1.6) * Math.exp(-z * z) * f;    // fringe brightness (fixed)
      ph0[i] = (r1 + r2) / 2 / LAM;                                       // phase of the travelling wave, in cycles
    }
    field = { c: off, c2: c, img: img, base: base, ph0: ph0, n: n, w: gw * step, h: gh * step };
    fieldD = d; fieldV = V; fieldAt = performance.now();
  }
  function animateField(t) {
    var f = field, data = f.img.data, tt = t * FW;
    for (var i = 0; i < f.n; i++) { var ph = f.ph0[i] - tt; ph -= Math.floor(ph); data[i * 4 + 3] = f.base[i] * (0.5 + 0.25 * (1 + COS[(ph * 1024) | 0])); }
    f.c2.putImageData(f.img, 0, 0);
  }

  // ── a run ───────────────────────────────────────────────────────
  function newRun(now) {
    lp = new Float64Array(ND * SV.length);
    run = { t0: now, d: 0.26 * H + 0.12 * H * Math.random(), N: 0, spawned: 0, acc: 0, dets: [], bins: new Int32Array(NB), pending: [], flights: [], flashes: [], phase: "run", pt: now, fade: 1, post: null };
    fieldV = -1;
  }
  function spawn(now) {
    var V = 1 - sDet; run.spawned++;
    run.pending.push({ y: sample(run.d, V), t: now + 550 });
    if (run.flights.length < 16) run.flights.push(now);
  }
  function commit(p, now) {
    var yr = p.y; run.N++; run.dets.push({ y: yr, jx: (Math.random() - 0.5) * 6 }); if (run.dets.length > MAXDOTS) run.dets.shift();
    var b = Math.max(0, Math.min(NB - 1, Math.floor((yr + Y) / (2 * Y) * NB))); run.bins[b]++;
    observe(yr); run.flashes.push({ y: yr, t: now }); if (run.flashes.length > 60) run.flashes.shift(); run.post = null;
  }
  function step(now, dt) {
    var r = run;
    if (r.phase === "run") {
      r.acc += Math.min(120, 10 + 0.12 * (r.N + r.pending.length)) * dt;
      while (r.acc >= 1 && r.spawned < NMAX) { spawn(now); r.acc -= 1; }
    }
    while (r.pending.length && r.pending[0].t <= now) commit(r.pending.shift(), now);
    r.flights = r.flights.filter(function (t) { return now - t < 560; });
    r.flashes = r.flashes.filter(function (f) { return now - f.t < 500; });
    if (r.phase === "run" && r.spawned >= NMAX && !r.pending.length) { r.phase = "hold"; r.pt = now; }
    else if (r.phase === "hold" && now - r.pt > 5000) { r.phase = "fade"; r.pt = now; }
    else if (r.phase === "fade") { r.fade = Math.max(0, 1 - (now - r.pt) / 1500); if (r.fade === 0) newRun(now); }
  }

  // ── drawing ─────────────────────────────────────────────────────
  function wrap(text, maxW) {
    var words = text.split(" "), lines = [], cur = "";
    words.forEach(function (w) { var t = cur ? cur + " " + w : w; if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; });
    if (cur) lines.push(cur); return lines;
  }
  function txt(s, x, y, col, al) { ctx.fillStyle = col; ctx.textAlign = al || "left"; ctx.fillText(s, x, y); }
  function slitY(i) { return yc + (i ? 1 : -1) * run.d / 2; }

  function drawPanel(now, post) {
    var pw = panelW; if (!panelOn) return;
    var x = 18, lh = 14.5, r = run; ctx.font = "11px " + sans; ctx.textBaseline = "alphabetic";
    var body = r.N < 12 ? "Each dot is a single detected particle. One dot shows nothing; a pattern only appears after many."
      : sDet > 0.3 ? "Watching a slit: knowing which path each particle took destroys the fringes."
      : post.V > 0.35 ? "A pattern is emerging. A Bayesian model compares every dot with the wave prediction and narrows down the slit separation."
      : "No clear fringes in the data.";
    var lines = wrap(body, pw);
    var stats = ["Particles detected: " + r.N, "Fringe visibility: " + (r.N < 12 ? "\u2013" : post.V.toFixed(2)),
      r.N < 12 ? "Slit separation: \u2013" : post.V < 0.25 ? "Slit separation: not measurable" : "Slit separation: " + post.d.toFixed(0) + " \u00B1 " + Math.max(1, post.sd).toFixed(0) + " (true " + r.d.toFixed(0) + ")"];
    var legend = [{ s: "dot", t: "A detected particle" }, { s: "bar", t: "Counts at each position" }, { s: "fit", t: "The model's best fit" }, { s: "ring", t: "Detector: move your pointer next to a slit" }];
    var items = legend.map(function (l) { return wrap(l.t, pw - 20); }), foot = wrap("Illustrative: sampled from the wave intensity, then inferred with Bayes.", pw);
    var hTop = lh + lines.length * lh + 6 + stats.length * lh + 10, hLeg = lh + 4 + items.reduce(function (a, l) { return a + l.length * lh + 4; }, 0) + foot.length * lh;
    var y = H - 22 - hTop - hLeg;
    txt("DOUBLE SLIT, ONE PARTICLE AT A TIME", x, y, rgba(C.accent, 0.95)); y += lh;
    lines.forEach(function (l) { txt(l, x, y, rgba(C.ink, 0.78)); y += lh; }); y += 6;
    stats.forEach(function (s) { txt(s, x, y, rgba(C.ink, 0.7)); y += lh; }); y += 10;
    txt("HOW TO READ THIS", x, y, rgba(C.ink, 0.5)); y += lh + 4;
    legend.forEach(function (l, i) {
      var cx = x + 6, cy = y - 4; ctx.lineWidth = 1;
      if (l.s === "dot") { ctx.fillStyle = rgba(C.ink, 0.85); ctx.fillRect(cx - 1.5, cy - 1.5, 3, 3); }
      else if (l.s === "bar") { ctx.fillStyle = rgba(C.ink, 0.6); ctx.fillRect(cx - 4, cy - 1.5, 9, 3); }
      else if (l.s === "fit") { ctx.strokeStyle = rgba(C.accent, 0.95); ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(cx - 5, cy + 2); ctx.lineTo(cx - 1, cy - 2); ctx.lineTo(cx + 2, cy + 2); ctx.lineTo(cx + 6, cy - 2); ctx.stroke(); }
      else { ctx.strokeStyle = rgba(C.accent, 0.95); ctx.beginPath(); ctx.arc(cx, cy, 4.5, 0, 6.2832); ctx.stroke(); }
      items[i].forEach(function (l2) { txt(l2, x + 20, y, rgba(C.ink, 0.66)); y += lh; }); y += 4;
    });
    foot.forEach(function (l) { txt(l, x, y + 2, rgba(C.ink, 0.42)); y += lh; });
  }

  function draw(now) {
    if (!W || !run) return;
    var g = C.gain, r = run, fa = r.fade, t = Math.max(0, (now - r.t0) / 1000);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    var Veff = 1 - sDet;
    if (!field || fieldD !== r.d || Math.abs(fieldV - Veff) > 0.07 && now - fieldAt > 150) buildField(r.d, Veff);
    var post = r.post || (r.post = posterior());

    // wave field: fixed fringes with wavefronts travelling outward from the slits
    animateField(t);
    ctx.globalAlpha = fa * (dark ? 1 : 0.9); ctx.imageSmoothingEnabled = true; ctx.drawImage(field.c, xb, 0, field.w, field.h); ctx.globalAlpha = 1;

    // barrier with two slits, source, screen
    ctx.strokeStyle = rgba(C.ink, 0.55 * g); ctx.lineWidth = 2; ctx.beginPath();
    var s0 = slitY(0), s1 = slitY(1), gap = 6;
    ctx.moveTo(xb, 0); ctx.lineTo(xb, s0 - gap); ctx.moveTo(xb, s0 + gap); ctx.lineTo(xb, s1 - gap); ctx.moveTo(xb, s1 + gap); ctx.lineTo(xb, H); ctx.stroke();
    ctx.strokeStyle = rgba(C.ink, 0.3 * g); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(xr, yc - Y); ctx.lineTo(xr, yc + Y); ctx.stroke();
    ctx.fillStyle = rgba(C.accent, 0.9 * g); ctx.beginPath(); ctx.arc(xs, yc, 3.2, 0, 6.2832); ctx.fill();
    var ep = (t * 0.6) % 1; ctx.strokeStyle = rgba(C.accent, (1 - ep) * 0.4 * g); ctx.beginPath(); ctx.arc(xs, yc, 4 + 14 * ep, 0, 6.2832); ctx.stroke();
    r.flights.forEach(function (t0) {                    // classical flight to the barrier; after it, only the wave
      var k = Math.max(0, (now - t0) / 550);
      for (var tr = 0; tr < 4; tr++) { var kk = Math.max(0, k - tr * 0.05); ctx.fillStyle = rgba(C.accent, (1 - tr * 0.22) * (1 - k * 0.4) * 0.9 * g * fa); ctx.beginPath(); ctx.arc(xs + (xb - xs) * kk, yc, 2.2 - tr * 0.35, 0, 6.2832); ctx.fill(); }
    });

    // detector: your pointer next to a slit
    if (sDet > 0.04) {
      var oy = slitY(obs); ctx.strokeStyle = rgba(C.accent, sDet * 0.95); ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(xb, oy, 15, 0, 6.2832); ctx.stroke();
      ctx.font = "11px " + sans; txt("detector", xb - 20, oy - 21, rgba(C.accent, sDet * 0.95), "right");
    }

    // dots, histogram, and the model's fit
    ctx.fillStyle = rgba(C.ink, 0.62 * g * fa);
    for (var i = 0; i < r.dets.length; i++) ctx.fillRect(xr + r.dets[i].jx - 1, yc + r.dets[i].y - 1, 2, 2);
    r.flashes.forEach(function (f) { var k = (now - f.t) / 500; ctx.strokeStyle = rgba(C.accent, (1 - k) * 0.8 * g * fa); ctx.beginPath(); ctx.arc(xr, yc + f.y, 2 + 9 * k, 0, 6.2832); ctx.stroke(); });
    var maxC = 6; for (i = 0; i < NB; i++) if (r.bins[i] > maxC) maxC = r.bins[i];
    var bh = 2 * Y / NB; ctx.fillStyle = rgba(C.ink, 0.5 * g * fa);
    for (i = 0; i < NB; i++) if (r.bins[i]) ctx.fillRect(xr + 5, yc - Y + i * bh, barMax * r.bins[i] / maxC, Math.max(1, bh - 1));
    if (r.N >= 40) {
      var di = post.i, Vh = post.V, Z = Zs[di] + Vh * Zc[di], binW = 2 * Y / NB; ctx.strokeStyle = rgba(C.accent, 0.95 * g * fa); ctx.lineWidth = 1.4; ctx.beginPath();
      for (var k = 0; k <= 90; k++) {
        var yr = -Y + 2 * Y * k / 90; sc(yr, DG[di]); var e = r.N * (_S + Vh * _C) / Z * binW, X = xr + 5 + barMax * e / maxC, Yy = yc + yr;
        k ? ctx.lineTo(X, Yy) : ctx.moveTo(X, Yy);
      }
      ctx.stroke();
    }
    drawPanel(now, post);
  }

  // ── frame loop ──────────────────────────────────────────────────
  var raf = 0, last = performance.now();
  function frame(now) {
    raf = 0;
    var dt = Math.min(0.05, (now - last) / 1000); last = now;
    var live = aim && now - lastMove < 3000, target = 0;
    if (live) { var d0 = Math.hypot(aim.x - xb, aim.y - slitY(0)), d1 = Math.hypot(aim.x - xb, aim.y - slitY(1)); if (Math.min(d0, d1) < 110) { target = 1; obs = d1 < d0 ? 1 : 0; } }
    sDet += (target - sDet) * (1 - Math.exp(-dt * 6));
    step(now, dt); draw(now); wake();
  }
  var resume = true;
  function wake() { if (!raf && !reduce && !document.hidden) { if (resume) { last = performance.now(); resume = false; } raf = requestAnimationFrame(frame); } }

  function resize() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    var nw = innerWidth, nh = innerHeight;
    if (Math.abs(nw - W) < 2 && Math.abs(nh - H) < 120 && run) return;
    W = nw; H = nh; canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    geometry(); newRun(performance.now()); field = null;
    if (reduce) { run.pending = []; for (var i = 0; i < 1800; i++) commit({ y: sample(run.d, 1) }, 0); run.spawned = NMAX; run.phase = "hold"; run.pt = 1e15; run.flashes = []; }
    draw(performance.now());
  }
  addEventListener("pointermove", function (ev) { aim = { x: ev.clientX, y: ev.clientY }; lastMove = performance.now(); }, { passive: true });
  var rt; addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(resize, 150); });
  document.addEventListener("visibilitychange", function () { if (document.hidden) resume = true; wake(); });
  new MutationObserver(theme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", theme);

  theme(); resize(); wake();
})();
