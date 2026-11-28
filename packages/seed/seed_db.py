"""
NanjilBuilds Database Seeder
Seeds 10 categories, 184 subcategories, 6,319 materials, and 272 vendors idempotently.
Also provisions default system organizations, roles, and initial demo project.
"""
import os
import sys

# Ensure project root is in sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))

import json
import hashlib
from packages.db.session import SessionLocal, init_db
from packages.db.models import (
    Organization, User, Category, Subcategory, Material,
    Vendor, VendorAlias, VendorCategoryMapping, Project
)

def hash_pw(password: str) -> str:
    """Deterministic hash for seeding"""
    return hashlib.sha256(password.encode()).hexdigest()

def seed_database():
    print("Initializing database tables...")
    init_db()

    db = SessionLocal()
    data_dir = os.path.join(os.path.dirname(__file__), "data")

    try:
        # 1. Seed Organizations
        admin_org = db.query(Organization).filter(Organization.slug == "nanjilbuilds-platform").first()
        if not admin_org:
            admin_org = Organization(
                id="org_admin_001",
                name="NanjilBuilds Platform Admin",
                slug="nanjilbuilds-platform",
                org_type="admin"
            )
            db.add(admin_org)

        builder_org = db.query(Organization).filter(Organization.slug == "kanyakumari-builders").first()
        if not builder_org:
            builder_org = Organization(
                id="org_bld_001",
                name="Kanyakumari Builders & Infra Ltd",
                slug="kanyakumari-builders",
                org_type="builder"
            )
            db.add(builder_org)

        vendor_org = db.query(Organization).filter(Organization.slug == "a-one-hollow-bricks").first()
        if not vendor_org:
            vendor_org = Organization(
                id="org_vnd_001",
                name="A One Hollow Bricks & Materials",
                slug="a-one-hollow-bricks",
                org_type="vendor"
            )
            db.add(vendor_org)

        db.commit()

        # 2. Seed Users
        admin_user = db.query(User).filter(User.email == "admin@nanjilbuilds.in").first()
        if not admin_user:
            admin_user = User(
                id="usr_admin_001",
                org_id=admin_org.id,
                email="admin@nanjilbuilds.in",
                phone="9876543210",
                hashed_password=hash_pw("Admin@Nanjil2026"),
                full_name="Platform Administrator",
                role="admin",
                is_active=True,
                is_verified=True
            )
            db.add(admin_user)

        buyer_user = db.query(User).filter(User.email == "buyer@kbuilders.in").first()
        if not buyer_user:
            buyer_user = User(
                id="usr_buyer_001",
                org_id=builder_org.id,
                email="buyer@kbuilders.in",
                phone="9840112233",
                hashed_password=hash_pw("Buyer@Kbuild2026"),
                full_name="Senthil Kumar (Procurement Head)",
                role="buyer",
                is_active=True,
                is_verified=True
            )
            db.add(buyer_user)

        approver_user = db.query(User).filter(User.email == "approver@kbuilders.in").first()
        if not approver_user:
            approver_user = User(
                id="usr_appr_001",
                org_id=builder_org.id,
                email="approver@kbuilders.in",
                phone="9840998877",
                hashed_password=hash_pw("Approve@Kbuild2026"),
                full_name="M. Rajasekaran (Managing Director)",
                role="approver",
                is_active=True,
                is_verified=True
            )
            db.add(approver_user)

        vendor_user = db.query(User).filter(User.email == "vendor@aonebricks.com").first()
        if not vendor_user:
            vendor_user = User(
                id="usr_vend_001",
                org_id=vendor_org.id,
                email="vendor@aonebricks.com",
                phone="9629628252",
                hashed_password=hash_pw("Vendor@AOne2026"),
                full_name="Arunachalam (Managing Partner)",
                role="vendor_admin",
                is_active=True,
                is_verified=True
            )
            db.add(vendor_user)

        # 3. Seed Default Project
        project = db.query(Project).filter(Project.project_code == "PRJ-NGL-001").first()
        if not project:
            project = Project(
                id="prj_ngl_001",
                org_id=builder_org.id,
                name="Nagercoil Commercial Complex",
                project_code="PRJ-NGL-001",
                site_address="Plot 14, Asaripallam Road, Vadasery, Nagercoil",
                town="Nagercoil",
                pincode="629001",
                budget_paise=2500000000, # ₹2.5 Crore
                status="active"
            )
            db.add(project)

        db.commit()

        # 4. Seed Categories & Subcategories
        with open(os.path.join(data_dir, "categories.json"), encoding="utf-8") as f:
            categories_data = json.load(f)
        for cat in categories_data:
            existing_cat = db.query(Category).filter(Category.id == cat["id"]).first()
            if not existing_cat:
                db.add(Category(
                    id=cat["id"],
                    name=cat["name"],
                    slug=cat["slug"]
                ))
        db.commit()

        with open(os.path.join(data_dir, "subcategories.json"), encoding="utf-8") as f:
            subcategories_data = json.load(f)
        for sub in subcategories_data:
            existing_sub = db.query(Subcategory).filter(Subcategory.id == sub["id"]).first()
            if not existing_sub:
                db.add(Subcategory(
                    id=sub["id"],
                    category_id=sub["category_id"],
                    name=sub["name"],
                    slug=sub["slug"]
                ))
        db.commit()

        # 5. Seed Materials (6,319 items in bulk)
        material_count = db.query(Material).count()
        if material_count < 6319:
            print(f"Current materials count ({material_count}) < 6319. Ingesting full materials list...")
            with open(os.path.join(data_dir, "materials.json"), encoding="utf-8") as f:
                materials_data = json.load(f)
            
            # Map subcategory name to id
            sub_map = {s.name: s.id for s in db.query(Subcategory).all()}
            cat_map = {c.name: c.id for c in db.query(Category).all()}

            mat_objects = []
            for m in materials_data:
                sub_id = m.get("subcategory_id") or sub_map.get(m.get("subcategory_name"))
                cat_id = m.get("category_id")
                if not cat_id and sub_id:
                    sub_obj = db.query(Subcategory).filter(Subcategory.id == sub_id).first()
                    cat_id = sub_obj.category_id if sub_obj else None

                mat_objects.append(Material(
                    id=m["id"],
                    category_id=cat_id,
                    subcategory_id=sub_id,
                    name=m["name"],
                    spec=m.get("spec"),
                    unit=m.get("unit") or "Unit"
                ))

            # Bulk insert in batches of 1000
            batch_size = 1000
            for i in range(0, len(mat_objects), batch_size):
                batch = mat_objects[i:i + batch_size]
                db.bulk_save_objects(batch)
                db.commit()
                print(f"  Inserted materials {i} to {i + len(batch)}")

        # 6. Seed Vendors (272 vendors)
        vendor_count = db.query(Vendor).count()
        if vendor_count < 272:
            print(f"Current vendors count ({vendor_count}) < 272. Ingesting full vendor directory...")
            with open(os.path.join(data_dir, "vendors.json"), encoding="utf-8") as f:
                vendors_data = json.load(f)

            for v in vendors_data:
                existing_v = db.query(Vendor).filter(Vendor.id == v["id"]).first()
                if not existing_v:
                    vnd = Vendor(
                        id=v["id"],
                        name=v["name"],
                        phone=v["phone"],
                        contact_person=v.get("contact_person"),
                        address=v.get("address"),
                        raw_town=v.get("raw_town"),
                        town=v["town"],
                        pincode=v["pincode"],
                        district=v["district"],
                        state=v["state"],
                        products_summary=v.get("products_summary"),
                        source_url=v.get("source_url"),
                        verification_status=(v.get("verification_status") or "unverified")[:50],
                        is_verified=False,
                        whatsapp_opt_in=False
                    )
                    db.add(vnd)
                    db.flush()

                    # Add category mapping
                    db.add(VendorCategoryMapping(
                        vendor_id=vnd.id,
                        category_name=v.get("category_name", "General"),
                        subcategory_name=v.get("subcategory_name", "General")
                    ))
            db.commit()

        # 7. Seed Vendor Cross-Reference Aliases (70 vendors with 180 alias mappings)
        alias_file = os.path.join(data_dir, "vendor_aliases.json")
        if os.path.exists(alias_file):
            vendor_map = {v.name: v.id for v in db.query(Vendor).all()}
            with open(alias_file, encoding="utf-8") as f:
                aliases_data = json.load(f)

            alias_count = db.query(VendorAlias).count()
            if alias_count < len(aliases_data):
                print(f"Current vendor aliases count ({alias_count}) < {len(aliases_data)}. Ingesting vendor aliases...")
                for item in aliases_data:
                    v_name = item.get("vendor_name")
                    v_id = vendor_map.get(v_name)
                    if v_id:
                        exists = db.query(VendorAlias).filter(
                            VendorAlias.vendor_id == v_id,
                            VendorAlias.alias_target == item["alias"]
                        ).first()
                        if not exists:
                            db.add(VendorAlias(
                                vendor_id=v_id,
                                vendor_name=v_name,
                                alias_target=item["alias"],
                                category_name=item.get("category_name"),
                                subcategory_name=item.get("subcategory_name")
                            ))
                db.commit()

        # Final Verification
        final_cats = db.query(Category).count()
        final_subs = db.query(Subcategory).count()
        final_mats = db.query(Material).count()
        final_vnds = db.query(Vendor).count()
        final_aliases = db.query(VendorAlias).count()
        vendors_with_aliases = db.query(VendorAlias.vendor_id).distinct().count()

        print("\n=== DATABASE SEEDING VERIFICATION ===")
        print(f"Categories in DB:       {final_cats} (Expected: 10)")
        print(f"Subcategories in DB:    {final_subs} (Expected: 184)")
        print(f"Materials in DB:        {final_mats} (Expected: 6,319)")
        print(f"Vendors in DB:          {final_vnds} (Expected: 272)")
        print(f"Vendor Aliases in DB:   {final_aliases} (from {vendors_with_aliases} distinct vendors, Expected: 70 vendors)")
        print("Organizations:          ", db.query(Organization).count())
        print("Users:                  ", db.query(User).count())
        print("Projects:               ", db.query(Project).count())
        print("=====================================\n")

    except Exception as e:
        db.rollback()
        raise e
    finally:
        db.close()

if __name__ == "__main__":
    seed_database()
