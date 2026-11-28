from typing import Optional, List
from fastapi import APIRouter, Depends, Query, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import or_

from packages.db.session import get_db
from packages.db.models import (
    Category, Subcategory, Material,
    Vendor, VendorCategoryMapping, VendorAlias
)

router = APIRouter(prefix="/catalogue", tags=["Materials Catalogue"])

@router.get("/categories")
def list_categories(db: Session = Depends(get_db)):
    """List all 10 canonical construction categories with subcategory counts"""
    categories = db.query(Category).order_by(Category.id).all()
    results = []
    for cat in categories:
        sub_count = db.query(Subcategory).filter(Subcategory.category_id == cat.id).count()
        mat_count = db.query(Material).filter(Material.category_id == cat.id).count()
        results.append({
            "id": cat.id,
            "name": cat.name,
            "slug": cat.slug,
            "subcategories_count": sub_count,
            "materials_count": mat_count
        })
    return results

@router.get("/categories/{category_id}/subcategories")
def list_subcategories(category_id: str, db: Session = Depends(get_db)):
    """List subcategories for a given category"""
    subcats = db.query(Subcategory).filter(Subcategory.category_id == category_id).order_by(Subcategory.name).all()
    results = []
    for sub in subcats:
        mat_count = db.query(Material).filter(Material.subcategory_id == sub.id).count()
        results.append({
            "id": sub.id,
            "category_id": sub.category_id,
            "name": sub.name,
            "slug": sub.slug,
            "materials_count": mat_count
        })
    return results

@router.get("/materials")
def search_materials(
    q: Optional[str] = Query(None, description="Search query across material name and specs"),
    category_id: Optional[str] = Query(None, description="Filter by category ID"),
    subcategory_id: Optional[str] = Query(None, description="Filter by subcategory ID"),
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db)
):
    """Search and paginate across the 6,319 canonical material items"""
    query = db.query(Material)

    if category_id:
        query = query.filter(Material.category_id == category_id)
    if subcategory_id:
        query = query.filter(Material.subcategory_id == subcategory_id)
    if q:
        search_pattern = f"%{q.strip()}%"
        query = query.filter(or_(
            Material.name.ilike(search_pattern),
            Material.spec.ilike(search_pattern)
        ))

    total = query.count()
    items = query.order_by(Material.id).offset((page - 1) * limit).limit(limit).all()

    subcat_ids = list({m.subcategory_id for m in items if m.subcategory_id})
    subcats = {s.id: s.name for s in db.query(Subcategory.id, Subcategory.name).filter(Subcategory.id.in_(subcat_ids)).all()} if subcat_ids else {}

    return {
        "total": total,
        "page": page,
        "limit": limit,
        "pages": (total + limit - 1) // limit,
        "items": [
            {
                "id": m.id,
                "category_id": m.category_id,
                "subcategory_id": m.subcategory_id,
                "subcategory_name": subcats.get(m.subcategory_id, "General"),
                "name": m.name,
                "spec": m.spec,
                "unit": m.unit
            } for m in items
        ]
    }

@router.get("/materials/{material_id}")
def get_material(material_id: str, db: Session = Depends(get_db)):
    m = db.query(Material).filter(Material.id == material_id).first()
    if not m:
        raise HTTPException(status_code=404, detail="Material not found")
    cat = db.query(Category).filter(Category.id == m.category_id).first()
    sub = db.query(Subcategory).filter(Subcategory.id == m.subcategory_id).first()
    return {
        "id": m.id,
        "name": m.name,
        "spec": m.spec,
        "unit": m.unit,
        "category": {"id": cat.id, "name": cat.name} if cat else None,
        "subcategory": {"id": sub.id, "name": sub.name} if sub else None
    }

