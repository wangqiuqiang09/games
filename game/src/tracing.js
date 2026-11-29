const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// Use arc length, including every authored bend, regardless of pointer event frequency.
function strokeGuide(raw) {
  const vertices = raw.split(' ').map((pair) => pair.split(',').map(Number));
  const checks = [vertices[0]];
  let length = 0,
    lastBend = 0;
  for (const [i, end] of vertices.entries()) {
    if (!i) continue;
    const start = vertices[i - 1],
      span = distance(start, end);
    length += span;
    const steps = Math.max(1, Math.ceil(span / 3));
    for (let j = 1; j <= steps; j++) checks.push(start.map((v, axis) => v + ((end[axis] - v) * j) / steps));
    if (i < vertices.length - 1) lastBend = checks.length - 1;
  }
  return {
    vertices,
    checks,
    lastBend,
    dot: length <= 3,
    radius: Math.min(7, Math.max(2, length * 0.15)),
    endRadius: Math.min(5, Math.max(1.8, length * 0.13)),
  };
}

export function enableTracing(canvas, strokes) {
  const ctx = canvas.getContext('2d'),
    guides = (strokes || []).map(strokeGuide);
  const status = canvas.closest('.trace-pad').nextElementSibling;
  let active,
    previous,
    index = 0,
    visited = 0,
    outside = false;
  ctx.setTransform(canvas.width / 100, 0, 0, canvas.height / 100, 0, 0);
  ctx.lineCap = ctx.lineJoin = 'round';
  function guide() {
    if (!guides.length) return;
    ctx.clearRect(0, 0, 100, 100);
    guides.forEach(({ vertices }, i) => {
      ctx.strokeStyle = i < index ? '#238368' : i === index ? '#ce8730' : '#d6d6d1';
      ctx.lineWidth = i === index ? 5 : 4;
      ctx.beginPath();
      ctx.moveTo(...vertices[0]);
      for (const point of vertices.slice(1)) ctx.lineTo(...point);
      ctx.stroke();
    });
    if (index === guides.length) {
      status.textContent = '描好了！';
      return;
    }
    ctx.fillStyle = '#934115';
    ctx.beginPath();
    ctx.arc(...guides[index].vertices[0], 3.4, 0, 2 * Math.PI);
    ctx.fill();
    status.textContent = `从圆点起笔，第 ${index + 1} / ${guides.length} 笔`;
  }
  function position(event) {
    const r = canvas.getBoundingClientRect();
    return [((event.clientX - r.left) * 100) / r.width, ((event.clientY - r.top) * 100) / r.height];
  }
  function draw(event) {
    if (event.pointerId !== active) return;
    const point = position(event),
      g = guides[index];
    if (g) {
      const steps = Math.max(1, Math.ceil(distance(point, previous) / 2));
      for (let i = 1; i <= steps; i++) {
        const p = previous.map((v, axis) => v + ((point[axis] - v) * i) / steps);
        if (!g.checks.some((check) => distance(p, check) <= g.radius + 2)) outside = true;
        while (visited < g.checks.length && distance(p, g.checks[visited]) <= g.radius) visited++;
      }
    }
    previous = point;
    ctx.lineTo(...point);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(...point);
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || active !== undefined || (guides.length && index === guides.length)) return;
    const p = position(e),
      g = guides[index];
    if (g && distance(p, g.vertices[0]) > g.radius + 1) {
      status.textContent = '找一找圆点，从那里起笔。';
      return;
    }
    active = e.pointerId;
    previous = p;
    visited = 0;
    outside = false;
    canvas.setPointerCapture(active);
    ctx.beginPath();
    ctx.moveTo(...p);
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#e26541';
    draw(e);
  });
  canvas.addEventListener('pointermove', (e) => {
    for (const sample of e.getCoalescedEvents?.() || []) draw(sample);
    draw(e);
  });
  canvas.addEventListener('pointerup', (e) => {
    if (e.pointerId !== active) return;
    draw(e);
    active = undefined;
    const g = guides[index];
    if (
      g &&
      !outside &&
      distance(previous, g.vertices.at(-1)) <= (g.dot ? 3 : g.endRadius) &&
      (g.dot || (visited > g.lastBend && visited / g.checks.length >= 0.78))
    )
      index++;
    guide();
  });
  const cancel = (e) => {
    if (active === e.pointerId) {
      active = undefined;
      guide();
    }
  };
  canvas.addEventListener('pointercancel', cancel);
  canvas.addEventListener('lostpointercapture', cancel);
  guide();
}
