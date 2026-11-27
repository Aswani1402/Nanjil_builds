import urllib.request
import urllib.parse
import json

# 1. Login as builder
auth_data = urllib.parse.urlencode({'username': 'buyer@kbuilders.in', 'password': 'Buyer@Kbuild2026'}).encode()
req = urllib.request.Request('http://127.0.0.1:8000/api/v1/auth/login', data=auth_data, headers={'Content-Type': 'application/x-www-form-urlencoded'})
with urllib.request.urlopen(req) as resp:
    token = json.loads(resp.read().decode())['access_token']

headers = {'Authorization': f'Bearer {token}', 'Content-Type': 'application/json'}

# 2. Get builder metrics
req = urllib.request.Request('http://127.0.0.1:8000/api/v1/procurement/builder/metrics', headers=headers)
with urllib.request.urlopen(req) as resp:
    metrics = json.loads(resp.read().decode())
    print('METRICS_OK:', json.dumps(metrics['metrics'], indent=2))

# 3. Create project with auto-code
payload = json.dumps({
    'name': 'Greenfield Heights',
    'site_address': 'Plot 12, Main Road',
    'town': 'Nagercoil',
    'pincode': '629001',
    'budget_inr': 7500000.0
}).encode()
req = urllib.request.Request('http://127.0.0.1:8000/api/v1/projects', data=payload, headers=headers)
with urllib.request.urlopen(req) as resp:
    proj = json.loads(resp.read().decode())
    proj_id = proj['id']
    print(f"PROJECT_CREATED: ID={proj_id}, Code={proj['project_code']}, Name={proj['name']}")

# 4. Fetch project details
req = urllib.request.Request(f'http://127.0.0.1:8000/api/v1/projects/{proj_id}', headers=headers)
with urllib.request.urlopen(req) as resp:
    details = json.loads(resp.read().decode())
    print(f"PROJECT_DETAILS_OK: Code={details['project_code']}, Requirements={len(details.get('requirements', []))}")

# 5. Patch project
patch_payload = json.dumps({'budget_inr': 8000000.0, 'status': 'active'}).encode()
req = urllib.request.Request(f'http://127.0.0.1:8000/api/v1/projects/{proj_id}', data=patch_payload, headers=headers, method='PATCH')
with urllib.request.urlopen(req) as resp:
    updated = json.loads(resp.read().decode())
    print(f"PROJECT_UPDATED_OK: Budget={updated['budget_inr']}, Status={updated['status']}")
