// Colored dots that spread from one point, for a moment worth marking.
//   dotWave(button)                 the whole screen
//   dotWave(button, { reach: 90 })  a small puff around the button
//   dotWave(button, { over: card }) only across that element
// It takes itself away when done, and does nothing when the device asks for
// less motion. Returns whether it plays.

const WAVE_MS = 1000;
const WAVE_SWAP_MS = 260; // when the old content has faded and the new comes in
const WAVE_COLORS = ['#F5B400', '#F36526', '#D3163A', '#00BF5A'];
const PUFF_COLORS = ['#F5B400', '#F36526', '#00BF5A'];
// Ordered dither, so the wave thins out into a pattern instead of fading.
const WAVE_DITHER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

function dotWave(from, { reach = 0, over = null, colors = reach ? PUFF_COLORS : WAVE_COLORS, strongest = 1 } = {}) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  const start = from.getBoundingClientRect();
  const midX = start.left + start.width / 2, midY = start.top + start.height / 2;
  const area = over ? over.getBoundingClientRect()
    : reach ? { left: midX - reach, top: midY - reach, width: reach * 2, height: reach * 2 }
    : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
  const { width: w, height: h } = area, x = midX - area.left, y = midY - area.top;
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
  canvas.width = w * scale; canvas.height = h * scale;
  canvas.dataset.wave = ''; canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = `position:${over ? 'absolute;left:0;top:0' : `fixed;left:${area.left}px;top:${area.top}px`};`
    + `width:${w}px;height:${h}px;z-index:50;pointer-events:none`;
  (over || document.body).appendChild(canvas);
  ctx.scale(scale, scale);

  const step = Math.max(reach ? 5 : 6, Math.sqrt(w * h / 9000)); // about as many dots on any screen
  const band = reach ? reach * 0.7 : Math.max(w, h) * 0.42;
  const far = band + (reach || Math.hypot(Math.max(x, w - x), Math.max(y, h - y)));
  const ms = reach ? 600 : over ? 700 : WAVE_MS;
  let began;
  const draw = (now) => {
    began ??= now;
    const t = (now - began) / ms;
    if (t >= 1 || !canvas.isConnected) { canvas.remove(); return; }
    const front = far * (1 - (1 - t) ** 1.7);
    ctx.clearRect(0, 0, w, h);
    for (let row = 0; row * step < h; row++) {
      for (let col = 0; col * step < w; col++) {
        const px = (col + 0.5) * step, py = (row + 0.5) * step, away = Math.hypot(px - x, py - y);
        // 0 at the edge of the wave, 1 where it has passed
        const back = (front - away + (reach ? 0 : Math.sin(px / 38 + py / 60) * 14)) / band;
        if (back < 0 || back > 1) continue;
        const strength = (back < 0.12 ? back / 0.12 : 1 - (back - 0.12) / 0.88)
          * strongest * (reach ? Math.max(0, 1 - away / reach) : 1);
        const need = (WAVE_DITHER[(row % 4) * 4 + col % 4] + 0.5) / 16;
        if (strength < need) continue;
        const size = step * (0.3 + 0.45 * strength);
        ctx.fillStyle = colors[Math.min(colors.length - 1, Math.floor((back * 0.85 + need * 0.2) * colors.length))];
        ctx.fillRect(px - size / 2, py - size / 2, size, size);
      }
    }
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
  return true;
}
