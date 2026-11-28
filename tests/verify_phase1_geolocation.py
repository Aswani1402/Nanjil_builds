import os
import sys
import time
from playwright.sync_api import sync_playwright

BASE_URL = "http://localhost:3000"

def test_geolocation_flows():
    print("=== Testing All 5 Browser Geolocation Permission Scenarios ===")

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)

        # -------------------------------------------------------------
        # Scenario 1: Default Kanyakumari location when nothing selected
        # -------------------------------------------------------------
        print("\n--- Scenario 1: Default Location (Clean Session) ---")
        ctx1 = browser.new_context()
        page1 = ctx1.new_page()
        page1.goto(BASE_URL, wait_until="networkidle")
        loc_btn = page1.locator("header button:has-text('Kanyakumari')").first
        assert loc_btn.is_visible(), "Default Kanyakumari location button not visible"
        print(f"  ✓ Default location verified on clean page: '{loc_btn.inner_text().strip()}'")
        ctx1.close()

        # -------------------------------------------------------------
        # Scenario 2: Permission Granted (GPS detection within Kanyakumari bounds)
        # -------------------------------------------------------------
        print("\n--- Scenario 2: Geolocation Permission Granted ---")
        # Nagercoil coordinates: Lat 8.18, Lon 77.41
        ctx2 = browser.new_context(
            permissions=["geolocation"],
            geolocation={"latitude": 8.18, "longitude": 77.41}
        )
        page2 = ctx2.new_page()
        page2.goto(BASE_URL, wait_until="networkidle")
        page2.locator("header button:has-text('Kanyakumari')").first.click()
        page2.wait_for_timeout(600)
        # Click GPS detect
        page2.locator("button:has-text('Detect via GPS')").click()
        page2.wait_for_timeout(1000)
        # Modal should close and header should update to detected locality
        updated_btn = page2.locator("header button:has-text('Nagercoil')").first
        assert updated_btn.is_visible(), "Failed to auto-detect Nagercoil upon GPS permission grant"
        print(f"  ✓ Geolocation granted successfully resolved coordinates to: '{updated_btn.inner_text().strip()}'")
        ctx2.close()

        # -------------------------------------------------------------
        # Scenario 3: Permission Denied
        # -------------------------------------------------------------
        print("\n--- Scenario 3: Geolocation Permission Denied ---")
        ctx3 = browser.new_context(permissions=[])
        page3 = ctx3.new_page()
        # Override geolocation to simulate PERMISSION_DENIED (code 1)
        page3.add_init_script("""
            navigator.geolocation.getCurrentPosition = function(success, error) {
                error({ code: 1, message: 'User denied Geolocation', PERMISSION_DENIED: 1 });
            };
        """)
        page3.goto(BASE_URL, wait_until="networkidle")
        page3.locator("header button:has-text('Kanyakumari')").first.click()
        page3.wait_for_timeout(600)
        page3.locator("button:has-text('Detect via GPS')").click()
        page3.wait_for_timeout(600)
        err_msg = page3.locator("text=Location permission was denied")
        assert err_msg.is_visible(), "Permission denied error message not shown"
        print("  ✓ Graceful error shown: 'Location permission was denied. Please select your town manually below.'")

        # -------------------------------------------------------------
        # Scenario 4: Manual Location Selection After Denial
        # -------------------------------------------------------------
        print("\n--- Scenario 4: Manual Selection After Denial ---")
        colachel_btn = page3.locator("button:has-text('Colachel Port')")
        assert colachel_btn.is_visible(), "Colachel Port town button missing"
        colachel_btn.click()
        page3.wait_for_timeout(800)
        loc_colachel = page3.locator("header button:has-text('Colachel Port')").first
        assert loc_colachel.is_visible(), "Header failed to update to Colachel Port after manual selection"
        print(f"  ✓ Manual override succeeded after denial: '{loc_colachel.inner_text().strip()}'")
        ctx3.close()

        # -------------------------------------------------------------
        # Scenario 5: Geolocation Unavailable in Browser
        # -------------------------------------------------------------
        print("\n--- Scenario 5: Geolocation Unavailable ---")
        ctx5 = browser.new_context()
        page5 = ctx5.new_page()
        # Strip navigator.geolocation completely
        page5.add_init_script("""
            delete Object.getPrototypeOf(navigator).geolocation;
            delete navigator.geolocation;
        """)
        page5.goto(BASE_URL, wait_until="networkidle")
        page5.locator("header button:has-text('Kanyakumari')").first.click()
        page5.wait_for_timeout(600)
        page5.locator("button:has-text('Detect via GPS')").click()
        page5.wait_for_timeout(600)
        unavail_msg = page5.locator("text=GPS Geolocation is not supported by your browser")
        assert unavail_msg.is_visible(), "GPS Geolocation unavailable message not shown"
        print("  ✓ Graceful fallback shown: 'GPS Geolocation is not supported by your browser.'")
        ctx5.close()

        browser.close()

    print("\n=======================================================")
    print("ALL 5 GEOLOCATION PERMISSION SCENARIOS PASSED 100%!")
    print("=======================================================")

if __name__ == "__main__":
    test_geolocation_flows()
