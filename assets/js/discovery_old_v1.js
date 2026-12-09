// About page background: a materials-discovery loop, drawn quietly in the margins.
//
//   · The dots are candidate crystal structures in a learned latent space: they sit
//     in loose families (clusters), each with a predicted property p and an
//     uncertainty u. Filled dots have been "computed" (DFT / μSR); rings are
//     still just predictions. Terracotta marks promising candidates (high p).
//   · The pointer is the acquisition function. Around it the candidates form a
//     radius graph, as a graph neural network would build it, and messages
//     (small pulses) flow along the edges toward the query.
//   · Active learning: the query evaluates the candidate with the best
//     acquisition score a = (0.4 + p)(0.3 + u) inside its reach, at most a few
//     per second. The new label shrinks the uncertainty of its neighbours,
//     u = min(1, d / 150 px) to the nearest computed point; after about a minute
//     a label is forgotten, so the picture keeps exploring.
//   · Small perovskite ABX₃ fragments turn slowly (faster when the query is near);
//     one carries a muon at an interstitial site, off the anion.
// Idle, the query wanders by itself. Plain canvas, no dependencies. The property
// field and the scores are illustrative, not a trained model.
(function () {
  var canvas = document.querySelector("canvas.sky");
  if (!canvas) return;
  var ctx = canvas.getContext("2d");
  if (!ctx) { canvas.hidden = true; return; }
  var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  var W = 0, H = 0, dpr = 1, dark = false, C = {};
  var nodes = [], motifs = [], pulses = [], waves = [];
  var q = { x: 0, y: 0, m: 0.7 }, aim = null, lastMove = -1e9, t0 = performance.now(), lastAcq = 0;
  var seed = (Math.random() * 1e9) | 0, R = 130, FORGET = 55;

  function rng(s) { return function () { s |= 0; s = s + 0x6D2B79F5 | 0; var t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function gauss(r) { return Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(6.2831853 * r()); }

  // ## colours #############################################################
  function css(n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }
  function rgb(c, fb) {
    var m;
    if ((m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c))) { var h = m[1]; if (h.length === 3) h = h.replace(/./g, "$&$&"); return [parseInt(h.substr(0, 2), 16), parseInt(h.substr(2, 2), 16), parseInt(h.substr(4, 2), 16)]; }
    return fb;
  }
  function rgba(c, a) { return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + Math.max(0, Math.min(1, a)).toFixed(3) + ")"; }
  function theme() {
    dark = getComputedStyle(document.documentElement).colorScheme === "dark";
    C = { ink: rgb(css("--fg"), [26, 26, 24]), accent: rgb(css("--accent"), [181, 84, 45]), blue: rgb(css("--accent-2"), [58, 111, 140]), gain: dark ? 1 : 0.8 };
    draw(performance.now());
  }

  // ## building the scene #############################################################
  function margins() {
    var col = Math.min(W, 760), side = (W - col) / 2;
    return side > 140 ? [[0, side], [W - side, W]] : [[0, W]];
  }
  var slot = 0;
  function spot(r, pad) {
    var ms = margins(), m = ms[slot++ % ms.length];
    return { x: m[0] + pad + r() * Math.max(1, m[1] - m[0] - 2 * pad), y: pad + r() * Math.max(1, H - 2 * pad) };
  }
  function prop(x, y) {        // smooth "property landscape": three random plane waves
    var s = 0; for (var i = 0; i < waves.length; i++) s += Math.sin(waves[i][0] * x + waves[i][1] * y + waves[i][2]);
    return Math.max(0, Math.min(1, 0.5 + 0.17 * s));
  }
  function recomputeU() {
    var known = nodes.filter(function (n) { return n.known; });
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i], d = 1e9;
      for (var k = 0; k < known.length; k++) { var dx = n.x - known[k].x, dy = n.y - known[k].y, dd = dx * dx + dy * dy; if (dd < d) d = dd; }
      n.u = n.known ? 0 : Math.min(1, Math.sqrt(d) / 150);
    }
  }
  function build() {
    var r = rng(seed); nodes = []; motifs = []; pulses = []; slot = 0; waves = [];
    for (var w = 0; w < 3; w++) { var ang = r() * 6.2832, k = 6.2832 / (260 + 260 * r()); waves.push([k * Math.cos(ang), k * Math.sin(ang), r() * 6.2832]); }
    var area = W * H, big = W > 900;
    function add(x, y, z) {
      nodes.push({ x: x, y: y, z: z, p: prop(x, y), u: 1, known: r() < 0.1 ? 1 : 0, tk: 0, ph: r() * 6.2832, wa: 1.5 + 3 * r(), ws: 0.2 + 0.4 * r(), h: r() });
    }
    // families of candidates: elongated Gaussian clouds (like a 2-D embedding of structures)
    var nc = big ? 9 : 5;
    for (var c = 0; c < nc; c++) {
      var s = spot(r, 60), sz = 45 + 55 * r(), ratio = 0.35 + 0.5 * r(), a = r() * 3.1416, z = 0.35 + 0.65 * r(), n = Math.round(26 + 30 * r());
      for (var i = 0; i < n; i++) {
        var gx = gauss(r) * sz, gy = gauss(r) * sz * ratio;
        add(s.x + gx * Math.cos(a) - gy * Math.sin(a), s.y + gx * Math.sin(a) + gy * Math.cos(a), Math.min(1, Math.max(0.2, z + 0.12 * gauss(r))));
      }
    }
    var nb = Math.round(area / 16000);                       // loose background scatter
    for (var j = 0; j < nb; j++) add(r() * W, r() * H, 0.2 + 0.5 * r());
    recomputeU();
    var nm = big ? 3 : 2; for (var m = 0; m < nm; m++) motif(r, m);
  }
  function motif(r, idx) {            // 2×2×2 perovskite block: A at corners, B at centres, X at face centres
    var s = spot(r, 110), atoms = [], bonds = [], key = {};
    function atom(x, y, z, t) { var k = x + "," + y + "," + z; if (key[k] === undefined) { key[k] = atoms.length; atoms.push({ x: x - 1, y: y - 1, z: z - 1, t: t }); } return key[k]; }
    for (var i = 0; i <= 2; i++) for (var j = 0; j <= 2; j++) for (var k = 0; k <= 2; k++) atom(i, j, k, "A");
    for (i = 0; i < 2; i++) for (j = 0; j < 2; j++) for (k = 0; k < 2; k++) {
      var b = atom(i + 0.5, j + 0.5, k + 0.5, "B");
      [[.5, 0, 0], [-.5, 0, 0], [0, .5, 0], [0, -.5, 0], [0, 0, .5], [0, 0, -.5]].forEach(function (d) {
        bonds.push([b, atom(i + 0.5 + d[0], j + 0.5 + d[1], k + 0.5 + d[2], "X")]);
      });
    }
    motifs.push({ x: s.x, y: s.y, size: 34 + 14 * r(), tilt: 0.35 + 0.3 * r(), ang: r() * 6.2832, dir: idx % 2 ? -1 : 1, atoms: atoms, bonds: bonds, muon: idx === 0 });
  }

  // ## active learning #############################################################
  function acquire(now) {
    var minGap = aim && now - lastMove < 3000 ? 350 : 700;
    if (now - lastAcq < minGap || q.m < 0.5) return;
    var best = null, bs = -1;
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i]; if (n.known) continue;
      var dx = n.sx - q.x, dy = n.sy - q.y; if (dx * dx + dy * dy > 34 * 34) continue;
      var sc = (0.4 + n.p) * (0.3 + n.u); if (sc > bs) { bs = sc; best = n; }
    }
    if (!best) return;
    lastAcq = now; best.known = 1; best.tk = now; pulses.push({ x: best.sx, y: best.sy, t: now, hot: best.p > 0.68 });
    recomputeU();
  }
  function forget(now) {
    var changed = false;
    for (var i = 0; i < nodes.length; i++) { var n = nodes[i]; if (n.known && n.tk && now - n.tk > FORGET * 1000) { n.known = 0; n.tk = 0; changed = true; } }
    if (changed) recomputeU();
  }

  // ## drawing #############################################################
  var angPrev = 0;
  function project(t) {                 // gentle camera drift: nearer layers shift more
    var cx = 20 * Math.sin(t * 0.07) + 8 * Math.sin(t * 0.031 + 1), cy = 12 * Math.sin(t * 0.053 + 2);
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      var x = n.x + cx * n.z + n.wa * Math.sin(t * n.ws + n.ph), y = n.y + cy * n.z + n.wa * Math.cos(t * n.ws * 0.8 + n.ph);
      var dx = q.x - x, dy = q.y - y, d2 = dx * dx + dy * dy, wgt = Math.exp(-d2 / (2 * (R * 0.55) * (R * 0.55))) * 0.10 * q.m;   // the cloud leans toward the query
      n.sx = x + dx * wgt; n.sy = y + dy * wgt;
    }
  }
  function draw(now) {
    if (!W) return;
    var t = reduce ? 0 : (now - t0) / 1000, g = C.gain;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    project(t);

    // motifs (behind everything else)
    motifs.forEach(function (m) {
      var near = Math.hypot(q.x - m.x, q.y - m.y) < 240 ? 1 : 0, ca = Math.cos(m.ang), sa = Math.sin(m.ang), ct = Math.cos(m.tilt), st = Math.sin(m.tilt);
      var P = m.atoms.map(function (a) {
        var x = a.x * ca + a.z * sa, z0 = -a.x * sa + a.z * ca, y = a.y * ct - z0 * st, z = a.y * st + z0 * ct, f = 1 / (1 - 0.12 * z);
        return { x: m.x + x * m.size * f, y: m.y + y * m.size * f, z: z, t: a.t, f: f };
      });
      ctx.lineWidth = 1;
      m.bonds.forEach(function (b) {
        var p0 = P[b[0]], p1 = P[b[1]], a = (0.15 + 0.06 * (p0.z + p1.z)) * g * (near ? 1.8 : 1);
        ctx.strokeStyle = rgba(C.ink, a); ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
      });
      P.forEach(function (p) {
        var a = (0.38 + 0.12 * p.z) * g, r = (p.t === "B" ? 2.6 : p.t === "X" ? 2 : 1.5) * p.f;
        ctx.fillStyle = rgba(p.t === "X" ? C.blue : C.ink, p.t === "A" ? a * 0.6 : a);
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.2832); ctx.fill();
      });
      if (m.muon) {                     // a muon near an anion, off the bond axis, with a slow pulse
        var xa = [0.7 - 1, 0.5 - 1, 0 - 1], x = xa[0] * ca + xa[2] * sa, z0 = -xa[0] * sa + xa[2] * ca, y = xa[1] * ct - z0 * st, f = 1 / (1 - 0.12 * (xa[1] * st + z0 * ct));
        var mx = m.x + x * m.size * f + 1.2 * Math.sin(t * 7), my = m.y + y * m.size * f + 1.2 * Math.cos(t * 6), pu = (t * 0.5) % 1;
        ctx.strokeStyle = rgba(C.accent, (1 - pu) * 0.5 * g); ctx.beginPath(); ctx.arc(mx, my, 3 + 11 * pu, 0, 6.2832); ctx.stroke();
        ctx.fillStyle = rgba(C.accent, 0.95 * g); ctx.beginPath(); ctx.arc(mx, my, 2.6, 0, 6.2832); ctx.fill();
      }
    });

    // candidates, batched by depth layer
    var layers = [[], [], []];
    for (var i = 0; i < nodes.length; i++) layers[nodes[i].z < 0.45 ? 0 : nodes[i].z < 0.75 ? 1 : 2].push(nodes[i]);
    layers.forEach(function (L, li) {
      var al = (0.22 + 0.12 * li) * g, rr = 1.5 + 0.5 * li;
      ctx.lineWidth = 1; ctx.strokeStyle = rgba(C.ink, al); ctx.beginPath();            // unlabeled: rings
      L.forEach(function (n) { if (!n.known) { ctx.moveTo(n.sx + rr, n.sy); ctx.arc(n.sx, n.sy, rr, 0, 6.2832); } });
      ctx.stroke();
      ctx.fillStyle = rgba(C.ink, al * 2.2); ctx.beginPath();                            // computed, ordinary
      L.forEach(function (n) { if (n.known && n.p <= 0.68) { ctx.moveTo(n.sx + rr + 0.6, n.sy); ctx.arc(n.sx, n.sy, rr + 0.6, 0, 6.2832); } });
      ctx.fill();
      ctx.fillStyle = rgba(C.accent, Math.min(1, al * 3.2)); ctx.beginPath();           // computed, promising
      L.forEach(function (n) { if (n.known && n.p > 0.68) { ctx.moveTo(n.sx + rr + 1, n.sy); ctx.arc(n.sx, n.sy, rr + 1, 0, 6.2832); } });
      ctx.fill();
    });

    // the query: radius graph, messages flowing inward, uncertainty halos
    var m = q.m, sel = [];
    for (i = 0; i < nodes.length; i++) { var n = nodes[i], dx = n.sx - q.x, dy = n.sy - q.y, d = Math.sqrt(dx * dx + dy * dy); if (d < R) sel.push({ n: n, d: d }); }
    sel.sort(function (a, b) { return a.d - b.d; }); sel = sel.slice(0, 16);
    ctx.lineWidth = 1;
    sel.forEach(function (s) {
      var fall = Math.pow(1 - s.d / R, 1.3) * m, hot = s.n.p > 0.68 && s.n.known || (!s.n.known && s.n.p > 0.68);
      ctx.strokeStyle = rgba(hot ? C.accent : C.ink, 0.42 * fall * g); ctx.beginPath(); ctx.moveTo(s.n.sx, s.n.sy); ctx.lineTo(q.x, q.y); ctx.stroke();
      var u = (t * 0.55 + s.n.h) % 1;                                                   // message moving toward the query
      ctx.fillStyle = rgba(hot ? C.accent : C.ink, 0.9 * fall * g); ctx.beginPath(); ctx.arc(s.n.sx + (q.x - s.n.sx) * u, s.n.sy + (q.y - s.n.sy) * u, 1.5, 0, 6.2832); ctx.fill();
      if (!s.n.known) {                                                                  // uncertainty halo
        ctx.strokeStyle = rgba(C.blue, 0.5 * fall * g * (0.4 + s.n.u)); ctx.beginPath(); ctx.arc(s.n.sx, s.n.sy, 4 + 9 * s.n.u, 0, 6.2832); ctx.stroke();
      }
    });
    for (i = 0; i < sel.length; i++) for (var j = i + 1; j < sel.length; j++) {
      var A = sel[i].n, B = sel[j].n, dd = Math.hypot(A.sx - B.sx, A.sy - B.sy);
      if (dd > R * 0.5) continue;
      var f2 = (1 - dd / (R * 0.5)) * (1 - Math.max(sel[i].d, sel[j].d) / R) * m;
      ctx.strokeStyle = rgba(C.ink, 0.28 * f2 * g); ctx.beginPath(); ctx.moveTo(A.sx, A.sy); ctx.lineTo(B.sx, B.sy); ctx.stroke();
      var uu = (t * 0.5 + A.h + B.h) % 1, from = sel[i].d > sel[j].d ? A : B, to = from === A ? B : A;
      ctx.fillStyle = rgba(C.ink, 0.7 * f2 * g); ctx.beginPath(); ctx.arc(from.sx + (to.sx - from.sx) * uu, from.sy + (to.sy - from.sy) * uu, 1.2, 0, 6.2832); ctx.fill();
    }
    ctx.setLineDash([2, 5]); ctx.strokeStyle = rgba(C.ink, 0.22 * m * g); ctx.beginPath(); ctx.arc(q.x, q.y, R, 0, 6.2832); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = rgba(C.accent, 0.95 * g); ctx.beginPath(); ctx.arc(q.x, q.y, 2.8, 0, 6.2832); ctx.fill();

    // evaluation pulses
    pulses = pulses.filter(function (p) { return now - p.t < 1100; });
    pulses.forEach(function (p) {
      var k = (now - p.t) / 1100; ctx.strokeStyle = rgba(p.hot ? C.accent : C.ink, (1 - k) * 0.75 * g); ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(p.x, p.y, 3 + 26 * k, 0, 6.2832); ctx.stroke();
    });
  }

  // ## frame loop #############################################################
  function idlePath(now) {
    var t = (now - t0) / 1000;
    return { x: W * (0.5 + 0.44 * Math.sin(t * 0.06 + 1.3)), y: H * (0.5 + 0.38 * Math.sin(t * 0.083)) };
  }
  var raf = 0, last = performance.now();
  function frame(now) {
    raf = 0;
    var dt = Math.min(0.05, (now - last) / 1000); last = now;
    var live = aim && now - lastMove < 3000, target = live ? aim : idlePath(now), e = 1 - Math.exp(-dt * (live ? 5 : 0.8));
    q.x += (target.x - q.x) * e; q.y += (target.y - q.y) * e;
    q.m += ((live ? 1 : 0.7) - q.m) * (1 - Math.exp(-dt * 1.5));
    motifs.forEach(function (m) { var near = Math.hypot(q.x - m.x, q.y - m.y) < 240; m.ang += m.dir * dt * (0.12 + (near ? 0.35 : 0)); });
    forget(now); acquire(now); draw(now); wake();
  }
  function wake() { if (!raf && !reduce && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); } }

  function resize() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    var nw = innerWidth, nh = innerHeight;
    if (Math.abs(nw - W) < 2 && Math.abs(nh - H) < 120 && nodes.length) return;
    W = nw; H = nh; canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    if (!q.x) { var p = idlePath(performance.now()); q.x = p.x; q.y = p.y; }
    build(); draw(performance.now());
  }
  addEventListener("pointermove", function (ev) {
    aim = { x: ev.clientX, y: ev.clientY }; lastMove = performance.now();
    if (reduce) { q.x = aim.x; q.y = aim.y; q.m = 1; draw(performance.now()); }
  }, { passive: true });
  var rt; addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(resize, 150); });
  document.addEventListener("visibilitychange", wake);
  new MutationObserver(theme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", theme);

  if (reduce) q.m = 0.7;
  theme(); resize(); wake();
})();
