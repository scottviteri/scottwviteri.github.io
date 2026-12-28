// Fresh profiles must explicitly opt into the weight download. A complete
// saved copy restores automatically on reload.
module.exports = async function loadModel(page) {
  await page.waitForSelector('body.ready');
  if ((await page.getAttribute('#engine', 'data-state')) === 'idle') {
    await page.click('#engine');
    if (await page.isVisible('#load-model')) await page.click('#load-model');
  }
  await page.waitForSelector('#engine[data-state=ready]', {timeout: 90000});
};
