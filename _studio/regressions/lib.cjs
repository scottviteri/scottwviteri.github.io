// Shared setup for the regression checks. Each file in this folder covers one page.
// Run one with: node _studio/regressions/hotel.cjs [name of a check]
// ELSEWHERE_BASE chooses the copy to test. ENGINE can be chromium, webkit or firefox.
'use strict';
const pw = require('playwright');
const root = new URL(process.env.ELSEWHERE_BASE || 'http://127.0.0.1:8779/');
const engine = process.env.ENGINE || 'chromium';
const PHONE = {viewport: {width: 390, height: 844}, hasTouch: true, ...(engine === 'firefox' ? {} : {isMobile: true})};
const args = ['--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--disable-background-networking'];

// Each check receives open(path, options). It resolves to a page whose uncaught
// errors fail the check. `init` runs before any of the page's own scripts.
async function run(checks) {
  const wanted = process.argv.slice(2);
  const browser = await pw[engine].launch(engine === 'chromium' ? {args, executablePath: process.env.CHROMIUM_PATH || undefined} : {});
  try {
    for (const [name, check] of Object.entries(checks)) {
      if (wanted.length && !wanted.includes(name)) continue;
      const errors = [], contexts = [];
      const open = async (path, {init, arg, ...options} = {}) => {
        const context = await browser.newContext({viewport: {width: 1340, height: 820}, acceptDownloads: true, ...options});
        contexts.push(context);
        context.on('page', page => page.on('pageerror', e => errors.push(e.message)));
        if (init) await context.addInitScript(init, arg);
        const page = await context.newPage();
        page.setDefaultTimeout(15000);
        await page.goto(new URL(path, root).href);
        return page;
      };
      try {
        await check(open);
        if (errors.length) throw Error('Page errors: ' + errors.join(' | '));
        console.log('PASS', engine, name);
      } catch (e) {
        console.error('FAIL', engine, name, e.message);
        process.exitCode = 1;
      } finally {
        for (const context of contexts) await context.close();
      }
    }
  } finally { await browser.close(); }
}
module.exports = {run, root, engine, PHONE};
