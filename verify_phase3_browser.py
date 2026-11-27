import os
import time
from playwright.sync_api import sync_playwright

ARTIFACT_DIR = r"C:\Users\Aswini_Ayappan\.gemini\antigravity\brain\1a5eb157-0058-470d-90c8-0ed8dff47bf6"

def verify_phase3_browser():
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page(viewport={"width": 1440, "height": 900})

        print("1. Navigating to Builder Portal...")
        page.goto("http://localhost:3000/portal/builder", wait_until="networkidle")
        time.sleep(2)
        page.wait_for_selector("text=BUILDER PORTAL")
        print("   Dashboard loaded.")

        # Test 2: Open Create Requirement Modal
        print("2. Opening Create Purchase Requirement Modal...")
        page.click("button:has-text('+ New Requirement')")
        time.sleep(1)
        page.wait_for_selector("text=Create Purchase Requirement", timeout=5000)

        # Fill header details
        page.fill("input[placeholder='e.g. Foundation Concrete & Rebar Batch 1']", "Phase 3 Coastal Villa Foundation Materials")
        page.fill("input[type='date']", "2026-12-18")

        # Test Material Autocomplete on Row 1
        print("3. Testing Live Material Catalogue Autocomplete on Row 1...")
        mat_input_1 = page.locator("input[placeholder*='cement']").first
        mat_input_1.fill("cement")
        time.sleep(1.5) # Wait for debounce fetch
        page.screenshot(path=os.path.join(ARTIFACT_DIR, "p3_req_01_create_modal_autocomplete.png"))
        print("   Captured p3_req_01_create_modal_autocomplete.png")

        # Click the first autocomplete dropdown option if available, or fill
        first_option = page.locator("div.cursor-pointer:has-text('cement')").first
        if first_option.count() > 0:
            first_option.click()
            time.sleep(0.5)

        # Set quantity for row 1
        qty_input_1 = page.locator("input[type='number']").first
        qty_input_1.fill("180")

        # Test 4: Add Row 2 (Dynamic multi-item)
        print("4. Adding Row 2 for Multi-Material Requirement...")
        page.click("button:has-text('+ Add Material Row')")
        time.sleep(1)

        # Search steel on Row 2
        mat_inputs = page.locator("input[placeholder*='cement']")
        mat_inputs.nth(1).fill("Fe550D TMT Reinforcement Steel 16mm")
        
        # Quantity for row 2
        qty_inputs = page.locator("input[type='number']")
        qty_inputs.nth(1).fill("6")

        # Unit for row 2
        unit_select_2 = page.locator("select:has(option[value='Tonnes'])").nth(1)
        unit_select_2.select_option("Tonnes")

        # Add Row 3
        print("5. Adding Row 3 (Solid Concrete Blocks)...")
        page.click("button:has-text('+ Add Material Row')")
        time.sleep(1)
        mat_inputs = page.locator("input[placeholder*='cement']")
        mat_inputs.nth(2).fill("Solid Concrete Masonry Blocks 8-inch")
        qty_inputs = page.locator("input[type='number']")
        qty_inputs.nth(2).fill("1500")

        page.screenshot(path=os.path.join(ARTIFACT_DIR, "p3_req_02_multiple_items_review.png"))
        print("   Captured p3_req_02_multiple_items_review.png")

        # Submit Requirement
        print("6. Submitting Requirement...")
        page.click("button:has-text('Submit Purchase Requirement')")
        time.sleep(2)
        page.wait_for_selector("text=Permanent ID: REQ-", timeout=8000)
        page.screenshot(path=os.path.join(ARTIFACT_DIR, "p3_req_03_requirement_created_success.png"), full_page=True)
        print("   Captured p3_req_03_requirement_created_success.png")

        # Test 7: Requirements List View
        print("7. Verifying Requirements List Tab...")
        page.click("button:has-text('Requests')")
        time.sleep(1)
        page.wait_for_selector("text=Phase 3 Coastal Villa Foundation Materials", timeout=8000)
        page.screenshot(path=os.path.join(ARTIFACT_DIR, "p3_req_04_requirements_list_tab.png"), full_page=True)
        print("   Captured p3_req_04_requirements_list_tab.png")

        # Test 8: View Requirement Details Modal
        print("8. Opening Requirement Details Modal...")
        page.locator("button:has-text('View Details')").first.click()
        time.sleep(2)
        page.wait_for_selector("text=Material Line Items (3)", timeout=8000)
        page.screenshot(path=os.path.join(ARTIFACT_DIR, "p3_req_05_requirement_details_modal.png"))
        print("   Captured p3_req_05_requirement_details_modal.png")

        # Close detail modal
        page.click("button:has-text('Close View')")
        time.sleep(1)

        # Test 9: Amal ERP Ingestion Modal
        print("9. Testing Amal ERP Webhook Ingestion Modal...")
        page.click("button:has-text('Import from Amal')")
        time.sleep(1)
        page.wait_for_selector("text=Amal ERP Webhook Ingestion", timeout=5000)
        page.screenshot(path=os.path.join(ARTIFACT_DIR, "p3_req_06_amal_import_modal.png"))
        print("   Captured p3_req_06_amal_import_modal.png")

        page.click("button:has-text('Ingest Amal Indent')")
        time.sleep(2)
        page.wait_for_selector("text=ingested with Canonical Reference", timeout=8000)
        page.screenshot(path=os.path.join(ARTIFACT_DIR, "p3_req_07_amal_requirement_listed.png"), full_page=True)
        print("   Captured p3_req_07_amal_requirement_listed.png")

        # Test 10: Mobile Responsive Viewport
        print("10. Testing Mobile Responsive Viewport...")
        mobile_page = browser.new_page(viewport={"width": 390, "height": 844})
        mobile_page.goto("http://localhost:3000/portal/builder", wait_until="networkidle")
        time.sleep(2)
        mobile_page.click("button:has-text('Requests')")
        time.sleep(1)
        mobile_page.screenshot(path=os.path.join(ARTIFACT_DIR, "p3_req_08_mobile_responsive.png"), full_page=True)
        print("   Captured p3_req_08_mobile_responsive.png")

        browser.close()
        print("\nALL_PHASE_3_BROWSER_VERIFICATIONS_SUCCESSFUL!")

if __name__ == "__main__":
    verify_phase3_browser()
