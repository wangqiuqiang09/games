import { swipedTone } from './tones.js';

export function connectInput({ action, pauseHints, resumeHints }) {
  let drag,
    consumed = false;
  document.addEventListener('click', (e) => {
    if (consumed && e.detail !== 0) {
      e.preventDefault();
      consumed = false;
      return;
    }
    const button = e.target.closest('button[data-action]:enabled');
    if (button) {
      e.preventDefault();
      action(button.dataset.action, button.dataset.value);
    }
  });
  function point(e, el) {
    const r = el.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  }
  function clearDrag() {
    if (!drag) return;
    drag.el.style.transform = '';
    drag.el.style.removeProperty('--finger');
    drag.el.classList.remove('moving', 'tracking', 'charging');
    drag = null;
  }
  document.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    consumed = false;
    if (e.target.closest('[data-choice-wait]')) return;
    const el = e.target.closest(
      '[data-movable]:not(:disabled), [data-tone-pad], [data-swipe-action]:not(:disabled), [data-swipe-field]',
    );
    if (!el || (el.hasAttribute('data-swipe-field') && e.target.closest('button:disabled'))) return;
    el.setPointerCapture(e.pointerId);
    const field = el.closest('[data-swipe-field]');
    drag = { el, field, id: e.pointerId, x: e.clientX, y: e.clientY, time: performance.now(), moved: false };
    if (field) drag.hit = swipeTarget(field, e);
    if (el.hasAttribute('data-tone-pad')) {
      drag.points = [point(e, el)];
      el.classList.add('tracking');
    }
    if (el.hasAttribute('data-hold-cast')) el.classList.add('charging');
    pauseHints();
  });
  // Touch browsers can deliver pointerdown to a nearby button. Follow the actual swipe across the fruit.
  function swipeTarget(field, event) {
    const hit = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest('[data-swipe-action]:enabled');
    return hit && field.contains(hit) ? hit : null;
  }
  document.addEventListener('pointermove', (e) => {
    if (drag?.id !== e.pointerId) return;
    const { el, x, y } = drag;
    if (drag.points) {
      const p = point(e, el);
      drag.points.push(...(e.getCoalescedEvents?.() || []).map((sample) => point(sample, el)), p);
      el.style.setProperty('--finger', Math.max(0, Math.min(100, p.x * 100)) + '%');
      return;
    }
    if (Math.hypot(e.clientX - x, e.clientY - y) <= 8 && !drag.moved) return;
    drag.moved = true;
    if (drag.field) {
      drag.hit = swipeTarget(drag.field, e) || drag.hit;
    } else if (el.hasAttribute('data-movable')) {
      el.classList.remove('charging');
      el.classList.add('moving');
      el.style.transform = `translate(${e.clientX - x}px,${e.clientY - y}px)`;
    }
  });
  document.addEventListener('pointerup', (e) => {
    if (!e.isPrimary) return;
    const under = document.elementFromPoint(e.clientX, e.clientY);
    if (drag && drag.id !== e.pointerId) return;
    if (drag) {
      const { el, field, moved, points, time } = drag;
      const slot = under?.closest('[data-slot]:not(:disabled)');
      const hit = field && (swipeTarget(field, e) || drag.hit);
      const held =
        !moved && el.contains(under) && el.hasAttribute('data-hold-cast') && performance.now() - time >= 1200;
      clearDrag();
      if (moved || points || held) {
        e.preventDefault();
        consumed = true;
        if (held) action('hold-cast');
        else if (points) {
          const tone = swipedTone([...points, point(e, el)]);
          if (tone) action('tone', tone);
          else resumeHints();
        } else if (field) {
          if (hit) action(hit.dataset.action, hit.dataset.value);
          else resumeHints();
        } else if (el.hasAttribute('data-swipe-action')) action(el.dataset.action, el.dataset.value);
        else if (slot && el.hasAttribute('data-movable')) {
          const apply = () => {
            if (el.isConnected && slot.isConnected) action('drop', slot.dataset.slot, el.dataset.value);
          };
          if (e.pointerType === 'touch') requestAnimationFrame(apply);
          else apply();
        } else resumeHints();
        return;
      }
      resumeHints();
    }
    if (e.pointerType === 'touch') {
      const button = e.target.closest(
        '.scene-quest button[data-action]:enabled, button:is([data-action="object"],[data-action="drop"],[data-action="answer"],[data-action="finish"],[data-action="catch-light"],[data-action="cast-steady"]):enabled',
      );
      if (button && button.contains(under)) {
        consumed = true;
        e.preventDefault();
        action(button.dataset.action, button.dataset.value);
      }
    }
  });
  const cancel = (e) => {
    if (drag?.id === e.pointerId) {
      clearDrag();
      resumeHints();
    }
  };
  document.addEventListener('pointercancel', cancel);
  document.addEventListener('lostpointercapture', cancel);
  return clearDrag;
}
