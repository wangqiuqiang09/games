// A drawing surface owns the unfinished stroke. Leaving the sketch drops its listeners and state.
export function enableTracing(canvas, strokes) {
  const ctx = canvas.getContext('2d');
  const paths = (strokes ?? []).map((stroke) => stroke.split(' ').map((xy) => xy.split(',').map(Number)));
  let active, previous, index = 0, visited = 0;
  const status = canvas.closest('.trace-pad').nextElementSibling;
  ctx.setTransform(canvas.width / 100, 0, 0, canvas.height / 100, 0, 0);
  ctx.lineCap = ctx.lineJoin = 'round';
  function guide() {
    if (!paths.length) return;
    ctx.clearRect(0, 0, 100, 100);
    paths.forEach((points, i) => {
      ctx.strokeStyle = i < index ? '#238368' : i === index ? '#ce8730' : '#d6d6d1';
      ctx.lineWidth = i === index ? 5 : 4;
      ctx.beginPath();
      ctx.moveTo(...points[0]);
      for (const point of points.slice(1)) ctx.lineTo(...point);
      ctx.stroke();
    });
    if (index === paths.length) { status.textContent = '描好了！'; return; }
    ctx.fillStyle = '#934115';
    ctx.beginPath(); ctx.arc(...paths[index][0], 3.4, 0, 2 * Math.PI); ctx.fill();
    status.textContent = `从圆点起笔，第 ${index + 1} / ${paths.length} 笔`;
  }
  function position(event) {
    const box = canvas.getBoundingClientRect();
    return [(event.clientX - box.left) * 100 / box.width, (event.clientY - box.top) * 100 / box.height];
  }
  function draw(event) {
    if (event.pointerId !== active) return;
    const point = position(event);
    const target = paths[index];
    const distance = Math.hypot(point[0] - previous[0], point[1] - previous[1]);
    const samples = Math.max(1, Math.ceil(distance / 4));
    for (let i = 1; target && i <= samples; i++) {
      const x = previous[0] + (point[0] - previous[0]) * i / samples;
      const y = previous[1] + (point[1] - previous[1]) * i / samples;
      while (visited < target.length && Math.hypot(x - target[visited][0], y - target[visited][1]) <= 10) visited++;
    }
    previous = point;
    ctx.lineTo(...point); ctx.stroke(); ctx.beginPath(); ctx.moveTo(...point);
  }
  canvas.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || active !== undefined || (paths.length && index === paths.length)) return;
    const start = position(event);
    if (paths[index] && Math.hypot(start[0] - paths[index][0][0], start[1] - paths[index][0][1]) > 13) {
      status.textContent = '找一找圆点，从那里起笔。';
      return;
    }
    previous = start;
    active = event.pointerId; visited = 0;
    canvas.setPointerCapture(active);
    const point = position(event);
    ctx.beginPath(); ctx.moveTo(...point); ctx.lineWidth = 3; ctx.strokeStyle = '#e26541';
    draw(event);
  });
  canvas.addEventListener('pointermove', draw);
  canvas.addEventListener('pointerup', (event) => {
    if (event.pointerId !== active) return;
    draw(event); active = undefined;
    if (paths[index] && visited === paths[index].length) index++;
    guide();
  });
  canvas.addEventListener('pointercancel', () => { active = undefined; guide(); });
  guide();
}
