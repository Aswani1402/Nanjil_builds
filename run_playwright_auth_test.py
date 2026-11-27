import asyncio
from playwright.async_api import async_playwright
import os

ARTIFACTS_DIR = r"C:\Users\Aswini_Ayappan\.gemini\antigravity\brain\1a5eb157-0058-470d-90c8-0ed8dff47bf6"

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        page = await browser.new_page(viewport={"width": 1280, "height": 900})

        print("Navigating to http://localhost:3000/auth...")
        await page.goto("http://localhost:3000/auth", wait_until="networkidle")

        # 1. Builder Sign In screenshot
        p1 = os.path.join(ARTIFACTS_DIR, "auth_01_builder_login.png")
        await page.screenshot(path=p1)
        print("Captured auth_01_builder_login.png")

        # 2. Switch to Create Account mode
        await page.click("button:has-text('Create Account')")
        await page.wait_for_timeout(500)

        # Trigger client validation by submitting empty
        await page.click("button[type='submit']")
        await page.wait_for_timeout(500)

        # 2. Create Account with validation errors screenshot
        p2 = os.path.join(ARTIFACTS_DIR, "auth_02_create_account_errors.png")
        await page.screenshot(path=p2)
        print("Captured auth_02_create_account_errors.png")

        # 3. Fill in registration details
        await page.fill("input[placeholder*='Anand Murugan']", "Ramesh Sundaram (Cape Builds)")
        await page.fill("input[type='email']", "ramesh.capebuilds@gmail.com")
        
        # Fill password fields
        passwords = page.locator("input[placeholder*='characters'], input[placeholder*='Repeat']")
        await passwords.nth(0).fill("Password123!")
        await passwords.nth(1).fill("Password123!")
        await page.wait_for_timeout(500)

        # 3. Create Account filled form screenshot
        p3 = os.path.join(ARTIFACTS_DIR, "auth_03_create_account_filled.png")
        await page.screenshot(path=p3)
        print("Captured auth_03_create_account_filled.png")

        # 4. Switch to Admin to verify public registration is blocked
        await page.click("button:has-text('admin')")
        await page.wait_for_timeout(500)

        # 4. Admin View screenshot
        p4 = os.path.join(ARTIFACTS_DIR, "auth_04_admin_login_only.png")
        await page.screenshot(path=p4)
        print("Captured auth_04_admin_login_only.png")

        # 5. Switch back to Builder and register
        await page.click("button:has-text('builder')")
        await page.click("button:has-text('Create Account')")
        await page.wait_for_timeout(300)

        import uuid
        unique_email = f"builder_{uuid.uuid4().hex[:6]}@capebuilds.in"
        await page.fill("input[placeholder*='Anand Murugan']", "Ramesh Sundaram (Cape Builds)")
        await page.fill("input[type='email']", unique_email)
        passwords = page.locator("input[placeholder*='characters'], input[placeholder*='Repeat']")
        await passwords.nth(0).fill("Password123!")
        await passwords.nth(1).fill("Password123!")
        
        await page.click("button[type='submit']")
        await page.wait_for_timeout(2000)

        # 5. Success and redirect screenshot
        p5 = os.path.join(ARTIFACTS_DIR, "auth_05_registration_success.png")
        await page.screenshot(path=p5)
        print("Captured auth_05_registration_success.png")

        await browser.close()
        print("Playwright verification finished successfully!")

if __name__ == "__main__":
    asyncio.run(main())
