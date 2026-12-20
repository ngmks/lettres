const { chromium, devices } = require('/home/claude/.npm-global/lib/node_modules/playwright');
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'], proxy: { server: 'http://127.0.0.1:38321', bypass: 'localhost,127.0.0.1' } });
  const mk = async name => {
    const ctx = await browser.newContext({ ...devices['iPhone 13'] });
    const p = await ctx.newPage();
    p.on('pageerror', e => console.log(name, 'pageerror', e.message));
    p.on('console', m => { if (m.type() === 'error') console.log(name, 'console', m.text()); });
    await p.goto('http://localhost:8765/');
    await p.fill('#playerName', name);
    return p;
  };
  const host = await mk('Hote'), guest = await mk('Invite');
  await host.click('#btnHost');
  await host.waitForSelector('.code-big', { timeout: 20000 });
  const code = (await host.textContent('.code-big')).trim();
  console.log('code', code);
  await guest.fill('#joinCode', code);
  await guest.click('#btnJoin');
  await guest.waitForSelector('#game.active', { timeout: 30000 });
  await guest.waitForFunction(() => document.querySelectorAll('.rtile').length === 7, null, { timeout: 15000 });
  await host.waitForTimeout(1000);
  console.log('host names', await host.$$eval('.score .name', e => e.map(x => x.textContent)));
  console.log('guest names', await guest.$$eval('.score .name', e => e.map(x => x.textContent)));
  // celui dont c'est le tour passe, l'autre aussi, vérifier la synchro
  for (let k = 0; k < 2; k++) {
    for (const [p, n] of [[host, 'H'], [guest, 'G']]) {
      const st = await p.textContent('#status');
      if (st.includes('À vous')) {
        await p.click('#btnPass'); await p.click('#modalButtons .btn.primary');
        console.log(n, 'passe');
        await p.waitForTimeout(1200);
      }
    }
  }
  console.log('host status', await host.textContent('#status'), '| guest status', await guest.textContent('#status'));
  await guest.screenshot({ path: '/tmp/guest.png' });
  await browser.close();
})();
