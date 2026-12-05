"""
Idempotent importer for packages/seed/data/combined_vendor_master_list.csv (326 master rows:
272 existing catalogue entries + 54 new Kanyakumari research leads).

- Preserves existing vendor IDs (vnd_0001..vnd_0272) and verified flags on existing active accounts.
- Keeps all unverified/new entries strictly is_verified=False, verification_status='unverified',
  and whatsapp_opt_in=False (no consent assumed without explicit opt-in).
- Merges exact same (Business Name, Town) dual-role listings (Service provider + Equipment rental)
  into multi-category records so no duplicate identical shop cards appear in the directory.
- Updates packages/seed/data/vendors.json so fresh seeds stay in sync.
"""

import csv
import json
import os
import re
import time
import psycopg2
import psycopg2.extras


ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
CSV_PATH = os.path.join(os.path.dirname(__file__), "data", "combined_vendor_master_list.csv")
VENDORS_JSON_PATH = os.path.join(os.path.dirname(__file__), "data", "vendors.json")
ENV_LOCAL_PATH = os.path.join(ROOT_DIR, "apps", "web", ".env.local")


def load_database_urls() -> list[str]:
    urls = []
    for key in ("DATABASE_URL", "DATABASE_URL_UNPOOLED"):
        if os.getenv(key):
            urls.append(os.environ[key])
    if os.path.exists(ENV_LOCAL_PATH):
        for line in open(ENV_LOCAL_PATH, encoding="utf-8"):
            m = re.match(r'^(DATABASE_URL(?:_UNPOOLED)?)\s*=\s*"?([^"\r\n]+)"?', line.strip())
            if m and m.group(2) not in urls:
                urls.append(m.group(2))
    if not urls:
        raise RuntimeError("DATABASE_URL not found in environment or apps/web/.env.local")
    return urls


def connect_pg():
    urls = load_database_urls()
    last_err = None
    for attempt in range(4):
        for dsn in urls:
            try:
                conn = psycopg2.connect(dsn, connect_timeout=15)
                return conn
            except Exception as err:
                last_err = err
        time.sleep(2)
    raise last_err


def extract_pincode(pin_raw: str, address: str, town: str) -> str:
    for candidate in (pin_raw, address, town):
        m = re.search(r"\b(629\d{3})\b", candidate or "")
        if m:
            return m.group(1)
    return "629001"


def normalize_phone(phone_raw: str) -> str:
    val = (phone_raw or "").strip()
    if not val or val.lower() in {"not shown", "not publicly displayed", "na", "n/a", "-"}:
        return "Not provided"
    return val[:100]


def normalize_town(town_raw: str) -> str:
    val = (town_raw or "").strip()
    if not val or val.lower().startswith("locality tbd"):
        return "Nagercoil / Kanyakumari"
    return val[:100]


