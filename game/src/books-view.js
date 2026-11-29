import { attr, button, esc, icon } from './ui.js';
import { bookStars, categories, collections, isCrystalPage, pageLabels, roleLabels, roles, rotation, storyText } from './books.js';

function portrait(actor) {
  return actor.image ? `<img src="${esc(actor.image)}" alt="" draggable="false">` : `<span aria-hidden="true">${esc(actor.symbol || '★')}</span>`;
}
function picture(scene, cast, interactive = false, lang = 'zh-CN') {
  const figures = roles.map((role, index) => {
    const actor = cast[role];
    const [x, y, height] = scene.actors[index];
    const props = `class="story-figure" data-role="${role}" style="--x:${x}%;--y:${y}%;--h:${Math.max(height, role === 'hero' ? 38 : 24)}%"`;
    return interactive
      ? `<button type="button" ${props} ${attr('book-greet', role)} aria-label="${esc(`${roleLabels[role]} · ${actor.names[lang]}`)}">${portrait(actor)}</button>`
      : `<span ${props}>${portrait(actor)}</span>`;
  }).join('');
  return `<span class="story-picture"><img class="story-backdrop" src="${esc(scene.image)}" alt="" draggable="false">${figures}</span>`;
}
const castButton = () => button('book-cast', icon('team') + '换角色', '', 'book-tool book-cast-button');
const shelfSize = 8;

export function shelfResults(catalog, shelf, cast, bookmarks) {
  const query = shelf.query.trim().toLowerCase();
  const matches = catalog.books.filter(book => (!shelf.collection || book.collection === shelf.collection)
    && (!shelf.category || book.category === shelf.category)
    && (!query || [book.title['zh-CN'], book.title['en-US'], book.id, categories[book.category]].some(s => s.toLowerCase().includes(query))));
  if (!shelf.collection) matches.sort((a, b) => Number(a.id.slice(-3)) - Number(b.id.slice(-3)));
  const count = Math.max(1, Math.ceil(matches.length / shelfSize));
  const index = Math.min(shelf.index, count - 1);
  const cards = matches.slice(index * shelfSize, (index + 1) * shelfSize).map(book => {
    const mark = bookmarks?.[book.id];
    const status = mark === book.pages.length ? '再读一次' : mark > 0 && mark < book.pages.length ? `续读第 ${mark + 1} 页` : `${book.pages.length} 页`;
    return `<button type="button" class="book-cover" ${attr('read-book', book.id)}>${picture(catalog.bookScenes[book.pages[0].scene], cast)}<span class="cover-caption"><small>${categories[book.category]}</small><strong>${esc(book.title['zh-CN'])}</strong><span class="cover-detail">${status}<span aria-hidden="true">›</span></span></span></button>`;
  }).join('');
  return `<div class="shelf-scroll" tabindex="-1"><div class="book-rack">${cards}</div>${cards ? '' : '<p class="shelf-empty" role="status">没有找到这本书，试试另一个书名。</p>'}</div><nav class="book-pagination" aria-label="书架分页"><button class="book-tool" ${attr('book-shelf-page', '-1')} ${index === 0 ? 'disabled' : ''}>‹ 上一组</button><span aria-live="polite">${matches.length} 本 · ${index + 1} / ${count}</span><button class="book-tool" ${attr('book-shelf-page', '1')} ${index + 1 >= count ? 'disabled' : ''}>下一组 ›</button></nav>`;
}
export function shelfView(catalog, shelf, cast, bookmarks) {
  const groups = [['', '全部'], ...Object.entries(collections)];
  const visibleCategories = new Set(catalog.books.filter(b => !shelf.collection || b.collection === shelf.collection).map(b => b.category));
  return `<section class="book-shelf"><header class="library-bar">${button('map', '‹ 地图', '', 'book-tool')}<h1>绘本馆</h1>${castButton()}</header>
    <div class="shelf-tools"><div class="book-tabs" aria-label="绘本系列">${groups.map(([key, name]) => `<button ${attr('book-collection', key)} aria-pressed="${key === shelf.collection}">${name}</button>`).join('')}</div><div class="shelf-filters"><input type="search" data-book-search aria-label="搜索中英文书名或编号" placeholder="搜索书名或编号" value="${esc(shelf.query)}"><select data-book-category aria-label="选择绘本主题"><option value="">全部主题</option>${[...visibleCategories].map(key => `<option value="${key}" ${key === shelf.category ? 'selected' : ''}>${categories[key]}</option>`).join('')}</select></div></div>
    <div class="shelf-results">${shelfResults(catalog, shelf, cast, bookmarks)}</div></section>`;
}

