// Loads the unpacked extension in Chromium and checks the panel end to end. Run: node tests/e2e/.cjs
const { chromium } = require('playwright');
const path = require('path').resolve(__dirname, '../..'); const OUT = process.env.OUT || require('os').tmpdir();
(async () => {
  const ctx = await chromium.launchPersistentContext(require('fs').mkdtempSync(OUT + '/ss-'), {
    headless: true, channel: 'chromium', viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2,
    args: [`--disable-extensions-except=${path}`, `--load-extension=${path}`],
  });
  let [sw] = ctx.serviceWorkers();
  if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  console.log('ext id', id);
  const errors = [];
  // Contract page with highlights (inject page.js functions directly, as the panel would)
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('page: ' + e.message));
  await page.goto('file://' + path + '/samples/freelance-agreement.html');
  // Panel in a narrow tab
  const panel = await ctx.newPage();
  panel.on('console', (m) => { if (m.type() === 'error' || m.type()==='warning') errors.push('panel: ' + m.text()); });
  panel.on('pageerror', (e) => errors.push('panel: ' + e.message));
  await panel.setViewportSize({ width: 400, height: 860 });
  await panel.goto(`chrome-extension://${id}/src/panel/panel.html`);
  await panel.screenshot({ path: OUT + '/01-panel-start.png' });
  // File import path via the hidden input (PDF built below) and paste path
  const text = await page.evaluate(() => document.body.innerText);
  await panel.click('#btn-paste');
  await panel.fill('#paste', text);
  await panel.click('#btn-paste-go');
  await panel.waitForSelector('#results:not([hidden])');
  await panel.waitForTimeout(800);
  console.log('score', await panel.textContent('#score'), await panel.textContent('#verdict'), 'findings', await panel.$$eval('.f', (n) => n.length));
  console.log('engine', await panel.textContent('#engine'), '|', await panel.textContent('#privacy-text'));
  await panel.screenshot({ path: OUT + '/02-panel-results.png' });
  await panel.screenshot({ path: OUT + '/02b-panel-full.png', fullPage: true });
  // highlights on page using the same module
  const quotes = await panel.evaluate(async () => {
    const r = await import('../lib/rules.js');
    const f = r.mergeFindings(r.runRules(document.getElementById('paste').value));
    return f.filter((x) => x.quote).map((x) => ({ quote: x.quote, severity: x.severity, key: x.id + x.start }));
  });
  const src = require('fs').readFileSync(path + '/src/lib/page.js', 'utf8').replace(/export /g, '');
  const n = await page.evaluate(([code, items]) => { eval(code + '; window.__h = highlight;'); return window.__h(items); }, [src, quotes]);
  console.log('highlighted', n, 'of', quotes.length);
  await page.evaluate(() => document.querySelector('mark[data-ss="high"]').scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: OUT + '/03-page-highlights.png' });
  // settings dialog
  await panel.click('#btn-settings');
  await panel.waitForTimeout(300);
  console.log('nano line:', await panel.textContent('#nano-status'));
  await panel.screenshot({ path: OUT + '/04-settings.png' });
  await panel.keyboard.press('Escape');
  // file import: PDF
  await panel.click('#btn-reset');
  await page.pdf({ path: OUT + '/contract.pdf' }).catch(() => {}); await panel.setInputFiles('#file', OUT + '/contract.pdf');
  await panel.waitForSelector('#results:not([hidden])', { timeout: 15000 });
  await panel.waitForTimeout(500);
  console.log('pdf', await panel.textContent('#doc-title'), await panel.textContent('#score'), 'findings', await panel.$$eval('.f', (n) => n.length));
  await panel.click('#btn-reset');
  await panel.setInputFiles('#file', path + '/samples/fair-nda.txt');
  await panel.waitForSelector('#results:not([hidden])');
  console.log('nda', await panel.textContent('#score'), await panel.textContent('#verdict'));
  await panel.screenshot({ path: OUT + '/05-fair-nda.png' });
  // Terms-of-service mode on a generic sample
  await panel.click('#btn-reset');
  await panel.setInputFiles('#file', path + '/samples/sample-terms-of-service.html');
  await panel.waitForSelector('#results:not([hidden])');
  console.log('tos', await panel.textContent('#score'), await panel.textContent('#verdict'),
    'type', await panel.$eval('.seg.on', (b) => b.dataset.t), 'email hidden', await panel.$eval('#btn-email', (b) => b.hidden),
    'ask boxes', await panel.$$eval('.f .ask', (n) => n.length), 'high', await panel.$$eval('.f.high', (n) => n.length));
  await panel.screenshot({ path: OUT + '/06-tos.png' });
  await panel.click('.seg[data-t=contract]');
  await panel.waitForTimeout(300);
  console.log('switched to contract', await panel.textContent('#verdict'), 'email hidden', await panel.$eval('#btn-email', (b) => b.hidden));
  // Settings: Cancel / Esc / ✕ discard, Save stores
  const mode = () => panel.$eval('input[name=mode]:checked', (i) => i.value);
  const stored = () => panel.evaluate(async () => (await chrome.storage.local.get('mode')).mode || 'auto');
  for (const how of ['cancel', 'esc', 'x']) {
    await panel.click('#btn-settings'); await panel.check('input[name=mode][value=rules]');
    if (how === 'cancel') await panel.click('#btn-cancel'); else if (how === 'esc') await panel.keyboard.press('Escape'); else await panel.click('#btn-close');
    await panel.waitForTimeout(150);
    await panel.click('#btn-settings');
    console.log('after', how, 'form', await mode(), 'stored', await stored(), 'open', await panel.$eval('#settings', (d) => d.open));
    await panel.click('#btn-cancel');
  }
  await panel.click('#btn-settings'); await panel.check('input[name=mode][value=rules]');
  await panel.screenshot({ path: OUT + '/07-settings-buttons.png' });
  await panel.click('#btn-save'); await panel.waitForTimeout(150);
  console.log('after save stored', await stored(), 'open', await panel.$eval('#settings', (d) => d.open));
  console.log('errors', JSON.stringify(errors, null, 1));
  await ctx.close();
})().catch((e) => { console.error(e); process.exit(1); });