def build_master_records():
    rows = list(csv.DictReader(open(CSV_PATH, encoding="utf-8")))
    existing_rows = [r for r in rows if r["Lead Origin"].startswith("EXISTING")]
    new_rows = [r for r in rows if not r["Lead Origin"].startswith("EXISTING")]

    records = []
    # 1. Existing 272 catalogue rows -> vnd_0001..vnd_0272
    for idx, r in enumerate(existing_rows, 1):
        vid = f"vnd_{idx:04d}"
        town = normalize_town(r["Town / Area"])
        pin = extract_pincode(r["PIN"], r["Address"], town)
        phone = normalize_phone(r["Public Phone"])
        products = (r["Products / Services"] or r["Specialty / Subcategory"] or "").strip()
        records.append({
            "id": vid,
            "origin": "existing",
            "name": r["Business Name"].strip()[:255],
            "phone": phone,
            "contact_person": (r["Contact Person"] or "").strip()[:255] or None,
            "address": (r["Address"] or town).strip(),
            "raw_town": (r["Town / Area"] or "").strip()[:100] or None,
            "town": town,
            "pincode": pin,
            "district": "Kanyakumari",
            "state": "Tamil Nadu",
            "products_summary": products or None,
            "source_url": (r["Source"] or "").strip()[:500] or None,
            "categories": [
                {
                    "category_name": (r["Main Category"] or "General").strip()[:255],
                    "subcategory_name": (r["Specialty / Subcategory"] or "General").strip()[:255],
                }
            ],
        })

    # 2. New 54 research leads -> merge exact same (name, town) multi-role entries
    new_by_key = {}
    new_list = []
    for r in new_rows:
        name = r["Business Name"].strip()
        town = normalize_town(r["Town / Area"])
        key = (name.lower(), town.lower())
        cat_entry = {
            "category_name": (r["Main Category"] or "General").strip()[:255],
            "subcategory_name": (r["Specialty / Subcategory"] or "General").strip()[:255],
        }
        products = (r["Products / Services"] or r["Specialty / Subcategory"] or "").strip()
        pin = extract_pincode(r["PIN"], r["Address"], town)
        phone = normalize_phone(r["Public Phone"])
        address = (r["Address"] or town).strip()
        if r.get("Admin Notes") and r["Admin Notes"].strip():
            address = f"{address} | Lead Note: {r['Admin Notes'].strip()}"

        if key in new_by_key:
            rec = new_by_key[key]
            if not any(c["subcategory_name"].lower() == cat_entry["subcategory_name"].lower() for c in rec["categories"]):
                rec["categories"].append(cat_entry)
            if products and products.lower() not in (rec["products_summary"] or "").lower():
                rec["products_summary"] = "; ".join([p for p in [rec["products_summary"], products] if p])
        else:
            vid = f"vnd_{272 + len(new_list) + 1:04d}"
            rec = {
                "id": vid,
                "origin": "new_research",
                "name": name[:255],
                "phone": phone,
                "contact_person": (r["Contact Person"] or "").strip()[:255] or None,
                "address": address,
                "raw_town": (r["Town / Area"] or "").strip()[:100] or None,
                "town": town,
                "pincode": pin,
                "district": "Kanyakumari",
                "state": "Tamil Nadu",
                "products_summary": products or None,
                "source_url": (r["Source"] or "").strip()[:500] or None,
                "categories": [cat_entry],
            }
            new_by_key[key] = rec
            new_list.append(rec)

    return records + new_list, len(rows), len(existing_rows), len(new_rows)


