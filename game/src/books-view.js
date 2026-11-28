import { attr, button, esc, icon, illustration } from './ui.js';

function character(catalog, book, role) {
  return catalog.subjects[book.cast[role]] ?? Object.values(catalog.subjects)[0];
}
function portrait(track, css) {
  const actor = track.actor;
  return illustration(actor.reading_image ? { image: actor.reading_image } : actor, css, css);
}
export function shelfView(catalog, bookmarks) {
  const cards = catalog.books.map((book) => {
    const page = book.pages[0];
    const mark = Number.isInteger(bookmarks?.[book.id]) ? bookmarks[book.id] : 0;
    const label = mark === book.pages.length ? '再读一次' : mark > 0 && mark < book.pages.length ? `续读第 ${mark + 1} 页` : '读绘本';
    return `<button ${attr('read-book', book.id)} class="book-cover"><span class="cover-picture" style="--scene:url('${esc(page.scene)}')">${portrait(character(catalog, book, page.speaker), 'cover-actor')}<img class="cover-prop" src="${esc(page.prop)}" alt=""></span><span class="cover-type">${esc(book.topic)}</span><strong>${esc(book.title)}</strong><span class="cover-foot"><span>${book.pages.length} 页</span><span>${label} ›</span></span></button>`;
  });
  return `<section class="book-shelf"><header>${button('map', icon('map') + '地图', '', 'book-back')}<h1>绘本馆</h1></header><div class="book-rack">${cards.join('')}</div></section>`;
}
export function readerView(catalog, book, index, lang, sound) {
  const page = book.pages[index];
  const speaker = character(catalog, book, page.speaker);
  const last = index + 1 === book.pages.length;
  const figures = page.cast.map((role) => {
    const track = character(catalog, book, role);
    return `<div class="book-figure" data-role="${esc(role)}">${portrait(track, 'book-actor')}</div>`;
  }).join('');
  return `<section class="book-reader"><header>${button('books', icon('book') + '书架', '', 'book-back')}<h1>${esc(lang === 'en-US' ? book.english : book.title)}</h1>${button('book-lang', lang === 'en-US' ? '中文' : 'English', '', 'book-lang')}</header>
    <div class="book-spread" data-motion="${esc(page.motion)}" style="--scene:url('${esc(page.scene)}');--x:${page.position[0]}%;--y:${page.position[1]}%"><div class="book-landscape"></div>${figures}
    <button class="book-prop" ${attr('animate-book')} aria-label="${esc(book.touch)}"><img src="${esc(page.prop)}" alt=""><span aria-hidden="true">${esc(book.touch)}</span></button></div>
    <div class="book-paper"><div class="book-script"><div class="book-byline"><strong>${esc(speaker.shortName)}</strong><button class="book-listen" ${attr('book-listen')} ${sound ? '' : 'disabled'}>${icon('sound')}${sound ? '听本页' : '声音已关'}</button></div><p lang="${lang}">${esc(page.text[lang])}</p>${last ? `<small>聊一聊 · ${esc(book.talk)}</small>` : ''}</div><nav aria-label="绘本翻页"><button class="book-prev" ${attr('turn-book', '-1')} ${index ? '' : 'disabled'} aria-label="上一页">‹</button><span>${index + 1} / ${book.pages.length}</span>${button(last ? 'finish-book' : 'turn-book', last ? '读完 ✓' : '下一页 ›', '1', 'book-next')}</nav></div></section>`;
}
