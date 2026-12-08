"""Browser smoke: CHROMIUM_PATH=/path/to/chromium python3 tests/browser_quality.py."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import os
import re
from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
server = ThreadingHTTPServer(('127.0.0.1', 0), partial(SimpleHTTPRequestHandler, directory=root))
Thread(target=server.serve_forever, daemon=True).start()
origin = f'http://127.0.0.1:{server.server_port}'
failures = []
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'))
    context = browser.new_context(viewport={'width': 320, 'height': 700}, accept_downloads=True)
    page = context.new_page()
    external = []
    def guard(route):
        if route.request.url.startswith(origin + '/'):
            route.continue_()
        else:
            external.append(route.request.url)
            route.abort()
    context.route('**/*', guard)
    page.goto(origin + '/index.html')
    expect(page.locator('html')).to_have_attribute('dir', 'rtl')
    page.evaluate("localStorage.clear(); location.reload();")
    page.wait_for_load_state('load')
    try:
        page.get_by_role('button', name='+ إضافة').click()
        page.locator('#itemName').fill('صنف تجريبي')
        page.locator('#itemPrice').fill('-5')
        page.get_by_role('button', name='حفظ الصنف').click()
        expect(page.locator('#itemModal')).to_be_visible(timeout=1000)
        expect(page.locator('#itemPrice')).to_have_attribute('aria-invalid', 'true')
        expect(page.locator('#itemPrice')).to_be_focused()
        page.locator('#itemQty').fill('٢')
        page.locator('#itemPrice').fill('١٢٫٥٠')
        page.get_by_role('button', name='حفظ الصنف').click()
        expect(page.locator('#itemModal')).not_to_be_visible()
        expect(page.locator('#sumTotal')).to_contain_text('25')
        data = page.evaluate("JSON.parse(localStorage.getItem('smart_shopping_pwa_v2'))")
        assert [(r['qty'], r['price']) for r in data['items']] == [(2, 12.5)]
    except AssertionError as exc:
        failures.append(f'input flow: {exc}')
    try:
        page.get_by_role('button', name='الإعدادات').click()
        page.locator('#reminderTime').fill('17:30')
        button = page.get_by_role('button', name='تنزيل تذكير التقويم')
        expect(button).to_be_visible(timeout=1000)
        page.evaluate('navigator.serviceWorker.ready')
        context.set_offline(True)
        page.reload()
        page.get_by_role('button', name='الإعدادات').click()
        with page.expect_download() as download:
            page.get_by_role('button', name='تنزيل تذكير التقويم').click()
        file = download.value.path().read_bytes()
        assert file.startswith(b'BEGIN:VCALENDAR\r\n')
        assert b'RRULE:FREQ=DAILY\r\n' in file
        assert b'BEGIN:VALARM\r\n' in file
        assert re.search(rb'DTSTART:\d{8}T173000\r\n', file), file
        assert 'صنف تجريبي'.encode() not in file
        expect(page.locator('#calendarStatus')).to_contain_text('أضف الموعد')
        assert page.evaluate('document.documentElement.scrollWidth === innerWidth')
        assert not external, external
    except AssertionError as exc:
        failures.append(f'calendar flow: {exc}')
    browser.close()
server.shutdown()
assert not failures, '\n'.join(failures)
print('320px RTL: invalid amount prevents mutation; Arabic input totals 25; offline local calendar export works with no external requests.')
