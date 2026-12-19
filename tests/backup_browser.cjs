const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM || '/usr/bin/chromium', args:['--no-sandbox']});
  try {
    const page = await browser.newPage({viewport:{width:320,height:680}});
    page.setDefaultTimeout(2500);
    page.on('pageerror', err=>{ throw err; });
    await page.goto(process.env.URL);
    await page.evaluate(()=>{
      document.querySelector('button[onclick="openItemModal()"]').click();
      document.getElementById('itemName').value='اسم';
      document.getElementById('itemPrice').value='-5';
      document.querySelector('button[onclick="saveItem()"]').click();
    });
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(()=>document.activeElement.id),'itemPrice');
    await page.getByRole('button',{name:'إغلاق'}).click();
    await page.getByRole('button',{name:'+ إضافة'}).click();
    await page.locator('#itemName').fill('القائمة الحالية');
    await page.getByRole('button',{name:'حفظ الصنف'}).click();
    await page.getByRole('button',{name:'الإعدادات'}).click();
    await page.locator("#backupMode").selectOption("replace");
    const item={id:123,created:123,name:'صنف مستعاد',qty:2,price:8,cat:'dairy',note:'',done:false};
    const upload=data=>page.locator('#importFile').setInputFiles({name:'fixture.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
    const status=pattern=>page.waitForFunction(p=>new RegExp(p).test(document.getElementById('backupStatus')?.textContent||''),pattern);
    await upload({items:[{...item,id:'1);foo()'}]});await status('ليس نسخة احتياطية صالحة');
    page.once('dialog',d=>d.dismiss());
    await upload({items:[item]});await status('أُلغي الاستيراد');
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.smart_shopping_pwa_v2).items[0].name),'القائمة الحالية');
    page.once('dialog',d=>d.accept());
    await upload({items:[item]});await status('تم استيراد');
    const event=page.waitForEvent('download');
    await page.getByRole('button',{name:'تصدير JSON'}).click();
    const download=await event;
    const fd=await download.createReadStream();
    const chunks=[];for await(const data of fd)chunks.push(data);
    assert.deepEqual(JSON.parse(Buffer.concat(chunks).toString()).items,[item]);
    await page.reload();
    assert.equal(await page.locator('.item .name').textContent(),'صنف مستعاد');
    console.log('Invalid and canceled imports preserve existing list; successful restore persists and downloads intact.');
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exit(1)});
