// "From counts to field" — the raw μSR data behind the signal. Plain canvas, no dependencies.
//
// A muon stops in the sample with its spin polarised. When it decays (after a time t drawn
// from an exponential with τμ = 2.197 µs) the positron is emitted preferentially along
// the spin, so it hits the Forward or the Backward detector with probability
//     p_F(t) = ½ [1 + A(t)],   A(t) = A0 · s(t),   A0 = 0.25,
// where s(t) is the muon polarisation: a damped precession cos(2πνt) e^(−λt) in a static
// field, or the Gaussian Kubo–Toyabe function 1/3 + 2/3 (1 − Δ²t²) e^(−Δ²t²/2) when only
// nuclear dipoles act. Every decay is sampled this way and counted in 5 ns bins.
// From the counts the figure computes A(t) = (F − B)/(F + B) and fits it, live:
//   · precession: for each trial frequency ν and damping λ the amplitudes are solved by
//     weighted least squares; ν is the minimum of χ², its error the Δχ² = 1 interval;
//   · Kubo–Toyabe: the same for Δ;
//   · the model with the smaller BIC wins. The field follows, B_μ = ν / (γμ/2π),
//     γμ/2π = 135.5 MHz/T.
// The three sites match the lattice figure above. The spin and positron drawing on the
// left is schematic (the direction bias is exaggerated for clarity); the histograms, the
// asymmetry and the fits are computed from the sampled events.
(function () {
  var root = document.querySelector("[data-muhist]");
  if (!root) return;
  var canvas = root.querySelector("canvas"), ctx = canvas.getContext("2d");
  var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  var TAU = 2.197, TW = 1.0, NB = 200, A0 = 0.25, GAMMA = 135.5, LAM = 1.6, NMAX = 320000, NFIT = 3000;
  var SITES = [{ name: "A", f: 17.7 }, { name: "B", f: 10.3 }, { name: "C", kt: true, delta: 7 }];
  var F = new Int32Array(NB), B = new Int32Array(NB);
  var cur = 0, N = 0, acc = 0, fit = null, fitAt = 0, fitN = 0, phase = "run", pt = 0, lastClick = -1e9;
  var flights = [], flashF = 0, flashB = 0, phaseVis = 0, vacc = 0, chips = [];
  var W = 0, H = 0, dpr = 1, stacked = false, P = {}, colors = {}, raf = 0, visible = true, last = 0, resume = true;

  function css(n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }
  function theme() {
    colors = { bg: css("--bg") || "#fbfaf7", fg: css("--fg") || "#1a1a18", muted: css("--muted") || "#6e6c66", faint: css("--faint") || "#a19e96",
               rule: css("--rule") || "#e6e3dc", accent: css("--accent") || "#b5542d", blue: css("--accent-2") || "#3a6f8c", sans: css("--sans") || "sans-serif" };
    draw();
  }
  function layout() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = canvas.clientWidth; stacked = W < 560; H = stacked ? 584 : 382; canvas.style.height = H + "px";
    canvas.width = W * dpr; canvas.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    P = stacked ? { lw: W, cx: W / 2, cy: 112, dd: Math.min(W * 0.3, 110), px: 40, hy: 236, hh: 112, ay: 392, ah: 104, ry: 528 }
                : { lw: 200, cx: 100, cy: 150, dd: 70, px: 232, hy: 26, hh: 126, ay: 206, ah: 104, ry: 346 };
    P.pw = W - P.px - 10; draw();
  }

  // ## the physics #############################################################
  function kt(x) { return 1 / 3 + 2 / 3 * (1 - x * x) * Math.exp(-x * x / 2); }
  function signal(site, t) { return site.kt ? kt(site.delta * t) : Math.cos(2 * Math.PI * site.f * t) * Math.exp(-LAM * t); }
  function emit(n) {
    var site = SITES[cur], cut = 1 - Math.exp(-TW / TAU);
    for (var i = 0; i < n; i++) {
      var t = -TAU * Math.log(1 - Math.random() * cut), toF = Math.random() < 0.5 * (1 + A0 * signal(site, t)), b = Math.min(NB - 1, Math.floor(t / TW * NB));
      if (toF) F[b]++; else B[b]++;
    }
    N += n;
  }
  function reset() { F.fill(0); B.fill(0); N = 0; acc = 0; fit = null; fitN = 0; flights = []; phase = "run"; }

  // ## the fit #############################################################
  function data() {
    var d = { t: [], y: [], w: [], n: 0, Syy: 0 };
    for (var i = 0; i < NB; i++) {
      var s = F[i] + B[i]; if (s < 30) continue;
      var y = (F[i] - B[i]) / s; d.t.push((i + 0.5) * TW / NB); d.y.push(y); d.w.push(s); d.Syy += s * y * y; d.n++;
    }
    return d;
  }
  function interval(prof, x0, step, imin, cmin) {         // Δχ² = 1 half-width around the minimum
    var lo = imin, hi = imin;
    while (lo > 0 && prof[lo] <= cmin + 1) lo--;
    while (hi < prof.length - 1 && prof[hi] <= cmin + 1) hi++;
    return Math.max(step, (hi - lo) * step / 2);
  }
  function fitOsc(d) {
    var LAMS = [0.2, 0.8, 1.4, 2.0, 2.8, 4.0, 6.0], n = d.n, E = LAMS.map(function (l) { return d.t.map(function (t) { return Math.exp(-l * t); }); });
    var cs = new Float64Array(n), sn = new Float64Array(n);
    function best(f) {
      var w2 = 2 * Math.PI * f, bestc = { chi: Infinity };
      for (var i = 0; i < n; i++) { cs[i] = Math.cos(w2 * d.t[i]); sn[i] = Math.sin(w2 * d.t[i]); }
      for (var li = 0; li < LAMS.length; li++) {
        var e = E[li], Scc = 0, Sss = 0, Ssc = 0, Syc = 0, Sys = 0;
        for (i = 0; i < n; i++) { var c = e[i] * cs[i], s = e[i] * sn[i], w = d.w[i]; Scc += w * c * c; Sss += w * s * s; Ssc += w * s * c; Syc += w * d.y[i] * c; Sys += w * d.y[i] * s; }
        var det = Scc * Sss - Ssc * Ssc; if (det < 1e-12) continue;
        var a = (Syc * Sss - Sys * Ssc) / det, b = (Sys * Scc - Syc * Ssc) / det, chi = d.Syy - (a * Syc + b * Sys);
        if (chi < bestc.chi) bestc = { chi: chi, a: a, b: b, lam: LAMS[li] };
      }
      return bestc;
    }
    var bc = { chi: Infinity }, bf = 0;
    for (var f = 0.4; f <= 40; f += 0.2) { var r = best(f); if (r.chi < bc.chi) { bc = r; bf = f; } }
    var prof = [], step = 0.02, f0 = Math.max(0.2, bf - 0.6), imin = 0, cmin = Infinity, fb = bc;
    for (var k = 0; k < 60; k++) { var rr = best(f0 + k * step); prof.push(rr.chi); if (rr.chi < cmin) { cmin = rr.chi; imin = k; fb = rr; } }
    return { kind: "osc", f: f0 + imin * step, sf: interval(prof, f0, step, imin, cmin), a: fb.a, b: fb.b, lam: fb.lam, chi: cmin, n: n, k: 4 };
  }
  function fitKT(d) {
    var n = d.n, prof = [], imin = 0, cmin = Infinity, step = 0.1, bestA = 0;
    for (var D = 0.5, k = 0; D <= 15; D += step, k++) {
      var Sxx = 0, Sxy = 0;
      for (var i = 0; i < n; i++) { var x = kt(D * d.t[i]); Sxx += d.w[i] * x * x; Sxy += d.w[i] * x * d.y[i]; }
      var chi = d.Syy - Sxy * Sxy / Sxx; prof.push(chi); if (chi < cmin) { cmin = chi; imin = k; bestA = Sxy / Sxx; }
    }
    return { kind: "kt", delta: 0.5 + imin * step, sd: interval(prof, 0.5, step, imin, cmin), A0: bestA, chi: cmin, n: n, k: 2 };
  }
  function runFit() {
    var d = data(); if (d.n < 20) return;
    var o = fitOsc(d), t = fitKT(d), bo = o.chi + o.k * Math.log(d.n), bt = t.chi + t.k * Math.log(d.n);
    var win = bt < bo ? t : o; win.rchi = win.chi / (d.n - win.k); fit = win; fitN = N;
  }

  // ## drawing #############################################################
  function arrow(x0, y0, x1, y1, head) {
    var ang = Math.atan2(y1 - y0, x1 - x0); ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
    ctx.moveTo(x1, y1); ctx.lineTo(x1 - head * Math.cos(ang - 0.45), y1 - head * Math.sin(ang - 0.45));
    ctx.moveTo(x1, y1); ctx.lineTo(x1 - head * Math.cos(ang + 0.45), y1 - head * Math.sin(ang + 0.45)); ctx.stroke();
  }
  function text(s, x, y, col, al) { ctx.fillStyle = col; ctx.textAlign = al || "left"; ctx.fillText(s, x, y); }
  function wrap(s, maxW) {
    var words = s.split(" "), lines = [], cur = "";
    words.forEach(function (w) { var t = cur ? cur + " " + w : w; if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; });
    if (cur) lines.push(cur); return lines;
  }
  function fmt(n) { return n.toLocaleString("en-US"); }
  function currentModel(t) {
    if (!fit) return null;
    if (fit.kind === "kt") return fit.A0 * kt(fit.delta * t);
    return Math.exp(-fit.lam * t) * (fit.a * Math.cos(2 * Math.PI * fit.f * t) + fit.b * Math.sin(2 * Math.PI * fit.f * t));
  }

  function draw() {
    if (!W) return;
    ctx.clearRect(0, 0, W, H); ctx.font = "11px " + colors.sans; ctx.textBaseline = "alphabetic";
    var site = SITES[cur], cx = P.cx, cy = P.cy, dd = P.dd;

    // chips: choose the site
    text("site", 8, 22, colors.faint); chips = [];
    for (var i = 0; i < SITES.length; i++) {
      var x = 38 + i * 32, sel = i === cur; chips.push({ x: x, y: 8, w: 26, h: 20 });
      ctx.lineWidth = 1; ctx.strokeStyle = sel ? colors.fg : colors.rule; ctx.fillStyle = sel ? colors.fg : "rgba(0,0,0,0)";
      ctx.beginPath(); ctx.rect(x + 0.5, 8.5, 25, 19); if (sel) ctx.fill(); ctx.stroke();
      text(SITES[i].name, x + 13, 22, sel ? colors.bg : colors.muted, "center");
    }

    // schematic: sample, spin, detectors, positrons
    ctx.strokeStyle = colors.faint; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(cx, cy, 21, 0, 6.2832); ctx.stroke();
    var th = site.kt ? 0 : phaseVis, L = site.kt ? 12 : 16;
    ctx.strokeStyle = colors.accent; ctx.fillStyle = colors.accent; ctx.lineWidth = 1.8; arrow(cx, cy, cx - Math.cos(th) * L, cy - Math.sin(th) * L, 5);
    text("sample", cx, cy + 37, colors.faint, "center");
    [[-1, "F", flashF, F], [1, "B", flashB, B]].forEach(function (d) {
      var x = cx + d[0] * dd; ctx.fillStyle = "rgba(0,0,0,0)"; ctx.strokeStyle = colors.muted; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.rect(x - 6, cy - 32, 12, 64); ctx.stroke();
      if (d[2] > 0.02) { ctx.globalAlpha = d[2] * 0.55; ctx.fillStyle = colors.accent; ctx.fillRect(x - 6, cy - 32, 12, 64); ctx.globalAlpha = 1; }
      text(d[1], x, cy - 40, colors.muted, "center");
      var sum = 0; for (var k = 0; k < NB; k++) sum += d[3][k]; text(fmt(sum), x, cy + 50, colors.faint, "center");
    });
    ctx.fillStyle = colors.fg;
    flights.forEach(function (f) {
      var k = f.k, x = cx + f.dir * dd * k, y = cy + f.jy * 28 * k; ctx.globalAlpha = 1 - 0.4 * k; ctx.beginPath(); ctx.arc(x, y, 1.8, 0, 6.2832); ctx.fill();
    });
    ctx.globalAlpha = 1;
    if (!stacked) { var cap = wrap("Positrons leave preferentially along the muon spin (schematic).", P.lw - 18); cap.forEach(function (l, j) { text(l, 8, cy + 82 + j * 14, colors.faint); }); }

    // histogram panel
    var px = P.px, pw = P.pw, hy = P.hy, hh = P.hh, mx = 10;
    for (i = 0; i < NB; i++) { if (F[i] > mx) mx = F[i]; if (B[i] > mx) mx = B[i]; } mx *= 1.1;
    text("Positron counts per 5 ns bin  (N = " + fmt(N) + ")", px, hy - 10, colors.muted);
    ctx.strokeStyle = colors.rule; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(px, hy); ctx.lineTo(px, hy + hh); ctx.lineTo(px + pw, hy + hh); ctx.stroke();
    [[F, colors.fg], [B, colors.blue]].forEach(function (s) {
      ctx.strokeStyle = s[1]; ctx.lineWidth = 1.2; ctx.beginPath();
      for (var j = 0; j < NB; j++) { var X = px + pw * (j + 0.5) / NB, Y = hy + hh - s[0][j] / mx * hh; j ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
      ctx.stroke();
    });
    text("F", px + pw - 24, hy + 10, colors.fg); text("B", px + pw - 10, hy + 10, colors.blue);
    [[0, "0"], [0.5, "0.5"], [1, "1.0 µs"]].forEach(function (tk) { text(tk[1], px + pw * tk[0], hy + hh + 14, colors.faint, tk[0] === 0 ? "center" : tk[0] === 1 ? "right" : "center"); });

    // asymmetry panel
    var ay = P.ay, ah = P.ah, mid = ay + ah / 2;
    text("Asymmetry  A(t) = (F \u2212 B) / (F + B)", px, ay - 10, colors.muted);
    ctx.strokeStyle = colors.rule; ctx.beginPath(); ctx.moveTo(px, ay); ctx.lineTo(px, ay + ah); ctx.moveTo(px, mid); ctx.lineTo(px + pw, mid); ctx.stroke();
    ctx.fillStyle = colors.fg; ctx.globalAlpha = 0.55;
    for (i = 0; i < NB; i++) {
      var s = F[i] + B[i]; if (s < 4) continue; var y = (F[i] - B[i]) / s; y = Math.max(-0.5, Math.min(0.5, y));
      ctx.beginPath(); ctx.arc(px + pw * (i + 0.5) / NB, mid - y / 0.5 * ah / 2, 1.3, 0, 6.2832); ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (fit) {
      ctx.strokeStyle = colors.accent; ctx.lineWidth = 1.8; ctx.beginPath();
      for (i = 0; i <= 400; i++) { var t = TW * i / 400, v = Math.max(-0.5, Math.min(0.5, currentModel(t))); var X2 = px + pw * t / TW, Y2 = mid - v / 0.5 * ah / 2; i ? ctx.lineTo(X2, Y2) : ctx.moveTo(X2, Y2); }
      ctx.stroke();
    }
    [[0, "0"], [0.5, "0.5"], [1, "1.0 µs"]].forEach(function (tk) { text(tk[1], px + pw * tk[0], ay + ah + 14, colors.faint, tk[0] === 0 ? "center" : tk[0] === 1 ? "right" : "center"); });

    // readout
    var ry = P.ry, l1, l2, l3;
    if (!fit) { l1 = N < NFIT ? "Collecting events; the fit starts at " + fmt(NFIT) + "." : "Fitting\u2026"; l2 = "Each decay is one count in the forward or backward detector."; l3 = ""; }
    else if (fit.kind === "osc") {
      l1 = "Best model: precession, frequency " + fit.f.toFixed(2) + " \u00B1 " + fit.sf.toFixed(2) + " MHz";
      l2 = "Local field B\u03BC = frequency / (\u03B3\u03BC/2\u03C0) = " + Math.round(fit.f / GAMMA * 1000) + " \u00B1 " + Math.max(0.1, fit.sf / GAMMA * 1000).toFixed(1) + " mT";
      l3 = site.kt ? "" : "True frequency " + site.f.toFixed(1) + " MHz  \u00B7  \u03C7\u00B2/dof = " + fit.rchi.toFixed(2);
    } else {
      l1 = "Best model: Kubo\u2013Toyabe, \u0394 = " + fit.delta.toFixed(2) + " \u00B1 " + fit.sd.toFixed(2) + " \u00B5s\u207B\u00B9";
      l2 = "No static field: only the nuclear dipoles act (what UNDI computes).";
      l3 = (site.kt ? "True \u0394 = " + site.delta.toFixed(1) + " \u00B5s\u207B\u00B9  \u00B7  " : "") + "\u03C7\u00B2/dof = " + fit.rchi.toFixed(2);
    }
    text(l1, px, ry, colors.fg); text(l2, px, ry + 15, colors.muted); if (l3) text(l3, px, ry + 30, colors.faint);
  }

  // ## simulation loop #############################################################
  function frame(now) {
    raf = 0;
    var dt = Math.min(0.1, (now - last) / 1000); last = now;
    var site = SITES[cur];
    if (phase === "run") {
      acc += Math.min(60000, 150 + 0.25 * N) * dt; var n = Math.floor(acc); acc -= n; if (N + n > NMAX) n = NMAX - N; if (n > 0) emit(n);
      if (N >= NMAX) { phase = "hold"; pt = now; }
    } else if (now - pt > 9000 && now - lastClick > 30000) { cur = (cur + 1) % SITES.length; reset(); }
    if (N >= NFIT && (now - fitAt > 500) && N !== fitN) { runFit(); fitAt = now; }
    phaseVis += dt * 2 * Math.PI * (0.4 + (site.kt ? 0 : 0.012 * site.f));
    vacc += 14 * dt;
    while (vacc >= 1) {                                    // schematic positrons, biased along the spin
      vacc -= 1; var bias = site.kt ? 0.1 : 0.7 * Math.cos(phaseVis);
      flights.push({ dir: Math.random() < 0.5 * (1 + bias) ? -1 : 1, jy: Math.random() * 2 - 1, k: 0 });
    }
    flights.forEach(function (f) { f.k += dt / 0.45; if (f.k >= 1) { if (f.dir < 0) flashF = 1; else flashB = 1; } });
    flights = flights.filter(function (f) { return f.k < 1; });
    flashF *= Math.exp(-dt * 6); flashB *= Math.exp(-dt * 6);
    draw(); start();
  }
  function start() { if (!raf && visible && !reduce) { if (resume) { last = performance.now(); resume = false; } raf = requestAnimationFrame(frame); } }

  function fillAll() { reset(); emit(250000); runFit(); phase = "hold"; pt = 1e15; draw(); }
  canvas.addEventListener("pointerdown", function (e) {
    var r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    for (var i = 0; i < chips.length; i++) {
      var c = chips[i];
      if (x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h) { cur = i; lastClick = performance.now(); if (reduce) fillAll(); else { reset(); } return; }
    }
  });
  canvas.style.cursor = "default";
  new IntersectionObserver(function (e) { visible = e[0].isIntersecting; if (!visible) resume = true; if (visible) start(); }, { rootMargin: "100px" }).observe(canvas);
  addEventListener("resize", layout);
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", theme);
  new MutationObserver(theme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  theme(); layout();
  if (reduce) fillAll(); else start();
})();
