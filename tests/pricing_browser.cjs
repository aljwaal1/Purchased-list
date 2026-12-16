const {chromium,webkit}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
  const useKit=process.env.BROWSER==='webkit';
  const browser=await (useKit?webkit:chromium).launch({executablePath:process.env.BROWSER_PATH||undefined,args:useKit?[]:['--no-sandbox']});
  try{
    const page=await browser.newPage({viewport:{width:320,height:680},isMobile:true,hasTouch:true});
    await page.goto(process.env.URL,{waitUntil:'domcontentloaded'});
    async function add(name,price,qty='1'){
      await page.locator('#addItem').click();
      await page.locator('#itemName').fill(name);
      await page.locator('#itemQty').fill(qty);
      await page.locator('#itemPrice').fill(price);
      await page.getByRole('button',{name:'حفظ الصنف'}).click();
    }
    await add('بدون سعر','');
    await add('مجاني صراحة','٠');
    await add('قهوة','٢٫٥٠','2');
    const card=name=>page.locator('article').filter({hasText:name});
    assert.match(await card('بدون سعر').innerText(),/لم يُحدَّد السعر/);
    assert.doesNotMatch(await card('مجاني صراحة').innerText(),/لم يُحدَّد السعر/);
    assert.match(await page.locator('#pricingSummary').textContent(),/1/);
    assert.match(await page.locator('#sumTotal').textContent(),/^5 /);
    await page.locator('.tab[data-tab=stats]').click();
    assert.match(await page.locator('#avgPrice').textContent(),/^2\.5 /);
    await page.reload({waitUntil:'domcontentloaded'});
    assert.match(await card('بدون سعر').innerText(),/لم يُحدَّد السعر/);
    await card('بدون سعر').getByRole('button',{name:'تعديل الصنف'}).click();
    assert.equal(await page.locator('#itemPrice').inputValue(),'');
    await page.locator('#itemPrice').fill('1');
    await page.getByRole('button',{name:'حفظ الصنف'}).click();
    assert.match(await page.locator('#sumTotal').textContent(),/^6 /);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
    console.log('320px shopping: blank vs explicit zero, subtotal, correct average, persistence and edit');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
