const { chromium, devices } = require('/home/claude/.npm-global/lib/node_modules/playwright');
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://localhost:8765/');
  await page.click('#btnVsAi');
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('À vous'), null, { timeout: 15000 });
  const t = await page.locator('.rtile').nth(2).boundingBox();
  const target = await page.$$eval('.cell', cs => cs.findIndex((c, i) => !c.querySelector('.tile') && i % 15 < 14 && i > 30));
  const c = await page.locator('.cell').nth(target).boundingBox();
  await page.mouse.move(t.x + t.width / 2, t.y + t.height / 2); await page.mouse.down();
  await page.mouse.move(c.x + 5, c.y + 5, { steps: 8 }); await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2, { steps: 4 });
  await page.mouse.up();
  console.log('posées après glisser', await page.$$eval('.tile.pending', e => e.length));
  // glisser du plateau vers le chevalet
  const pb = await page.locator('.tile.pending').boundingBox();
  const rk = await page.locator('#rack').boundingBox();
  await page.mouse.move(pb.x + pb.width/2, pb.y + pb.height/2); await page.mouse.down();
  await page.mouse.move(rk.x + 20, rk.y + rk.height / 2, { steps: 10 }); await page.mouse.up();
  console.log('posées après retour', await page.$$eval('.tile.pending', e => e.length), 'ordre', await page.$$eval('.rtile', e => e.map(x => x.firstChild.textContent).join('')));
  // recharger → reprendre
  await page.reload();
  console.log('bouton reprendre', await page.textContent('#btnResume'), await page.isVisible('#btnResume'));
  await page.click('#btnResume');
  await page.waitForTimeout(800);
  console.log('lettres sur plateau après reprise', await page.$$eval('.cell .tile', e => e.length));
  // outil dictionnaire
  await page.click('#btnMenu'); await page.click('#modalButtons >> text=Vérifier un mot');
  await page.fill('#dictIn', 'éléphant'); await page.waitForTimeout(200);
  console.log(await page.textContent('#dictOut'));
  await page.fill('#dictIn', 'zzq'); await page.waitForTimeout(200);
  console.log(await page.textContent('#dictOut'));
  console.log('erreurs', errors);
  await browser.close();
})();
