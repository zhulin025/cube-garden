/* Cube Garden 3.0 */
(() => {
  const canvas = document.querySelector('#art');
  const ctx = canvas.getContext('2d');
  const seedLabel = document.querySelector('#seed-label');
  const motionButton = document.querySelector('#motion');
  const gridInput = document.querySelector('#grid-size');
  const gridValue = document.querySelector('#grid-value');
  const edgeMotionInput = document.querySelector('#edge-motion');
  const glyphForm = document.querySelector('#glyph-form');
  const glyphInput = document.querySelector('#glyph-input');
  const glyphMessage = document.querySelector('#glyph-message');
  const glyphColorInput = document.querySelector('#glyph-color');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const COLORS = ['#FCB500', '#007EB6', '#009135', '#e76b31', '#eb335e'];
  const PAPER = '#ffffff';
  const INK = '#212121';
  let seed = freshSeed(), modules = [], borderH = [], borderV = [], glyphField = [], running = !reduceMotion.matches, edgeMotion = false, gridResolution = Number(gridInput.value);
  let glyph = glyphInput.value, glyphInk = glyphColorInput.value;
  let started = performance.now(), lastMutation = -1, cssW = 1, cssH = 1, margin = 30, unit = 64;

  function freshSeed() { return crypto.getRandomValues(new Uint32Array(1))[0] || 1; }
  function hash32(v) { v |= 0; v = Math.imul(v ^ v >>> 16, 0x21f0aaad); v = Math.imul(v ^ v >>> 15, 0x735a2d97); return (v ^ v >>> 15) >>> 0; }
  function rand(i, salt = 0) { return hash32(seed ^ Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(salt + 11, 0x85ebca6b)) / 4294967296; }

  function splitGraphemes(value) {
    const clean = value.trim();
    if (!clean) return [];
    if (typeof Intl.Segmenter === 'function') return [...new Intl.Segmenter('zh-CN', { granularity: 'grapheme' }).segment(clean)].map(part => part.segment);
    return Array.from(clean);
  }

  function thinBitmap(source, cols, rows) {
    const data = Uint8Array.from(source), at = (row, col) => data[row * cols + col];
    let changed = true, passes = 0;
    while (changed && passes++ < 64) {
      changed = false;
      for (let phase = 0; phase < 2; phase++) {
        const remove = [];
        for (let row = 1; row < rows - 1; row++) for (let col = 1; col < cols - 1; col++) {
          if (!at(row, col)) continue;
          const p = [at(row - 1, col), at(row - 1, col + 1), at(row, col + 1), at(row + 1, col + 1), at(row + 1, col), at(row + 1, col - 1), at(row, col - 1), at(row - 1, col - 1)];
          const neighbors = p.reduce((sum, value) => sum + value, 0);
          const transitions = p.reduce((sum, value, index) => sum + (!value && p[(index + 1) % 8] ? 1 : 0), 0);
          if (neighbors < 2 || neighbors > 6 || transitions !== 1) continue;
          const keepA = phase === 0 ? p[0] * p[2] * p[4] : p[0] * p[2] * p[6];
          const keepB = phase === 0 ? p[2] * p[4] * p[6] : p[0] * p[4] * p[6];
          if (!keepA && !keepB) remove.push(row * cols + col);
        }
        if (remove.length) { changed = true; remove.forEach(index => { data[index] = 0; }); }
      }
    }
    return data;
  }

  function createGlyphField(cols, rows) {
    const size = 560, surface = document.createElement('canvas');
    surface.width = surface.height = size;
    const pen = surface.getContext('2d', { willReadFrequently: true });
    pen.fillStyle = '#000'; pen.fillRect(0, 0, size, size);
    pen.fillStyle = '#fff'; pen.textAlign = 'center'; pen.textBaseline = 'middle';
    let fontSize = size * .72;
    const family = 'Arial Black, PingFang SC, Hiragino Sans GB, Microsoft YaHei, sans-serif';
    pen.font = `900 ${fontSize}px ${family}`;
    const measure = pen.measureText(glyph);
    const width = Math.max(1, measure.actualBoundingBoxLeft + measure.actualBoundingBoxRight);
    const height = Math.max(1, measure.actualBoundingBoxAscent + measure.actualBoundingBoxDescent);
    const targetWidth = splitGraphemes(glyph).length === 2 ? .9 : .78;
    fontSize *= Math.min(1, size * targetWidth / width, size * .78 / height);
    pen.font = `900 ${fontSize}px ${family}`;
    const adjusted = pen.measureText(glyph);
    const verticalOffset = (adjusted.actualBoundingBoxAscent - adjusted.actualBoundingBoxDescent) / 2;
    pen.fillText(glyph, size / 2, size / 2 + verticalOffset);

    const pixels = pen.getImageData(0, 0, size, size).data;
    const coverage = new Float32Array(cols * rows);
    const samples = 7;
    for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
      let total = 0;
      for (let sy = 0; sy < samples; sy++) for (let sx = 0; sx < samples; sx++) {
        const px = Math.min(size - 1, Math.floor((col + (sx + .5) / samples) / cols * size));
        const py = Math.min(size - 1, Math.floor((row + (sy + .5) / samples) / rows * size));
        total += pixels[(py * size + px) * 4] / 255;
      }
      coverage[row * cols + col] = total / (samples * samples);
    }

    const filled = Uint8Array.from(coverage, amount => amount >= (splitGraphemes(glyph).length === 2 ? .1 : .14) ? 1 : 0);
    const skeleton = thinBitmap(filled, cols, rows);
    const bridge = Uint8Array.from(skeleton);
    for (let row = 0; row < rows - 1; row++) for (let col = 0; col < cols; col++) {
      const index = row * cols + col;
      if (!skeleton[index]) continue;
      if (col < cols - 1 && skeleton[(row + 1) * cols + col + 1] && !skeleton[index + 1] && !skeleton[(row + 1) * cols + col]) {
        bridge[rand(index, 91) < .5 ? index + 1 : (row + 1) * cols + col] = 1;
      }
      if (col > 0 && skeleton[(row + 1) * cols + col - 1] && !skeleton[index - 1] && !skeleton[(row + 1) * cols + col]) {
        bridge[rand(index, 92) < .5 ? index - 1 : (row + 1) * cols + col] = 1;
      }
    }

    return Array.from(coverage, (amount, index) => {
      const row = Math.floor(index / cols), col = index % cols;
      const left = coverage[row * cols + Math.max(0, col - 1)], right = coverage[row * cols + Math.min(cols - 1, col + 1)];
      const top = coverage[Math.max(0, row - 1) * cols + col], bottom = coverage[Math.min(rows - 1, row + 1) * cols + col];
      const gx = right - left, gy = bottom - top;
      const direction = Math.atan2(gx, -gy);
      let pathMask = 0;
      if (bridge[index]) {
        if (row > 0 && bridge[index - cols]) pathMask |= 1;
        if (col < cols - 1 && bridge[index + 1]) pathMask |= 2;
        if (row < rows - 1 && bridge[index + cols]) pathMask |= 4;
        if (col > 0 && bridge[index - 1]) pathMask |= 8;
      }
      return { amount, strokeDirection: direction, pathMask, structuralLocked: Boolean(bridge[index]) };
    });
  }

  function makeModule(index, x, y, w, h, generation = 0) {
    const key = index + generation * 100003;
    const r = (salt) => rand(key, salt);
    const field = glyphField[index] || { pathMask: 0, strokeDirection: 0, amount: 0, structuralLocked: false };
    const kind = Math.floor(r(1) * 8), rotation = Math.floor(r(2) * 4);
    return { x, y, w, h, kind, rotation,
      color: COLORS[Math.floor(r(3) * COLORS.length)],
      count: r(5) < .7 ? 1 : 2, phase: r(6), direction: r(7) < .5 ? -1 : 1,
      speed: .22 + r(8) * .28, generation, ...field };
  }

  function rotateSides(mask, turns) { for (let i = 0; i < turns; i++) mask = ((mask << 1) & 15) | ((mask >> 3) & 1); return mask; }
  function requiredSides(m) {
    if (m.pathMask) return m.pathMask;
    const baseSides = [3, 1, 4, 15, 8, 12, 10, 8];
    return rotateSides(baseSides[m.kind], m.rotation);
  }

  function buildBorders(cols, rows) {
    borderH = Array.from({ length: rows + 1 }, () => Array(cols).fill(0));
    borderV = Array.from({ length: rows }, () => Array(cols + 1).fill(0));
    const edgeValue = (required, salt) => {
      if (!required && rand(salt, 64) > .44) return 0;
      return 1;
    };
    for (let row = 0; row <= rows; row++) for (let col = 0; col < cols; col++) {
      const above = row > 0 ? (row - 1) * cols + col : -1, below = row < rows ? row * cols + col : -1;
      const required = (above >= 0 && (requiredSides(modules[above]) & 4)) || (below >= 0 && (requiredSides(modules[below]) & 1));
      borderH[row][col] = edgeValue(required, row * 131 + col * 17 + 7001);
    }
    for (let row = 0; row < rows; row++) for (let col = 0; col <= cols; col++) {
      const left = col > 0 ? row * cols + col - 1 : -1, right = col < cols ? row * cols + col : -1;
      const required = (left >= 0 && (requiredSides(modules[left]) & 2)) || (right >= 0 && (requiredSides(modules[right]) & 8));
      borderV[row][col] = edgeValue(required, row * 149 + col * 19 + 17011);
    }
  }

  function build() {
    margin = Math.max(24, Math.min(54, Math.min(cssW, cssH) * .04));
    const cols = gridResolution, rows = gridResolution;
    const artSize = Math.max(1, Math.min(cssW, cssH) - margin * 2);
    const originX = (cssW - artSize) / 2, originY = (cssH - artSize) / 2;
    unit = artSize / cols;
    glyphField = createGlyphField(cols, rows);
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
    const arcHalfWidth = Math.max(1.1, unit * .021) / 2;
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

  function drawAccent(m, x, y, pulse, size, shape = 'circle', strokeColor = INK) {
    const radius = size * (.93 + pulse * .08);
    ctx.save(); ctx.translate(x, y); ctx.fillStyle = m.color; ctx.strokeStyle = strokeColor; ctx.lineWidth = Math.max(1, unit * .018);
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
    const borderWidth = Math.max(1.1, unit * .021);
    const squareStroke = Math.max(1, unit * .018);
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
    ctx.lineWidth = Math.max(1, unit * .018);
    ctx.fillRect(-squareSize / 2, -squareSize / 2, squareSize, squareSize);
    ctx.strokeRect(-squareSize / 2, -squareSize / 2, squareSize, squareSize);
    ctx.restore();
  }

  function drawGlyphModule(m, t) {
    const points = [
      { bit: 1, x: 0, y: -m.h / 2 },
      { bit: 2, x: m.w / 2, y: 0 },
      { bit: 4, x: 0, y: m.h / 2 },
      { bit: 8, x: -m.w / 2, y: 0 }
    ].filter(point => m.pathMask & point.bit);
    ctx.save();
    ctx.translate(m.x + m.w / 2, m.y + m.h / 2);
    ctx.strokeStyle = glyphInk; ctx.lineWidth = Math.max(1.35, unit * .044); ctx.lineCap = 'round'; ctx.lineJoin = 'round';

    if (!points.length) {
      ctx.beginPath(); ctx.arc(0, 0, unit * .18, 0, Math.PI * 2); ctx.stroke();
      drawAccent(m, 0, 0, .5, unit * .07, 'circle', glyphInk);
    } else if (points.length === 2) {
      ctx.beginPath(); ctx.moveTo(points[0].x, points[0].y); ctx.quadraticCurveTo(0, 0, points[1].x, points[1].y); ctx.stroke();
      const progress = running ? pingPong(t * m.speed * .6 + m.phase) : m.phase;
      const inverse = 1 - progress;
      const nodeX = inverse * inverse * points[0].x + progress * progress * points[1].x;
      const nodeY = inverse * inverse * points[0].y + progress * progress * points[1].y;
      drawAccent(m, nodeX, nodeY, .5, unit * .06, 'circle', glyphInk);
    } else {
      ctx.beginPath();
      points.forEach(point => { ctx.moveTo(point.x, point.y); ctx.lineTo(0, 0); });
      ctx.stroke();
      drawAccent(m, 0, 0, .5, unit * (points.length === 1 ? .075 : .065), points.length >= 3 ? 'wheel' : 'circle', glyphInk);
    }
    ctx.restore();
  }

  function drawModule(m, t) {
    if (m.structuralLocked) { drawGlyphModule(m, t); return; }
    ctx.save(); ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1.1, unit * .021); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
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
    ctx.save(); ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1.1, unit * .021); ctx.lineCap = 'butt'; ctx.beginPath();
    for (let row = 0; row <= rows; row++) for (let col = 0; col < cols; col++) if (borderH[row][col]) { const x = originX + col * unit, y = originY + row * unit; ctx.moveTo(x, y); ctx.lineTo(x + unit, y); }
    for (let row = 0; row < rows; row++) for (let col = 0; col <= cols; col++) if (borderV[row][col]) { const x = originX + col * unit, y = originY + row * unit; ctx.moveTo(x, y); ctx.lineTo(x, y + unit); }
    ctx.stroke();
    ctx.restore();
  }

  function mutate(t) {
    if (!modules.length) return;
    const beat = Math.floor(t / 3.2); if (beat === lastMutation) return; lastMutation = beat;
    const mutable = modules.map((module, index) => module.structuralLocked ? -1 : index).filter(index => index >= 0);
    const count = Math.min(mutable.length, Math.max(1, Math.floor(modules.length * .012)));
    for (let i = 0; i < count; i++) { const index = mutable[Math.floor(rand(beat, 80 + i) * mutable.length)], old = modules[index]; modules[index] = makeModule(index, old.x, old.y, old.w, old.h, beat); }
    buildBorders(gridResolution, gridResolution);
  }

  function draw(t) { ctx.fillStyle = PAPER; ctx.fillRect(0, 0, cssW, cssH); drawBorders(); modules.forEach((m) => drawModule(m, t)); }
  function frame(now) { const t = (now - started) / 1000; if (running) { if (edgeMotion) mutate(t); draw(t); } requestAnimationFrame(frame); }

  document.querySelector('#regenerate').addEventListener('click', () => { seed = freshSeed(); build(); draw(0); });
  glyphForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const parts = splitGraphemes(glyphInput.value);
    if (parts.length < 1 || parts.length > 2) { glyphMessage.textContent = '3.0 目前一次可以生成一至两个字符'; glyphInput.focus(); return; }
    glyphMessage.textContent = '';
    glyph = parts.join(''); glyphInput.value = glyph; seed = freshSeed(); build(); draw(0);
  });
  glyphInput.addEventListener('input', () => { if (splitGraphemes(glyphInput.value).length <= 2) glyphMessage.textContent = ''; });
  glyphColorInput.addEventListener('input', () => { glyphInk = glyphColorInput.value; draw(running ? (performance.now() - started) / 1000 : 0); });
  gridInput.addEventListener('input', () => { gridResolution = Number(gridInput.value); gridValue.value = String(gridResolution); build(); draw(0); });
  edgeMotionInput.addEventListener('change', () => { edgeMotion = edgeMotionInput.checked; if (edgeMotion) lastMutation = -1; });
  motionButton.addEventListener('click', () => { running = !running; motionButton.textContent = running ? '暂停动效' : '播放动效'; motionButton.setAttribute('aria-pressed', String(running)); if (!running) draw(0); });
  document.querySelector('#save').addEventListener('click', () => { draw(running ? (performance.now() - started) / 1000 : 0); const link = document.createElement('a'); link.download = `cube-garden-${glyph}-${seedLabel.textContent}.png`; link.href = canvas.toDataURL('image/png'); link.click(); });
  reduceMotion.addEventListener('change', (event) => { if (event.matches) { running = false; motionButton.textContent = '播放动效'; motionButton.setAttribute('aria-pressed', 'false'); draw(0); } });
  addEventListener('resize', resize); new ResizeObserver(resize).observe(canvas); requestAnimationFrame(frame);
})();
