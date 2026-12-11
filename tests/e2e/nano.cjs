// Loads the unpacked extension in Chromium and checks the panel end to end. Run: node tests/e2e/.cjs
const { chromium } = require('playwright');
const path = require('path').resolve(__dirname, '../..'); const OUT = process.env.OUT || require('os').tmpdir();
(async () => {
  const ctx = await chromium.launchPersistentContext(require('fs').mkdtempSync(OUT + '/ss-'), { headless: true, channel: 'chromium', viewport: { width: 400, height: 860 }, deviceScaleFactor: 2,
    args: [`--disable-extensions-except=${path}`, `--load-extension=${path}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  const panel = await ctx.newPage();
  const errors = []; panel.on('pageerror', (e) => errors.push(e.message));
  // Stand-in for Chrome's built-in model, so the on-device AI path can be exercised in CI.
  await panel.addInitScript(() => {
    const out = JSON.stringify({ findings: [
      { title: 'Payment depends on their approval', category: 'sole_discretion', kind: 'risk', severity: 'high', quote: "which approval may be given or withheld in Company's sole discretion", why: 'They can delay paying you forever.', ask: 'Deemed accepted after 5 business days.' },
      { title: 'Invented clause', severity: 'high', quote: 'Contractor must work weekends without pay for life.', why: 'x', ask: 'y' },
      { title: 'Royalty definition', category: 'other', kind: 'definition', severity: 'high', quote: 'Company will pay Contractor $18,000, payable in three milestones', why: 'x', ask: 'y' },
      { title: 'Vendor portal changes', category: 'unilateral_changes', kind: 'risk', severity: 'low', quote: 'by posting an updated version to its vendor portal', why: 'You may never see the change.', ask: 'Changes need both signatures.' },
    ] });
    const session = { prompt: async (p) => p.startsWith('In at most') ? 'A one-year website build contract for $18,000. You deliver the site; they can cancel any time and pay in 90 days. Biggest risk: you carry unlimited liability.' : out, clone: async () => session, destroy() {} };
    window.LanguageModel = { availability: async () => 'available', create: async () => session };
  });
  await panel.goto(`chrome-extension://${id}/src/panel/panel.html`);
  const text = require('fs').readFileSync(path + '/samples/freelance-agreement.html', 'utf8').replace(/<style[\s\S]*?<\/style>/, '').replace(/<\/(p|h1|h2|div)>/g, '\n').replace(/<[^>]+>/g, '');
  await panel.click('#btn-paste'); await panel.fill('#paste', text); await panel.click('#btn-paste-go');
  await panel.waitForFunction(() => document.getElementById('engine').textContent.includes('built-in AI'));
  console.log(await panel.textContent('#engine'));
  console.log(await panel.textContent('#summary'));
  const titles = await panel.$$eval('.f h3', (n) => n.map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
  console.log(titles.length, titles.filter((t) => /AI|Invented|portal|approval/i.test(t)));
  await panel.screenshot({ path: OUT + '/06-ondevice-ai.png' });
  console.log('errors', errors);
  await ctx.close();
})().catch((e) => { console.error(e); process.exit(1); });
