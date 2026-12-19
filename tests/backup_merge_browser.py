"""Local mobile check for merge/restore; CHROMIUM_EXEC enables Chromium."""
import json
import os
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root=Path(__file__).resolve().parent.parent
server=ThreadingHTTPServer(("127.0.0.1",0),partial(SimpleHTTPRequestHandler,directory=str(root)))
threading.Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/'
key='smart_shopping_pwa_v2'
def item(id,name,**overrides):
    return {'id':id,'created':id,'name':name,'qty':1,'price':0,'priceKnown':False,
            'cat':'other','note':'','done':False,**overrides}
prior=[item(1,'حليب'),item(2,'خبز',done=True)]
incoming=[item(1,'حليب'),item(2,'أرز'),item(3,'حليب')]
with sync_playwright() as p:
    executable=os.environ.get('CHROMIUM_EXEC')
    browser=p.chromium.launch(executable_path=executable,args=['--no-sandbox']) if executable else p.webkit.launch()
    page=browser.new_page(viewport={'width':320,'height':720},is_mobile=True,has_touch=True)
    errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.goto(url)
    page.evaluate("([k,v])=>localStorage.setItem(k,JSON.stringify(v))",[key,{'items':prior,'settings':{'listName':'قائمة محفوظة','currency':'د.أ'}}])
    page.reload()
    def settings():
        page.locator('[data-tab=settings]').click()
        expect(page.locator('#backupMode')).to_be_visible()
    def upload(items,currency='د.أ'):
        page.locator('#importFile').set_input_files({'name':'copy.json','mimeType':'application/json',
          'buffer':json.dumps({'items':items,'settings':{'listName':'نسخة الجهاز الثاني','currency':currency}},ensure_ascii=False).encode()})
    def stored():
        return page.evaluate("k=>JSON.parse(localStorage.getItem(k))",key)
    settings()
    expect(page.locator('#backupMode')).to_have_value('merge')
    page.once('dialog',lambda d:d.dismiss())
    upload(incoming)
    expect(page.locator('#backupStatus')).to_contain_text('أُلغي الدمج')
    assert stored()['items']==prior
    page.once('dialog',lambda d:d.accept())
    upload(incoming)
    expect(page.locator('#backupStatus')).to_contain_text('تم دمج 2 صنف وتجاوز 1')
    saved=stored()
    assert saved['items'][:2]==prior
    assert [i['name'] for i in saved['items'][2:]]==['أرز','حليب']
    assert len({i['id'] for i in saved['items']})==4
    assert saved['settings']['listName']=='قائمة محفوظة'
    upload(incoming)
    expect(page.locator('#backupStatus')).to_contain_text('لا أصناف جديدة')
    assert stored()==saved
    upload([item(8,'تمر',price=3,priceKnown=True)],'ر.س')
    expect(page.locator('#backupStatus')).to_contain_text('عملة مختلفة')
    assert stored()==saved
    page.reload()
    assert stored()==saved
    settings()
    page.locator('#backupMode').select_option('replace')
    page.once('dialog',lambda d:d.accept())
    upload([item(8,'تمر',price=3,priceKnown=True)],'ر.س')
    expect(page.locator('#backupStatus')).to_contain_text('تم استيراد 1')
    assert stored()['settings']['currency']=='ر.س'
    assert stored()['items'][0]['name']=='تمر'
    assert not errors,errors
    browser.close()
server.shutdown()
print('Shopping mobile: canceled and repeated merges safe; conflicts remap; currency guard; full restore retained.')
