import asyncio
import json
import base64
import os
import httpx
import websockets

ARTIFACTS_DIR = r"C:\Users\Aswini_Ayappan\.gemini\antigravity\brain\1a5eb157-0058-470d-90c8-0ed8dff47bf6"
BASE_URL = "http://127.0.0.1:9222"

async def send_cmd(ws, method, params=None, msg_id=1):
    msg = {"id": msg_id, "method": method, "params": params or {}}
    await ws.send(json.dumps(msg))
    while True:
        res = json.loads(await ws.recv())
        if res.get("id") == msg_id:
            return res

async def take_screenshot(ws, filename, msg_id_start=100):
    res = await send_cmd(ws, "Page.captureScreenshot", {"format": "png"}, msg_id=msg_id_start)
    data = res["result"]["data"]
    path = os.path.join(ARTIFACTS_DIR, filename)
    with open(path, "wb") as f:
        f.write(base64.b64decode(data))
    print(f"Captured screenshot: {filename}")
    return path

async def run_auth_verification():
    async with httpx.AsyncClient() as client:
        # Create new target tab
        new_tab = (await client.put(f"{BASE_URL}/json/new?http://localhost:3000/auth")).json()
        ws_url = new_tab["webSocketDebuggerUrl"]
        tab_id = new_tab["id"]
        print(f"Connected to tab: {tab_id}")

    async with websockets.connect(ws_url) as ws:
        await send_cmd(ws, "Page.enable", msg_id=1)
        await send_cmd(ws, "DOM.enable", msg_id=2)
        await send_cmd(ws, "Runtime.enable", msg_id=3)
        await asyncio.sleep(2)

        # 1. Screenshot Builder Login (Initial view)
        await take_screenshot(ws, "auth_01_builder_login.png", 101)

        # 2. Switch to Create Account mode in Builder role
        eval_script = """
        (() => {
            const btns = Array.from(document.querySelectorAll('button'));
            const createBtn = btns.find(b => b.textContent.includes('Create Account'));
            if (createBtn) createBtn.click();
            return !!createBtn;
        })()
        """
        await send_cmd(ws, "Runtime.evaluate", {"expression": eval_script}, msg_id=4)
        await asyncio.sleep(1)

        # Submit empty form to trigger validation errors
        submit_script = """
        (() => {
            const btns = Array.from(document.querySelectorAll('button'));
            const sub = btns.find(b => b.type === 'submit');
            if (sub) sub.click();
            return !!sub;
        })()
        """
        await send_cmd(ws, "Runtime.evaluate", {"expression": submit_script}, msg_id=5)
        await asyncio.sleep(1)

        # 2. Screenshot Create Account with validation errors
        await take_screenshot(ws, "auth_02_create_account_errors.png", 102)

        # 3. Fill in registration form details
        fill_script = """
        (() => {
            const inputs = Array.from(document.querySelectorAll('input'));
            const nameInput = inputs.find(i => i.placeholder && i.placeholder.includes('Anand Murugan'));
            const emailInput = inputs.find(i => i.type === 'email');
            const passInputs = inputs.filter(i => i.type === 'password' || (i.placeholder && i.placeholder.includes('characters') || i.placeholder.includes('Repeat')));

            if (nameInput) {
                nameInput.value = 'Ramesh Sundaram';
                nameInput.dispatchEvent(new Event('input', { bubbles: true }));
            }
            if (emailInput) {
                emailInput.value = 'ramesh.sundaram@testbuilder.com';
                emailInput.dispatchEvent(new Event('input', { bubbles: true }));
            }
            if (passInputs[0]) {
                passInputs[0].value = 'Password123!';
                passInputs[0].dispatchEvent(new Event('input', { bubbles: true }));
            }
            if (passInputs[1]) {
                passInputs[1].value = 'Password123!';
                passInputs[1].dispatchEvent(new Event('input', { bubbles: true }));
            }
            return true;
        })()
        """
        await send_cmd(ws, "Runtime.evaluate", {"expression": fill_script}, msg_id=6)
        await asyncio.sleep(1)

        # 3. Screenshot Filled Create Account form
        await take_screenshot(ws, "auth_03_create_account_filled.png", 103)

        # 4. Switch to Admin to verify public registration is blocked
        admin_script = """
        (() => {
            const btns = Array.from(document.querySelectorAll('button'));
            const adminBtn = btns.find(b => b.textContent.toLowerCase().trim() === 'admin');
            if (adminBtn) adminBtn.click();
            return !!adminBtn;
        })()
        """
        await send_cmd(ws, "Runtime.evaluate", {"expression": admin_script}, msg_id=7)
        await asyncio.sleep(1)

        # 4. Screenshot Admin View
        await take_screenshot(ws, "auth_04_admin_login_only.png", 104)

        # 5. Switch back to Builder and submit registration
        restore_builder_and_submit = """
        (() => {
            const btns = Array.from(document.querySelectorAll('button'));
            const bldBtn = btns.find(b => b.textContent.toLowerCase().trim() === 'builder');
            if (bldBtn) bldBtn.click();

            const createBtn = btns.find(b => b.textContent.includes('Create Account'));
            if (createBtn) createBtn.click();

            const inputs = Array.from(document.querySelectorAll('input'));
            const nameInput = inputs.find(i => i.placeholder && i.placeholder.includes('Anand Murugan'));
            const emailInput = inputs.find(i => i.type === 'email');
            const passInputs = inputs.filter(i => i.type === 'password' || (i.placeholder && i.placeholder.includes('characters') || i.placeholder.includes('Repeat')));

            const uniqueEmail = 'builder_' + Math.random().toString(36).substring(2, 8) + '@capebuilds.in';
            if (nameInput) {
                nameInput.value = 'Ramesh Sundaram (Cape Builds)';
                nameInput.dispatchEvent(new Event('input', { bubbles: true }));
            }
            if (emailInput) {
                emailInput.value = uniqueEmail;
                emailInput.dispatchEvent(new Event('input', { bubbles: true }));
            }
            if (passInputs[0]) {
                passInputs[0].value = 'Password123!';
                passInputs[0].dispatchEvent(new Event('input', { bubbles: true }));
            }
            if (passInputs[1]) {
                passInputs[1].value = 'Password123!';
                passInputs[1].dispatchEvent(new Event('input', { bubbles: true }));
            }

            setTimeout(() => {
                const sub = Array.from(document.querySelectorAll('button')).find(b => b.type === 'submit');
                if (sub) sub.click();
            }, 300);

            return uniqueEmail;
        })()
        """
        await send_cmd(ws, "Runtime.evaluate", {"expression": restore_builder_and_submit}, msg_id=8)
        await asyncio.sleep(2)

        # 5. Screenshot Successful Registration & Redirect
        await take_screenshot(ws, "auth_05_registration_success.png", 105)

        print("Verification complete and screenshots saved successfully.")

if __name__ == "__main__":
    asyncio.run(run_auth_verification())
