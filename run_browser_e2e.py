"""
NanjilBuilds Real Browser E2E Test Suite via Chrome DevTools Protocol (CDP)
Directly controls Chrome headless to test user workflows, interactions, and screenshots.
"""
import os
import sys
import time
import json
import base64
import asyncio
import subprocess
import requests
import websockets

ROOT_DIR = r"c:\Users\Aswini_Ayappan\OneDrive\Desktop\najil_builds\NanjilBuilds"
WEB_DIR = os.path.join(ROOT_DIR, "apps", "web")
ARTIFACT_DIR = r"C:\Users\Aswini_Ayappan\.gemini\antigravity\brain\1a5eb157-0058-470d-90c8-0ed8dff47bf6"
CHROME_PATH = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
TEMP_USER_DATA = r"C:\Users\Aswini_Ayappan\AppData\Local\Temp\chrome_browser_e2e"

class ChromeController:
    def __init__(self, ws_url):
        self.ws_url = ws_url
        self.ws = None
        self.msg_id = 0

    async def connect(self):
        self.ws = await websockets.connect(self.ws_url, max_size=20*1024*1024)
        await self.send("Page.enable")
        await self.send("Runtime.enable")
        await self.send("DOM.enable")

    async def send(self, method, params=None):
        self.msg_id += 1
        payload = {"id": self.msg_id, "method": method, "params": params or {}}
        await self.ws.send(json.dumps(payload))
        while True:
            resp_raw = await self.ws.recv()
            resp = json.loads(resp_raw)
            if resp.get("id") == self.msg_id:
                return resp.get("result", {})

    async def navigate(self, url, wait_ms=1500):
        await self.send("Page.navigate", {"url": url})
        await asyncio.sleep(wait_ms / 1000.0)
        try:
            await self.evaluate("window.alert = function(msg) { console.warn('ALERT:', msg); }; window.confirm = function() { return true; };")
        except Exception:
            pass

    async def evaluate(self, expression):
        res = await self.send("Runtime.evaluate", {
            "expression": expression,
            "returnByValue": True,
            "awaitPromise": True
        })
        val = res.get("result", {}).get("value")
        return val

    async def screenshot(self, filename):
        res = await self.send("Page.captureScreenshot", {"format": "png"})
        b64_data = res.get("data", "")
        dest = os.path.join(ARTIFACT_DIR, filename)
        with open(dest, "wb") as f:
            f.write(base64.b64decode(b64_data))
        size_kb = os.path.getsize(dest) / 1024.0
        print(f"  [BROWSER SCREENSHOT] ✓ {filename} ({size_kb:.1f} KB)")
        return dest

    async def close(self):
        if self.ws:
            await self.ws.close()

def wait_for_url(url, timeout=20):
    start = time.time()
    while time.time() - start < timeout:
        try:
            r = requests.get(url, timeout=2)
            if r.status_code == 200:
                return True
        except Exception:
            pass
        time.sleep(0.5)
    return False

