const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.setViewportSize({ width: 1440, height: 900 });
  
  const errors = [];
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', err => errors.push(err.message));
  
  await page.goto('http://127.0.0.1:8121/dashboard/index.html', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  
  // Check 1: Implied value column is fully visible (not clipped by horizontal scroll)
  const boardWrap = await page.locator('.board-wrap');
  const boardWrapBox = await boardWrap.boundingBox();
  const viewportWidth = 1440;
  const contentWidth = boardWrapBox?.width || 0;
  const noHorizontalScroll = contentWidth <= viewportWidth - 64; // account for gutters
  
  // Check 2: Table has no horizontal scrollbar
  const scrollWidth = await page.evaluate(() => {
    const wrap = document.querySelector('.board-wrap');
    return wrap ? wrap.scrollWidth : 0;
  });
  const clientWidth = await page.evaluate(() => {
    const wrap = document.querySelector('.board-wrap');
    return wrap ? wrap.clientWidth : 0;
  });
  const noScrollbar = scrollWidth <= clientWidth + 1; // small tolerance
  
  // Check 3: Implied value column cell is visible
  const impliedHeader = await page.locator('.board th[data-sort="implied_value_usd:desc"]');
  const impliedHeaderBox = await impliedHeader.boundingBox();
  const impliedVisible = impliedHeaderBox && impliedHeaderBox.x + impliedHeaderBox.width <= viewportWidth;
  
  // Click first row to open drawer
  await page.locator('#board-body tr').first().click();
  await page.waitForTimeout(500);
  
  // Check 4: Drawer has no overlapping text
  // Check title and badges don't overlap
  const title = await page.locator('.drawer-title');
  const badges = await page.locator('.drawer-badges');
  const titleBox = await title.boundingBox();
  const badgesBox = await badges.boundingBox();
  let noTitleBadgeOverlap = true;
  if (titleBox && badgesBox) {
    noTitleBadgeOverlap = titleBox.y + titleBox.height <= badgesBox.y + 5; // allow small tolerance
  }
  
  // Check section spacing
  const sections = await page.locator('.drawer-section').all();
  let noSectionOverlap = true;
  for (let i = 1; i < sections.length; i++) {
    const prev = await sections[i-1].boundingBox();
    const curr = await sections[i].boundingBox();
    if (prev && curr) {
      if (curr.y < prev.y + prev.height - 5) {
        noSectionOverlap = false;
        break;
      }
    }
  }
  
  // Check plan summary line is on its own line above steps
  const stepsHeader = await page.locator('.steps-header, .drawer-steps h3');
  const stepsList = await page.locator('.steps-list');
  const stepsHeaderBox = await stepsHeader.first().boundingBox();
  const stepsListBox = await stepsList.boundingBox();
  let summaryAboveSteps = true;
  if (stepsHeaderBox && stepsListBox) {
    summaryAboveSteps = stepsHeaderBox.y + stepsHeaderBox.height <= stepsListBox.y + 5;
  }
  
  await browser.close();
  
  console.log('Check 1 - No horizontal scroll (content fits):', noHorizontalScroll);
  console.log('Check 2 - Table scrollWidth <= clientWidth:', noScrollbar);
  console.log('Check 3 - Implied value column visible:', impliedVisible);
  console.log('Check 4 - No title/badge overlap:', noTitleBadgeOverlap);
  console.log('Check 5 - No section overlap:', noSectionOverlap);
  console.log('Check 6 - Plan summary above steps:', summaryAboveSteps);
  console.log('Console errors:', errors.length ? errors : 'none');
  
  const allPass = noHorizontalScroll && noScrollbar && impliedVisible && noTitleBadgeOverlap && noSectionOverlap && summaryAboveSteps && errors.length === 0;
  console.log('ALL CHECKS PASS:', allPass);
})();