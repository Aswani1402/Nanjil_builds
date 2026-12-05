import json
import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..")))

from packages.seed.reconcile_vendor_data import build_report, verify

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
DATA_DIR = os.path.join(REPO_ROOT, "packages", "seed", "data")


def _load(name: str):
    with open(os.path.join(DATA_DIR, name), encoding="utf-8") as fh:
        return json.load(fh)


def test_vendor_count_reconciliation_is_deterministic_and_preserves_original_catalogue():
    report = build_report()
    assert verify(report) == [], verify(report)
    assert report["original_catalogue"] == 272
    assert report["research_retained"] == 51
    assert report["web_research_leads"] == 5
    assert report["seeded_vendors"] == 328
    assert report["unique_business_names"] == 326
    assert report["workbook_exact_duplicate_rows_dropped"] == 3
    assert report["workbook_extra_branch_rows_retained"] == 2
    assert report["reconciled_unique_businesses"] == 326
    assert report["delta_vs_326"] == 2


def test_catalogue_and_alias_invariants_are_unchanged():
    materials = _load("materials.json")
    aliases = _load("vendor_aliases.json")
    vendors = _load("vendors.json")

    assert len(materials) == 6319
    assert len({m["category_id"] for m in materials if m.get("category_id")}) == 10
    assert len({m["subcategory_id"] for m in materials if m.get("subcategory_id")}) == 184
    assert len(aliases) == 180
    assert len({a["vendor_name"] for a in aliases}) == 70
    assert len([v for v in vendors if v.get("lead_origin") == "EXISTING_CATALOGUE"]) == 272


def test_seed_contains_candidate_vendor_material_mapping_generation():
    source = open(os.path.join(REPO_ROOT, "packages", "seed", "seed_db.py"), encoding="utf-8").read()
    assert "VendorMaterialMapping(" in source
    assert 'mapping_status="candidate"' in source
    assert "MAX_MATERIALS_PER_SUBCATEGORY" in source
