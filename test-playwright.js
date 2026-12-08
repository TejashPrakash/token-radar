const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const errors = [];
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', err => errors.push(err.message));
  
  await page.goto('http://127.0.0.1:8121/dashboard/index.html', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  
  // Count tbody rows
  const rows = await page.locator('#board-body tr').count();
  
  // Click first row to open drawer
  if (rows > 0) {
    await page.locator('#board-body tr').first().click();
    await page.waitForTimeout(500);
  }
  
  // Check both segmented button counts
  const pretokenCount = await page.locator('#count-pretoken').textContent();
  const launchedCount = await page.locator('#count-launched').textContent();
  
  await browser.close();
  
  console.log('tbody rows:', rows);
  console.log('pre-token count:', pretokenCount);
  console.log('launched count:', launchedCount);
  console.log('console errors:', errors.length ? errors : 'none');
})();