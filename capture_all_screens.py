import os, subprocess, requests, time

artifact_dir = r"C:\Users\Aswini_Ayappan\.gemini\antigravity\brain\1a5eb157-0058-470d-90c8-0ed8dff47bf6"
chrome_path = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
temp_profile = r"C:\Users\Aswini_Ayappan\AppData\Local\Temp\chrome_snap_data"

# Find an active RFQ ID
rfq_id = "rfq_01a21396a32a67e4d852a3be"
try:
    login = requests.post("http://127.0.0.1:8000/api/v1/auth/login", data={"username": "buyer@kbuilders.in", "password": "Buyer@Kbuild2026"}).json()
    headers = {"Authorization": f"Bearer {login['access_token']}"}
    rfqs = requests.get("http://127.0.0.1:8000/api/v1/procurement/rfqs", headers=headers).json()
    if rfqs and len(rfqs) > 0:
        rfq_id = rfqs[0]["id"]
except Exception as e:
    print("Could not query RFQs:", e)

pages = [
    ("homepage.png", "http://localhost:3000"),
    ("catalogue.png", "http://localhost:3000/catalogue"),
    ("material_detail.png", "http://localhost:3000/catalogue/mat_000001"),
    ("vendors_directory.png", "http://localhost:3000/vendors"),
    ("vendor_detail.png", "http://localhost:3000/vendors/vnd_0001"),
    ("builder_portal.png", "http://localhost:3000/portal/builder"),
    ("quote_comparison.png", f"http://localhost:3000/portal/builder/rfqs/{rfq_id}/compare"),
    ("supplier_portal.png", "http://localhost:3000/portal/vendor"),
    ("admin_console.png", "http://localhost:3000/portal/admin")
]

for filename, url in pages:
    dest_path = os.path.join(artifact_dir, filename)
    cmd = [
        chrome_path,
        "--headless=new",
        "--disable-gpu",
        f"--user-data-dir={temp_profile}",
        "--window-size=1280,850",
        f"--screenshot={dest_path}",
        url
    ]
    print(f"Capturing {filename} from {url}...")
    subprocess.run(cmd, capture_output=True)
    if os.path.exists(dest_path):
        size_kb = os.path.getsize(dest_path) / 1024
        print(f"  ✓ Saved {filename} ({size_kb:.1f} KB)")
    else:
        print(f"  ✗ Failed to save {filename}")

print("\nAll page captures completed!")
