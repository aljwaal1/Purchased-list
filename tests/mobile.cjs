const { chromium } = require('playwright');
const assert = require('node:assert/strict');
(async () => {
 const browser=await chromium.launch({executablePath: process.env.CHROMIUM || '/usr/bin/chromium',args:['--no-sandbox']});
 try {
 const page=await browser.newPage({viewport:{width:320,height:680}});
 await page.goto(process.env.URL);
 assert.equal(await page.locator('.safari-focus-hint,.safari-focus-btn,.fab').count(),0);
 await page.locator('#addItem').click();
 await page.locator('#itemName').fill('حليب');
 await page.locator('#itemQty').fill('٢');
 await page.locator('#itemPrice').fill('۱٫۵');
 await page.getByRole('button',{name:'حفظ الصنف'}).click();
 assert.equal(await page.locator('#sumTotal').textContent(),'3 د.أ');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
 await page.reload();
 assert.equal(await page.locator('#sumItems').textContent(),'1');
 await page.locator('[data-tab=settings]').click();
 const event=page.waitForEvent('download');
 await page.getByRole('button',{name:'تنزيل تذكير التقويم'}).click();
 const download=await event;
 assert.equal(download.suggestedFilename(),'shopping-reminder.ics');
 const content=require('node:fs').readFileSync(await download.path(),'utf8');
 assert.match(content,/RRULE:FREQ=DAILY/);
 assert.doesNotMatch(content,/حليب/);
 await page.evaluate(()=>navigator.serviceWorker.ready);
 await page.reload();
 await page.context().setOffline(true);
 await page.reload();
 assert.equal(await page.locator('#sumItems').textContent(),'1');
 console.log('320px no overlap, one add entry, mixed digits, persistence, Calendar privacy, offline reload OK');
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
