"""Deterministic reconciliation report for the vendor seed.

Explains the historical 326 vs 328 vendor-count discrepancy without deleting or
renaming any source record. Run with:

    python packages/seed/reconcile_vendor_data.py
"""
from __future__ import annotations

import csv
import json
import os
from collections import Counter, defaultdict

DATA_DIR = os.path.join(os.path.dirname(__file__), "data")
EXPECTED_ORIGINAL_CATALOGUE = 272
EXPECTED_WORKBOOK_ROWS = 54
EXPECTED_WEB_RESEARCH_LEADS = 5
EXPECTED_SEEDED_VENDORS = 328
EXPECTED_UNIQUE_BUSINESSES = 326


def load_vendors() -> list[dict]:
    with open(os.path.join(DATA_DIR, "vendors.json"), encoding="utf-8") as fh:
        return json.load(fh)


def load_workbook() -> list[dict]:
    with open(os.path.join(DATA_DIR, "combined_vendor_master_list.csv"), encoding="utf-8-sig") as fh:
        return list(csv.DictReader(fh))


def build_report() -> dict:
    vendors = load_vendors()
    workbook = load_workbook()

    origins = Counter(v.get("lead_origin") or "UNKNOWN" for v in vendors)
    workbook_origins = Counter(row.get("Lead Origin") or "UNKNOWN" for row in workbook)
    workbook_research_rows = [
        row for row in workbook if str(row.get("Lead Origin") or "").upper().startswith("NEW")
    ]
    workbook_existing_rows = [
        row for row in workbook if str(row.get("Lead Origin") or "").upper().startswith("EXISTING")
    ]

    # Exact duplicate workbook rows: same normalised business name, same phone, same town.
    seen: dict[tuple[str, str, str], int] = defaultdict(int)
    for row in workbook_research_rows:
        key = (
            (row.get("Business Name") or "").strip().lower(),
            (row.get("Public Phone") or "").strip().replace(" ", ""),
            (row.get("Town / Area") or "").strip().lower(),
        )
        seen[key] += 1
    exact_duplicate_rows = sum(count - 1 for count in seen.values() if count > 1)

    # Location branches: same business name but different town/phone. Safi Steel Traders has 3.
    by_name: dict[str, list[dict]] = defaultdict(list)
    for row in workbook_research_rows:
        by_name[(row.get("Business Name") or "").strip().lower()].append(row)
    extra_branch_rows = 0
    for rows in by_name.values():
        distinct_locations = {
            (
                (row.get("Public Phone") or "").strip().replace(" ", ""),
                (row.get("Town / Area") or "").strip().lower(),
            )
            for row in rows
        }
        if len(distinct_locations) > 1:
            extra_branch_rows += len(distinct_locations) - 1

    web_research = [v for v in vendors if (v.get("lead_origin") or "") == "WEB_RESEARCH_LEADS"]
    research = [v for v in vendors if (v.get("lead_origin") or "") == "NEW_RESEARCH_CSV"]
    existing = [v for v in vendors if (v.get("lead_origin") or "") == "EXISTING_CATALOGUE"]

    unique_names = {(v.get("name") or "").strip().lower() for v in vendors}

    return {
        "seeded_vendors": len(vendors),
        "unique_business_names": len(unique_names),
        "origin_counts": dict(origins),
        "original_catalogue": len(existing),
        "research_retained": len(research),
        "web_research_leads": len(web_research),
        "workbook_rows": len(workbook),
        "workbook_existing_rows": len(workbook_existing_rows),
        "workbook_research_rows": len(workbook_research_rows),
        "workbook_origin_counts": dict(workbook_origins),
        "workbook_exact_duplicate_rows_dropped": exact_duplicate_rows,
        "workbook_extra_branch_rows_retained": extra_branch_rows,
        "reconciled_unique_businesses": (
            len(workbook_existing_rows) + len(workbook_research_rows) - exact_duplicate_rows - extra_branch_rows
            + len(web_research)
        ),
        "delta_vs_326": len(vendors) - EXPECTED_UNIQUE_BUSINESSES,
    }


def verify(report: dict) -> list[str]:
    errors: list[str] = []
    if report["original_catalogue"] != EXPECTED_ORIGINAL_CATALOGUE:
        errors.append(
            f"original catalogue vendors changed: {report['original_catalogue']} != {EXPECTED_ORIGINAL_CATALOGUE}"
        )
    if report["workbook_research_rows"] != EXPECTED_WORKBOOK_ROWS:
        errors.append(
            f"workbook research rows changed: {report['workbook_research_rows']} != {EXPECTED_WORKBOOK_ROWS}"
        )
    if report["web_research_leads"] != EXPECTED_WEB_RESEARCH_LEADS:
        errors.append(
            f"web research leads changed: {report['web_research_leads']} != {EXPECTED_WEB_RESEARCH_LEADS}"
        )
    if report["seeded_vendors"] != EXPECTED_SEEDED_VENDORS:
        errors.append(
            f"seeded vendor count changed: {report['seeded_vendors']} != {EXPECTED_SEEDED_VENDORS}"
        )
    if report["reconciled_unique_businesses"] != EXPECTED_UNIQUE_BUSINESSES:
        errors.append(
            "reconciled unique-business count "
            f"{report['reconciled_unique_businesses']} != {EXPECTED_UNIQUE_BUSINESSES}"
        )
    if report["delta_vs_326"] != 2:
        errors.append(f"expected the documented +2 branch delta, got {report['delta_vs_326']}")
    return errors


def main() -> int:
    report = build_report()
    print(json.dumps(report, indent=2))
    errors = verify(report)
    if errors:
        print("\nRECONCILIATION FAILED")
        for error in errors:
            print(f" - {error}")
        return 1
    print("\nRECONCILIATION OK")
    print(
        "326 unique businesses = 272 original + 49 unique research "
        "(54 workbook rows minus 3 exact duplicates minus 2 extra Safi branches) + 5 web leads."
    )
    print("328 seeded vendors keeps the 3 Safi Steel Traders branches as location-specific records.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
