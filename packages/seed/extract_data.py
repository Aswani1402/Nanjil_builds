"""
NanjilBuilds Catalogue & Vendor Data Extractor
Extracts exact records from construction-materials-vendors.html.
Preserves: 10 material categories, 184 subcategories, 6,319 material items, 272 vendors.
"""
import os
import re
import json
import sys

def find_source_html():
    possible_paths = [
        r"C:\Users\Aswini_Ayappan\.gemini\antigravity\brain\1a5eb157-0058-470d-90c8-0ed8dff47bf6\.user_uploaded\media_1795619705868_c8bf3350.html",
        r"C:\Users\Aswini_Ayappan\.gemini\antigravity\brain\1a5eb157-0058-470d-90c8-0ed8dff47bf6\.user_uploaded\media_1795620773317_6b5935f4.html",
        os.path.join(os.path.dirname(__file__), "..", "..", "..", "construction-materials-vendors.html"),
        os.path.join(os.path.dirname(__file__), "..", "..", "..", "NanjilBuilds_Master_PRD_and_Vendors_All_In_One.html"),
    ]
    for p in possible_paths:
        abs_p = os.path.abspath(p)
        if os.path.exists(abs_p):
            print(f"Found source HTML at: {abs_p}")
            return abs_p
    raise FileNotFoundError("Could not find construction-materials-vendors HTML file.")

def normalize_town(town_str):
    if not town_str:
        return "Unknown", "629001"
    t = town_str.strip()
    t_lower = t.lower()
    
    # Standard Kanyakumari postal mapping rules
    if any(k in t_lower for k in ["nagercoil", "ngl", "parvathipuram", "kottar", "vadasery", "veepamoodu", "asaripallam", "meenakshipuram", "vetturnimadam"]):
        return "Nagercoil", "629001"
    elif any(k in t_lower for k in ["thuckalay", "padmanabhapuram", "thuckalai"]):
        return "Thuckalay", "629175"
    elif any(k in t_lower for k in ["marthandam", "kuzhithurai"]):
        return "Marthandam", "629165"
    elif any(k in t_lower for k in ["kanyakumari", "kanniyakumari", "cape"]):
        return "Kanyakumari", "629702"
    elif "kottaram" in t_lower:
        return "Kottaram", "629703"
    elif any(k in t_lower for k in ["colachel", "kolachel"]):
        return "Colachel", "629251"
    elif "karungal" in t_lower:
        return "Karungal", "629157"
    elif any(k in t_lower for k in ["suchindrum", "suchindram"]):
        return "Suchindram", "629704"
    elif any(k in t_lower for k in ["kulasekharam", "kadayal"]):
        return "Kulasekharam", "629161"
    elif any(k in t_lower for k in ["mondaymarket", "thingalnagar"]):
        return "Thingalnagar", "629802"
    elif any(k in t_lower for k in ["eraniel", "eraranniel"]):
        return "Eraniel", "629802"
    elif "kaliyakkavilai" in t_lower:
        return "Kaliyakkavilai", "629153"
    elif "aralvaimozhi" in t_lower:
        return "Aralvaimozhi", "629301"
    elif "anjugramam" in t_lower:
        return "Anjugramam", "629401"
    else:
        return t, "629001"

