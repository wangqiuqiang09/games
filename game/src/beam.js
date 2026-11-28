// Adapted from the track-specific beam effects in 10_demo.html.
import { esc } from './ui.js';

export function beamFX(profile, chargeLevel, isUlt) {
  const { geometry: effect, colors: [primary, secondary], beam = {} } = profile;
  const { start = primary, middle = secondary, end = primary, spark = secondary,
    halo = primary, edge = secondary, metal = '#ffffff', impact = primary } = beam;
  const lvl = isUlt ? 4 : Math.max(1, Math.min(3, chargeLevel || 1));
  const h = lvl === 1 ? 10 : lvl === 2 ? 18 : lvl === 3 ? 28 : 42;
  const cy = 44;
  const nonce = `battle-${effect}-${lvl}`;

  if (effect === 'rainbow') {
    const sw = lvl * 5 + 6;
    return `
      <svg data-fx="${nonce}" viewBox="0 0 280 88" class="battle-ray beam-shoot" aria-hidden="true">
        <defs>
          <linearGradient id="rb_${nonce}" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="${start}"/><stop offset="33%" stop-color="${middle}"/>
            <stop offset="66%" stop-color="${spark}"/><stop offset="100%" stop-color="${end}"/>
          </linearGradient>
        </defs>
        <path d="M8,${cy} Q140,${cy - (isUlt ? 26 : 14)} 264,${cy}" fill="none" stroke="url(#rb_${nonce})" stroke-width="${sw}" stroke-linecap="round" opacity="0.95"/>
        <path d="M8,${cy} Q140,${cy - (isUlt ? 26 : 14)} 264,${cy}" fill="none" stroke="#ffffff" stroke-width="${Math.max(3, sw * 0.35)}" stroke-linecap="round" class="arc-flow"/>
        <text x="242" y="${cy + 6}" font-size="${isUlt ? 28 : 20}" class="impact-burst">${esc(beam.mark ?? '')}</text>
      </svg>`;
  }

  if (effect === 'rings') {
    const rings = lvl === 1 ? [1] : lvl === 2 ? [1, 2] : [1, 2, 3];
    return `
      <svg data-fx="${nonce}" viewBox="0 0 280 88" class="battle-ray beam-shoot" aria-hidden="true">
        <defs>
          <linearGradient id="trg_${nonce}" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="${start}"/><stop offset="50%" stop-color="${middle}"/><stop offset="100%" stop-color="${end}"/>
          </linearGradient>
        </defs>
        <rect x="10" y="${cy - h / 2}" width="246" height="${h}" rx="${h / 2}" fill="url(#trg_${nonce})" opacity="0.95"/>
        <rect x="10" y="${cy - Math.max(3, h * 0.2)}" width="246" height="${Math.max(6, h * 0.4)}" rx="6" fill="#ffffff"/>
        ${rings
          .map(
            (r, i) => `
          <circle cx="${70 + i * 62}" cy="${cy}" r="${16 + lvl * 4}" fill="none" stroke="${spark}" stroke-width="3" stroke-dasharray="10 6" class="arc-flow"/>
        `,
          )
          .join('')}
        <text x="234" y="${cy + 9}" font-size="${isUlt ? 28 : 22}" class="impact-burst">${esc((isUlt && beam.ultimate_mark) || beam.mark || '')}</text>
      </svg>`;
  }

  if (effect === 'cross') {
    return `
      <svg data-fx="${nonce}" viewBox="0 0 280 88" class="battle-ray beam-shoot" aria-hidden="true">
        <defs>
          <linearGradient id="gd_${nonce}" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="${start}"/><stop offset="50%" stop-color="${middle}"/><stop offset="100%" stop-color="${end}"/>
          </linearGradient>
        </defs>
        <rect x="8" y="${cy - h / 2 - 5}" width="248" height="${h + 10}" rx="${(h + 10) / 2}" fill="${halo}" opacity="0.38"/>
        <rect x="8" y="${cy - h / 2}" width="248" height="${h}" rx="${h / 2}" fill="url(#gd_${nonce})"/>
        <rect x="8" y="${cy - Math.max(3, h * 0.2)}" width="248" height="${Math.max(6, h * 0.4)}" rx="6" fill="#ffffff"/>
        <path d="M16,${cy - 14} L76,${cy + 14} L136,${cy - 14} L196,${cy + 14} L248,${cy - 10}" fill="none" stroke="${spark}" stroke-width="3.5" class="arc-flow"/>
        <g class="impact-burst">
          <line x1="252" y1="${cy - 22}" x2="252" y2="${cy + 22}" stroke="#ffffff" stroke-width="6" stroke-linecap="round"/>
          <line x1="230" y1="${cy}" x2="274" y2="${cy}" stroke="${start}" stroke-width="6" stroke-linecap="round"/>
        </g>
      </svg>`;
  }

  if (effect === 'blades') {
    if (!isUlt && lvl <= 2) {
      return `
        <svg data-fx="${nonce}" viewBox="0 0 280 88" class="battle-ray" aria-hidden="true">
          <path d="M12,${cy} Q140,${cy - 22} 258,${cy}" fill="none" stroke="${middle}" stroke-width="${lvl === 1 ? 5 : 9}" stroke-linecap="round" class="arc-flow"/>
          ${lvl === 2 ? `<path d="M12,${cy} Q140,${cy + 22} 258,${cy}" fill="none" stroke="${edge}" stroke-width="8" stroke-linecap="round" class="arc-flow"/>` : ''}
          <g class="slugger-fly">
            <path d="M120,24 C146,16 172,22 184,38 C164,34 142,36 122,42 Z" fill="${metal}" stroke="${edge}" stroke-width="2.5"/>
            ${lvl === 2 ? `<path d="M120,64 C146,72 172,66 184,50 C164,54 142,52 122,46 Z" fill="${metal}" stroke="${middle}" stroke-width="2.5"/>` : ''}
          </g>
          <circle cx="256" cy="${cy}" r="${10 + lvl * 5}" fill="${impact}" opacity="0.85" class="impact-burst"/>
        </svg>`;
    }
    return `
      <svg data-fx="${nonce}" viewBox="0 0 280 88" class="battle-ray beam-shoot" aria-hidden="true">
        <defs>
          <linearGradient id="zr_${nonce}" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="${start}"/><stop offset="40%" stop-color="${middle}"/><stop offset="100%" stop-color="${end}"/>
          </linearGradient>
        </defs>
        <rect x="6" y="${cy - h / 2 - 6}" width="252" height="${h + 12}" rx="${(h + 12) / 2}" fill="${halo}" opacity="0.45"/>
        <rect x="6" y="${cy - h / 2}" width="252" height="${h}" rx="${h / 2}" fill="url(#zr_${nonce})"/>
        <rect x="6" y="${cy - h / 5}" width="252" height="${h * 0.4}" rx="${h / 5}" fill="#ffffff"/>
        <path d="M12,${cy - 14} L65,${cy + 14} L125,${cy - 16} L185,${cy + 15} L248,${cy - 10}" fill="none" stroke="${spark}" stroke-width="3.5" class="arc-flow"/>
        <circle cx="256" cy="${cy}" r="${isUlt ? 28 : 18}" fill="#ffffff" stroke="${middle}" stroke-width="5" class="impact-burst"/>
      </svg>`;
  }

  const outer = (isUlt && beam.ultimate_end) || end;
  const mid = (isUlt && beam.ultimate_middle) || middle;
  const highlight = (isUlt && beam.ultimate_spark) || spark;
  return `
    <svg data-fx="${nonce}" viewBox="0 0 280 88" class="battle-ray beam-shoot" aria-hidden="true">
      <defs>
        <linearGradient id="tg_${nonce}" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#ffffff"/><stop offset="45%" stop-color="${mid}"/><stop offset="100%" stop-color="${outer}"/>
        </linearGradient>
      </defs>
      <rect x="6" y="${cy - h / 2 - 6}" width="252" height="${h + 12}" rx="${(h + 12) / 2}" fill="${outer}" opacity="0.42"/>
      <rect x="6" y="${cy - h / 2}" width="252" height="${h}" rx="${h / 2}" fill="url(#tg_${nonce})"/>
      <rect x="6" y="${cy - Math.max(3, h * 0.22)}" width="252" height="${Math.max(6, h * 0.44)}" rx="6" fill="#ffffff"/>
      ${lvl >= 2 ? `<path d="M14,${cy - 12} L64,${cy + 12} L114,${cy - 14} L164,${cy + 14} L214,${cy - 12} L254,${cy + 8}" fill="none" stroke="${highlight}" stroke-width="${isUlt ? 4 : 3}" class="arc-flow"/>` : ''}
      ${lvl >= 3 ? `<path d="M14,${cy + 14} L74,${cy - 16} L134,${cy + 16} L194,${cy - 15} L254,${cy - 6}" fill="none" stroke="#ffffff" stroke-width="2.5" class="arc-flow"/>` : ''}
      <circle cx="256" cy="${cy}" r="${8 + lvl * 5}" fill="#ffffff" stroke="${mid}" stroke-width="4" class="impact-burst"/>
    </svg>`;
}
