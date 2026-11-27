import os
import sys
import time
from playwright.sync_api import sync_playwright

ARTIFACT_DIR = r"C:\Users\Aswini_Ayappan\.gemini\antigravity\brain\1a5eb157-0058-470d-90c8-0ed8dff47bf6"

def run_browser_verification():
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(viewport={"width": 1440, "height": 900})
        page = context.new_page()

        print("Navigating to Builder Portal...")
        page.goto("http://localhost:3000/portal/builder", wait_until="networkidle")
        page.wait_for_timeout(2000)

        # 1. Switch to Requests Tab
        print("Clicking Requests Tab...")
        page.click("button:has-text('Requests')")
        page.wait_for_timeout(1500)

        # 2. Click "+ Create RFQ" on the first requirement
        print("Opening Create RFQ Modal...")
        page.click("button:has-text('+ Create RFQ')")
        page.wait_for_timeout(1000)

        # Screenshot 1: Line Item Selection Modal
        p1 = os.path.join(ARTIFACT_DIR, "p4_rfq_01_line_item_selection.png")
        page.screenshot(path=p1)
        print(f"Captured: {p1}")

        # 3. Proceed to Step 2 (Matching & Details)
        print("Proceeding to Step 2: Vendor Matching...")
        page.click("button:has-text('Proceed to Matching')")
        page.wait_for_timeout(2000)

        # Screenshot 2: Matched Vendor Cards with Badges & Explanations
        p2 = os.path.join(ARTIFACT_DIR, "p4_rfq_02_vendor_matching_cards.png")
        page.screenshot(path=p2)
        print(f"Captured: {p2}")

        # 4. Proceed to Step 3 (Review & Issue)
        print("Proceeding to Step 3: Review & Issue...")
        page.click("button:has-text('Proceed to Final Review')")
        page.wait_for_timeout(1000)

        # 5. Issue the RFQ
        print("Issuing RFQ...")
        page.click("button:has-text('Confirm & Issue RFQ')")
        page.wait_for_timeout(3000)

        # Screenshot 3: Success banner with assigned sequential RFQ reference
        p3 = os.path.join(ARTIFACT_DIR, "p4_rfq_03_rfq_created_success.png")
        page.screenshot(path=p3)
        print(f"Captured: {p3}")

        # 6. View RFQs Tab
        print("Switching to RFQs Tab...")
        page.click("button:has-text('RFQs')")
        page.wait_for_timeout(1500)

        # Screenshot 4: RFQs List Tab
        p4 = os.path.join(ARTIFACT_DIR, "p4_rfq_04_rfqs_list_tab.png")
        page.screenshot(path=p4)
        print(f"Captured: {p4}")

        # 7. View RFQ Details Modal
        print("Opening RFQ Details Modal...")
        page.click("button:has-text('View Items & Vendors')")
        page.wait_for_timeout(1000)

        # Screenshot 5: RFQ Details Modal
        p5 = os.path.join(ARTIFACT_DIR, "p4_rfq_05_rfq_details_modal.png")
        page.screenshot(path=p5)
        print(f"Captured: {p5}")

        # Close detail modal
        page.click("button:has-text('Close')")
        page.wait_for_timeout(500)

        # 8. Mobile responsive viewport
        print("Testing mobile viewport (390x844)...")
        page.set_viewport_size({"width": 390, "height": 844})
        page.wait_for_timeout(1000)
        p6 = os.path.join(ARTIFACT_DIR, "p4_rfq_06_mobile_responsive.png")
        page.screenshot(path=p6)
        print(f"Captured: {p6}")

        browser.close()
        print("Browser verification completed successfully!")

if __name__ == "__main__":
    run_browser_verification()
