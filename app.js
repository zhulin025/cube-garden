(() => {
  const canvas = document.querySelector('#art');
  const ctx = canvas.getContext('2d');
  const seedLabel = document.querySelector('#seed-label');
  const motionButton = document.querySelector('#motion');
  const gridInput = document.querySelector('#grid-size');
  const gridValue = document.querySelector('#grid-value');
  const edgeMotionInput = document.querySelector('#edge-motion');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const COLORS = ['#FCB500', '#007EB6', '#009135', '#e76b31', '#eb335e'];
  const PAPER = '#ffffff';
  const INK = '#212121';
  let seed = freshSeed(), modules = [], borderH = [], borderV = [], running = !reduceMotion.matches, edgeMotion = false, gridResolution = Number(gridInput.value);
  let started = performance.now(), lastMutation = -1, cssW = 1, cssH = 1, margin = 30, unit = 64;

  function freshSeed() { return crypto.getRandomValues(new Uint32Array(1))[0] || 1; }
  function hash32(v) { v |= 0; v = Math.imul(v ^ v >>> 16, 0x21f0aaad); v = Math.imul(v ^ v >>> 15, 0x735a2d97); return (v ^ v >>> 15) >>> 0; }
  function rand(i, salt = 0) { return hash32(seed ^ Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(salt + 11, 0x85ebca6b)) / 4294967296; }

  function makeModule(index, x, y, w, h, generation = 0) {
    const key = index + generation * 100003;
    const r = (salt) => rand(key, salt);
    return { x, y, w, h, kind: Math.floor(r(1) * 8), rotation: Math.floor(r(2) * 4),
      color: COLORS[Math.floor(r(3) * COLORS.length)],
      count: r(5) < .7 ? 1 : 2, phase: r(6), direction: r(7) < .5 ? -1 : 1,
      speed: .22 + r(8) * .28, generation };
  }

  function rotateSides(mask, turns) { for (let i = 0; i < turns; i++) mask = ((mask << 1) & 15) | ((mask >> 3) & 1); return mask; }
  function requiredSides(m) {
    const baseSides = [3, 1, 4, 15, 8, 12, 10, 8];
    return rotateSides(baseSides[m.kind], m.rotation);
  }

  function buildBorders(cols, rows) {
    borderH = Array.from({ length: rows + 1 }, () => Array(cols).fill(true));
    borderV = Array.from({ length: rows }, () => Array(cols + 1).fill(true));
    const missing = new Uint8Array(cols * rows), candidates = [];
    const addCandidate = (orientation, row, col, cells, required, salt) => {
      if (!required) candidates.push({ orientation, row, col, cells, order: rand(salt, 64) });
    };
    for (let row = 0; row <= rows; row++) for (let col = 0; col < cols; col++) {
      const above = row > 0 ? (row - 1) * cols + col : -1, below = row < rows ? row * cols + col : -1;
      const required = (above >= 0 && (requiredSides(modules[above]) & 4)) || (below >= 0 && (requiredSides(modules[below]) & 1));
      addCandidate('h', row, col, [above, below].filter(i => i >= 0), required, row * 131 + col * 17 + 7001);
    }
    for (let row = 0; row < rows; row++) for (let col = 0; col <= cols; col++) {
      const left = col > 0 ? row * cols + col - 1 : -1, right = col < cols ? row * cols + col : -1;
      const required = (left >= 0 && (requiredSides(modules[left]) & 2)) || (right >= 0 && (requiredSides(modules[right]) & 8));
      addCandidate('v', row, col, [left, right].filter(i => i >= 0), required, row * 149 + col * 19 + 17011);
    }
    candidates.sort((a, b) => a.order - b.order);
    candidates.forEach((edge, i) => {
      if (rand(i + edge.row * 37 + edge.col * 53, 65) >= .58 || edge.cells.some(cell => missing[cell] >= 2)) return;
      if (edge.orientation === 'h') borderH[edge.row][edge.col] = false; else borderV[edge.row][edge.col] = false;
      edge.cells.forEach(cell => missing[cell]++);
    });
  }

  function build() {
    margin = Math.max(24, Math.min(54, Math.min(cssW, cssH) * .04));
    const cols = gridResolution, rows = gridResolution;
    const artSize = Math.max(1, Math.min(cssW, cssH) - margin * 2);
    const originX = (cssW - artSize) / 2, originY = (cssH - artSize) / 2;
    unit = artSize / cols;
    modules = [];
    for (let row = 0, index = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++, index++) {
        modules.push(makeModule(index, originX + col * unit, originY + row * unit, unit, unit));
      }
    }
    buildBorders(cols, rows);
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

  function easeInOutSine(x) { return -(Math.cos(Math.PI * x) - 1) / 2; }
  function pingPong(value) { const cycle = ((value % 2) + 2) % 2; return cycle <= 1 ? cycle : 2 - cycle; }

  function drawArc(m, t) {
    const { w, h } = transformModule(m);
    const cellSize = Math.min(w, h);
    const radius = cellSize;
    const cx = -w / 2, cy = h / 2;
    ctx.beginPath(); ctx.arc(cx, cy, radius, -Math.PI / 2, 0); ctx.stroke();
    const travel = running ? pingPong(t * m.speed * .7 + m.phase) : m.phase;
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

  function drawAccent(m, x, y, pulse, size, shape = 'circle') {
    const radius = size * (.93 + pulse * .08);
    ctx.save(); ctx.translate(x, y); ctx.fillStyle = m.color; ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1.5, unit * .027);
    if (shape === 'square') { ctx.fillRect(-radius, -radius, radius * 2, radius * 2); ctx.strokeRect(-radius, -radius, radius * 2, radius * 2); }
    else if (shape === 'wheel') {
      ctx.beginPath(); ctx.arc(0, 0, radius * 1.7, 0, Math.PI * 2); ctx.stroke();
      for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3; ctx.beginPath(); ctx.moveTo(Math.cos(a) * radius, Math.sin(a) * radius); ctx.lineTo(Math.cos(a) * radius * 1.7, Math.sin(a) * radius * 1.7); ctx.stroke(); }
      ctx.beginPath(); ctx.arc(0, 0, radius, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else { ctx.beginPath(); ctx.arc(0, 0, radius, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
    ctx.restore();
  }

  function drawPendulum(m, t) {
    const { w, h } = transformModule(m), size = Math.min(unit, h);
    const motion = running ? Math.sin((t * m.speed + m.phase) * Math.PI * 2) : Math.sin(m.phase * Math.PI * 2);
    const anchorX = 0, anchorY = -h / 2, length = h * .58, angle = motion * .3;
    const x = anchorX + Math.sin(angle) * length, y = anchorY + Math.cos(angle) * length;
    ctx.beginPath(); ctx.moveTo(anchorX, anchorY); ctx.lineTo(x, y); ctx.stroke();
    drawAccent(m, x, y, .5, size * .12);
  }

  function drawPinwheel(m, t) {
    const { h } = transformModule(m), size = Math.min(unit, h), radius = size * .22;
    const angle = m.phase * Math.PI * 2 + (running ? t * m.speed * m.direction : 0);
    ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.lineTo(0, radius); ctx.stroke();
    ctx.save(); ctx.rotate(angle);
    ctx.beginPath(); ctx.arc(0, 0, radius, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3; ctx.beginPath(); ctx.moveTo(Math.cos(a) * radius * .38, Math.sin(a) * radius * .38); ctx.lineTo(Math.cos(a) * radius, Math.sin(a) * radius); ctx.stroke(); }
    ctx.restore();
    drawAccent(m, 0, 0, .5, size * .085);
  }

  function drawBouncingBalls(m, t) {
    const { w, h } = transformModule(m), size = Math.min(unit, h), ys = [-h * .16, h * .16];
    ys.forEach((y, i) => {
      const raw = running ? pingPong(t * m.speed + m.phase + i) : pingPong(m.phase + i);
      const travel = easeInOutSine(raw), x = -w / 2 + w * (.24 + travel * .48);
      ctx.beginPath(); ctx.moveTo(-w / 2, y); ctx.lineTo(x, y); ctx.stroke();
      drawAccent(m, x, y, .5, size * .078);
    });
  }

  function drawSlopeBall(m, t) {
    const { w, h } = transformModule(m), size = Math.min(unit, h);
    const travel = easeInOutSine(running ? pingPong(t * m.speed + m.phase) : m.phase);
    const anchorX = -w / 2, anchorY = h / 2, endX = w * .24, endY = -h * .22;
    const x = anchorX + (endX - anchorX) * travel, y = anchorY + (endY - anchorY) * travel;
    ctx.beginPath(); ctx.moveTo(anchorX, anchorY); ctx.lineTo(x, y); ctx.stroke();
    drawAccent(m, x, y, .5, size * .1);
  }

  function drawHammer(m, t) {
    const { w, h } = transformModule(m), size = Math.min(unit, h);
    const travel = easeInOutSine(running ? pingPong(t * m.speed + m.phase) : m.phase);
    const x = -w / 2 + w * (.3 + travel * .4), y = 0;
    ctx.beginPath(); ctx.moveTo(-w / 2, y); ctx.lineTo(x, y); ctx.stroke();
    drawAccent(m, x, y, .5, size * .105, 'square');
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
    ctx.save(); ctx.beginPath(); ctx.rect(m.x + 1, m.y + 1, m.w - 2, m.h - 2); ctx.clip();
    if (m.kind === 0) drawArc(m, t);
    else if (m.kind === 1) drawPendulum(m, t);
    else if (m.kind === 2) drawPinwheel(m, t);
    else if (m.kind === 3) drawRunner(m, t);
    else if (m.kind === 4) drawBouncingBalls(m, t);
    else if (m.kind === 5) drawSlopeBall(m, t);
    else if (m.kind === 6) drawWave(m, t);
    else drawHammer(m, t);
    ctx.restore();
    ctx.restore();
  }

  function drawBorders() {
    if (!modules.length) return;
    const cols = gridResolution, rows = gridResolution, originX = modules[0].x, originY = modules[0].y;
    ctx.save(); ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1.7, unit * .032); ctx.lineCap = 'butt';
    ctx.beginPath();
    for (let row = 0; row <= rows; row++) for (let col = 0; col < cols; col++) if (borderH[row][col]) { const x = originX + col * unit, y = originY + row * unit; ctx.moveTo(x, y); ctx.lineTo(x + unit, y); }
    for (let row = 0; row < rows; row++) for (let col = 0; col <= cols; col++) if (borderV[row][col]) { const x = originX + col * unit, y = originY + row * unit; ctx.moveTo(x, y); ctx.lineTo(x, y + unit); }
    ctx.stroke(); ctx.restore();
  }

  function mutate(t) {
    if (!modules.length) return;
    const beat = Math.floor(t / 3.2); if (beat === lastMutation) return; lastMutation = beat;
    const count = Math.max(1, Math.floor(modules.length * .012));
    for (let i = 0; i < count; i++) { const index = Math.floor(rand(beat, 80 + i) * modules.length), old = modules[index]; modules[index] = makeModule(index, old.x, old.y, old.w, old.h, beat); }
    buildBorders(gridResolution, gridResolution);
  }

  function draw(t) { ctx.fillStyle = PAPER; ctx.fillRect(0, 0, cssW, cssH); drawBorders(); modules.forEach((m) => drawModule(m, t)); }
  function frame(now) { const t = (now - started) / 1000; if (running) { if (edgeMotion) mutate(t); draw(t); } requestAnimationFrame(frame); }

  document.querySelector('#regenerate').addEventListener('click', () => { seed = freshSeed(); build(); draw(0); });
  gridInput.addEventListener('input', () => { gridResolution = Number(gridInput.value); gridValue.value = String(gridResolution); build(); draw(0); });
  edgeMotionInput.addEventListener('change', () => { edgeMotion = edgeMotionInput.checked; if (edgeMotion) lastMutation = -1; });
  motionButton.addEventListener('click', () => { running = !running; motionButton.textContent = running ? '暂停动效' : '播放动效'; motionButton.setAttribute('aria-pressed', String(running)); if (!running) draw(0); });
  document.querySelector('#save').addEventListener('click', () => { draw(running ? (performance.now() - started) / 1000 : 0); const link = document.createElement('a'); link.download = `circuit-garden-${seedLabel.textContent}.png`; link.href = canvas.toDataURL('image/png'); link.click(); });
  reduceMotion.addEventListener('change', (event) => { if (event.matches) { running = false; motionButton.textContent = '播放动效'; motionButton.setAttribute('aria-pressed', 'false'); draw(0); } });
  addEventListener('resize', resize); new ResizeObserver(resize).observe(canvas); requestAnimationFrame(frame);
})();
