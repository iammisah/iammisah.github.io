// μSR figure for the Papers page. Plain canvas, no dependencies.
// A spin-polarised muon implanted in a local magnetic field B precesses at
// ω = γμ B (γμ = 2π × 135.5 MHz/T). The decay positron is emitted preferentially
// along the muon spin, so the detected asymmetry follows
//   A(t) = A0 · cos(γμ B t + φ) · exp(−λ t).
// Left: the precessing spin (arrow) and its fading projection. Right: the
// asymmetry signal being traced in time. Move the pointer across the figure to
// change the local field; it relaxes back slowly when you let go.
(function () {
  var root = document.querySelector("[data-muon]");
  if (!root) return;
  var canvas = root.querySelector("canvas"), ctx = canvas.getContext("2d");
  var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  var B0 = 1.0, B = B0, Btarget = B0, LAMBDA = 0.16, TMAX = 12; // arbitrary time units
  var W = 0, H = 0, dpr = 1, raf = 0, visible = true, t0 = performance.now(), phase = 0, last = t0;
  var trace = [];
  var colors = {};

  function css(n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }
  function theme() {
    colors = { faint: css("--faint") || "#a19e96", rule: css("--rule") || "#e6e3dc", fg: css("--fg") || "#1a1a18",
               accent: css("--accent") || "#b5542d", blue: css("--accent-2") || "#3a6f8c" };
    draw();
  }
  function layout() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }

  function draw() {
    if (!W) return;
    ctx.clearRect(0, 0, W, H);
    var split = Math.min(150, W * 0.28), cx = split / 2 + 10, cy = H / 2, R = Math.min(split / 2 - 8, H / 2 - 12);

    // precession circle
    ctx.lineWidth = 1; ctx.strokeStyle = colors.rule; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 6.2832); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx - R, cy); ctx.lineTo(cx + R, cy); ctx.stroke();
    var x = cx + R * Math.cos(phase), y = cy - R * Math.sin(phase);
    ctx.strokeStyle = colors.accent; ctx.fillStyle = colors.accent; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(x, y); ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, 3.5, 0, 6.2832); ctx.fill();
    ctx.strokeStyle = colors.faint; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, cy); ctx.stroke(); ctx.setLineDash([]);

    // asymmetry plot
    var px = split + 36, pw = W - px - 10, ph = H - 24, py = 12;
    ctx.strokeStyle = colors.rule; ctx.beginPath(); ctx.moveTo(px, py + ph / 2); ctx.lineTo(px + pw, py + ph / 2); ctx.stroke();
    // envelope
    ctx.strokeStyle = colors.faint; ctx.setLineDash([3, 4]);
    ctx.beginPath();
    for (var i = 0; i <= 60; i++) { var t = TMAX * i / 60, e = Math.exp(-LAMBDA * t); var X = px + pw * i / 60; i ? ctx.lineTo(X, py + ph / 2 - e * ph / 2 * 0.92) : ctx.moveTo(X, py + ph / 2 - e * ph / 2 * 0.92); }
    ctx.stroke();
    ctx.beginPath();
    for (i = 0; i <= 60; i++) { t = TMAX * i / 60; e = Math.exp(-LAMBDA * t); X = px + pw * i / 60; i ? ctx.lineTo(X, py + ph / 2 + e * ph / 2 * 0.92) : ctx.moveTo(X, py + ph / 2 + e * ph / 2 * 0.92); }
    ctx.stroke(); ctx.setLineDash([]);
    // trace
    ctx.strokeStyle = colors.blue; ctx.lineWidth = 1.6; ctx.beginPath();
    for (i = 0; i < trace.length; i++) {
      var p = trace[i], X2 = px + pw * (p.t / TMAX), Y2 = py + ph / 2 - p.a * ph / 2 * 0.92;
      i ? ctx.lineTo(X2, Y2) : ctx.moveTo(X2, Y2);
    }
    ctx.stroke();
    ctx.fillStyle = colors.faint; ctx.font = "11px " + (css("--sans") || "sans-serif");
    ctx.fillText("A(t)", px, py + 8); ctx.fillText("t →", px + pw - 22, py + ph + 14);
    ctx.fillText("B = " + B.toFixed(2) + " B₀", cx - 28, H - 4);
  }

  var tSim = 0;
  function step(now) {
    raf = 0;
    var dt = Math.min((now - last) / 1000, 0.05); last = now;
    B += (Btarget - B) * Math.min(1, dt * 3);
    phase += 2 * Math.PI * 0.55 * B * dt;
    tSim += dt * 1.6;
    if (tSim > TMAX) { tSim = 0; trace = []; }
    trace.push({ t: tSim, a: Math.cos(phase) * Math.exp(-LAMBDA * tSim) });
    draw();
    if (visible && !reduce) raf = requestAnimationFrame(step);
  }
  function start() { if (!raf && visible && !reduce) { last = performance.now(); raf = requestAnimationFrame(step); } }

  canvas.addEventListener("pointermove", function (e) {
    var r = canvas.getBoundingClientRect(); Btarget = 0.4 + 2.2 * Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
  });
  canvas.addEventListener("pointerleave", function () { Btarget = B0; });

  new IntersectionObserver(function (e) { visible = e[0].isIntersecting; if (visible) start(); }, { rootMargin: "100px" }).observe(canvas);
  addEventListener("resize", layout);
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", theme);
  new MutationObserver(theme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  theme(); layout();
  if (reduce) { for (var k = 0; k < 140; k++) { phase += 0.35; tSim += TMAX / 140; trace.push({ t: tSim, a: Math.cos(phase) * Math.exp(-LAMBDA * tSim) }); } draw(); }
  else start();
})();
