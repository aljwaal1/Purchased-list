from functools import partial
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from threading import Thread
from playwright.sync_api import sync_playwright,expect
from pathlib import Path
import os
root=Path(__file__).resolve().parent.parent
s=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=root));Thread(target=s.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{s.server_port}/'
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/tmp/chromium'),args=['--no-sandbox'])
 for w in [320,390]:
   d='shopping'
   c=b.new_context(viewport={'width':w,'height':840},is_mobile=True,has_touch=True)
   page=c.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
   url=base
   page.add_init_script("""if(!localStorage.getItem('smart_shopping_pwa_v2'))localStorage.setItem('smart_shopping_pwa_v2',JSON.stringify({items:[
     {id:1,name:'حليب',qty:2,price:3,done:true,cat:'dairy',note:''},
     {id:2,name:'أرز',qty:2,price:4,done:false,cat:'other',note:''},
     {id:3,name:'خبز',qty:1,price:0,priceKnown:false,done:false,cat:'bakery',note:''}]}))""")
   page.goto(url)
   for i in range(75):
    if page.evaluate('() => Boolean(navigator.serviceWorker.controller)'):break
    page.wait_for_timeout(100)
   else:raise Exception('No offline worker '+d)
   page.locator('.budgetPanel summary').click()
   expect(page.locator('#budgetUnknown')).to_contain_text('1 متبقية')
   expect(page.locator('#budgetPaid')).to_contain_text('6')
   expect(page.locator('#budgetPending')).to_contain_text('8')
   page.locator('#budgetInput').fill('٢٠')
   page.get_by_role('button',name='حفظ الميزانية').click()
   expect(page.locator('#budgetGap')).to_contain_text('6')
   c.set_offline(True);page.reload()
   page.locator('.budgetPanel summary').click()
   expect(page.locator('#budgetInput')).to_have_value('20')
   expect(page.locator('#budgetBadge')).to_contain_text('20')
   page.locator('[data-tab=settings]').click()
   with page.expect_download() as dl: page.get_by_role('button',name='تصدير JSON').click()
   backup=Path(dl.value.path())
   page.locator('[data-tab=home]').click();page.locator('#clearBudget').click()
   assert page.evaluate("JSON.parse(localStorage.smart_shopping_pwa_v2).items.length")==3
   page.on('dialog',lambda dialog:dialog.accept())
   page.locator('#importFile').set_input_files(str(backup))
   expect(page.locator('#budgetBadge')).to_contain_text('20')
   assert not errors,errors
   assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),(w,d)
   print('PASS',d,w,flush=True);c.close()
 b.close()
