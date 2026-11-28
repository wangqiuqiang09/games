import assert from 'node:assert/strict';

export async function verifyPictureBooks(browser, url) {
  const page = await browser.newPage({ viewport: {width: 390, height: 844}, hasTouch: true });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
  try {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'speechSynthesis', { value: undefined });
      window.heard = [];
      window.finished = [];
      window.Audio = class extends Audio {
        constructor(...args) {
          super(...args);
          this.addEventListener('ended', () => window.finished.push(new URL(this.currentSrc).pathname));
          this.addEventListener('playing', () => window.heard.push(new URL(this.currentSrc).pathname));
        }
      };
    });
    await page.goto(url);
    const tap = (a,v) => page.locator(`button[data-action="${a}"]${v ? `[data-value="${v}"]` : ''}`).first().tap();
    const books = await page.evaluate(async () => (await (await fetch('./assets/levels.json')).json()).books);
    const heard = (path) => page.waitForFunction(src => window.heard.at(-1)?.endsWith(src), path.slice(1));
    await tap('books');
    for (const book of books) {
      await tap('read-book', book.id);
      for (const [index, spread] of book.pages.entries()) {
        await heard(spread.audio['zh-CN']);
        await tap('book-lang');
        await heard(spread.audio['en-US']);
        await page.getByText(spread.text['en-US'], {exact:true}).waitFor();
        if (book === books[0] && index === 0) {
          const path = spread.audio['en-US'].slice(1);
          await page.waitForFunction(p => window.finished.at(-1)?.endsWith(p), path);
          const before = await page.evaluate(() => window.heard.length);
          await page.getByRole('button', {name: '听英文'}).tap();
          await page.waitForFunction(([p, n]) => window.heard.length > n && window.heard.at(-1).endsWith(p), [path, before]);
        }
        await tap('book-lang');
        await tap('animate-book');
        await page.locator('.book-spread.explored').waitFor();
        if (index === 1) {
          await page.reload();
          await tap('books');
          await tap('read-book',book.id);
          await page.getByText(spread.text['zh-CN'], {exact:true}).waitFor();
        }
        await tap(index < book.pages.length - 1 ? 'turn-book' : 'finish-book', '1');
      }
      await page.locator(`[data-value="${book.id}"]`).getByText('再读一次').waitFor();
    }
    await tap('map');
    await tap('menu');
    await tap('sound');
    await tap('cancel');
    await tap('books');
    const mutedCount = await page.evaluate(() => window.heard.length);
    await tap('read-book', books[0].id);
    await tap('book-lang');
    assert.equal(await page.evaluate(() => window.heard.length), mutedCount);
    await page.getByRole('button', {name: '听英文'}).tap();
    await heard(books[0].pages[0].audio['en-US']);
    await tap('book-lang');
    await tap('books');
    await tap('map');
    await tap('menu');
    await tap('sound');
    await tap('parent');
    const [a,b] = (await page.locator('dialog label').innerText()).match(/\d+/g).map(Number);
    await page.locator('dialog input').fill(String(a*b));
    await page.locator('dialog input').press('Enter');
    await tap('theme','forest_squad_v1');
    await tap('map');
    await tap('books');
    await tap('read-book','paper-boat');
    await tap('turn-book','1');
    await page.locator('.book-figure img[src$="fox.webp"]').waitFor();
    await page.locator('.book-figure img[src$="squirrel.webp"]').waitFor();
    await page.getByText('小松鼠跳跳', {exact:true}).waitFor();
    for (const [width,height] of [[320,568],[667,375],[768,1024],[1024,768]]) {
      await page.setViewportSize({width,height});
      const panel = page.locator('.book-reader');
      assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth+1 && el.scrollHeight <= el.clientHeight+1));
      const next = await page.locator('.book-next').boundingBox();
      assert.ok(next.y+next.height <= height+1);
    }
    assert.deepEqual(errors, []);
    console.log('绘本双语30段实播、断点续读、主题换角和手机平板布局通过');
  } finally { await page.close(); }
}
