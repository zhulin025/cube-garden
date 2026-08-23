(() => {
  const canvas = document.querySelector('#art');
  const ctx = canvas.getContext('2d');
  const seedLabel = document.querySelector('#seed-label');
  const motionButton = document.querySelector('#motion');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const COLORS = ['#ffb900', '#ff7138', '#ff456b', '#008f4f', '#0088c2'];
  const PAPER = '#ffffff';
  const INK = '#202729';
  let seed = freshSeed(), modules = [], running = !reduceMotion.matches;
  let started = performance.now(), lastMutation = -1, cssW = 1, cssH = 1, margin = 30, unit = 64;

  function freshSeed() { return crypto.getRandomValues(new Uint32Array(1))[0] || 1; }
  function hash32(v) { v |= 0; v = Math.imul(v ^ v >>> 16, 0x21f0aaad); v = Math.imul(v ^ v >>> 15, 0x735a2d97); return (v ^ v >>> 15) >>> 0; }
  function rand(i, salt = 0) { return hash32(seed ^ Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(salt + 11, 0x85ebca6b)) / 4294967296; }

  function makeModule(index, x, y, w, h, generation = 0) {
    const key = index + generation * 100003;
    const r = (salt) => rand(key, salt);
    const accentPick = r(4);
    const kindPick = r(1);
    return { x, y, w, h, kind: kindPick < .26 ? 0 : kindPick < .49 ? 1 : kindPick < .82 ? 2 : 3, rotation: Math.floor(r(2) * 4),
      color: COLORS[Math.floor(r(3) * COLORS.length)], accent: accentPick < .69 ? 'circle' : accentPick < .91 ? 'square' : 'wheel',
      count: r(5) < .7 ? 1 : 2, phase: r(6), direction: r(7) < .5 ? -1 : 1,
      speed: .22 + r(8) * .28, generation };
  }

  function build() {
    margin = Math.max(24, Math.min(54, Math.min(cssW, cssH) * .04));
    const cols = 15, rows = 15;
    const artSize = Math.max(1, Math.min(cssW, cssH) - margin * 2);
    const originX = (cssW - artSize) / 2, originY = (cssH - artSize) / 2;
    unit = artSize / cols;
    modules = [];
    for (let row = 0, index = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++, index++) {
        modules.push(makeModule(index, originX + col * unit, originY + row * unit, unit, unit));
      }
    }
    seedLabel.textContent = seed.toString(16).padStart(8, '0').toUpperCase();
    started = performance.now(); lastMutation = -1;
  }

  function resize() {
    const rect = canvas.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
    cssW = Math.max(1, rect.width); cssH = Math.max(1, rect.height);
    canvas.width = Math.round(cssW * dpr); canvas.height = Math.round(cssH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); build(); draw(0);
  }

  function transformModule(m) {
    ctx.translate(m.x + m.w / 2, m.y + m.h / 2); ctx.rotate(m.rotation * Math.PI / 2);
    return m.rotation % 2 ? { w: m.h, h: m.w } : { w: m.w, h: m.h };
  }

  function drawArc(m, t) {
    const { w, h } = transformModule(m);
    const cellSize = Math.min(w, h);
    const radius = cellSize;
    const cx = -w / 2, cy = h / 2;
    ctx.beginPath(); ctx.arc(cx, cy, radius, -Math.PI / 2, 0); ctx.stroke();
    const cycle = (t * m.speed * .7 + m.phase) % 2;
    const travel = running ? (cycle <= 1 ? cycle : 2 - cycle) : m.phase;
    const angle = -Math.PI / 2 + travel * Math.PI / 2;
    const nodeSize = Math.min(unit, h) * .075;
    const nodeOuterRadius = nodeSize * .97 + Math.max(1.5, unit * .027) / 2;
    const arcHalfWidth = Math.max(1.7, unit * .032) / 2;
    const innerRadius = radius - nodeOuterRadius - arcHalfWidth;
    drawAccent(m, cx + Math.cos(angle) * innerRadius, cy + Math.sin(angle) * innerRadius, .5, nodeSize);
  }

  function drawWave(m, t) {
    const { w, h } = transformModule(m), waves = Math.max(1, Math.round(w / Math.max(h, 1)));
    const amplitude = Math.min(h * .3, 22), left = -w / 2;
    const phase = running ? t * m.speed * Math.PI * 2 + m.phase * Math.PI * 2 : m.phase * Math.PI * 2;
    ctx.beginPath();
    for (let i = 0; i <= 48; i++) {
      const progress = i / 48, x = left + progress * w;
      const y = Math.sin(progress * waves * Math.PI * 2 + phase) * amplitude;
      if (!i) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    const travel = running ? (t * m.speed * .55 + m.phase) % 1 : .64;
    const dotX = left + travel * w;
    const dotY = Math.sin(travel * waves * Math.PI * 2 + phase) * amplitude;
    drawAccent(m, dotX, dotY, .5 + .5 * Math.sin(phase), Math.min(unit, h) * .07);
  }

  function drawAccent(m, x, y, pulse, size) {
    const radius = size * (.93 + pulse * .08);
    ctx.save(); ctx.translate(x, y); ctx.fillStyle = m.color; ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1.5, unit * .027);
    if (m.accent === 'square') { ctx.fillRect(-radius, -radius, radius * 2, radius * 2); ctx.strokeRect(-radius, -radius, radius * 2, radius * 2); }
    else if (m.accent === 'wheel') {
      ctx.beginPath(); ctx.arc(0, 0, radius * 1.7, 0, Math.PI * 2); ctx.stroke();
      for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3; ctx.beginPath(); ctx.moveTo(Math.cos(a) * radius, Math.sin(a) * radius); ctx.lineTo(Math.cos(a) * radius * 1.7, Math.sin(a) * radius * 1.7); ctx.stroke(); }
      ctx.beginPath(); ctx.arc(0, 0, radius, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else { ctx.beginPath(); ctx.arc(0, 0, radius, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
    ctx.restore();
  }

  function drawTerminal(m, t) {
    const { w, h } = transformModule(m), pulse = running ? .5 + .5 * Math.sin((t * .55 + m.phase) * Math.PI * 2) : .5;
    const count = m.count, spacing = w / (count + 1);
    const direction = rand((m.x + m.y) | 0, 42) < .5 ? -1 : 1;
    for (let i = 0; i < count; i++) {
      const baseX = -w / 2 + spacing * (i + 1);
      const piston = running ? .5 + .5 * Math.sin((t * m.speed + m.phase + i * .5) * Math.PI * 2) : .5;
      const stem = h * (.2 + piston * .3);
      const tipY = direction * (h / 2 - stem);
      ctx.beginPath(); ctx.moveTo(baseX, direction * h / 2); ctx.lineTo(baseX, tipY); ctx.stroke();
      drawAccent(m, baseX, tipY, pulse, Math.min(unit, h) * (count === 2 ? .085 : .12));
    }
  }

  function drawRunner(m, t) {
    const { w, h } = transformModule(m);
    const squareSize = Math.min(unit, h) * .2;
    const borderWidth = Math.max(1.7, unit * .032);
    const squareStroke = Math.max(1.5, unit * .027);
    const inset = (borderWidth + squareStroke) / 2;
    const left = -w / 2 + inset + squareSize / 2;
    const right = w / 2 - inset - squareSize / 2;
    const top = -h / 2 + inset + squareSize / 2;
    const bottom = h / 2 - inset - squareSize / 2;
    const horizontal = Math.max(0, right - left);
    const vertical = Math.max(0, bottom - top);
    const perimeter = Math.max(1, 2 * (horizontal + vertical));
    const rawProgress = m.phase + (running ? t * m.speed * .32 * m.direction : 0);
    let distance = ((rawProgress % 1) + 1) % 1 * perimeter;
    let x = left, y = top;

    if (distance <= horizontal) x += distance;
    else if ((distance -= horizontal) <= vertical) { x = right; y += distance; }
    else if ((distance -= vertical) <= horizontal) { x = right - distance; y = bottom; }
    else { distance -= horizontal; y = bottom - distance; }

    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = m.color;
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1.5, unit * .027);
    ctx.fillRect(-squareSize / 2, -squareSize / 2, squareSize, squareSize);
    ctx.strokeRect(-squareSize / 2, -squareSize / 2, squareSize, squareSize);
    ctx.restore();
  }

  function drawModule(m, t) {
    ctx.save(); ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1.7, unit * .032); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeRect(m.x, m.y, m.w, m.h);
    ctx.save(); ctx.beginPath(); ctx.rect(m.x + 1, m.y + 1, m.w - 2, m.h - 2); ctx.clip();
    if (m.kind === 0) drawArc(m, t);
    else if (m.kind === 1) drawWave(m, t);
    else if (m.kind === 2) drawTerminal(m, t);
    else drawRunner(m, t);
    ctx.restore();
    ctx.restore();
  }

  function mutate(t) {
    if (!modules.length) return;
    const beat = Math.floor(t / 3.2); if (beat === lastMutation) return; lastMutation = beat;
    const count = Math.max(1, Math.floor(modules.length * .012));
    for (let i = 0; i < count; i++) { const index = Math.floor(rand(beat, 80 + i) * modules.length), old = modules[index]; modules[index] = makeModule(index, old.x, old.y, old.w, old.h, beat); }
  }
  function draw(t) { ctx.fillStyle = PAPER; ctx.fillRect(0, 0, cssW, cssH); modules.forEach((m) => drawModule(m, t)); }
  function frame(now) { const t = (now - started) / 1000; if (running) { mutate(t); draw(t); } requestAnimationFrame(frame); }

  document.querySelector('#regenerate').addEventListener('click', () => { seed = freshSeed(); build(); draw(0); });
  motionButton.addEventListener('click', () => { running = !running; motionButton.textContent = running ? '暂停动效' : '播放动效'; motionButton.setAttribute('aria-pressed', String(running)); if (!running) draw(0); });
  document.querySelector('#save').addEventListener('click', () => { draw(running ? (performance.now() - started) / 1000 : 0); const link = document.createElement('a'); link.download = `circuit-garden-${seedLabel.textContent}.png`; link.href = canvas.toDataURL('image/png'); link.click(); });
  reduceMotion.addEventListener('change', (event) => { if (event.matches) { running = false; motionButton.textContent = '播放动效'; motionButton.setAttribute('aria-pressed', 'false'); draw(0); } });
  addEventListener('resize', resize); new ResizeObserver(resize).observe(canvas); requestAnimationFrame(frame);
})();
