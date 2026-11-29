import { pulseWindow } from './battle.js';
import { button, icon } from './ui.js';

export function chargePanel(s) {
  const { left, right, duration } = pulseWindow(s);
  const instruction = s.pulse.misses ? '再来一次，等光点进金圈' : '光点进金圈时，点「接光」';
  return `<section class="light-console" aria-label="接光蓄能" style="--gate-left:${left * 100}%;--gate-width:${(right - left) * 100}%;--gate-center:${s.pulse.center * 100}%;--sweep:${duration}ms">
    <div class="light-heading"><h2 role="status">${instruction}</h2><span class="star-bank">${icon('star')} 已攒 ${s.stars} 星</span></div>
    <div class="light-deck"><button type="button" data-action="catch-light" class="light-catcher" aria-label="接光">
      <span class="light-track" aria-hidden="true"><span class="light-gate"></span><i class="light-orb"></i></span>
      <strong>${icon('bolt')}接光</strong></button>${button('cast-steady', '直接出招', '', 'steady-cast')}</div></section>`;
}

export function starVolley(stars) {
  if (!stars) return '';
  const shots = Array.from({ length: stars }, (_, i) =>
    `<i style="--delay:${0.16 + 0.32 * i / stars};--arc:${i % 2 ? -22 : 16}px">✦</i>`);
  return `<div class="star-volley" aria-hidden="true">${shots.join('')}</div>`;
}