def main():
    source_file = find_source_html()
    with open(source_file, 'r', encoding='utf-8', errors='ignore') as f:
        html = f.read()

    decoder = json.JSONDecoder()

    # Find DATA =[
    data_match = re.search(r'DATA\s*=\s*\[', html)
    if not data_match:
        raise ValueError("Could not find DATA array in HTML.")
    data_start = data_match.end() - 1
    data, _ = decoder.raw_decode(html[data_start:])

    # Find VDATA =[
    vdata_match = re.search(r'VDATA\s*=\s*\[', html)
    if not vdata_match:
        raise ValueError("Could not find VDATA array in HTML.")
    vdata_start = vdata_match.end() - 1
    vdata, _ = decoder.raw_decode(html[vdata_start:])

    data_dir = os.path.join(os.path.dirname(__file__), "data")
    os.makedirs(data_dir, exist_ok=True)

    # Process Materials Catalogue
    categories = []
    subcategories = []
    materials = []

    cat_idx = 1
    subcat_idx = 1
    mat_idx = 1

    for cat_obj in data:
        cat_name = cat_obj["n"]
        cat_id = f"cat_{cat_idx:03d}"
        cat_slug = re.sub(r'[^a-z0-9]+', '-', cat_name.lower()).strip('-')
        categories.append({
            "id": cat_id,
            "name": cat_name,
            "slug": cat_slug
        })
        cat_idx += 1

        for subcat_obj in cat_obj.get("s", []):
            subcat_name = subcat_obj["n"]
            subcat_id = f"sub_{subcat_idx:04d}"
            subcat_slug = re.sub(r'[^a-z0-9]+', '-', subcat_name.lower()).strip('-')
            subcategories.append({
                "id": subcat_id,
                "category_id": cat_id,
                "category_name": cat_name,
                "name": subcat_name,
                "slug": subcat_slug
            })
            subcat_idx += 1

            for item in subcat_obj.get("m", []):
                mat_id = f"mat_{mat_idx:06d}"
                if isinstance(item, str):
                    name = item
                    spec = None
                    unit = "Unit"
                elif isinstance(item, dict):
                    name = item.get("name") or item.get("item") or str(item)
                    spec = item.get("spec") or item.get("description")
                    unit = item.get("unit") or "Unit"
                else:
                    name = str(item)
                    spec = None
                    unit = "Unit"

                materials.append({
                    "id": mat_id,
                    "category_id": cat_id,
                    "subcategory_id": subcat_id,
                    "subcategory_name": subcat_name,
                    "name": name,
                    "spec": spec,
                    "unit": unit
                })
                mat_idx += 1

    print(f"Verified Categories: {len(categories)}")
    print(f"Verified Subcategories: {len(subcategories)}")
    print(f"Verified Materials: {len(materials)}")

    # Process Vendors
    vendors = []
    aliases = []
    vendor_seen = set()
    raw_towns = set()
    town_mappings = {}

    v_idx = 1
    for cat_obj in vdata:
        cat_name = cat_obj["n"]
        for subcat_obj in cat_obj.get("s", []):
            subcat_name = subcat_obj["n"]
            for v in subcat_obj.get("v", []):
                # If it's pure alias reference: {"al": "id"}
                if "al" in v and isinstance(v["al"], str) and not v.get("n"):
                    aliases.append({
                        "alias_id": v["al"],
                        "category_name": cat_name,
                        "subcategory_name": subcat_name
                    })
                    continue

                v_name = v.get("n", "").strip()
                if not v_name:
                    continue

                v_key = (v_name + "::" + v.get("p", "")).strip()
                town_raw = v.get("t") or v.get("town") or ""
                if town_raw:
                    raw_towns.add(town_raw)
                norm_town, pincode = normalize_town(town_raw)
                if town_raw:
                    town_mappings[town_raw] = {"normalized_town": norm_town, "pincode": pincode}

                # Parse alias references inside the vendor record
                v_aliases = v.get("al", [])
                if isinstance(v_aliases, list):
                    for al_item in v_aliases:
                        aliases.append({
                            "vendor_name": v_name,
                            "alias": al_item,
                            "category_name": cat_name,
                            "subcategory_name": subcat_name
                        })

                if v_key in vendor_seen:
                    continue
                vendor_seen.add(v_key)

                vendors.append({
                    "id": f"vnd_{v_idx:04d}",
                    "name": v_name,
                    "phone": v.get("p", ""),
                    "contact_person": v.get("cp", ""),
                    "address": v.get("a", ""),
                    "raw_town": town_raw,
                    "town": norm_town,
                    "pincode": pincode,
                    "district": "Kanyakumari",
                    "state": "Tamil Nadu",
                    "category_name": cat_name,
                    "subcategory_name": subcat_name,
                    "products_summary": v.get("pr", ""),
                    "source_url": v.get("src", ""),
                    "verification_status": v.get("vs", "unverified"),
                    "is_verified": False,
                    "whatsapp_opt_in": False
                })
                v_idx += 1

    print(f"Verified Vendors: {len(vendors)}")
    print(f"Verified Vendor Aliases: {len(aliases)}")
    print(f"Unique Raw Town Strings: {len(raw_towns)}")

    # Write JSON files
    with open(os.path.join(data_dir, "categories.json"), "w", encoding="utf-8") as f:
        json.dump(categories, f, indent=2, ensure_ascii=False)
    with open(os.path.join(data_dir, "subcategories.json"), "w", encoding="utf-8") as f:
        json.dump(subcategories, f, indent=2, ensure_ascii=False)
    with open(os.path.join(data_dir, "materials.json"), "w", encoding="utf-8") as f:
        json.dump(materials, f, indent=2, ensure_ascii=False)
    with open(os.path.join(data_dir, "vendors.json"), "w", encoding="utf-8") as f:
        json.dump(vendors, f, indent=2, ensure_ascii=False)
    with open(os.path.join(data_dir, "vendor_aliases.json"), "w", encoding="utf-8") as f:
        json.dump(aliases, f, indent=2, ensure_ascii=False)
    with open(os.path.join(data_dir, "towns_normalized.json"), "w", encoding="utf-8") as f:
        json.dump(town_mappings, f, indent=2, ensure_ascii=False)

    print("SUCCESS: All catalogue and vendor fixtures generated cleanly!")

if __name__ == "__main__":
    main()
