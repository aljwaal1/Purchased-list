"""Local-only phone viewport tests for storage failures and stale tabs."""
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from threading import Thread
from os import environ
from playwright.sync_api import sync_playwright, expect

root=Path(__file__).resolve().parents[1]
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=root.parent))
Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}/{root.name}/'
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=environ.get('CHROMIUM','/tmp/chromium'),args=['--no-sandbox'])
    for width in (320,390):
        context=browser.new_context(viewport={'width':width,'height':830},is_mobile=True,has_touch=True)
        context.add_init_script("""
          (() => {
            const original=Storage.prototype.setItem;
            Storage.prototype.setItem=function(key,value){
              if(window.denyShoppingWrite&&key==='smart_shopping_pwa_v2')throw new DOMException('Out of quota','QuotaExceededError');
              return original.call(this,key,value);
            };
          })();
        """)
        page=context.new_page()
        page.set_default_timeout(3000)
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(base)
        page.wait_for_function('Boolean(navigator.serviceWorker.controller)')
        context.set_offline(True)
        page.reload()
        page.locator('#addItem').click()
        page.locator('#itemName').fill('حليب')
        page.evaluate('window.denyShoppingWrite=true')
        page.get_by_role('button',name='حفظ الصنف').click()
        expect(page.locator('#toast')).to_contain_text('تعذّر حفظ')
        expect(page.locator('#itemName')).to_be_visible()
        expect(page.locator('#itemName')).to_have_value('حليب')
        assert page.evaluate("localStorage.getItem('smart_shopping_pwa_v2')") is None
        page.evaluate('window.denyShoppingWrite=false')
        page.get_by_role('button',name='حفظ الصنف').click()
        expect(page.locator('#itemsList').get_by_text('حليب')).to_be_visible()
        check=page.locator('#itemsList').get_by_role('button',name='تم الشراء')
        page.evaluate('window.denyShoppingWrite=true')
        check.click()
        expect(check).to_have_attribute('aria-pressed','false')
        expect(page.locator('#toast')).to_contain_text('تعذّر حفظ')
        page.on('dialog',lambda dialog:dialog.accept())
        page.get_by_role('button',name='حذف الصنف').click()
        expect(page.locator('#itemsList').get_by_text('حليب')).to_be_visible()
        expect(page.locator('#deleteUndo')).to_be_hidden()
        page.evaluate('window.denyShoppingWrite=false')
        page.get_by_role('button',name='حذف الصنف').click()
        expect(page.locator('#deleteUndo')).to_be_visible()
        page.evaluate('window.denyShoppingWrite=true')
        page.locator('#undoDelete').click()
        expect(page.locator('#deleteUndo')).to_be_visible()
        expect(page.locator('#itemsList .item')).to_have_count(0)
        page.evaluate('window.denyShoppingWrite=false')
        page.locator('#undoDelete').click()
        expect(page.locator('#itemsList').get_by_text('حليب')).to_be_visible()

        other=context.new_page()
        other.goto(base)
        other.locator('.budgetPanel summary').click()
        other.locator('#budgetInput').fill('40')
        other.get_by_role('button',name='حفظ الميزانية').click()
        expect(other.locator('#budgetBadge')).to_contain_text('40')
        check.click()
        expect(page.locator('#toast')).to_contain_text('نافذة أخرى')
        expect(check).to_have_attribute('aria-pressed','false')
        assert page.evaluate('JSON.parse(localStorage.smart_shopping_pwa_v2).budget.amount')==40
        page.reload()
        check.click()
        expect(check).to_have_attribute('aria-pressed','true')
        assert page.evaluate('JSON.parse(localStorage.smart_shopping_pwa_v2).budget.amount')==40
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
        assert errors==[],errors
        print(f'PASS {width}px: failures preserve draft and list; undo retry works; stale tab keeps newer budget offline')
        context.close()
    browser.close()
server.shutdown()