const shapes = {
  L: 'M-24 -32H-4V12H26V32H-24Z', T: 'M-32 -26H32V-6H10V32H-10V-6H-32Z',
  tri: 'M0 -34L34 28H-34Z', arrow: 'M0 -34L28 -4H10V32H-10V-4H-28Z',
};
function activityView(page, activity, lang, pinyin) {
  const en = lang === 'en-US';
  const { kind } = page;
  if (page.options) {
    return `<div class="story-options" data-kind="${kind}">${page.options.map((option, index) => {
      const label = typeof option === 'object' ? option[lang] : option;
      const done = kind === 'steps' ? index < (activity.steps || 0) : activity[kind] && index === page.answer;
      const locked = kind !== 'steps' && activity[kind];
      const symbol = done ? '✓' : kind === 'steps' ? index + 1 : String.fromCharCode(65 + index);
      const writing = kind === 'word' && pinyin ? `<ruby>${esc(label)}<rt>${esc(page.pinyin[index])}</rt></ruby>` : esc(label);
      return `<button class="story-option" ${attr('book-try', index)} ${done ? 'data-done disabled' : locked ? 'disabled' : ''}><span class="option-key" aria-hidden="true">${symbol}</span><span lang="${kind === 'word' ? 'zh-CN' : lang}">${writing}</span></button>`;
    }).join('')}</div>`;
  }
  if (kind === 'rotate') {
    const angle = rotation(page, activity);
    return `<button class="story-rotate" ${attr('book-try')} ${activity.rotate ? 'data-done disabled' : ''}><svg viewBox="-48 -48 96 96" aria-hidden="true"><path class="angle-target" d="${shapes[page.shape]}" transform="rotate(${page.angle})"/><path class="angle-piece" d="${shapes[page.shape]}" transform="rotate(${angle})"/></svg><span>${activity.rotate ? (en ? 'It fits! ✓' : '对齐啦 ✓') : (en ? '↻ Turn to fit' : '↻ 转到虚线里')}</span></button>`;
  }
  if (isCrystalPage(page)) {
    const n = activity.charge || 0;
    const label = n === 5 ? (en ? 'Crystal lit!' : '水晶亮啦') : (en ? 'Tap the crystal' : '点亮水晶');
    const stars = Array.from({ length: 5 }, (_, i) => `<i class="${i < n ? 'lit' : ''}">${icon('star')}</i>`).join('');
    return `<button class="story-crystal" ${attr('book-try')} ${n === 5 ? 'data-done disabled' : ''} style="--light:${n / 5}" aria-label="${label}，${n} / 5">
      <span class="crystal-aura" aria-hidden="true"></span><span class="crystal-tag"><span>${icon('gem')}${label}</span><span class="crystal-stars" aria-hidden="true">${stars}</span></span></button>`;
  }
  return '';
}
function pictureActivity(page, activity, controls) {
  if (!controls) return '';
  if (page.kind === 'habit' || page.kind === 'steps') {
    const markers = page.options.map((_, index) => {
      const step = page.kind === 'steps';
      const done = step ? index < (activity.steps || 0) : activity.habit && page.answer === index;
      const label = step ? index + 1 : String.fromCharCode(65 + index);
      return `<button class="picture-marker" ${attr('book-try', index)} ${done ? 'data-done disabled' : !step && activity.habit ? 'disabled' : ''} aria-label="画中选项 ${label}">${done ? '✓' : label}</button>`;
    });
    return `<div class="picture-markers">${markers.join('')}</div>`;
  }
  return `<div class="scene-hotspot ${page.options ? 'picture-choices' : isCrystalPage(page) ? 'crystal-target' : ''}">${controls}</div>`;
}
export function listenLabel(lang, playing) {
  return icon('sound') + (playing ? '停止朗读' : lang === 'en-US' ? '听英文' : '听中文');
}
function feedbackCard(message) {
  if (!message) return '';
  const symbol = { earned: 'star', progress: 'bolt', hint: 'book', greeting: 'team' }[message.tone];
  return `<div class="story-response" data-tone="${message.tone}"><span class="response-icon">${icon(symbol)}</span><div><strong>${esc(message.title)}</strong>${message.detail ? `<p>${esc(message.detail)}</p>` : ''}</div></div>`;
}
function readerParts(book, index, lang, cast, activity, message, pinyin) {
  const page = book.pages[index];
  const [stars, total] = bookStars(book, activity);
  const ending = page.kind === 'badge' || page.kind === 'home';
  const started = isCrystalPage(page) && activity.charge > 0;
  const lit = started && activity.charge === 5;
  const text = started && page.kind === 'charge' ? '' : `<p class="story-text">${esc(storyText(page.text, lang, cast))}</p>`;
  const prompt = !started && page.prompt && message?.detail !== page.prompt[lang]
    ? `<p class="story-prompt">${esc(storyText(page.prompt, lang, cast))}</p>` : '';
  const action = activityView(page, activity, lang, pinyin);
  const copy = `<div class="page-kind"><span>${lit && page.kind === 'charge' ? (lang === 'en-US' ? 'Rainbow star' : '获得合击星') : pageLabels[page.kind]}</span>${page.kind === 'word' ? `<button class="pinyin-switch" ${attr('book-pinyin')} aria-pressed="${pinyin}">拼音 ${pinyin ? '开' : '关'}</button>` : ''}${ending ? `<span class="story-stars" aria-label="已获 ${stars} 颗星，共 ${total} 颗">${'★'.repeat(stars)}${'☆'.repeat(total-stars)}</span>` : ''}</div>
    ${text}${page.expression ? `<p class="story-expression" dir="ltr">${esc(page.expression)}</p>` : ''}${prompt}`;
  const next = index === book.pages.length - 1 ? '读完了 ✓' : lit ? '去看勋章 ›' : '下一页 ›';
  return { scene: pictureActivity(page, activity, action), copy, answers: ['habit', 'steps'].includes(page.kind) ? action : '', response: feedbackCard(message), next };
}

