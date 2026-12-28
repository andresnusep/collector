// A wave of colored dots that spreads over the screen from one point, for a
// moment worth marking. It draws for WAVE_MS and then calls `onDone`.

const WAVE_MS = 1000;
const WAVE_SWAP_MS = 260; // when the old content has faded and the new comes in
const WAVE_COLORS = ['#F5B400', '#F36526', '#D3163A', '#00BF5A'];
// Ordered dither, so the wave thins out into a pattern instead of fading.
const WAVE_DITHER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const calmMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function DotWave({ x, y, onDone }) {
  const canvas = React.useRef(null);
  React.useEffect(() => {
    const el = canvas.current, ctx = el.getContext('2d');
    const w = window.innerWidth, h = window.innerHeight, scale = Math.min(window.devicePixelRatio || 1, 2);
    el.width = w * scale; el.height = h * scale;
    ctx.scale(scale, scale);
    const step = Math.max(6, Math.sqrt(w * h / 9000)); // about as many dots on any screen
    const band = Math.max(w, h) * 0.42;
    const reach = Math.hypot(Math.max(x, w - x), Math.max(y, h - y)) + band;
    let frame, began;
    const draw = (now) => {
      began ??= now;
      const t = (now - began) / WAVE_MS;
      if (t >= 1) { onDone(); return; }
      const front = reach * (1 - (1 - t) ** 1.7);
      ctx.clearRect(0, 0, w, h);
      for (let row = 0; row * step < h; row++) {
        for (let col = 0; col * step < w; col++) {
          const px = (col + 0.5) * step, py = (row + 0.5) * step;
          // 0 at the edge of the wave, 1 where it has passed
          const back = (front - Math.hypot(px - x, py - y) + Math.sin(px / 38 + py / 60) * 14) / band;
          if (back < 0 || back > 1) continue;
          const strength = back < 0.12 ? back / 0.12 : 1 - (back - 0.12) / 0.88;
          const need = (WAVE_DITHER[(row % 4) * 4 + col % 4] + 0.5) / 16;
          if (strength < need) continue;
          const size = step * (0.3 + 0.45 * strength);
          ctx.fillStyle = WAVE_COLORS[Math.min(3, Math.floor(back * 3.4 + need * 0.8))];
          ctx.fillRect(px - size / 2, py - size / 2, size, size);
        }
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);
  return <canvas ref={canvas} aria-hidden="true" data-wave="" style={{
    position: 'fixed', inset: 0, width: '100%', height: '100%', zIndex: 50, pointerEvents: 'none' }} />;
}
