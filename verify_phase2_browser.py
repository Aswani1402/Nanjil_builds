import os
import time
from playwright.sync_api import sync_playwright

ARTIFACT_DIR = r"C:\Users\Aswini_Ayappan\.gemini\antigravity\brain\1a5eb157-0058-470d-90c8-0ed8dff47bf6"

def verify_builder_portal():
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(viewport={"width": 1440, "height": 900})
        page = context.new_page()

        print("1. Navigating to Builder Portal...")
        page.goto("http://localhost:3000/portal/builder", wait_until="networkidle")
        time.sleep(2)

        # Ensure page rendered dashboard
        page.wait_for_selector("text=BUILDER PORTAL", timeout=10000)
        print("   Dashboard loaded successfully.")

        # Capture Screenshot 1: Overview with 8 Metric Cards
        page.screenshot(path=os.path.join(ARTIFACT_DIR, "p2_builder_01_metrics_dashboard.png"), full_page=True)
        print("   Captured p2_builder_01_metrics_dashboard.png")

        # Capture Screenshot 2: Switch to Projects Tab
        print("2. Switching to Projects Tab...")
        page.click("button:has-text('Projects')")
        time.sleep(1)
        page.screenshot(path=os.path.join(ARTIFACT_DIR, "p2_builder_02_projects_tab.png"), full_page=True)
        print("   Captured p2_builder_02_projects_tab.png")

        # Test 3: Open Create Project Modal
        print("3. Opening Create Project Modal...")
        page.click("button:has-text('+ New Project')")
        time.sleep(1)
        page.wait_for_selector("text=Create Construction Project", timeout=5000)

        # Fill in form
        page.fill("input[placeholder*='Cape Comorin Heights']", "Kanyakumari Ocean Breeze Residences")
        page.fill("input[placeholder*='Plot 14, Asaripallam Road']", "42 Coastal Expressway, Colachel")
        page.select_option("select", "Colachel")
        page.fill("input[value='629001']", "629251")
        page.fill("input[type='number']", "4500000")

        page.screenshot(path=os.path.join(ARTIFACT_DIR, "p2_builder_03_create_project_modal.png"))
        print("   Captured p2_builder_03_create_project_modal.png")

        # Submit form
        print("4. Submitting New Project...")
        page.click("button[type='submit']:has-text('Create Project')")
        time.sleep(2)
        page.wait_for_selector("text=Kanyakumari Ocean Breeze Residences", timeout=8000)
        page.screenshot(path=os.path.join(ARTIFACT_DIR, "p2_builder_04_project_created_success.png"), full_page=True)
        print("   Captured p2_builder_04_project_created_success.png")

        # Test 5: Open Project Details Modal
        print("5. Viewing Project Details Modal...")
        first_detail_btn = page.locator("button:has-text('Project Details')").first
        first_detail_btn.click()
        time.sleep(2)
        page.wait_for_selector("text=Site Location", timeout=8000)
        page.screenshot(path=os.path.join(ARTIFACT_DIR, "p2_builder_05_project_details_modal.png"))
        print("   Captured p2_builder_05_project_details_modal.png")

        # Close modal
        page.click("button:has-text('Close View')")
        time.sleep(1)

        # Test 6: Check RFQs Tab
        print("6. Checking RFQs Tab...")
        page.click("button:has-text('RFQs')")
        time.sleep(1)
        page.screenshot(path=os.path.join(ARTIFACT_DIR, "p2_builder_06_rfqs_compare_link.png"), full_page=True)
        print("   Captured p2_builder_06_rfqs_compare_link.png")

        # Test 7: Mobile Responsive Viewport
        print("7. Testing Mobile Viewport...")
        mobile_context = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True)
        mobile_page = mobile_context.new_page()
        mobile_page.goto("http://localhost:3000/portal/builder", wait_until="networkidle")
        time.sleep(2)
        mobile_page.screenshot(path=os.path.join(ARTIFACT_DIR, "p2_builder_07_mobile_responsive.png"), full_page=True)
        print("   Captured p2_builder_07_mobile_responsive.png")

        browser.close()
        print("ALL_PHASE_2_BROWSER_VERIFICATIONS_SUCCESSFUL")

if __name__ == "__main__":
    verify_builder_portal()
