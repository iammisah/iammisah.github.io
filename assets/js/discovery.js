// About page background: a materials-discovery loop, tied to muon-spin work.
//
// The question it draws: which material, and which muon site, should we compute next?
//   · Each dot is a CANDIDATE: a material and a muon stopping site. Candidates form
//     families (the materials studied in this research) in a loose map, as an
//     embedding of structures would.
//   · The quantity being learned is the muon local field B_μ. Every candidate has a
//     predicted B_μ and an uncertainty. Rings are predictions only; filled dots have
//     been COMPUTED (a DFT workflow finds the site and the field, μSR measures it).
//     Terracotta marks PROMISING candidates: a strong field, i.e. a clear μSR signal.
//   · The pointer is the QUERY. Around it the candidates form a radius graph, as a
//     graph neural network would build it, with messages (small pulses) flowing
//     inward. Blue halos show uncertainty.
//   · Active learning: the query computes the candidate with the best acquisition
//     score a = (0.4 + p)(0.3 + u) within its reach, a few per second, and a small
//     μSR trace appears at the new point. The new label lowers the uncertainty of its
//     neighbours, u = min(1, d / 150 px) to the nearest computed point. Labels are
//     forgotten after about a minute, so the search keeps exploring.
//   · A Sr₂ZnReO₆-type double perovskite turns slowly in the margin (faster when the
//     query is near), with a muon next to an anion, off the bond axis.
// A legend and a live readout in the left margin explain what is on screen (wide
// screens only). Idle, the query wanders by itself. Plain canvas, no dependencies.
// The landscape, scores and field values are illustrative, not a trained model.
(function () {
  var canvas = document.querySelector("canvas.sky");
  if (!canvas) return;
  var ctx = canvas.getContext("2d");
  if (!ctx) { canvas.hidden = true; return; }
  var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  var W = 0, H = 0, dpr = 1, dark = false, C = {}, sans = "sans-serif";
  var nodes = [], clusters = [], motifs = [], pulses = [], waves = [], nKnown = 0, side = 0;
  var q = { x: 0, y: 0, m: 0.7 }, aim = null, lastMove = -1e9, t0 = performance.now(), lastAcq = 0;
  var lastEval = null, hover = null, hoverT = -1e9;
  var seed = (Math.random() * 1e9) | 0, R = 130, FORGET = 55, PULSE = 1600;
  var FAMILIES = ["Re double perovskites", "Tb molecular magnets", "Fe-based magnets", "Co / Pr oxides", "Chalcogenides", "Superconductors", "Gap magnets"];

  function rng(s) { return function () { s |= 0; s = s + 0x6D2B79F5 | 0; var t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function gauss(r) { return Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(6.2831853 * r()); }
  function bOf(n) { return Math.round(20 + 180 * n.p); }          // illustrative B_μ in mT
  function dOf(n) { return Math.round(10 + 50 * n.u); }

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
    sans = css("--sans") || "sans-serif";
    C = { ink: rgb(css("--fg"), [26, 26, 24]), accent: rgb(css("--accent"), [181, 84, 45]), blue: rgb(css("--accent-2"), [58, 111, 140]), gain: dark ? 1 : 0.8 };
    draw(performance.now());
  }

  // ## building the scene #############################################################
  function margins() {
    var col = Math.min(W, 760), sd = (W - col) / 2;
    return sd > 140 ? [[0, sd], [W - sd, W]] : [[0, W]];
  }
  var slot = 0, placed = [];
  function spot(r, pad) {          // pick a spot in a margin: clear of the legend panel and of other objects
    var ms = margins(), m = ms[slot++ % ms.length], pw = Math.min(236, side - 30), panel = pw >= 150 && H >= 520, p;
    for (var tries = 0; tries < 60; tries++) {
      p = { x: m[0] + pad + r() * Math.max(1, m[1] - m[0] - 2 * pad), y: pad + r() * Math.max(1, H - 2 * pad) };
      var bad = panel && m[0] === 0 && p.x < pw + 110 && p.y > H - 400;
      for (var k = 0; k < placed.length && !bad; k++) if (Math.hypot(p.x - placed[k].x, p.y - placed[k].y) < (tries < 40 ? 175 : 110)) bad = true;
      if (!bad) break;
    }
    placed.push(p); return p;
  }
  function prop(x, y) {        // smooth "property landscape": three random plane waves
    var s = 0; for (var i = 0; i < waves.length; i++) s += Math.sin(waves[i][0] * x + waves[i][1] * y + waves[i][2]);
    return Math.max(0, Math.min(1, 0.5 + 0.17 * s));
  }
  function recomputeU() {
    var known = nodes.filter(function (n) { return n.known; });
    nKnown = known.length;
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i], d = 1e9;
      for (var k = 0; k < known.length; k++) { var dx = n.x - known[k].x, dy = n.y - known[k].y, dd = dx * dx + dy * dy; if (dd < d) d = dd; }
      n.u = n.known ? 0 : Math.min(1, Math.sqrt(d) / 150);
    }
  }
  function build() {
    var r = rng(seed); nodes = []; clusters = []; motifs = []; pulses = []; slot = 0; placed = []; waves = []; lastEval = null; hover = null;
    side = (W - Math.min(W, 760)) / 2;
    for (var w = 0; w < 3; w++) { var ang = r() * 6.2832, k = 6.2832 / (260 + 260 * r()); waves.push([k * Math.cos(ang), k * Math.sin(ang), r() * 6.2832]); }
    var area = W * H, big = W > 900;
    for (var m = 0; m < 2; m++) motif(r, m);
    function add(x, y, z, fam) {
      nodes.push({ x: x, y: y, z: z, fam: fam, p: prop(x, y), u: 1, known: r() < 0.1 ? 1 : 0, tk: 0, ph: r() * 6.2832, wa: 1.5 + 3 * r(), ws: 0.2 + 0.4 * r(), h: r() });
      return nodes[nodes.length - 1];
    }
    // families of candidates: elongated Gaussian clouds (like a 2-D embedding of structures)
    var nc = big ? 6 : 5;
    for (var c = 0; c < nc; c++) {
      var s = spot(r, 70), sz = 45 + 45 * r(), ratio = 0.35 + 0.5 * r(), a = r() * 3.1416, z = 0.35 + 0.65 * r(), n = Math.round(26 + 28 * r());
      var cl = { name: FAMILIES[c % FAMILIES.length], members: [], sz: sz, x: s.x, y: s.y, left: s.x < W / 2 };
      for (var i = 0; i < n; i++) {
        var gx = gauss(r) * sz, gy = gauss(r) * sz * ratio;
        cl.members.push(add(s.x + gx * Math.cos(a) - gy * Math.sin(a), s.y + gx * Math.sin(a) + gy * Math.cos(a), Math.min(1, Math.max(0.2, z + 0.12 * gauss(r))), c % FAMILIES.length));
      }
      clusters.push(cl);
    }
    var nb = Math.round(area / 16000);                       // loose background scatter
    var pw = Math.min(236, side - 30), panel = pw >= 150 && H >= 520;
    for (var j = 0; j < nb; j++) { var bx = r() * W, by = r() * H, bz = 0.2 + 0.5 * r(); if (panel && bx < pw + 40 && by > H - 360) continue; add(bx, by, bz, -1); }
    recomputeU();
  }
  function motif(r, idx) {            // 2×2×2 double-perovskite block: A at corners, B / B′ alternating at centres, X on the bonds
    var s = spot(r, 120), atoms = [], bonds = [], key = {};
    function atom(x, y, z, t) { var k = x + "," + y + "," + z; if (key[k] === undefined) { key[k] = atoms.length; atoms.push({ x: x - 1, y: y - 1, z: z - 1, t: t }); } return key[k]; }
    for (var i = 0; i <= 2; i++) for (var j = 0; j <= 2; j++) for (var k = 0; k <= 2; k++) atom(i, j, k, "A");
    for (i = 0; i < 2; i++) for (j = 0; j < 2; j++) for (k = 0; k < 2; k++) {
      var b = atom(i + 0.5, j + 0.5, k + 0.5, (i + j + k) % 2 ? "B" : "Bp");
      [[.5, 0, 0], [-.5, 0, 0], [0, .5, 0], [0, -.5, 0], [0, 0, .5], [0, 0, -.5]].forEach(function (d) {
        bonds.push([b, atom(i + 0.5 + d[0], j + 0.5 + d[1], k + 0.5 + d[2], "X")]);
      });
    }
    motifs.push({ x: s.x, y: s.y, size: 34 + 12 * r(), tilt: 0.35 + 0.3 * r(), ang: r() * 6.2832, dir: idx % 2 ? -1 : 1, atoms: atoms, bonds: bonds, muon: idx === 0, left: s.x < W / 2 });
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
    lastAcq = now; best.known = 1; best.tk = now;
    pulses.push({ x: best.sx, y: best.sy, t: now, hot: best.p > 0.68, p: best.p });
    lastEval = { n: best, t: now };
    recomputeU();
  }
  function forget(now) {
    var changed = false;
    for (var i = 0; i < nodes.length; i++) { var n = nodes[i]; if (n.known && n.tk && now - n.tk > FORGET * 1000) { n.known = 0; n.tk = 0; changed = true; } }
    if (changed) recomputeU();
  }

  // ## drawing #############################################################
  function project(t) {                 // gentle camera drift: nearer layers shift more
    var cx = 20 * Math.sin(t * 0.07) + 8 * Math.sin(t * 0.031 + 1), cy = 12 * Math.sin(t * 0.053 + 2);
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      var x = n.x + cx * n.z + n.wa * Math.sin(t * n.ws + n.ph), y = n.y + cy * n.z + n.wa * Math.cos(t * n.ws * 0.8 + n.ph);
      var dx = q.x - x, dy = q.y - y, d2 = dx * dx + dy * dy, wgt = Math.exp(-d2 / (2 * (R * 0.55) * (R * 0.55))) * 0.10 * q.m;   // the cloud leans toward the query
      n.sx = x + dx * wgt; n.sy = y + dy * wgt;
    }
  }
  function wrap(text, maxW) {
    var words = text.split(" "), lines = [], cur = "";
    words.forEach(function (w) {
      var test = cur ? cur + " " + w : w;
      if (ctx.measureText(test).width > maxW && cur) { lines.push(cur); cur = w; } else cur = test;
    });
    if (cur) lines.push(cur);
    return lines;
  }
  function textAt(str, x, y, color, align) { ctx.fillStyle = color; ctx.textAlign = align || "left"; ctx.fillText(str, x, y); }

  // what the readout says right now, in plain words
  function readout(now) {
    if (lastEval && now - lastEval.t < 2600) {
      var n = lastEval.n;
      return { head: "Computed just now", body: (n.fam >= 0 ? FAMILIES[n.fam] : "Other material") + ": a DFT workflow finds the muon site and its local field, B\u03BC = " + bOf(n) + " mT. A \u03BCSR trace is predicted and the result joins the model." + (n.p > 0.68 ? " Strong field, so a clear signal." : "") };
    }
    if (hover && now - hoverT < 700) {
      var h = hover, fam = h.fam >= 0 ? FAMILIES[h.fam] : "Other material";
      if (h.known) return { head: "Computed candidate", body: fam + ": B\u03BC = " + bOf(h) + " mT from DFT and \u03BCSR." + (h.p > 0.68 ? " A strong, clear signal." : "") };
      return { head: "Candidate, predicted only", body: fam + ": B\u03BC \u2248 " + bOf(h) + " \u00B1 " + dOf(h) + " mT. " + (h.u > 0.6 ? "High uncertainty, worth computing." : h.u > 0.3 ? "Fairly well known already." : "Close to computed points, little to learn.") };
    }
    return { head: "Exploring", body: "The query roams the map, choosing which candidate to compute next. Move your pointer to steer it." };
  }
  function drawPanel(now) {
    var pw = Math.min(236, side - 30);
    if (pw < 150 || H < 520) return;
    var x = 18, lh = 14.5;
    ctx.font = "11px " + sans; ctx.textBaseline = "alphabetic";
    var ro = readout(now);
    var legend = [
      { sym: "ring", text: "Candidate: a material and muon site, predicted only" },
      { sym: "dot", text: "Computed: DFT and \u03BCSR result" },
      { sym: "hot", text: "Promising: strong predicted local field" },
      { sym: "halo", text: "Uncertainty: where the model is least sure" },
      { sym: "query", text: "Query: your pointer picks what to compute next" }
    ];
    var body = wrap(ro.body, pw);
    var items = legend.map(function (l) { return wrap(l.text, pw - 20); });
    var hStatus = lh + body.length * lh + lh + 10;
    var hLegend = lh + 4 + items.reduce(function (a, l) { return a + l.length * lh + 4; }, 0) + lh;
    var y = H - 22 - hStatus - hLegend;

    // live readout
    textAt(ro.head.toUpperCase(), x, y, rgba(C.accent, 0.95), "left"); y += lh;
    body.forEach(function (ln) { textAt(ln, x, y, rgba(C.ink, 0.78), "left"); y += lh; });
    textAt(nKnown + " of " + nodes.length + " candidates computed", x, y + 2, rgba(C.ink, 0.5), "left"); y += lh + 10;

    // legend
    textAt("HOW TO READ THIS", x, y, rgba(C.ink, 0.5), "left"); y += lh + 4;
    legend.forEach(function (l, i) {
      var cy = y - 4, cx = x + 6;
      ctx.lineWidth = 1;
      if (l.sym === "ring") { ctx.strokeStyle = rgba(C.ink, 0.6); ctx.beginPath(); ctx.arc(cx, cy, 2.6, 0, 6.2832); ctx.stroke(); }
      else if (l.sym === "dot") { ctx.fillStyle = rgba(C.ink, 0.8); ctx.beginPath(); ctx.arc(cx, cy, 3, 0, 6.2832); ctx.fill(); }
      else if (l.sym === "hot") { ctx.fillStyle = rgba(C.accent, 0.95); ctx.beginPath(); ctx.arc(cx, cy, 3.2, 0, 6.2832); ctx.fill(); }
      else if (l.sym === "halo") { ctx.strokeStyle = rgba(C.blue, 0.8); ctx.beginPath(); ctx.arc(cx, cy, 5, 0, 6.2832); ctx.stroke(); ctx.strokeStyle = rgba(C.ink, 0.6); ctx.beginPath(); ctx.arc(cx, cy, 1.6, 0, 6.2832); ctx.stroke(); }
      else { ctx.setLineDash([2, 2.5]); ctx.strokeStyle = rgba(C.ink, 0.6); ctx.beginPath(); ctx.arc(cx, cy, 5.5, 0, 6.2832); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = rgba(C.accent, 0.95); ctx.beginPath(); ctx.arc(cx, cy, 1.8, 0, 6.2832); ctx.fill(); }
      items[i].forEach(function (ln) { textAt(ln, x + 20, y, rgba(C.ink, 0.66), "left"); y += lh; });
      y += 4;
    });
    textAt("Illustrative: not a trained model.", x, y + 2, rgba(C.ink, 0.42), "left");
  }
  function drawFamilyLabels(g) {       // family names, only where there is margin to hold them
    if (side < 150) return;
    ctx.font = "11px " + sans; ctx.textBaseline = "alphabetic";
    clusters.forEach(function (cl) {
      var cx = 0, cy = 0; cl.members.forEach(function (n) { cx += n.sx; cy += n.sy; }); cx /= cl.members.length; cy /= cl.members.length;
      var w = ctx.measureText(cl.name).width, lo = cl.left ? 8 : W - side + 8, hi = cl.left ? side - 8 - w : W - 8 - w;
      if (hi < lo) return;
      var x = Math.max(lo, Math.min(hi, cx - w / 2)), y = cy - cl.sz * 1.15 - 8, near = Math.max(0, 1 - Math.hypot(q.x - cx, q.y - cy) / (R * 2.2));
      if (y < 14) y = cy + cl.sz * 1.15 + 14;
      textAt(cl.name, x, y, rgba(C.ink, (0.38 + 0.5 * near * q.m) * (dark ? 1 : 0.95)), "left");
    });
  }

  function draw(now) {
    if (!W) return;
    var t = reduce ? 0 : Math.max(0, (now - t0) / 1000), g = C.gain;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    project(t);

    // which candidate is the pointer over? (for the readout)
    var hb = 40 * 40, hn = null;
    for (var i = 0; i < nodes.length; i++) { var nn = nodes[i], ddx = nn.sx - q.x, ddy = nn.sy - q.y, dd = ddx * ddx + ddy * ddy; if (dd < hb) { hb = dd; hn = nn; } }
    if (hn && q.m > 0.8) { hover = hn; hoverT = now; }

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
        var a = (0.38 + 0.12 * p.z) * g, r = (p.t === "Bp" ? 3.1 : p.t === "B" ? 2.1 : p.t === "X" ? 2 : 1.5) * p.f;
        ctx.fillStyle = rgba(p.t === "X" ? C.blue : C.ink, p.t === "A" ? a * 0.6 : p.t === "B" ? a * 0.75 : a);
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.2832); ctx.fill();
      });
      var lowest = 0; P.forEach(function (p) { if (p.y > lowest) lowest = p.y; });
      if (m.muon) {                     // a muon near an anion, off the bond axis, with a slow pulse
        var xa = [0.7 - 1, 0.5 - 1, 0 - 1], x = xa[0] * ca + xa[2] * sa, z0 = -xa[0] * sa + xa[2] * ca, y = xa[1] * ct - z0 * st, f = 1 / (1 - 0.12 * (xa[1] * st + z0 * ct));
        var mx = m.x + x * m.size * f + 1.2 * Math.sin(t * 7), my = m.y + y * m.size * f + 1.2 * Math.cos(t * 6), pu = (t * 0.5) % 1;
        ctx.strokeStyle = rgba(C.accent, (1 - pu) * 0.5 * g); ctx.beginPath(); ctx.arc(mx, my, 3 + 11 * pu, 0, 6.2832); ctx.stroke();
        ctx.fillStyle = rgba(C.accent, 0.95 * g); ctx.beginPath(); ctx.arc(mx, my, 2.6, 0, 6.2832); ctx.fill();
        if (side >= 150) {
          ctx.font = "11px " + sans; textAt("\u03BC\u207A", mx + 7, my - 6, rgba(C.accent, 0.95), "left");
          var lbl = "Sr\u2082ZnReO\u2086 with a muon", lw = ctx.measureText(lbl).width, lx = Math.max(m.left ? 8 : W - side + 8, Math.min(m.left ? side - 8 - lw : W - 8 - lw, m.x - lw / 2));
          if (lw < side - 16) textAt(lbl, lx, lowest + 20, rgba(C.ink, 0.4 + (near ? 0.35 : 0)), "left");
        }
      }
    });

    // candidates, batched by depth layer
    var layers = [[], [], []];
    for (i = 0; i < nodes.length; i++) layers[nodes[i].z < 0.45 ? 0 : nodes[i].z < 0.75 ? 1 : 2].push(nodes[i]);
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
    drawFamilyLabels(g);

    // the query: radius graph, messages flowing inward, uncertainty halos
    var m = q.m, sel = [];
    for (i = 0; i < nodes.length; i++) { var n = nodes[i], dx = n.sx - q.x, dy = n.sy - q.y, d = Math.sqrt(dx * dx + dy * dy); if (d < R) sel.push({ n: n, d: d }); }
    sel.sort(function (a, b) { return a.d - b.d; }); sel = sel.slice(0, 16);
    ctx.lineWidth = 1;
    sel.forEach(function (s) {
      var fall = Math.pow(1 - s.d / R, 1.3) * m, hot = s.n.p > 0.68;
      ctx.strokeStyle = rgba(hot ? C.accent : C.ink, 0.42 * fall * g); ctx.beginPath(); ctx.moveTo(s.n.sx, s.n.sy); ctx.lineTo(q.x, q.y); ctx.stroke();
      var u = (t * 0.55 + s.n.h) % 1;                                                   // message moving toward the query
      ctx.fillStyle = rgba(hot ? C.accent : C.ink, 0.9 * fall * g); ctx.beginPath(); ctx.arc(s.n.sx + (q.x - s.n.sx) * u, s.n.sy + (q.y - s.n.sy) * u, 1.5, 0, 6.2832); ctx.fill();
      if (!s.n.known) {                                                                  // uncertainty halo
        ctx.strokeStyle = rgba(C.blue, 0.5 * fall * g * (0.4 + s.n.u)); ctx.beginPath(); ctx.arc(s.n.sx, s.n.sy, 4 + 9 * s.n.u, 0, 6.2832); ctx.stroke();
      }
    });
    for (i = 0; i < sel.length; i++) for (var j = i + 1; j < sel.length; j++) {
      var A = sel[i].n, B = sel[j].n, dd2 = Math.hypot(A.sx - B.sx, A.sy - B.sy);
      if (dd2 > R * 0.5) continue;
      var f2 = (1 - dd2 / (R * 0.5)) * (1 - Math.max(sel[i].d, sel[j].d) / R) * m;
      ctx.strokeStyle = rgba(C.ink, 0.28 * f2 * g); ctx.beginPath(); ctx.moveTo(A.sx, A.sy); ctx.lineTo(B.sx, B.sy); ctx.stroke();
      var uu = (t * 0.5 + A.h + B.h) % 1, from = sel[i].d > sel[j].d ? A : B, to = from === A ? B : A;
      ctx.fillStyle = rgba(C.ink, 0.7 * f2 * g); ctx.beginPath(); ctx.arc(from.sx + (to.sx - from.sx) * uu, from.sy + (to.sy - from.sy) * uu, 1.2, 0, 6.2832); ctx.fill();
    }
    ctx.setLineDash([2, 5]); ctx.strokeStyle = rgba(C.ink, 0.22 * m * g); ctx.beginPath(); ctx.arc(q.x, q.y, R, 0, 6.2832); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = rgba(C.accent, 0.95 * g); ctx.beginPath(); ctx.arc(q.x, q.y, 2.8, 0, 6.2832); ctx.fill();

    // evaluation: expanding ring and a small predicted μSR trace at the new point
    pulses = pulses.filter(function (p) { return now - p.t < PULSE; });
    pulses.forEach(function (p) {
      var k = (now - p.t) / PULSE, col = p.hot ? C.accent : C.ink;
      ctx.strokeStyle = rgba(col, (1 - k) * 0.75 * g); ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(p.x, p.y, 3 + 26 * Math.min(1, k * 1.5), 0, 6.2832); ctx.stroke();
      var w = 56, h = 15, x0 = p.x + 12, y0 = p.y - 16, cyc = 2 + 6 * p.p;
      ctx.strokeStyle = rgba(p.hot ? C.accent : C.blue, (1 - k) * 0.95 * g); ctx.lineWidth = 1.3; ctx.beginPath();
      for (var s = 0; s <= 28; s++) { var tt = s / 28, v = Math.cos(6.2832 * cyc * tt) * Math.exp(-1.6 * tt); s ? ctx.lineTo(x0 + w * tt, y0 - v * h / 2) : ctx.moveTo(x0 + w * tt, y0 - v * h / 2); }
      ctx.stroke();
      ctx.font = "10px " + sans; textAt("\u03BCSR signal", x0, y0 + h / 2 + 11, rgba(col, (1 - k) * 0.85), "left");
    });

    drawPanel(now);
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
  var resume = true;
  function wake() { if (!raf && !reduce && !document.hidden) { if (resume) { last = performance.now(); resume = false; } raf = requestAnimationFrame(frame); } }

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
  document.addEventListener("visibilitychange", function () { if (document.hidden) resume = true; wake(); });
  new MutationObserver(theme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", theme);

  if (reduce) q.m = 0.7;
  theme(); resize(); wake();
})();
