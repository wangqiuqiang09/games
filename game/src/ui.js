const paths = {
  down: '<path d="m6 9 6 6 6-6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  gem: '<path d="m3 9 4-5h10l4 5-9 12zM3 9h18m-9 12L8 9l2-5m2 17 4-12-2-5"/>',
  star: '<path d="m12 2.5 2.8 5.8 6.4.9-4.6 4.5 1.1 6.4L12 17.1l-5.7 3 1.1-6.4-4.6-4.5 6.4-.9z"/>',
  base: '<path d="M2 20h20M4 20v-7h5l3-7 3 7h5v7M9 20v-4h6v4M12 6V2m0 0h5l-2 2h-3"/>',
  book: '<path d="M3 4c4-1 7 0 9 2 2-2 5-3 9-2v14c-4-1-7 0-9 2-2-2-5-3-9-2zM12 6v14"/>',
  bolt: '<path d="m14 2-10 12h7l-1 8 10-13h-7z"/>',
  team: '<circle cx="9" cy="8" r="3"/><path d="M2 20v-2a7 7 0 0 1 14 0v2M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 4 5"/>',
  branch:
    '<circle cx="6" cy="5" r="2"/><circle cx="18" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><path d="M6 7v10m12-10c0 6-6 7-12 7"/>',

  pencil: '<path d="m4 16-1 5 5-1L20 8l-4-4zM13 7l4 4"/>',
  map: '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15m6-12v15"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/>',
  battery: '<rect x="2" y="6" width="17" height="12" rx="3"/><path d="M22 10v4m-15-4v4m4-4v4m4-4v4"/>',
  gift: '<rect x="3" y="8" width="18" height="5" rx="1"/><path d="M5 13v7h14v-7M12 8v12m0-12H8a2.5 2.5 0 1 1 2-4zm0 0h4a2.5 2.5 0 1 0-2-4z"/>',
  sound:
    '<path d="M3 9h4l5-4v14l-5-4H3zM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  play: '<path d="m8 4 12 8-12 8z" fill="currentColor" stroke-linejoin="round"/>',
  pin: '<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0z"/><circle cx="12" cy="10" r="2"/>',
};
export const icon = (name) =>
  `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">${paths[name]}</svg>`;
export const esc = (value) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
export const attr = (action, value = '') =>
  `data-action="${action}" data-value="${esc(value)}"`;
export const button = (action, text, value = '', css = 'secondary') =>
  `<button type="button" class="${css}" ${attr(action, value)}>${text}</button>`;
export function illustration({ symbol, image }, cls = '', symbolClass = '') {
  return symbol
    ? `<span aria-hidden="true" class="${symbolClass} ${cls}">${esc(symbol)}</span>`
    : `<img alt="" class="${cls}" src="${esc(image)}">`;
}
export function heroImg(track, cls = '') {
  return illustration(track.actor, cls, 'actor-symbol');
}
