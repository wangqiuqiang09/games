export function connectInput({ action, pauseHints, resumeHints }) {
  let dragging;
  let handledTouch = false;
  document.addEventListener('click', (e) => {
    if (
      handledTouch &&
      (e.pointerType === 'touch' || e.sourceCapabilities?.firesTouchEvents)
    ) {
      handledTouch = false;
      e.preventDefault();
      return;
    }
    const el = e.target.closest('button[data-action]');
    if (!el || el.disabled) return;
    e.preventDefault();
    action(el.dataset.action, el.dataset.value);
  });
  // Pointer events cover touch, pen and mouse. Click selection also works with a keyboard.
  document.addEventListener('pointerdown', (e) => {
    if (e.isPrimary) handledTouch = false;
    if (!e.isPrimary || e.button !== 0) return;
    const el = e.target.closest(
      '[data-movable]:not(:disabled), .trace-pad canvas',
    );
    if (!el) return;
    el.setPointerCapture(e.pointerId);
    dragging = {
      el,
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      moved: false,
    };
    if (el.tagName === 'CANVAS') {
      const ctx = el.getContext('2d'),
        pos = canvasPoint(e, el);
      ctx.beginPath();
      ctx.moveTo(...pos);
      ctx.strokeStyle = '#e76547';
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
    }
  });
  function canvasPoint(e, el) {
    const r = el.getBoundingClientRect();
    return [
      ((e.clientX - r.left) * el.width) / r.width,
      ((e.clientY - r.top) * el.height) / r.height,
    ];
  }
  document.addEventListener('pointermove', (e) => {
    if (dragging?.id !== e.pointerId) return;
    const { el, x, y } = dragging;
    if (el.tagName === 'CANVAS') {
      const ctx = el.getContext('2d');
      ctx.lineTo(...canvasPoint(e, el));
      ctx.stroke();
      return;
    }
    if (Math.hypot(e.clientX - x, e.clientY - y) > 8) {
      dragging.moved = true;
      pauseHints();
      el.classList.add('moving');
      el.style.transform = `translate(${e.clientX - x}px,${e.clientY - y}px)`;
    }
  });
  function clearDrag() {
    if (dragging) {
      dragging.el.style.transform = '';
      dragging.el.classList.remove('moving');
      dragging = null;
    }
  }
  document.addEventListener('pointerup', (e) => {
    // After a drag, some WebViews skip the first synthesized click. Resolve the
    // attack on touch release and consume its compatibility click.
    if (e.pointerType === 'touch' && e.isPrimary) {
      const attackButton = e.target.closest(
        '[data-action="finish"]:enabled, [data-action="answer"]:enabled',
      );
      if (
        attackButton &&
        attackButton.contains(document.elementFromPoint(e.clientX, e.clientY))
      ) {
        e.preventDefault();
        handledTouch = true;
        action(attackButton.dataset.action, attackButton.dataset.value);
        return;
      }
    }
    if (dragging?.id !== e.pointerId) return;
    const { el, moved } = dragging;
    const slot = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest('[data-slot]');
    clearDrag();
    if (!moved) return;
    if (!slot) {
      resumeHints();
      return;
    }
    if (e.pointerType === 'touch') handledTouch = true;

    const applyDrop = () => {
      if (!el.isConnected || !slot.isConnected) return;
      action('drop', slot.dataset.slot, el.dataset.value);
    };
    // Let the browser deliver touchend to the captured button before replacing the board.
    if (e.pointerType === 'touch') requestAnimationFrame(applyDrop);
    else applyDrop();
  });
  document.addEventListener('pointercancel', () => {
    clearDrag();
    resumeHints();
  });
  return clearDrag;
}