def sync_database():
    records, raw_total, existing_count, new_raw_count = build_master_records()
    conn = connect_pg()
    cur = conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)

    cur.execute("select id, name, town, is_verified, verification_status, whatsapp_opt_in from vendors")
    existing_db_rows = cur.fetchall()
    by_id = {r["id"]: r for r in existing_db_rows}
    by_name_town = {(r["name"].strip().lower(), r["town"].strip().lower()): r for r in existing_db_rows}
    by_name = {}
    for r in existing_db_rows:
        by_name.setdefault(r["name"].strip().lower(), []).append(r)

    inserted = 0
    updated = 0
    cat_added = 0

    for rec in records:
        target = by_id.get(rec["id"])
        # Do not clobber vnd_0001 if renamed to A One Bricks & Premium Builders Supplies
        if target and target["name"].strip().lower() != rec["name"].strip().lower():
            # Try matching by name+town first
            target = by_name_town.get((rec["name"].lower(), rec["town"].lower()))
            if not target and rec["origin"] == "existing" and len(by_name.get(rec["name"].lower(), [])) == 1:
                target = by_name[rec["name"].lower()][0]
            if not target:
                # Assign a fresh unique vnd_ ID beyond vnd_0326
                max_num = max(
                    [int(k.split("_")[1]) for k in by_id if re.match(r"^vnd_\d{4}$", k)] + [326]
                )
                rec_id = f"vnd_{max_num + 1:04d}"
            else:
                rec_id = target["id"]
        elif not target:
            match_nt = by_name_town.get((rec["name"].lower(), rec["town"].lower()))
            target = match_nt
            rec_id = target["id"] if target else rec["id"]
        else:
            rec_id = target["id"]

        if target:
            # Preserve verified flags if already verified; otherwise ensure unverified / no consent
            keep_verified = bool(target["is_verified"])
            cur.execute(
                """update vendors
                   set phone = case when phone in ('', 'Not provided') then %s else phone end,
                       contact_person = coalesce(nullif(contact_person, ''), %s),
                       address = coalesce(nullif(address, ''), %s),
                       raw_town = coalesce(raw_town, %s),
                       products_summary = coalesce(nullif(products_summary, ''), %s),
                       source_url = coalesce(source_url, %s),
                       verification_status = %s,
                       is_verified = %s,
                       updated_at = now()
                   where id = %s""",
                [
                    rec["phone"],
                    rec["contact_person"],
                    rec["address"],
                    rec["raw_town"],
                    rec["products_summary"],
                    rec["source_url"],
                    target["verification_status"] if keep_verified else "unverified",
                    keep_verified,
                    rec_id,
                ],
            )
            updated += 1
        else:
            cur.execute(
                """insert into vendors
                    (id, name, phone, contact_person, address, raw_town, town, pincode, district, state,
                     products_summary, source_url, verification_status, is_verified, whatsapp_opt_in, created_at, updated_at)
                   values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'unverified', false, false, now(), now())""",
                [
                    rec_id,
                    rec["name"],
                    rec["phone"],
                    rec["contact_person"],
                    rec["address"],
                    rec["raw_town"],
                    rec["town"],
                    rec["pincode"],
                    rec["district"],
                    rec["state"],
                    rec["products_summary"],
                    rec["source_url"],
                ],
            )
            by_id[rec_id] = {
                "id": rec_id,
                "name": rec["name"],
                "town": rec["town"],
                "is_verified": False,
                "verification_status": "unverified",
                "whatsapp_opt_in": False,
            }
            inserted += 1

        for cat in rec["categories"]:
            cur.execute(
                "select id from vendor_categories where vendor_id = %s and lower(subcategory_name) = lower(%s)",
                [rec_id, cat["subcategory_name"]],
            )
            existing_cat = cur.fetchall()
            if not existing_cat:
                cat_id = f"vcm_{rec_id}_{abs(hash(cat['subcategory_name'])) % 100000:05d}"[:32]
                cur.execute(
                    """insert into vendor_categories (id, vendor_id, category_name, subcategory_name)
                       values (%s, %s, %s, %s)
                       on conflict do nothing""",
                    [cat_id, rec_id, cat["category_name"], cat["subcategory_name"]],
                )
                cat_added += 1

    conn.commit()

    # Also update seed vendors.json
    seed_export = []
    for rec in records:
        first_cat = rec["categories"][0]
        seed_export.append({
            "id": rec["id"],
            "name": rec["name"],
            "phone": rec["phone"],
            "contact_person": rec["contact_person"] or "",
            "address": rec["address"],
            "raw_town": rec["raw_town"] or rec["town"],
            "town": rec["town"],
            "pincode": rec["pincode"],
            "district": rec["district"],
            "state": rec["state"],
            "category_name": first_cat["category_name"],
            "subcategory_name": first_cat["subcategory_name"],
            "categories": rec["categories"],
            "products_summary": rec["products_summary"] or "",
            "source_url": rec["source_url"] or "",
            "verification_status": "unverified",
            "is_verified": False,
            "whatsapp_opt_in": False,
        })
    with open(VENDORS_JSON_PATH, "w", encoding="utf-8") as f:
        json.dump(seed_export, f, ensure_ascii=False, indent=2)

    cur.execute("select count(*)::int as c from vendors")
    total_db = cur.fetchone()["c"]
    cur.execute("select count(*)::int as c from vendor_categories")
    total_cats = cur.fetchone()["c"]
    cur.close()
    conn.close()
    print(f"Master CSV rows: {raw_total} (Existing={existing_count}, New={new_raw_count})")
    print(f"Seed records written to vendors.json: {len(seed_export)}")
    print(f"DB synced -> Inserted: {inserted}, Updated: {updated}, Categories added: {cat_added}")
    print(f"Total Postgres vendors: {total_db}, vendor_categories: {total_cats}")


if __name__ == "__main__":
    sync_database()
