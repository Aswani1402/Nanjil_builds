from typing import Optional, List
from fastapi import APIRouter, Depends, Query, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import or_

from packages.db.session import get_db
from packages.db.models import Category, Subcategory, Material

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
