import { activityCue, castFor, isCrystalPage, responseFor, roles, storyAudio, tryActivity } from './books.js';
import { castView, listenLabel, readerView, refreshActivity, shelfResults, shelfView } from './books-view.js';
import { roleRecording } from './narration.js';
import { bookChime, narrate, silence } from './platform.js';

async function roleImage(file) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw Error('请选择 PNG、JPG 或 WebP 图片。');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, 320 / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/webp', 0.85);
  } finally { URL.revokeObjectURL(url); }
}

export function createBookLibrary({ app, dialog, progress, persist, navigate, active, notice }) {
  let catalog, screen, book, pageIndex = 0, playing = false, feedback = null, responseTimer;
  let language = progress.bookLanguage === 'en-US' ? 'en-US' : 'zh-CN';
  let role = 'hero', editing = false, editorRevision = 0, resumeVoice = false;
  const shelf = { collection: '', category: '', query: '', index: 0, scroll: 0 };
  const cast = () => castFor(catalog, progress);
  const activity = () => progress.bookActivities?.[book.id] || {};
  function savedResponse(page, state) {
    return responseFor(activityCue(page, state), page, language, catalog.bookNarrator);
  }
  function render(currentCatalog = catalog, currentScreen = screen) {
    catalog = currentCatalog;
    screen = currentScreen;
    if (screen === 'books') {
      app.innerHTML = shelfView(catalog, shelf, cast(), progress.bookmarks);
      app.querySelector('.shelf-scroll').scrollTop = shelf.scroll;
    } else {
      const state = activity();
      const message = feedback || savedResponse(book.pages[pageIndex], state);
      app.innerHTML = readerView(catalog, book, pageIndex, language, cast(), state, message, playing, progress.bookPinyin !== false);
    }
  }
  function displayPlaying(value) {
    playing = value;
    const button = app.querySelector('.book-listen');
    if (!button) return;
    button.setAttribute('aria-pressed', String(value));
    button.innerHTML = listenLabel(language, value);
  }
  function stopVoice() {
    clearTimeout(responseTimer);
    silence();
    displayPlaying(false);
  }
  function play(parts) {
    displayPlaying(true);
    narrate('', language, parts, () => {
      displayPlaying(false);
      notice('这一页的声音暂时无法播放。');
    }, () => displayPlaying(false));
  }
  function readPage(manual = false) {
    stopVoice();
    if (!active() || (!manual && !progress.sound)) return;
    const page = book.pages[pageIndex];
    const state = activity();
    if (isCrystalPage(page) && state.charge > 0) {
      const lines = page.kind === 'home' ? [page.text[language]] : [];
      const parts = storyAudio(lines, language, cast(), catalog.bookNarrator, page.delivery);
      play([savedResponse(page, state), ...parts]);
    } else play(storyAudio(page.narration[language], language, cast(), catalog.bookNarrator, page.delivery));
  }
  function bookmark(index) {
    progress.bookmarks = { ...progress.bookmarks, [book.id]: index };
    persist();
  }
  function turn(delta) {
    const next = Math.max(0, Math.min(pageIndex + delta, book.pages.length - 1));
    if (next === pageIndex) return;
    pageIndex = next;
    feedback = null;
    bookmark(next);
    render();
    readPage();
  }
  function settings() {
    progress.bookCast ||= {};
    return progress.bookCast[catalog.id] ||= {};
  }
  function drawCast() {
    editorRevision++;
    dialog.innerHTML = castView(cast(), role, editing, settings().guests?.[role]);
  }
  function pick(key) {
    const selected = cast();
    if (!selected.actors[key]) return;
    const other = role === 'hero' ? 'buddy' : 'hero';
    const cfg = settings();
    cfg[other] = selected[other].key === key ? selected[role].key : selected[other].key;
    cfg[role] = key;
    editing = false;
    persist();
    drawCast();
    dialog.querySelector('.cast-options [aria-pressed=true]')?.focus({ preventScroll: true });
  }
  async function saveGuest() {
    const zh = dialog.querySelector('#guest-zh'), en = dialog.querySelector('#guest-en');
    if (!zh || !en) return;
    for (const input of [zh, en]) {
      input.value = input.value.trim();
      if (!input.reportValidity()) return;
    }
    const revision = editorRevision;
    const cfg = settings();
    const previous = cfg.guests?.[role];
    const selected = cast()[role];
    const base = Object.hasOwn(catalog.subjects, selected.key) ? selected.key : previous?.base || Object.keys(catalog.subjects)[0];
    const file = dialog.querySelector('#guest-image').files[0];
    const save = dialog.querySelector('[data-action="book-save-guest"]');
    save.disabled = true;
    try {
      const image = file ? await roleImage(file) : previous?.image;
      if (!dialog.open || revision !== editorRevision) return;
      cfg.guests = { ...cfg.guests, [role]: { base, image, names: { 'zh-CN': zh.value, 'en-US': en.value } } };
      pick(`guest-${role}`);
    } catch (error) {
      if (revision !== editorRevision || !dialog.open) return;
      dialog.querySelector('.guest-status').textContent = error.message.startsWith('请选择') ? error.message : '读不到这张图片，请换一张。';
      save.disabled = false;
    }
  }
  function attempt(value) {
    const page = book.pages[pageIndex];
    const state = { ...activity() };
    const key = tryActivity(page, state, Number(value));
    if (!key) return;
    stopVoice();
    feedback = responseFor(key, page, language, catalog.bookNarrator);
    if (feedback.tone !== 'hint') {
      progress.bookActivities = { ...progress.bookActivities, [book.id]: state };
      persist();
    }
    const root = app.querySelector('.book-reader');
    const trigger = document.activeElement;
    const zone = trigger?.closest('.paper-answers') ? '.paper-answers' : '.scene-actions';
    refreshActivity(root, book, pageIndex, language, cast(), state, feedback, progress.bookPinyin !== false, feedback.tone === 'earned');
    if (trigger?.matches('[data-action="book-try"]')) {
      const keys = [...root.querySelectorAll(`${zone} [data-action="book-try"]:enabled`)];
      const focus = keys.find(el => el.dataset.value === value) || keys[0] || root.querySelector('.book-next');
      focus.focus({ preventScroll: true });
    }
    const crystal = isCrystalPage(page);
    if (!crystal || state.charge === 5) {
      root.querySelector('.story-response').scrollIntoView({ block: 'nearest' });
    }
    if (!active() || !progress.sound) return;
    if (feedback.tone === 'earned' || crystal) bookChime(state.charge || 0, feedback.tone === 'earned');
    // Each tap responds immediately. Speak the current encouragement once the child
    // pauses, so a quick sequence of taps never leaves a queue of old counting cues.
    const delay = crystal && state.charge < 5 ? 420 : feedback.tone === 'earned' ? 160 : 0;
    const response = feedback;
    responseTimer = setTimeout(() => { if (active() && progress.sound) play([response]); }, delay);
  }
  app.addEventListener('input', event => {
    if (!event.target.matches('[data-book-search]')) return;
    shelf.query = event.target.value;
    shelf.index = shelf.scroll = 0;
    app.querySelector('.shelf-results').innerHTML = shelfResults(catalog, shelf, cast(), progress.bookmarks);
  });
  app.addEventListener('change', event => {
    if (!event.target.matches('[data-book-category]')) return;
    shelf.category = event.target.value;
    shelf.index = shelf.scroll = 0;
    app.querySelector('.shelf-results').innerHTML = shelfResults(catalog, shelf, cast(), progress.bookmarks);
  });
  dialog.addEventListener('close', () => {
    if (!dialog.classList.contains('book-cast-dialog')) return;
    dialog.classList.remove('book-cast-dialog');
    dialog.replaceChildren();
    dialog.removeAttribute('aria-labelledby');
    editorRevision++;
    if (!app.querySelector('.book-reader, .book-shelf')) return;
    feedback = null;
    render();
    app.querySelector('.book-cast-button').focus({ preventScroll: true });
    if (resumeVoice && screen === 'reader') readPage(true);
  });
  document.addEventListener('keydown', event => {
    if (dialog.open || !app.querySelector('.book-reader') || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      turn(event.key === 'ArrowLeft' ? -1 : 1);
    }
  });
  function handle(name, value) {
    switch (name) {
      case 'book-collection':
        shelf.collection = value;
        shelf.category = '';
        shelf.index = shelf.scroll = 0;
        render();
        break;
      case 'book-shelf-page':
        shelf.index = Math.max(0, shelf.index + Number(value));
        shelf.scroll = 0;
        render();
        break;
      case 'read-book': {
        const choice = catalog.books.find(item => item.id === value);
        if (!choice) break;
        shelf.scroll = app.querySelector('.shelf-scroll').scrollTop;
        book = choice;
        const saved = progress.bookmarks?.[book.id];
        pageIndex = Number.isInteger(saved) && saved >= 0 && saved < book.pages.length ? saved : 0;
        feedback = null;
        navigate('reader');
        readPage();
        break;
      }
      case 'turn-book': turn(Number(value)); break;
      case 'finish-book': bookmark(book.pages.length); navigate('books'); break;
      case 'book-lang':
        if (!['zh-CN', 'en-US'].includes(value) || language === value) break;
        progress.bookLanguage = language = value;
        feedback = null;
        persist(); render(); readPage();
        break;
      case 'book-pinyin':
        progress.bookPinyin = progress.bookPinyin === false;
        persist(); render();
        break;
      case 'book-listen': playing ? stopVoice() : readPage(true); break;
      case 'book-greet': {
        if (!roles.includes(value)) break;
        stopVoice();
        const selected = cast();
        const narrator = catalog.bookNarrator;
        const greeting = narrator.greeting[language].replace('{{hero}}', `{{${value}}}`);
        const parts = storyAudio([greeting], language, selected, narrator, 'welcome');
        const voice = catalog.subjects[selected[value].key]?.actor.voice_id;
        const clip = roleRecording(catalog, language, parts[0].text, voice);
        if (clip) Object.assign(parts[0], { clip, recordedOnly: true });
        const state = activity();
        if (savedResponse(book.pages[pageIndex], state)?.tone === 'earned') notice(parts[0].text);
        else {
          feedback = { tone: 'greeting', title: parts[0].text, detail: '' };
          refreshActivity(app.querySelector('.book-reader'), book, pageIndex, language, selected, state, feedback, progress.bookPinyin !== false);
        }
        if (active() && progress.sound) play(parts);
        break;
      }
      case 'book-try': attempt(value); break;
      case 'book-cast':
        if (screen === 'books') shelf.scroll = app.querySelector('.shelf-scroll').scrollTop;
        resumeVoice = playing;
        stopVoice(); role = 'hero'; editing = false;
        dialog.classList.add('book-cast-dialog');
        dialog.setAttribute('aria-labelledby', 'cast-title');
        drawCast(); dialog.showModal();
        break;
      case 'book-role':
        if (roles.includes(value)) { role = value; editing = false; drawCast(); }
        break;
      case 'book-pick': pick(value); break;
      case 'book-edit-guest': editing = true; drawCast(); dialog.querySelector('#guest-zh').focus(); break;
      case 'book-save-guest': saveGuest(); break;
      case 'book-cast-close': dialog.close(); break;
      default: return false;
    }
    return true;
  }
  return { render, handle, stopVoice };
}
