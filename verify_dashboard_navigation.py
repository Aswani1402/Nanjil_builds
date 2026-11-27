import os
import time
from playwright.sync_api import sync_playwright

ARTIFACT_DIR = r"C:\Users\Aswini_Ayappan\.gemini\antigravity\brain\1a5eb157-0058-470d-90c8-0ed8dff47bf6"

def verify_all_navigations():
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page(viewport={"width": 1440, "height": 900})

        print("Navigating to Builder Portal...")
        page.goto("http://localhost:3000/portal/builder", wait_until="networkidle")
        time.sleep(2)
        page.wait_for_selector("text=BUILDER PORTAL")

        # 1. Click Card 1: Active Projects
        print("Testing Card 01 Navigation (Active Projects)...")
        page.locator("text=View Projects →").click()
        time.sleep(1)
        page.wait_for_selector("text=Construction Projects")
        print(" -> Verified Card 01 opened Construction Projects tab")

        # Return to Dashboard
        page.click("button:has-text('DASHBOARD')")
        time.sleep(1)

        # 2. Click Card 2: Purchase Requests
        print("Testing Card 02 Navigation (Purchase Requests)...")
        page.locator("text=View Requests →").click()
        time.sleep(1)
        page.wait_for_selector("text=Purchase Requests")
        print(" -> Verified Card 02 opened Purchase Requests tab")

        # Return to Dashboard
        page.click("button:has-text('DASHBOARD')")
        time.sleep(1)

        # 3. Click Card 3: Awaiting RFQs
        print("Testing Card 03 Navigation (Awaiting RFQs)...")
        page.locator("text=View Broadcasts →").click()
        time.sleep(1)
        page.wait_for_selector("text=Quotation Requests (RFQs)")
        print(" -> Verified Card 03 opened RFQs tab")

        # Return to Dashboard
        page.click("button:has-text('DASHBOARD')")
        time.sleep(1)

        # 4. Click Card 4: Quotes Received
        print("Testing Card 04 Navigation (Quotes Received)...")
        page.locator("text=Review Responses →").click()
        time.sleep(1)
        page.wait_for_selector("text=Quotation Requests (RFQs)")
        print(" -> Verified Card 04 opened RFQs tab")

        # Return to Dashboard
        page.click("button:has-text('DASHBOARD')")
        time.sleep(1)

        # 5. Click Card 5: Comparison Pending
        print("Testing Card 05 Navigation (Comparison Pending)...")
        page.locator("text=Side-by-Side Matrix →").click()
        time.sleep(1)
        page.wait_for_selector("text=Quotation Requests (RFQs)")
        print(" -> Verified Card 05 opened RFQs tab")

        # Return to Dashboard
        page.click("button:has-text('DASHBOARD')")
        time.sleep(1)

        # 6. Click Card 6: Approvals Pending
        print("Testing Card 06 Navigation (Approvals Pending)...")
        page.locator("text=Authorize Awards →").click()
        time.sleep(1)
        page.wait_for_selector("text=Quotation Requests (RFQs)")
        print(" -> Verified Card 06 opened RFQs tab")

        # Return to Dashboard
        page.click("button:has-text('DASHBOARD')")
        time.sleep(1)

        # 7. Click Card 7: POs Issued
        print("Testing Card 07 Navigation (POs Issued)...")
        page.locator("text=Track Orders →").click()
        time.sleep(1)
        page.wait_for_selector("text=Supplier Purchase Orders")
        print(" -> Verified Card 07 opened Purchase Orders tab")

        # Return to Dashboard
        page.click("button:has-text('DASHBOARD')")
        time.sleep(1)

        # 8. Click Card 8: Deliveries Pending
        print("Testing Card 08 Navigation (Deliveries Pending)...")
        page.locator("text=Fulfillment Status →").click()
        time.sleep(1)
        page.wait_for_selector("text=Supplier Purchase Orders")
        print(" -> Verified Card 08 opened Purchase Orders tab")

        # Quick action buttons: Import from Amal -> shows pending notice
        print("Testing Quick Action: Import from Amal...")
        page.click("button:has-text('DASHBOARD')")
        time.sleep(1)
        page.click("button:has-text('Import from Amal')")
        time.sleep(1)
        page.wait_for_selector("text=Amal Import feature is scheduled for Phase 3")
        print(" -> Verified Import from Amal shows clear pending notice")

        # Quick action buttons: New Request in Requests tab -> shows pending notice
        print("Testing Action: + New Request in Requests Tab...")
        page.click("button:has-text('REQUESTS')")
        time.sleep(1)
        page.click("button:has-text('+ New Request')")
        time.sleep(1)
        page.wait_for_selector("text=Full Multi-line Purchase Request Form with Live 6,319 Material Autocomplete is scheduled for Phase 3")
        print(" -> Verified + New Request shows clear pending notice")

        # Capture final navigation proof
        page.screenshot(path=os.path.join(ARTIFACT_DIR, "p2_builder_08_all_navigations_verified.png"), full_page=True)
        print("Captured p2_builder_08_all_navigations_verified.png")

        browser.close()
        print("ALL_DASHBOARD_NAVIGATIONS_VERIFIED_SUCCESSFULLY")

if __name__ == "__main__":
    verify_all_navigations()