@router.get("/materials/{material_id}/vendors")
def get_material_vendors(material_id: str, db: Session = Depends(get_db)):
    """
    Retrieve vendors supplying or matching a specific material.
    Supports:
    1. Subcategory match using existing vendor_categories.
    2. Alias match using existing vendor_aliases.
    3. Keyword candidate match using vendors.products_summary.

    Distinguishes match types:
    - subcategory_match ("Subcategory Match")
    - alias_match ("Alias Cross-Reference")
    - keyword_candidate ("Keyword Candidate")

    Prevents duplicate vendor cards by aggregating match reasons.
    Preserves exact verification status without promoting unverified vendors.
    """
    material = db.query(Material).filter(Material.id == material_id).first()
    if not material:
        raise HTTPException(status_code=404, detail="Material not found")

    subcategory = db.query(Subcategory).filter(Subcategory.id == material.subcategory_id).first()
    category = db.query(Category).filter(Category.id == material.category_id).first()

    subcat_name = subcategory.name if subcategory else ""
    cat_name = category.name if category else ""

    # Dictionary to collect unique vendors: vendor_id -> vendor dict with match reasons
    matched_vendors = {}

    # 1. Method 1: Subcategory match
    if subcat_name:
        vcm_records = db.query(VendorCategoryMapping).filter(
            VendorCategoryMapping.subcategory_name.ilike(subcat_name)
        ).all()
        for vcm in vcm_records:
            vendor = db.query(Vendor).filter(Vendor.id == vcm.vendor_id).first()
            if vendor:
                if vendor.id not in matched_vendors:
                    matched_vendors[vendor.id] = {
                        "vendor": vendor,
                        "match_types": ["subcategory_match"],
                        "match_explanations": [f"Matches catalogue subcategory '{subcat_name}'"]
                    }
                else:
                    if "subcategory_match" not in matched_vendors[vendor.id]["match_types"]:
                        matched_vendors[vendor.id]["match_types"].append("subcategory_match")
                        matched_vendors[vendor.id]["match_explanations"].append(f"Matches catalogue subcategory '{subcat_name}'")

    # 2. Method 2: Alias match
    # Look for aliases pointing to this category/subcategory
    if subcat_name or cat_name:
        alias_query = db.query(VendorAlias)
        conditions = []
        if subcat_name:
            conditions.append(VendorAlias.subcategory_name.ilike(f"%{subcat_name}%"))
            conditions.append(VendorAlias.alias_target.ilike(f"%{subcat_name}%"))
        if conditions:
            alias_matches = alias_query.filter(or_(*conditions)).all()
            for al in alias_matches:
                vendor = db.query(Vendor).filter(Vendor.id == al.vendor_id).first()
                if vendor:
                    explanation = f"Cross-referenced via alias target '{al.alias_target}'"
                    if vendor.id not in matched_vendors:
                        matched_vendors[vendor.id] = {
                            "vendor": vendor,
                            "match_types": ["alias_match"],
                            "match_explanations": [explanation]
                        }
                    else:
                        if "alias_match" not in matched_vendors[vendor.id]["match_types"]:
                            matched_vendors[vendor.id]["match_types"].append("alias_match")
                            matched_vendors[vendor.id]["match_explanations"].append(explanation)

    # 3. Method 3: Keyword candidate match using vendors.products_summary
    # Tokenize meaningful words from material name (len >= 4, ignoring common words)
    import re
    keywords = [
        w.lower() for w in re.findall(r'[a-zA-Z0-9]+', material.name)
        if len(w) >= 4 and w.lower() not in {"unit", "standard", "grade", "with", "from", "size", "type"}
    ]

    if keywords:
        # Search vendors where products_summary contains any of the significant keywords
        summary_conditions = [Vendor.products_summary.ilike(f"%{kw}%") for kw in keywords[:3]]
        keyword_vendors = db.query(Vendor).filter(or_(*summary_conditions)).all()

        for vendor in keyword_vendors:
            # Determine which keywords matched
            matched_kws = [kw for kw in keywords if vendor.products_summary and kw in vendor.products_summary.lower()]
            if matched_kws:
                explanation = f"Products summary mentions keyword(s): {', '.join(matched_kws)}"
                if vendor.id not in matched_vendors:
                    matched_vendors[vendor.id] = {
                        "vendor": vendor,
                        "match_types": ["keyword_candidate"],
                        "match_explanations": [explanation]
                    }
                else:
                    if "keyword_candidate" not in matched_vendors[vendor.id]["match_types"]:
                        matched_vendors[vendor.id]["match_types"].append("keyword_candidate")
                        matched_vendors[vendor.id]["match_explanations"].append(explanation)

    # Format result list
    results = []
    # Rank ordering: subcategory_match first, then alias, then keyword_candidate
    def rank_vendor(item):
        types = item["match_types"]
        score = 0
        if "subcategory_match" in types:
            score += 10
        if "alias_match" in types:
            score += 5
        if "keyword_candidate" in types:
            score += 2
        return -score

    sorted_items = sorted(matched_vendors.values(), key=rank_vendor)

    for item in sorted_items:
        v = item["vendor"]
        # Primary match type displayed prominently
        primary_match = item["match_types"][0]
        results.append({
            "vendor_id": v.id,
            "name": v.name,
            "town": v.town,
            "district": v.district,
            "state": v.state,
            "pincode": v.pincode,
            "verification_status": v.verification_status,
            "is_verified": v.is_verified,
            "products_summary": v.products_summary,
            "match_type": primary_match,
            "match_types": item["match_types"],
            "match_explanation": "; ".join(item["match_explanations"]),
            "phone_masked": v.phone if v.is_verified else (v.phone[:4] + "******" if v.phone else "")
        })

    return {
        "material_id": material.id,
        "material_name": material.name,
        "subcategory_name": subcat_name,
        "total_matched": len(results),
        "vendors": results
    }
