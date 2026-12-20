const { chromium, devices } = require('/home/claude/.npm-global/lib/node_modules/playwright');
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ ...devices['iPhone 13'], browserName: undefined });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('http://localhost:8765/');
  await page.screenshot({ path: '/tmp/home.png' });
  await page.fill('#playerName', 'Nagib');
  await page.click('.level >> nth=1');
  await page.click('#btnVsAi');
  await page.waitForTimeout(500);
  // attendre notre tour
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('À vous'), null, { timeout: 15000 });
  await page.screenshot({ path: '/tmp/game1.png' });
  // poser deux lettres par tapotement sur la case centrale et à droite
  const letters = await page.$$eval('.rtile', els => els.map(e => e.firstChild.textContent));
  console.log('chevalet', letters.join(''));
  const boardHasTiles = await page.$$eval('.cell .tile', e => e.length);
  console.log('lettres déjà posées', boardHasTiles);
  await page.locator('.rtile').nth(0).click();
  const firstEmpty = await page.$$eval('.cell', cs => cs.findIndex((c, i) => !c.querySelector('.tile') && i >= 112));
  await page.locator('.cell').nth(boardHasTiles ? firstEmpty : 112).click();
  await page.locator('.rtile').nth(1).click();
  await page.locator('.cell').nth(boardHasTiles ? firstEmpty + 1 : 113).click();
  await page.waitForTimeout(300);
  console.log('statut', await page.textContent('#status'));
  await page.screenshot({ path: '/tmp/game2.png' });
  await page.click('#btnPlay');
  await page.waitForTimeout(600);
  console.log('toast', await page.textContent('#toast'));
  // rappeler puis passer
  await page.click('#btnRecall');
  await page.click('#btnPass');
  await page.click('#modalButtons .btn.primary');
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('À vous'), null, { timeout: 15000 });
  console.log('historique', await page.$$eval('.cell .tile', e => e.length), 'tuiles');
  await page.screenshot({ path: '/tmp/game3.png' });
  console.log('erreurs', errors);
  await browser.close();
})();
