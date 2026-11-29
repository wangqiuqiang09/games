import assert from 'node:assert/strict';
import { gameRecordingName } from '../../game/src/narration.js';

export async function verifyPictureBooks(browser, url) {
  const page = await browser.newPage({ viewport: {width: 390, height: 844}, hasTouch: true });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
  try {
    // Built-in names and both book collections must work without system voices.
    await page.addInitScript(() => {
      Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: undefined });
      window.heard = [];
      window.Audio = class extends Audio {
        constructor(...args) {
          super(...args);
          this.addEventListener('playing', () => {
            this.playbackRate = 4;
            window.heard.push(new URL(this.currentSrc).pathname);
          });
        }
      };
    });
    await page.goto(url);
    const tap = (action, value) => page.locator(`button[data-action="${action}"]${value === undefined ? '' : `[data-value="${value}"]`}`).first().tap();
    const feedbackVisible = () => page.locator('.story-response').evaluate(el => {
      const card = el.getBoundingClientRect();
      const area = el.closest('.reader-body').getBoundingClientRect();
      return card.top >= area.top - 1 && card.bottom <= area.bottom + 1;
    });
    const readState = () => page.evaluate(() => JSON.parse(localStorage.getItem('bay-guardian.v1')));
    const heard = path => page.waitForFunction(target => window.heard.some(src => src.endsWith(target)), path.slice(1));
    const catalog = await page.evaluate(async () => (await fetch('./assets/levels.json')).json());
    const narrator = catalog.book_narrator;
    const spoken = (line, hero, buddy) => line.replaceAll('{{hero}}', hero).replaceAll('{{buddy}}', buddy);
    const urlFor = (lang, line) => {
      const url = narrator.voices[lang][line];
      assert.ok(url?.includes(`/books/${lang}-`), `missing whole-line recording for ${line}`);
      return url;
    };
    const [quest] = catalog.books;
    const life = catalog.books.find(b => b.id === 'life-001');
    assert.equal(catalog.books.filter(b => b.collection === 'adventures').length, 50);
    assert.equal(catalog.books.filter(b => b.collection === 'life').length, 100);
    assert.equal(new Set(catalog.books.map(b => b.id)).size, 150);
    assert.equal(catalog.books.reduce((sum,b) => sum + b.pages.length, 0), 700);
    for (const book of catalog.books) for (const spread of book.pages) {
      assert.ok(catalog.book_scenes[spread.scene].image.startsWith('./art/'));
      for (const lang of ['zh-CN', 'en-US']) {
        assert.ok(spread.text[lang].length && spread.narration[lang].length);
        for (const line of spread.narration[lang]) {
          assert.equal(typeof line, 'string');
          assert.doesNotMatch(line, /^\{\{(hero|buddy)\}\}$/);
          urlFor(lang, spoken(line, narrator.roles[lang].hero, narrator.roles[lang].buddy));
        }
      }
    }
    for (const [width,height] of [[320,568], [844,390], [1024,768]]) {
      await page.setViewportSize({width,height});
      await page.locator('.map-destinations button').first().waitFor();
      const controls = await page.locator('.map-destinations button').evaluateAll(buttons => buttons.map(button => {
        const rect = button.getBoundingClientRect(), css = getComputedStyle(button);
        const icon = button.querySelector('svg').getBoundingClientRect();
        return [Math.round(rect.width), Math.round(rect.height), css.fontSize, css.fontWeight, css.backgroundColor, css.borderRadius, icon.width, icon.height];
      }));
      assert.deepEqual(controls[0], controls[1]);
      assert.ok(controls[0][1] >= 44 && controls[0][6] >= 18, 'matching visible icons and touch targets');
    }
    await page.setViewportSize({width:390,height:844});
    await tap('books');
    await tap('book-collection', 'life');
    await page.locator('[data-book-category]').selectOption('chores');
    await page.locator('[data-book-search]').fill('Hundred-Day');
    assert.equal(await page.locator('.book-cover').count(), 1);
    await tap('read-book', 'life-100');
    await page.getByRole('heading', { name: '我的百日成长勋章' }).waitFor();
    await tap('books');
    await page.locator('[data-book-search]').fill('');
    await tap('book-collection', 'adventures');
    await tap('book-shelf-page', '1');
    await page.locator('.book-cover[data-value="quest-009"]').waitFor();
    await tap('book-shelf-page', '-1');
    await tap('read-book', quest.id);
    await heard(urlFor('zh-CN', quest.pages[0].narration['zh-CN'][0]));
    await tap('book-lang', 'en-US');
    await heard(urlFor('en-US', quest.pages[0].narration['en-US'][0]));
    await page.locator('.story-text').getByText('Tiga and Zero are here. Ready to go?').waitFor();
    await tap('book-cast');
    await tap('book-pick', 'english');
    await tap('book-role', 'buddy');
    await tap('book-pick', 'pinyin');
    await tap('book-cast-close');
    await page.getByText('Trigger and Geed are here. Ready to go?').waitFor();
    assert.match(await page.locator('.story-figure[data-role=hero] img').getAttribute('src'), /trigger/);
    const coverInvitation = quest.pages[0].narration['en-US'].find(line => line.includes('{{hero}}'));
    await heard(urlFor('en-US', spoken(coverInvitation, 'Trigger', 'Geed')));
    await tap('book-greet', 'buddy');
    const geed = catalog.theme_packs[catalog.default_theme].presentation.tracks.pinyin.actor.voice_id;
    const greeting = spoken(narrator.greeting['en-US'], 'Geed', '');
    await heard(catalog.game_recordings[gameRecordingName('en-US', greeting, geed)]);
    await tap('turn-book', '1');
    const word = quest.pages[1];
    assert.equal(await page.locator('.picture-choices rt').count(), 4);
    await tap('book-pinyin');
    assert.equal(await page.locator('.picture-choices rt').count(), 0);
    await heard(urlFor('en-US', spoken(word.narration['en-US'][0], 'Trigger', 'Geed')));
    await tap('book-try', (word.answer + 1) % word.options.length);
    await page.getByText(narrator.feedback.wordHint['en-US'][0]).waitFor();
    await page.locator('.story-response[data-tone=hint]').getByText(word.prompt['en-US']).waitFor();
    await tap('book-try', word.answer);
    await page.locator('.picture-choices button[data-done]').waitFor();
    assert.equal(await page.locator('.picture-choices button:enabled').count(), 0);
    await tap('turn-book', '1');
    await tap('book-try', quest.pages[2].answer);
    await tap('turn-book', '1');
    for (let i = 0; i < 4 && !await page.locator('.story-rotate').isDisabled(); i++) await tap('book-try');
    assert.ok(await page.locator('.story-rotate').isDisabled());
    await page.setViewportSize({width:320,height:568});
    await tap('turn-book', '1');
    const tower = await page.locator('.story-crystal').boundingBox();
    for (let n = 1; n <= 5; n++) {
      // Tap the illustrated tower below its label, not just the progress badge.
      await page.locator('.story-crystal').tap({position:{x:22,y:65}});
      assert.equal(await page.locator('.crystal-stars .lit').count(), n);
      const cue = n === 5 ? 'rainbowWin' : `light${n}`;
      await page.getByText(narrator.feedback[cue]['en-US'][0], {exact:true}).waitFor();
      assert.ok(await feedbackVisible(), `tap ${n} encouragement is on screen`);
      if (n < 5) assert.deepEqual(await page.locator('.story-crystal').boundingBox(), tower);
    }
    assert.equal(await page.locator('.story-text').count(), 0);
    await heard(urlFor('en-US', narrator.feedback.rainbowWin['en-US'].join(' ')));
    await tap('book-lang', 'zh-CN');
    await page.getByText('是你点亮了整座彩虹塔！').waitFor();
    await heard(urlFor('zh-CN', narrator.feedback.rainbowWin['zh-CN'].join('')));
    await tap('book-lang', 'en-US');
    assert.equal((await readState()).bookActivities[quest.id].charge, 5);
    await tap('turn-book', '1');
    await page.getByLabel('已获 4 颗星，共 4 颗').waitFor();
    await tap('finish-book');
    await page.locator(`[data-value="${quest.id}"]`).getByText('再读一次').waitFor();
    await tap('book-collection', 'life');
    await tap('read-book', life.id);
    await tap('turn-book', '1');
    await tap('book-try', (life.pages[1].answer + 1) % life.pages[1].options.length);
    assert.ok(await feedbackVisible(), 'short portrait shows the retry clue after the choice');
    await tap('book-lang', 'zh-CN');
    await tap('book-try', life.pages[1].answer);
    assert.ok(await feedbackVisible(), 'habit reward is visible without manually scrolling');
    await tap('turn-book', '1');
    await tap('book-try', 2);
    assert.equal((await readState()).bookActivities[life.id].steps || 0, 0);
    await tap('book-try', 0);
    await page.reload();
    await tap('books'); await tap('read-book', life.id);
    await page.locator('.story-text').getByText(/捷德/).waitFor();
    assert.equal(await page.locator('.reader-paper .story-option[data-done]').count(), 1);
    await tap('book-try', 1); await tap('book-try', 2);
    await tap('turn-book', '1');
    for (let i = 0; i < 5; i++) {
      await tap('book-try');
      assert.ok(await feedbackVisible(), 'family activity encouragement stays in view');
    }
    await page.setViewportSize({width:390,height:844});
    await page.getByLabel('已获 3 颗星，共 3 颗').waitFor();
    await tap('finish-book');

    // Both the artwork and text use the same custom cast, including after reload.
    await tap('book-cast'); await tap('book-edit-guest');
    await page.locator('#guest-zh').fill('小云'); await page.locator('#guest-en').fill('Cloud');
    await page.locator('#guest-image').setInputFiles({ name:'cloud.png', mimeType:'image/png',
      buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=', 'base64') });
    await tap('book-save-guest');
    await page.locator('.cast-options [data-value="guest-hero"][aria-pressed="true"]').waitFor();
    await tap('book-cast-close'); await tap('read-book', life.id);
    await page.getByText('小云和捷德都来啦。我们一起出发吧！').waitFor();
    assert.match(await page.locator('.story-figure[data-role=hero] img').getAttribute('src'), /^data:image\//);
    await tap('book-lang', 'en-US');
    await page.getByText('Cloud and Geed are here. Ready to go?').waitFor();
    await heard(urlFor('en-US', spoken(coverInvitation, narrator.roles['en-US'].hero, 'Geed')));
    for (const [width,height] of [[320,568], [667,375], [768,1024], [1024,768]]) {
      await page.setViewportSize({width,height});
      const panel = page.locator('.book-reader');
      assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1));
      const next = await panel.locator('.book-next').boundingBox();
      const picture = await page.locator('.story-frame').boundingBox();
      assert.ok(next.height >= 44 && next.y + next.height <= height + 1 && picture.width > 180 && picture.height > 130);
    }
    await page.reload(); await tap('books'); await tap('read-book', life.id);
    await page.getByText('Cloud and Geed are here. Ready to go?').waitFor();
    await tap('books'); await tap('map'); await tap('menu'); await tap('sound'); await tap('cancel');
    await tap('books');
    const before = await page.evaluate(() => window.heard.length);
    await tap('read-book', life.id); await tap('book-lang','zh-CN');
    assert.equal(await page.evaluate(() => window.heard.length), before);
    await page.getByRole('button', {name:'听中文'}).tap();
    await page.waitForFunction(n => window.heard.length > n, before);
    await page.getByRole('button', {name:'停止朗读'}).tap();
    await page.getByRole('button', {name:'听中文'}).waitFor();
    await tap('books'); await tap('map'); await tap('menu'); await tap('parent');
    const [a,b] = (await page.locator('dialog label').innerText()).match(/\d+/g).map(Number);
    await page.locator('dialog input').fill(String(a*b)); await page.locator('dialog input').press('Enter');
    await tap('theme','forest_squad_v1'); await tap('map'); await tap('books'); await tap('read-book', life.id);
    await page.locator('.story-figure[data-role=hero] img[src$="fox.webp"]').waitFor();
    await page.locator('.story-figure[data-role=buddy] img[src$="squirrel.webp"]').waitFor();
    await page.getByText('小狐狸阿橘和小松鼠跳跳都来啦。我们一起出发吧！').waitFor();
    assert.deepEqual(errors, []);
    console.log('150 本、700 页整句双语旁白、换角与语音回退、双入口图标、逐次鼓励、勋章和横竖屏通过');
  } finally { await page.close(); }
}
