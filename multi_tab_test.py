"""Real Chromium regression tests in an isolated throwaway browser profile."""
import os
from datetime import date
from functools import partial
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright,expect
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*_): pass
today=date.today().isoformat()
with ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=Path(__file__).parent)) as http:
    Thread(target=http.serve_forever,daemon=True).start()
    url=f'http://127.0.0.1:{http.server_port}/'
    with sync_playwright() as p:
        b=p.chromium.launch(executable_path=os.getenv('CHROMIUM_EXECUTABLE'),args=['--no-sandbox'])
        for w in (390,1280):
            ctx=b.new_context(viewport={'width':w,'height':850},accept_downloads=True)
            a,z=[ctx.new_page() for _ in range(2)]
            for tab in (a,z):tab.goto(url)
            def draft(tab,n):
                tab.locator('#category').select_option('Food')
                tab.locator('#date').fill(today)
                tab.locator('#amount').fill('9.50')
                tab.locator('#note').fill(n)
            def notes(tab):
                return tab.evaluate("JSON.parse(localStorage.getItem('moneymap.v1')).transactions.map(r=>r.note)")
            draft(a,'tab A');draft(z,'tab B')
            a.evaluate("navigator.locks.request('moneymap.v1.write',()=>new Promise(resolve=>window.releaseDrafts=resolve));undefined")
            a.wait_for_function("typeof window.releaseDrafts==='function'")
            a.locator('#save').click()
            z.locator('#save').click()
            a.evaluate('window.releaseDrafts()')
            for tab in (a,z):
                expect(tab.locator('#message')).to_have_text('Transaction added.')
                expect(tab.locator('#rows')).to_contain_text('tab A')
                expect(tab.locator('#rows')).to_contain_text('tab B')
            assert sorted(notes(a))==['tab A','tab B']
            row=lambda tab:tab.locator('#rows tr').filter(has_text='tab A')
            row(a).get_by_role('button',name='Edit').click()
            row(z).get_by_role('button',name='Edit').click()
            a.locator('#note').fill('tab A winner')
            z.locator('#note').fill('tab A stale draft')
            a.locator('#save').click()
            expect(a.locator('#message')).to_have_text('Transaction updated.')
            z.locator('#save').click()
            expect(z.locator('#message')).to_contain_text('This transaction changed in another tab')
            expect(z.locator('#note')).to_have_value('tab A stale draft')
            assert sorted(notes(z))==['tab A winner','tab B']
            a.locator('#budget-category').select_option('Food')
            z.locator('#budget-category').select_option('Food')
            z.locator('#limit').fill('10')
            a.locator('#limit').fill('20')
            a.locator('#budget button').click()
            expect(a.locator('#message')).to_have_text('Monthly limit saved.')
            z.locator('#budget button').click()
            expect(z.locator('#message')).to_contain_text('same budget limit changed')
            expect(z.locator('#limit')).to_have_value('10')
            assert a.evaluate("Object.values(JSON.parse(localStorage.getItem('moneymap.v1')).budgets)[0].Food")==2000
            a.reload()
            assert sorted(notes(a))==['tab A winner','tab B']
            print(f'PASS {w}px: concurrent additions preserved; stale edit and budget blocked without clearing the form.')
            ctx.close()
        c=b.new_context()
        x=c.new_page()
        x.add_init_script("Object.defineProperty(Navigator.prototype,'locks',{get(){return undefined}});")
        x.goto(url)
        draft(x,'unsupported')
        x.locator('#save').click()
        expect(x.locator('#message')).to_contain_text('cannot safely save across tabs')
        expect(x.locator('#note')).to_have_value('unsupported')
        assert x.evaluate("localStorage.getItem('moneymap.v1')===null")
        print('PASS no-lock fallback preserved draft and left storage untouched.')
        c.close()
        b.close()