export function refreshActivity(root, book, index, lang, cast, activity, message, pinyin, celebrate = false) {
  const parts = readerParts(book, index, lang, cast, activity, message, pinyin);
  for (const [selector, html] of [['.scene-actions', parts.scene], ['.reading-copy', parts.copy], ['.paper-answers', parts.answers], ['.story-feedback', parts.response]]) {
    const slot = root.querySelector(selector);
    if (slot.innerHTML !== html) slot.innerHTML = html;
  }
  root.querySelector('.book-next').textContent = parts.next;
  if (celebrate) {
    const burst = document.createElement('span');
    burst.className = 'star-burst';
    burst.setAttribute('aria-hidden', 'true');
    burst.innerHTML = Array.from({ length: 7 }, (_, i) => `<i style="--ray:${i * 51}deg">${icon('star')}</i>`).join('');
    root.querySelector('.story-frame').append(burst);
    setTimeout(() => burst.remove(), 950);
  }
}

export function readerView(catalog, book, index, lang, cast, activity, message, playing, pinyin) {
  const page = book.pages[index];
  const en = lang === 'en-US';
  const last = index === book.pages.length - 1;
  const parts = readerParts(book, index, lang, cast, activity, message, pinyin);
  const reading = `<div class="reading-copy">${parts.copy}</div><div class="paper-answers">${parts.answers}</div>`;
  const response = `<div class="story-feedback" role="status" aria-live="polite" aria-atomic="true">${parts.response}</div>`;
  return `<section class="book-reader" data-kind="${page.kind}"><header class="library-bar">${button('books', '‹ 书架', '', 'book-tool')}<h1 lang="${lang}">${esc(book.title[lang])}</h1>${castButton()}</header>
    <div class="reader-body"><div class="reader-illustration"><div class="story-frame">${picture(catalog.bookScenes[page.scene], cast, true, lang)}<div class="scene-actions">${parts.scene}</div></div></div>
    <div class="reader-paper" lang="${lang}">${page.kind === 'home' ? response + reading : reading + response}</div></div>
    <div class="reader-tools"><div class="book-tabs book-languages" aria-label="绘本语言"><button ${attr('book-lang', 'zh-CN')} lang="zh-CN" aria-pressed="${!en}">中文</button><button ${attr('book-lang', 'en-US')} lang="en-US" aria-pressed="${en}">English</button></div><button class="book-listen" lang="zh-CN" ${attr('book-listen')} aria-pressed="${playing}">${listenLabel(lang, playing)}</button></div>
    <nav class="book-pagination" aria-label="绘本翻页"><button class="book-tool" ${attr('turn-book', '-1')} ${index === 0 ? 'disabled' : ''}>‹ 上一页</button><div class="reader-position" aria-label="第 ${index + 1} 页，共 ${book.pages.length} 页"><span>${index + 1} / ${book.pages.length}</span><span class="page-beads" aria-hidden="true">${book.pages.map((_, i) => `<i class="${i === index ? 'here' : ''}"></i>`).join('')}</span></div>${button(last ? 'finish-book' : 'turn-book', parts.next, '1', 'book-next')}</nav></section>`;
}

export function castView(cast, role, editing, guest) {
  const actor = cast[role];
  const choices = Object.values(cast.actors);
  return `<div class="cast-panel"><header><h2 id="cast-title">换角色</h2>${button('book-cast-close', '完成', '', 'book-next')}</header>
    <div class="cast-roles">${roles.map(key => `<button ${attr('book-role', key)} aria-pressed="${role === key}">${portrait(cast[key])}<span><small>${roleLabels[key]}</small><strong>${esc(cast[key].names['zh-CN'])}</strong></span></button>`).join('')}</div>
    <div class="cast-options" aria-label="选择${roleLabels[role]}">${choices.map(item => `<button ${attr('book-pick', item.key)} aria-pressed="${actor.key === item.key}">${portrait(item)}<span>${esc(item.names['zh-CN'])}</span></button>`).join('')}</div>
    ${editing ? `<div class="guest-fields"><label>中文名字<input id="guest-zh" required maxlength="12" value="${esc(guest?.names?.['zh-CN'] || '')}" autocomplete="off"></label><label>英文名字<input id="guest-en" required maxlength="24" lang="en" value="${esc(guest?.names?.['en-US'] || '')}" autocomplete="off"></label><label class="guest-picture">角色图片（可选）<input id="guest-image" type="file" accept="image/png,image/jpeg,image/webp"></label><p role="status" class="guest-status"></p>${button('book-save-guest', '使用这个角色', '', 'book-next')}</div>` : button('book-edit-guest', guest ? '编辑我的角色' : '＋ 自定义角色', '', 'book-tool cast-custom')}
    </div>`;
}
