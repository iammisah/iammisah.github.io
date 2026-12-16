// "From site to signal" — a μSR figure. Plain canvas, no dependencies.
//
// Left: a schematic antiferromagnetic oxide plane. Cations carry ordered moments
// (arrows); anions sit on the bonds. The shaded wells are a schematic energy
// landscape for a μ⁺ — in real work these minima come from DFT relaxations.
// Click to implant a muon: it thermalises, relaxes into the nearest minimum
// (the neighbouring anion shifts a little), and the dipolar field of the ordered
// moments at that site is summed from the lattice,
//     B = Σ [3(m·r̂)r̂ − m] / r³ .
// Right: the resulting μSR signal. A site with a static field gives precession,
//     A(t) = A0 cos(γμ B t) e^(−λt),   ν = γμ B / 2π,  γμ/2π = 135.5 MHz/T,
// while the high-symmetry hollow sees almost no net field, so only nuclear
// dipoles act on it and the signal is a Gaussian Kubo–Toyabe function,
//     A(t) = 1/3 + 2/3 (1 − Δ²t²) e^(−Δ²t²/2)   (what UNDI computes).
// Field and frequency scales are illustrative, not fitted to a material.
(function () {
  var root = document.querySelector("[data-muon]");
  if (!root) return;
  var canvas = root.querySelector("canvas"), ctx = canvas.getContext("2d");
  var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ## model (lattice units: cations at integer (i, j), anions on the bonds) #############################################################
  var GAMMA = 135.5;          // MHz / T
  var TSCALE = 0.007;         // tesla per unit of summed dipole field (illustrative)
  var TMAX = 0.6;             // µs shown on the time axis (OLD) , 0.5
  //var TMAX = 1.0;             // µs shown on the time axis
  var LAMBDA = 2.5, DELTA = 7;// µs⁻¹ // (OLD)
  //var LAMBDA = 1.6, DELTA = 7;// µs⁻¹
  var WELLS = [               // [du, dv, depth, width] relative to a cell origin
    [0.5, 0.22, 1.0, 0.09], [0.5, -0.22, 1.0, 0.09],      // type A: off the horizontal-bond anions
    [0.22, 0.5, 0.8, 0.09], [-0.22, 0.5, 0.8, 0.09],      // type B: off the vertical-bond anions
    [0.5, 0.5, 0.45, 0.14]                                // type C: hollow of the plaquette
  ];
  var SITE_NAMES = ["A", "B", "C"];
  function moment(j) { return (j & 1) ? -1 : 1; }          // stripe AFM, moments along x

  function V(u, v) {
    var s = 0, i0 = Math.floor(u) - 1, j0 = Math.floor(v) - 1;
    for (var i = i0; i < i0 + 4; i++) for (var j = j0; j < j0 + 4; j++) {
      var dx = u - i, dy = v - j;
      s += 0.9 * Math.exp(-(dx * dx + dy * dy) / (2 * 0.17 * 0.17));          // cation repulsion
      for (var k = 0; k < WELLS.length; k++) {
        var w = WELLS[k], ax = u - (i + w[0]), ay = v - (j + w[1]);
        s -= w[2] * Math.exp(-(ax * ax + ay * ay) / (2 * w[3] * w[3]));
      }
    }
    return s;
  }
  function relax(u, v) {
    var h = 0.003, path = [[u, v]], n;
    for (n = 0; n < 4000; n++) {
      var gx = (V(u + h, v) - V(u - h, v)) / (2 * h), gy = (V(u, v + h) - V(u, v - h)) / (2 * h), gm = Math.hypot(gx, gy);
      if (gm < 0.03) break;
      var st = Math.min(0.006, 0.003 * gm + 0.0004);
      u -= gx / gm * st; v -= gy / gm * st;
      if (n % 4 === 0) path.push([u, v]);
    }
    path.push([u, v]);
    return path;
  }
  function field(u, v) {      // dipolar sum over ordered moments (in units of m/a³)
    var bx = 0, by = 0;
    for (var i = Math.floor(u) - 9; i <= Math.floor(u) + 9; i++) for (var j = Math.floor(v) - 9; j <= Math.floor(v) + 9; j++) {
      var dx = u - i, dy = v - j, r = Math.max(Math.hypot(dx, dy), 0.3), ux = dx / r, uy = dy / r, m = moment(j), md = m * ux;
      bx += (3 * md * ux - m) / (r * r * r); by += (3 * md * uy) / (r * r * r);
    }
    return [bx, by];
  }
  function siteType(u, v) {   // which well is the final position in?
    var fu = u - Math.floor(u), fv = v - Math.floor(v);
    if (Math.abs(fu - 0.5) < 0.12 && Math.abs(fv - 0.5) < 0.12) return 2;
    return Math.abs(fu - 0.5) < Math.abs(fv - 0.5) ? 0 : 1;
  }
  function signal(m, t) {
    if (m.kt) { var x = DELTA * t; return 1 / 3 + 2 / 3 * (1 - x * x) * Math.exp(-x * x / 2); }
    return Math.cos(2 * Math.PI * m.f * t) * Math.exp(-LAMBDA * t);
  }

  // ## layout / colours #############################################################
  var fs = 13, lh = 17, W = 0, H = 0, dpr = 1, stacked = false, Wl = 0, Hl = 0, a = 60, U0 = -0.25, V0 = -0.15;
  var colors = {}, pot = null, raf = 0, visible = true, last = 0;
  function css(n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }
  function rgb(c) {
    var m;
    if ((m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c))) { var h = m[1]; if (h.length === 3) h = h.replace(/./g, "$&$&"); return [parseInt(h.substr(0, 2), 16), parseInt(h.substr(2, 2), 16), parseInt(h.substr(4, 2), 16)]; }
    if ((m = /rgba?\((\d+)[ ,]+(\d+)[ ,]+(\d+)/.exec(c))) return [+m[1], +m[2], +m[3]];
    return [181, 84, 45];
  }
  function theme() {
    colors = { bg: css("--bg") || "#fbfaf7", fg: css("--fg") || "#1a1a18", muted: css("--muted") || "#6e6c66", faint: css("--faint") || "#a19e96",
               rule: css("--rule") || "#e6e3dc", accent: css("--accent") || "#b5542d", blue: css("--accent-2") || "#3a6f8c" };
    buildPotential(); draw();
  }
  function buildPotential() {
    if (!Wl) return;
    var gw = Math.max(20, Math.round(Wl / 4)), gh = Math.max(20, Math.round(Hl / 4));
    var off = document.createElement("canvas"); off.width = gw; off.height = gh;
    var c = off.getContext("2d"), img = c.createImageData(gw, gh), col = rgb(colors.accent);
    for (var y = 0; y < gh; y++) for (var x = 0; x < gw; x++) {
      var u = U0 + (x + 0.5) / gw * Wl / a, v = V0 + (y + 0.5) / gh * Hl / a, d = Math.max(0, -V(u, v)), k = (y * gw + x) * 4;
      img.data[k] = col[0]; img.data[k + 1] = col[1]; img.data[k + 2] = col[2]; img.data[k + 3] = Math.min(255, d * 150);
    }
    c.putImageData(img, 0, 0); pot = off;
  }
  function layout() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = canvas.clientWidth; stacked = W < 560;
    fs = Math.round(13 * (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) / 16 * 10) / 10; lh = Math.round(fs * 1.3);
    H = stacked ? 508 : 290; canvas.style.height = H + "px";
    canvas.width = W * dpr; canvas.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    Wl = stacked ? W : Math.round(W * 0.56); Hl = stacked ? 270 : H;
    a = Hl / 3.3;
    buildPotential(); draw();
  }
  function sx(u) { return (u - U0) * a; }
  function sy(v) { return (v - V0) * a; }

  // ## state machine for one implantation #############################################################
  var T_IMPLANT = 0.9, T_RELAX = 2.4, T_FIELD = 3.0, T_SIGNAL = 7.0, T_NEXT = 9.6;
  var run = null, ghost = null, cycle = 0, userClicked = false;
  function implant(u, v) {
    if (run) ghost = { m: run.m };
    var path = relax(u + (Math.random() - 0.5) * 0.01, v + (Math.random() - 0.5) * 0.01), end = path[path.length - 1];
    var B = field(end[0], end[1]), mag = Math.hypot(B[0], B[1]) * TSCALE, kt = mag < 0.02;
    run = { t0: performance.now() / 1000, start: [u, v], path: path, site: end, B: B,
            m: { f: GAMMA * mag, mT: mag * 1000, kt: kt, type: siteType(end[0], end[1]) } };
    if (reduce) run.t0 -= T_NEXT - 1;
  }
  function autoImplant() {
    var cols = Math.floor(Wl / a), i = 1 + Math.floor(Math.random() * Math.max(1, cols - 2)), j = 1 + Math.floor(Math.random() * 1);
    var w = [WELLS[0], WELLS[2], WELLS[4]][cycle % 3]; cycle++;
    implant(i + w[0] + (Math.random() - 0.5) * 0.25, j + w[1] + (Math.random() - 0.5) * 0.25);
  }
  function ease(x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }

  // ## drawing #############################################################
  function arrow(x0, y0, x1, y1, head) {
    var ang = Math.atan2(y1 - y0, x1 - x0);
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
    ctx.moveTo(x1, y1); ctx.lineTo(x1 - head * Math.cos(ang - 0.45), y1 - head * Math.sin(ang - 0.45));
    ctx.moveTo(x1, y1); ctx.lineTo(x1 - head * Math.cos(ang + 0.45), y1 - head * Math.sin(ang + 0.45)); ctx.stroke();
  }
  function draw() {
    if (!W) return;
    ctx.clearRect(0, 0, W, H);
    var tau = run ? performance.now() / 1000 - run.t0 : 0;
    var relaxP = run ? ease((tau - T_IMPLANT) / (T_RELAX - T_IMPLANT)) : 0;
    var fieldP = run ? ease((tau - T_RELAX) / (T_FIELD - T_RELAX)) : 0;
    var stage = !run ? 0 : tau < T_IMPLANT ? 0 : tau < T_RELAX ? 1 : tau < T_FIELD ? 2 : 3;
    var sans = css("--sans") || "sans-serif";

    // ## left panel: lattice #############################################################
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, Wl, Hl); ctx.clip();
    if (pot) { ctx.imageSmoothingEnabled = true; ctx.drawImage(pot, 0, 0, Wl, Hl); }
    var i0 = Math.floor(U0) - 1, i1 = Math.ceil(U0 + Wl / a) + 1, j0 = Math.floor(V0) - 1, j1 = Math.ceil(V0 + Hl / a) + 1;
    ctx.strokeStyle = colors.rule; ctx.lineWidth = 1; ctx.beginPath();
    for (var i = i0; i <= i1; i++) { ctx.moveTo(sx(i), sy(j0)); ctx.lineTo(sx(i), sy(j1)); }
    for (var j = j0; j <= j1; j++) { ctx.moveTo(sx(i0), sy(j)); ctx.lineTo(sx(i1), sy(j)); }
    ctx.stroke();

    // host anion nearest the final site shifts toward the muon as it relaxes
    var shift = null;
    if (run && relaxP > 0) {
      var su = run.site[0], sv = run.site[1], best = 9;
      [[Math.round(su - 0.5) + 0.5, Math.round(sv)], [Math.round(su), Math.round(sv - 0.5) + 0.5]].forEach(function (p) {
        var d = Math.hypot(su - p[0], sv - p[1]); if (d < best) { best = d; shift = { u: p[0], v: p[1], du: (su - p[0]) * 0.28 * relaxP, dv: (sv - p[1]) * 0.28 * relaxP }; }
      });
      if (run.m.type === 2) shift = null;
    }
    ctx.lineWidth = 1.2;
    for (i = i0; i <= i1; i++) for (j = j0; j <= j1; j++) {
      var x = sx(i), y = sy(j), m = moment(j);
      ctx.strokeStyle = colors.muted; arrow(x - m * 8, y, x + m * 8, y, 4);
      ctx.fillStyle = colors.fg; ctx.beginPath(); ctx.arc(x, y, 4.2, 0, 6.2832); ctx.fill();
      [[i + 0.5, j], [i, j + 0.5]].forEach(function (p) {
        var du = shift && shift.u === p[0] && shift.v === p[1] ? shift.du : 0, dv = shift && shift.u === p[0] && shift.v === p[1] ? shift.dv : 0;
        ctx.strokeStyle = colors.faint; ctx.fillStyle = colors.bg; ctx.beginPath(); ctx.arc(sx(p[0] + du), sy(p[1] + dv), 3, 0, 6.2832); ctx.fill(); ctx.stroke();
      });
    }

    if (run) {
      // muon position
      var mu, mv;
      if (tau < T_IMPLANT) { mu = run.start[0]; mv = run.start[1]; }
      else { var idx = relaxP * (run.path.length - 1), k0 = Math.floor(idx), k1 = Math.min(run.path.length - 1, k0 + 1), f = idx - k0;
             mu = run.path[k0][0] * (1 - f) + run.path[k1][0] * f; mv = run.path[k0][1] * (1 - f) + run.path[k1][1] * f; }
      var mx = sx(mu), my = sy(mv);
      if (tau < T_IMPLANT) {                       // arrival: ring that collapses onto the muon
        var p = tau / T_IMPLANT; ctx.strokeStyle = colors.accent; ctx.globalAlpha = 1 - p; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(mx, my, 6 + 22 * (1 - p), 0, 6.2832); ctx.stroke(); ctx.globalAlpha = 1;
      }
      if (fieldP > 0) {                            // contributing neighbours + resulting field
        ctx.strokeStyle = colors.faint; ctx.setLineDash([2, 3]); ctx.globalAlpha = fieldP; ctx.lineWidth = 1; ctx.beginPath();
        var near = [];
        for (i = Math.floor(run.site[0]) - 1; i <= Math.floor(run.site[0]) + 2; i++) for (j = Math.floor(run.site[1]) - 1; j <= Math.floor(run.site[1]) + 2; j++)
          near.push([Math.hypot(run.site[0] - i, run.site[1] - j), i, j]);
        near.sort(function (p, q) { return p[0] - q[0]; });
        for (var n = 0; n < 4; n++) { ctx.moveTo(mx, my); ctx.lineTo(sx(near[n][1]), sy(near[n][2])); }
        ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
        if (!run.m.kt) {
          var bm = Math.hypot(run.B[0], run.B[1]), L = Math.min(46, 10 + 1.7 * bm) * fieldP;
          ctx.strokeStyle = colors.blue; ctx.lineWidth = 2; arrow(mx, my, mx + run.B[0] / bm * L, my + run.B[1] / bm * L, 6);
          if (tau > T_FIELD) {                     // precession of the muon spin about B
            var ph = (tau - T_FIELD) * 2 * Math.PI * (0.5 + run.m.f / 14);
            ctx.strokeStyle = colors.accent; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(mx, my, 12, 5.5, Math.atan2(run.B[1], run.B[0]) + Math.PI / 2, 0, 6.2832); ctx.stroke();
            var ex = 12 * Math.cos(ph), ey = 5.5 * Math.sin(ph), rot = Math.atan2(run.B[1], run.B[0]) + Math.PI / 2;
            ctx.fillStyle = colors.accent; ctx.beginPath(); ctx.arc(mx + ex * Math.cos(rot) - ey * Math.sin(rot), my + ex * Math.sin(rot) + ey * Math.cos(rot), 2.4, 0, 6.2832); ctx.fill();
          }
        } else {
          ctx.strokeStyle = colors.blue; ctx.globalAlpha = fieldP; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(mx, my, 12, 0, 6.2832); ctx.stroke(); ctx.globalAlpha = 1;
        }
      }
      ctx.fillStyle = colors.accent; ctx.beginPath(); ctx.arc(mx, my, 4.4, 0, 6.2832); ctx.fill();
      ctx.fillStyle = colors.bg; ctx.font = "bold 7px " + sans; ctx.textAlign = "center"; ctx.fillText("μ", mx, my + 2.4);
    }
    // soft right edge, and quiet bars behind the stage labels and hint
    if (!stacked) { var g = ctx.createLinearGradient(Wl - 28, 0, Wl, 0); g.addColorStop(0, "rgba(0,0,0,0)"); ctx.globalCompositeOperation = "destination-out"; g.addColorStop(1, "rgba(0,0,0,1)"); ctx.fillStyle = g; ctx.fillRect(Wl - 28, 0, 28, Hl); ctx.globalCompositeOperation = "source-over"; }
    ctx.fillStyle = colors.bg; ctx.globalAlpha = 0.97; ctx.fillRect(0, 0, Wl, 26); ctx.fillRect(0, Hl - 24, Wl, 24); ctx.globalAlpha = 1;
    ctx.restore();

    // stage labels
    ctx.font = fs + "px " + sans; ctx.textAlign = "left"; var lx = 8, names = ["1 implant", "2 relax (DFT)", "3 local field", "4 signal"];
    for (var s = 0; s < 4; s++) { ctx.fillStyle = s === stage && run ? colors.fg : colors.faint; ctx.fillText(names[s], lx, 16); lx += ctx.measureText(names[s]).width + 14; }
    if (!userClicked) { ctx.fillStyle = colors.faint; ctx.textAlign = "left"; ctx.fillText("Click the lattice to implant a muon", 8, Hl - 8); }

    // ## right panel: signal #############################################################
    var px = stacked ? 40 : Wl + 40, pw = W - px - 12, py = stacked ? Hl + 24 : 30, ph = H - py - 62;
    var mid = py + ph / 2;
    ctx.strokeStyle = colors.rule; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(px, mid); ctx.lineTo(px + pw, mid); ctx.moveTo(px, py); ctx.lineTo(px, py + ph); ctx.stroke();
    ctx.fillStyle = colors.faint; ctx.textAlign = "left"; ctx.fillText("A(t)", px + 4, py + 10);
    ctx.textAlign = "right"; ctx.fillText("t (µs)", px + pw, py + ph + 14);
    var tw = ctx.measureText("t (µs)").width;
    ctx.fillText(String(TMAX), px + pw - tw - 8, py + ph + 14);
    ctx.textAlign = "center"; ctx.fillText("0", px, py + ph + 14);
    function trace(m, upTo, color, alpha, width) {
      ctx.strokeStyle = color; ctx.globalAlpha = alpha; ctx.lineWidth = width; ctx.beginPath();
      var N = 260, end = Math.floor(N * upTo);
      for (var q = 0; q <= end; q++) { var t = TMAX * q / N, X = px + pw * t / TMAX, Y = mid - signal(m, t) * ph / 2 * 0.9; q ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
      ctx.stroke(); ctx.globalAlpha = 1;
    }
    if (ghost) trace(ghost.m, 1, colors.faint, 0.55, 1.2);
    if (run && tau > T_FIELD) {
      var prog = Math.min(1, (tau - T_FIELD) / (T_SIGNAL - T_FIELD));
      trace(run.m, prog, colors.blue, 1, 1.8);
      var tx = px + pw * prog; ctx.fillStyle = colors.blue; ctx.beginPath(); ctx.arc(tx, mid - signal(run.m, TMAX * prog) * ph / 2 * 0.9, 2.6, 0, 6.2832); ctx.fill();
    }
    // readout
    ctx.font = fs + "px " + sans; ctx.textAlign = "left"; ctx.fillStyle = colors.muted;
    var ry = py + ph + 34;
    if (run && tau > T_RELAX) {
      var nm = "site " + SITE_NAMES[run.m.type];
      if (run.m.kt) { ctx.fillText(nm + " · no static field", px, ry); ctx.fillText("nuclear dipoles only → Kubo–Toyabe", px, ry + lh); }
      else { ctx.fillText(nm + " · Bμ ≈ " + Math.round(run.m.mT) + " mT", px, ry); ctx.fillText("ν = γμBμ/2π ≈ " + run.m.f.toFixed(1) + " MHz", px, ry + lh); }
    } else { ctx.fillText("Signal appears once the muon has settled", px, ry); }
    ctx.textAlign = "left";
  }

  function frame() {
    raf = 0;
    if (run && performance.now() / 1000 - run.t0 > T_NEXT && !holdUser) autoImplant();
    draw();
    if (visible && !reduce) raf = requestAnimationFrame(frame);
  }
  function start() { if (!raf && visible && !reduce) raf = requestAnimationFrame(frame); }

  var holdUser = false, holdTimer = 0;
  canvas.addEventListener("pointerdown", function (e) {
    var r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (x > Wl || y > Hl) return;
    userClicked = true; implant(U0 + x / a, V0 + y / a);
    holdUser = true; clearTimeout(holdTimer); holdTimer = setTimeout(function () { holdUser = false; }, 4000);  // let people read the result
    if (reduce) draw();
  });

  new IntersectionObserver(function (e) { visible = e[0].isIntersecting; if (visible) start(); }, { rootMargin: "100px" }).observe(canvas);
  addEventListener("resize", layout);
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", theme);
  new MutationObserver(theme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  theme(); layout();
  autoImplant();
  if (reduce) draw(); else start();
})();