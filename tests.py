"""Run user workflows at desktop and mobile widths with a clean browser profile."""
from datetime import date
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import csv
import io
import os
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright, expect

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

root = Path(__file__).resolve().parent
with ThreadingHTTPServer(("127.0.0.1", 0), partial(Quiet, directory=root)) as server:
    Thread(target=server.serve_forever, daemon=True).start()
    origin = f"http://127.0.0.1:{server.server_port}"
    with sync_playwright() as play:
        browser = play.chromium.launch(executable_path=os.getenv("CHROMIUM_EXECUTABLE"), headless=True)
        for width in (390, 1280):
            page = browser.new_page(viewport={"width": width, "height": 860})
            errors, requests = [], []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("request", lambda r: requests.append(r.url))
            page.goto(origin)
            expect(page.get_by_role("heading", name="MoneyMap")).to_be_visible()
            assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
            today = date.today().isoformat()
            page.locator("#type").select_option("income")
            page.locator("#category").select_option("Salary")
            page.locator("#date").fill(today)
            page.locator("#amount").fill("5000")
            page.locator("#save").click()
            page.locator("#category").select_option("Food")
            page.locator("#date").fill(today)
            page.locator("#amount").fill("850.15")
            page.locator("#note").fill("Groceries")
            page.locator("#save").click()
            expect(page.locator("#balance")).to_have_text("₹4,149.85")
            page.locator("#budget-category").select_option("Food")
            page.locator("#limit").fill("700")
            page.get_by_role("button", name="Save monthly limit").click()
            expect(page.locator("#budgets")).to_contain_text("over limit")
            page.locator("#filter").select_option("expense")
            page.get_by_role("button",name="Edit",exact=True).click()
            page.locator("#amount").fill("650.10")
            page.locator("#save").click()
            expect(page.locator("#budget-title")).to_be_visible()
            expect(page.locator("#budgets")).not_to_contain_text("over limit")
            expect(page.locator("#balance")).to_have_text("₹4,349.90")
            page.reload()
            expect(page.locator("#expenses")).to_have_text("₹650.10")
            page.locator("#month").fill("2021-01")
            expect(page.locator("#income")).to_have_text("₹0.00")
            page.locator("#month").fill(today[:7])
            page.locator("#search").fill("grocer")
            expect(page.locator("#rows tr")).to_have_count(1)
            expect(page.locator("#rows")).to_contain_text("Groceries")
            expect(page.locator("#balance")).to_have_text("₹4,349.90")
            if os.getenv("MONEYMAP_FIXTURE_CAPTURE") and width == 1280:
                page.screenshot(path=os.environ["MONEYMAP_FIXTURE_CAPTURE"],full_page=True,type="jpeg",quality=86)
            page.get_by_role("button", name="Edit", exact=True).click()
            page.locator("#note").fill('=Groceries, "sample"')
            page.locator("#save").click()
            with page.expect_download() as csv_info:
                page.locator("#csv-export").click()
            extracted=list(csv.reader(io.StringIO(csv_info.value.path().read_bytes().decode("utf-8-sig"))))
            assert extracted[0] == ["Date","Type","Category","Note","Amount (INR)"]
            assert len(extracted) == 2 and extracted[1][3] == "'=Groceries, \"sample\"" and extracted[1][4] == "650.10"
            page.locator("#search").fill("absent selection")
            expect(page.locator("#empty")).to_be_visible()
            page.locator("#csv-export").click()
            expect(page.locator("#message")).to_have_text("No matching transactions to export.")
            page.locator("#search").fill("")
            with page.expect_download() as info:
                page.locator("#export").click()
            raw = info.value.path().read_bytes()
            assert len(json.loads(raw)["transactions"]) == 2
            page.locator("#import").set_input_files({"name":"backup.json","mimeType":"application/json","buffer":raw})
            expect(page.locator("#message")).to_have_text("Imported 0 new transactions.")
            page.locator("#import").set_input_files({"name":"bad.json","mimeType":"application/json","buffer":b'{"version":2}'})
            expect(page.locator("#message")).to_contain_text("Backup not restored.")
            page.evaluate("localStorage.clear()")
            page.reload()
            page.locator("#import").set_input_files({"name":"backup.json","mimeType":"application/json","buffer":raw})
            expect(page.locator("#message")).to_have_text("Imported 2 new transactions.")
            expect(page.locator("#balance")).to_have_text("₹4,349.90")
            page.locator("#filter").select_option("expense")
            page.once("dialog", lambda d:d.dismiss())
            page.get_by_role("button",name="Delete",exact=True).click()
            expect(page.locator("#expenses")).to_have_text("₹650.10")
            page.once("dialog", lambda d:d.accept())
            page.get_by_role("button",name="Delete",exact=True).click()
            expect(page.locator("#expenses")).to_have_text("₹0.00")
            test_records={
                "version":1,"budgets":{},"transactions":[
                {"id":"past1","date":"2024-12-05","type":"income","category":"Salary","cents":200000,"note":"Example"},
                {"id":"past2","date":"2024-12-06","type":"expense","category":"Food","cents":20000,"note":"Example"},
                {"id":"now1","date":"2025-01-02","type":"income","category":"Salary","cents":220000,"note":"Example"},
                {"id":"now2","date":"2025-01-03","type":"expense","category":"Food","cents":40000,"note":"Groceries"},
                {"id":"now3","date":"2025-01-03","type":"expense","category":"Bills","cents":10000,"note":"Utilities"}]}
            page.evaluate("(data)=>localStorage.setItem('moneymap.v1',JSON.stringify(data))",test_records)
            page.reload()
            page.locator("#month").fill("2025-01")
            expect(page.locator("#comparison-label")).to_have_text("Change from 2024-12 to 2025-01.")
            expect(page.locator("#comparison dd")).to_have_text(["+₹200.00","+₹300.00","−₹100.00"])
            expect(page.locator("#category-share span")).to_have_text(["Food: ₹400.00 (80%)","Bills: ₹100.00 (20%)"])
            page.locator("#date-from").fill("2025-01-03")
            page.locator("#date-through").fill("2025-01-03")
            expect(page.locator("#rows tr")).to_have_count(2)
            with page.expect_download() as range_csv:
                page.get_by_role("button",name="Download matching CSV").click()
            extracted=list(csv.reader(io.StringIO(range_csv.value.path().read_bytes().decode("utf-8-sig"))))
            assert len(extracted)==3 and all(row[0]=="2025-01-03" for row in extracted[1:])
            page.locator("#date-through").fill("2025-01-02")
            expect(page.locator("#date-feedback")).to_contain_text("Choose a valid date range")
            expect(page.locator("#csv-export")).to_be_disabled()
            page.get_by_role("button",name="Clear dates").click()
            expect(page.locator("#rows tr")).to_have_count(3)
            grocery=page.get_by_role("row").filter(has_text="Groceries")
            grocery.get_by_role("button",name="Copy",exact=True).click()
            expect(page.locator("#entry")).to_have_text("Copy transaction")
            expect(page.locator("#amount")).to_have_value("400.00")
            expect(page.locator("#rows tr")).to_have_count(3)
            page.get_by_role("button",name="Cancel edit").click()
            expect(page.locator("#rows tr")).to_have_count(3)
            grocery.get_by_role("button",name="Copy",exact=True).click()
            page.locator("#note").fill("Copied example")
            page.get_by_role("button",name="Save as new").click()
            expect(page.locator("#rows tr")).to_have_count(4)
            expect(grocery).to_have_count(1)
            page.once("dialog",lambda d:d.accept())
            page.get_by_role("row").filter(has_text="Copied example").get_by_role("button",name="Delete",exact=True).click()
            expect(page.locator("#rows tr")).to_have_count(3)
            if os.getenv("MONEYMAP_FILTER_CAPTURE") and width==390:
                page.locator("#date-from").fill("2025-01-03")
                page.locator("#date-through").fill("2025-01-03")
                page.locator("section[aria-labelledby=history]").screenshot(path=os.environ["MONEYMAP_FILTER_CAPTURE"],type="jpeg",quality=92)
                page.get_by_role("button",name="Clear dates").click()
            page.locator("#search").fill("utilities")
            expect(page.locator("#rows tr")).to_have_count(1)
            expect(page.locator("#category-share meter")).to_have_count(2)
            if os.getenv("MONEYMAP_INSIGHTS_CAPTURE") and width == 390:
                page.locator("#insights").locator("..").screenshot(path=os.environ["MONEYMAP_INSIGHTS_CAPTURE"],type="jpeg",quality=92)
            page.locator("#month").fill("2024-12")
            expect(page.locator("#comparison-label")).to_have_text("No recorded transactions in 2024-11.")
            page.locator("#month").fill("2025-02")
            expect(page.locator("#category-empty")).to_be_visible()
            expect(page.locator("#category-share meter")).to_have_count(0)
            assert not errors, errors
            assert all(r.startswith(origin) for r in requests), requests
            print(f"MoneyMap at {width} px: passed totals, limits, edit/delete, persistence, backup validation and network isolation.")
            page.close()
        browser.close()
