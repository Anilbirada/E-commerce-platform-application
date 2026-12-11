"""Clean existing customer-facing descriptions in dev_ecommerce.db so no internal source strings appear on storefront."""
from sqlalchemy import select
from app.core.database import SessionLocal
from app.models.catalogue import Product


def main():
    db = SessionLocal()
    try:
        prods = db.execute(select(Product)).scalars().all()
        updated = 0
        for p in prods:
            brand_name = p.brand.name if p.brand else (p.manufacturer or "Retail")
            pack = p.pack_size or "Standard Pack"
            if p.short_description and "Source:" in p.short_description:
                p.short_description = f"Genuine {brand_name} • {pack}. Available for home delivery & store pickup."
                updated += 1
            if p.description and ("Online reference price" in p.description or "verified on" in p.description):
                p.description = f"{p.name} by {brand_name} ({pack}). Quality retail product with transparent pricing (MRP ₹{p.mrp}) and convenient store pickup or local delivery."
        db.commit()
        print(f"Cleaned {updated} product descriptions.")
    finally:
        db.close()


if __name__ == "__main__":
    main()