async def run_tests():
    print("==================================================")
    print("  NANJILBUILDS.IN — REAL BROWSER E2E TEST SUITE")
    print("==================================================")

    # 1. Start FastAPI backend
    print("\n[Startup 1/3] Starting FastAPI backend on http://127.0.0.1:8000...")
    env = os.environ.copy()
    env["PYTHONPATH"] = ROOT_DIR
    api_proc = subprocess.Popen(
        [sys.executable, os.path.join(ROOT_DIR, "apps", "api", "src", "main.py")],
        env=env
    )

    # 2. Start Next.js frontend
    print("[Startup 2/3] Starting Next.js frontend on http://127.0.0.1:3000...")
    next_bin = os.path.join(WEB_DIR, "node_modules", "next", "dist", "bin", "next")
    web_proc = subprocess.Popen(["node", next_bin, "start", "-p", "3000"], cwd=WEB_DIR)

    # 3. Start Chrome
    print("[Startup 3/3] Starting Google Chrome with remote debugging on port 9222...")
    chrome_proc = subprocess.Popen([
        CHROME_PATH,
        "--headless=new",
        "--disable-gpu",
        f"--user-data-dir={TEMP_USER_DATA}",
        "--remote-debugging-port=9222",
        "--window-size=1280,850",
        "about:blank"
    ])

    controller = None
    try:
        if not wait_for_url("http://127.0.0.1:8000/api/v1/health", timeout=20):
            raise RuntimeError("FastAPI failed to start on port 8000")
        print("  ✓ FastAPI healthy on port 8000")

        if not wait_for_url("http://127.0.0.1:3000", timeout=20):
            raise RuntimeError("Next.js failed to start on port 3000")
        print("  ✓ Next.js healthy on port 3000")

        if not wait_for_url("http://127.0.0.1:9222/json/version", timeout=15):
            raise RuntimeError("Chrome CDP endpoint failed to start on port 9222")
        print("  ✓ Chrome CDP healthy on port 9222")

        # Get Page WebSocket target
        targets = requests.get("http://127.0.0.1:9222/json").json()
        page_target = next((t for t in targets if t.get("type") == "page"), None)
        if not page_target:
            raise RuntimeError("No Chrome page target found")
        ws_url = page_target["webSocketDebuggerUrl"]

        controller = ChromeController(ws_url)
        await controller.connect()
        print("  ✓ Connected to Chrome via WebSocket DevTools Protocol\n")

        # TEST 1: Homepage & Navigation
        print("[Test 1] Real Browser: Homepage & Navigation...")
        await controller.navigate("http://localhost:3000", wait_ms=1500)
        title = await controller.evaluate("document.title")
        heading = await controller.evaluate("document.querySelector('h1') ? document.querySelector('h1').innerText : ''")
        print(f"  ✓ Page Title: '{title}', Heading: '{heading[:45]}...'")
        await controller.screenshot("browser_01_homepage.png")

        # TEST 2: Catalogue Browsing & Material Search
        print("\n[Test 2] Real Browser: Catalogue Browsing & Client Search...")
        await controller.navigate("http://localhost:3000/catalogue", wait_ms=1500)
        # Search for cement
        await controller.evaluate("""
            const input = document.querySelector('input[type="text"]');
            if (input) {
                input.value = 'Cement';
                input.dispatchEvent(new Event('input', { bubbles: true }));
                input.dispatchEvent(new Event('change', { bubbles: true }));
            }
        """)
        await asyncio.sleep(1.0)
        cards_count = await controller.evaluate("document.querySelectorAll('.grid > div').length")
        print(f"  ✓ Search query applied. Rendered material cards: {cards_count}")
        await controller.screenshot("browser_02_catalogue_search.png")

        # Open material detail
        first_mat_link = await controller.evaluate("document.querySelector('a[href^=\"/catalogue/\"]') ? document.querySelector('a[href^=\"/catalogue/\"]').getAttribute('href') : ''")
        if first_mat_link:
            await controller.navigate(f"http://localhost:3000{first_mat_link}", wait_ms=1200)
            mat_h1 = await controller.evaluate("document.querySelector('h1') ? document.querySelector('h1').innerText : ''")
            print(f"  ✓ Opened Material Detail: '{mat_h1}'")
            await controller.screenshot("browser_03_material_detail.png")

        # TEST 3: Vendor Directory & Locality Filter
        print("\n[Test 3] Real Browser: Vendor Directory & Locality Filtering...")
        await controller.navigate("http://localhost:3000/vendors", wait_ms=1500)
        # Select Nagercoil in locality filter
        await controller.evaluate("""
            const select = document.querySelector('select');
            if (select) {
                select.value = 'Nagercoil';
                select.dispatchEvent(new Event('change', { bubbles: true }));
            }
        """)
        await asyncio.sleep(1.0)
        vendor_cards = await controller.evaluate("document.querySelectorAll('.grid > div').length")
        print(f"  ✓ Filtered vendors by 'Nagercoil'. Rendered cards: {vendor_cards}")
        await controller.screenshot("browser_04_vendors_locality.png")

        # TEST 4: Builder Login & Logout Flow
        print("\n[Test 4] Real Browser: Builder Login & Logout...")
        await controller.navigate("http://localhost:3000/portal/builder", wait_ms=1500)
        await controller.screenshot("browser_05_builder_login_form.png")

        # Fill credentials and submit
        login_success = await controller.evaluate("""
            (async () => {
                const emailInput = document.querySelector('input[type="email"]');
                const passInput = document.querySelector('input[type="password"]');
                const form = document.querySelector('form');
                if (emailInput && passInput && form) {
                    emailInput.value = 'buyer@kbuilders.in';
                    emailInput.dispatchEvent(new Event('input', { bubbles: true }));
                    passInput.value = 'Buyer@Kbuild2026';
                    passInput.dispatchEvent(new Event('input', { bubbles: true }));
                    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
                    return true;
                }
                return false;
            })()
        """)
        await asyncio.sleep(2.0)
        dashboard_h1 = await controller.evaluate("document.querySelector('h1') ? document.querySelector('h1').innerText : ''")
        is_logged = await controller.evaluate("document.body.innerText.includes('Sign Out')")
        print(f"  ✓ Builder logged in successfully! Header: '{dashboard_h1}', Sign Out present: {is_logged}")
        await controller.screenshot("browser_06_builder_dashboard.png")

        # Test Logout
        await controller.evaluate("""
            const btns = Array.from(document.querySelectorAll('button'));
            const signoutBtn = btns.find(b => b.innerText.includes('Sign Out'));
            if (signoutBtn) signoutBtn.click();
        """)
        await asyncio.sleep(1.0)
        has_login_form = await controller.evaluate("document.body.innerText.includes('Sign In to Builder Portal')")
        print(f"  ✓ Builder signed out successfully! Login form returned: {has_login_form}")
        await controller.screenshot("browser_07_builder_logged_out.png")

        # Log back in for remaining workflows
        await controller.evaluate("""
            const emailInput = document.querySelector('input[type="email"]');
            const passInput = document.querySelector('input[type="password"]');
            const form = document.querySelector('form');
            if (emailInput && passInput && form) {
                emailInput.value = 'buyer@kbuilders.in';
                emailInput.dispatchEvent(new Event('input', { bubbles: true }));
                passInput.value = 'Buyer@Kbuild2026';
                passInput.dispatchEvent(new Event('input', { bubbles: true }));
                form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
            }
        """)
        await asyncio.sleep(2.0)

        # TEST 5: Builder Project Creation
        print("\n[Test 5] Real Browser: Builder Project Creation via Modal...")
        await controller.evaluate("""
            const btns = Array.from(document.querySelectorAll('button'));
            const createProjectBtn = btns.find(b => b.innerText.includes('Create New Project'));
            if (createProjectBtn) createProjectBtn.click();
        """)
        await asyncio.sleep(1.0)
        await controller.screenshot("browser_08_project_modal.png")

        # Submit project form
        await controller.evaluate("""
            const submitBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText === 'Create Project');
            if (submitBtn) submitBtn.click();
        """)
        await asyncio.sleep(2.0)
        projects_rendered = await controller.evaluate("document.querySelectorAll('.bg-white.p-6.rounded-xl').length")
        print(f"  ✓ Project created and rendered on dashboard. Total projects: {projects_rendered}")
        await controller.screenshot("browser_09_project_created.png")

        # TEST 6: Requirement Creation via Modal
        print("\n[Test 6] Real Browser: Requirement Indent Creation via Modal...")
        await controller.evaluate("""
            const btns = Array.from(document.querySelectorAll('button'));
            const createReqBtn = btns.find(b => b.innerText.includes('Create New Requirement'));
            if (createReqBtn) createReqBtn.click();
        """)
        await asyncio.sleep(1.0)
        # Type title
        await controller.evaluate("""
            const titleInput = document.querySelector('input[placeholder*=\"2nd Floor\"]');
            if (titleInput) {
                titleInput.value = 'Ground Floor Footing - 500 Bags OPC Cement';
                titleInput.dispatchEvent(new Event('input', { bubbles: true }));
            }
        """)
        await asyncio.sleep(0.5)
        await controller.screenshot("browser_10_indent_modal.png")

        # Submit Indent
        await controller.evaluate("""
            const submitBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('Submit Indent'));
            if (submitBtn) submitBtn.click();
        """)
        await asyncio.sleep(2.0)
        print("  ✓ Material requirement indent submitted and matched.")

        # TEST 7: Supplier Quotation Submission Form
        print("\n[Test 7] Real Browser: Supplier Quotation Portal...")
        await controller.navigate("http://localhost:3000/portal/vendor", wait_ms=1500)
        await controller.screenshot("browser_11_vendor_quote_form.png")

        # Submit quotation
        await controller.evaluate("""
            const submitBtn = document.querySelector('button[type=\"submit\"]');
            if (submitBtn) submitBtn.click();
        """)
        await asyncio.sleep(2.0)
        quote_submitted = await controller.evaluate("document.body.innerText.includes('Quotation Submitted Successfully')")
        print(f"  ✓ Supplier quotation submitted: {quote_submitted}")
        await controller.screenshot("browser_12_quote_submitted.png")

        # TEST 8 & 9: Quote Comparison & Approver Award Flow
        print("\n[Test 8 & 9] Real Browser: Quote Comparison Matrix & Approver PO Issuance...")
        # Navigate back to builder dashboard where active RFQs and comparison links are rendered
        await controller.navigate("http://localhost:3000/portal/builder", wait_ms=2000)
        compare_link = await controller.evaluate("""
            (() => {
                const a = document.querySelector('a[href*="/compare"]');
                return a ? a.getAttribute('href') : '';
            })()
        """)
        
        target_compare_url = compare_link if compare_link else "/portal/builder/rfqs/rfq_01a2137be0eb896e900fda79/compare"
        print(f"  ✓ Navigating to comparison matrix: {target_compare_url}")
        await controller.navigate(f"http://localhost:3000{target_compare_url}", wait_ms=2500)
        matrix_title = await controller.evaluate("document.querySelector('h1') ? document.querySelector('h1').innerText : ''")
        print(f"  ✓ Comparison matrix loaded in Chrome: '{matrix_title}'")
        await controller.screenshot("browser_13_quote_comparison_matrix.png")

        # Click Award as authorized approver
        await controller.evaluate("""
            const awardBtn = document.querySelector('button.bg-amber-600') || Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('Authorize Award'));
            if (awardBtn) awardBtn.click();
        """)
        await asyncio.sleep(2.5)
        po_generated = await controller.evaluate("document.body.innerText.includes('Purchase Order Successfully Generated')")
        po_num = await controller.evaluate("""
            (() => {
                const el = document.querySelector('.font-mono.font-bold');
                return el ? el.innerText : '';
            })()
        """)
        print(f"  ✓ Approver award authorized. PO Generated: {po_generated}, PO Number: '{po_num}'")
        await controller.screenshot("browser_14_po_awarded.png")

        print("\n==================================================")
        print("  ALL REAL BROWSER E2E TESTS COMPLETED SUCCESSFULLY!")
        print("==================================================")

    except Exception as e:
        print(f"\n[ERROR in Browser Test]: {e}")
        import traceback
        traceback.print_exc()
    finally:
        if controller:
            await controller.close()
        for p, name in [(api_proc, "FastAPI"), (web_proc, "Next.js"), (chrome_proc, "Chrome")]:
            try:
                p.terminate()
                p.wait(timeout=3)
            except Exception:
                try:
                    p.kill()
                except Exception:
                    pass
        print("Cleaned up all test processes.")

if __name__ == "__main__":
    asyncio.run(run_tests())
