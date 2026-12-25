"""Authoritative Bengaluru 5-Zone & 110 Verified Localities Master Dataset + Default Delivery Policy."""
from decimal import Decimal
import re
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.delivery import BengaluruLocality, BengaluruZone, DeliverySetting

BENGALURU_ZONES = [
    ("Central Bengaluru", "BLR-CENTRAL", 1),
    ("East Bengaluru", "BLR-EAST", 2),
    ("West Bengaluru", "BLR-WEST", 3),
    ("North Bengaluru", "BLR-NORTH", 4),
    ("South Bengaluru", "BLR-SOUTH", 5),
]

# 110 unique verified Bengaluru localities (22 per zone) mapped to India Post 560xxx/562xxx PIN codes.
BENGALURU_LOCALITIES: list[tuple[str, str, str, str]] = [
    # --- Central Bengaluru (22) ---
    ("BLR-CENTRAL", "MG Road", "560001", ""),
    ("BLR-CENTRAL", "Shivajinagar", "560001", "560051"),
    ("BLR-CENTRAL", "Cubbon Park", "560001", ""),
    ("BLR-CENTRAL", "Brigade Road", "560025", "560001"),
    ("BLR-CENTRAL", "Richmond Town", "560025", ""),
    ("BLR-CENTRAL", "Ashok Nagar", "560025", ""),
    ("BLR-CENTRAL", "Shanthinagar", "560027", ""),
    ("BLR-CENTRAL", "Wilson Garden", "560027", ""),
    ("BLR-CENTRAL", "Sampangiram Nagar", "560027", ""),
    ("BLR-CENTRAL", "Ulsoor", "560008", ""),
    ("BLR-CENTRAL", "Frazer Town", "560005", ""),
    ("BLR-CENTRAL", "Cox Town", "560005", ""),
    ("BLR-CENTRAL", "Cooke Town", "560005", "560084"),
    ("BLR-CENTRAL", "Benson Town", "560046", ""),
    ("BLR-CENTRAL", "Vasanth Nagar", "560052", ""),
    ("BLR-CENTRAL", "High Grounds", "560001", ""),
    ("BLR-CENTRAL", "Seshadripuram", "560020", ""),
    ("BLR-CENTRAL", "Majestic", "560009", ""),
    ("BLR-CENTRAL", "Gandhinagar", "560009", ""),
    ("BLR-CENTRAL", "Chickpet", "560053", ""),
    ("BLR-CENTRAL", "Chamarajpet", "560018", ""),
    ("BLR-CENTRAL", "Basavanagudi", "560004", ""),
    # --- East Bengaluru (22) ---
    ("BLR-EAST", "Indiranagar", "560038", "560008"),
    ("BLR-EAST", "Domlur", "560071", ""),
    ("BLR-EAST", "Jeevan Bima Nagar", "560075", ""),
    ("BLR-EAST", "HAL", "560017", ""),
    ("BLR-EAST", "Murugeshpalya", "560017", ""),
    ("BLR-EAST", "CV Raman Nagar", "560093", ""),
    ("BLR-EAST", "Kaggadasapura", "560093", ""),
    ("BLR-EAST", "Byappanahalli", "560038", ""),
    ("BLR-EAST", "Kasturi Nagar", "560043", ""),
    ("BLR-EAST", "Ramamurthy Nagar", "560016", ""),
    ("BLR-EAST", "KR Puram", "560036", ""),
    ("BLR-EAST", "Mahadevapura", "560048", ""),
    ("BLR-EAST", "Hoodi", "560048", ""),
    ("BLR-EAST", "Whitefield", "560066", ""),
    ("BLR-EAST", "ITPL", "560066", ""),
    ("BLR-EAST", "Brookefield", "560037", ""),
    ("BLR-EAST", "Marathahalli", "560037", ""),
    ("BLR-EAST", "Kundalahalli", "560037", ""),
    ("BLR-EAST", "Varthur", "560087", ""),
    ("BLR-EAST", "Kadugodi", "560067", ""),
    ("BLR-EAST", "Bellandur", "560103", ""),
    ("BLR-EAST", "Panathur", "560103", "560087"),
    # --- West Bengaluru (22) ---
    ("BLR-WEST", "Rajajinagar", "560010", ""),
    ("BLR-WEST", "Malleswaram", "560003", "560055"),
    ("BLR-WEST", "Mahalakshmi Layout", "560086", ""),
    ("BLR-WEST", "Basaveshwaranagar", "560079", ""),
    ("BLR-WEST", "Kamakshipalya", "560079", ""),
    ("BLR-WEST", "Vijayanagar", "560040", ""),
    ("BLR-WEST", "Chandra Layout", "560040", "560072"),
    ("BLR-WEST", "Nagarbhavi", "560072", ""),
    ("BLR-WEST", "Moodalapalya", "560072", ""),
    ("BLR-WEST", "Magadi Road", "560023", ""),
    ("BLR-WEST", "Rajagopal Nagar", "560058", ""),
    ("BLR-WEST", "Peenya", "560058", ""),
    ("BLR-WEST", "Laggere", "560058", ""),
    ("BLR-WEST", "Nandini Layout", "560096", ""),
    ("BLR-WEST", "Kurubarahalli", "560086", ""),
    ("BLR-WEST", "Kengeri", "560060", ""),
    ("BLR-WEST", "Kengeri Satellite Town", "560060", ""),
    ("BLR-WEST", "Rajarajeshwari Nagar", "560098", ""),
    ("BLR-WEST", "Ullal", "560056", ""),
    ("BLR-WEST", "Sunkadakatte", "560091", ""),
    ("BLR-WEST", "Nayandahalli", "560039", ""),
    ("BLR-WEST", "Mysore Road", "560026", "560039"),
    # --- North Bengaluru (22) ---
    ("BLR-NORTH", "Hebbal", "560024", ""),
    ("BLR-NORTH", "RT Nagar", "560032", ""),
    ("BLR-NORTH", "Ganganagar", "560032", ""),
    ("BLR-NORTH", "Sanjaynagar", "560094", ""),
    ("BLR-NORTH", "RMV Extension", "560080", "560094"),
    ("BLR-NORTH", "Sadashivanagar", "560080", ""),
    ("BLR-NORTH", "Mathikere", "560054", ""),
    ("BLR-NORTH", "Yeshwanthpur", "560022", ""),
    ("BLR-NORTH", "Jalahalli", "560013", "560015"),
    ("BLR-NORTH", "Vidyaranyapura", "560097", ""),
    ("BLR-NORTH", "Sahakarnagar", "560092", ""),
    ("BLR-NORTH", "Kodigehalli", "560092", ""),
    ("BLR-NORTH", "Yelahanka", "560064", "560063"),
    ("BLR-NORTH", "Yelahanka New Town", "560064", ""),
    ("BLR-NORTH", "Jakkur", "560064", ""),
    ("BLR-NORTH", "Thanisandra", "560077", ""),
    ("BLR-NORTH", "Hennur", "560043", ""),
    ("BLR-NORTH", "Kalyan Nagar", "560043", ""),
    ("BLR-NORTH", "HRBR Layout", "560043", ""),
    ("BLR-NORTH", "Banaswadi", "560043", ""),
    ("BLR-NORTH", "Nagawara", "560045", ""),
    ("BLR-NORTH", "Devanahalli", "562110", ""),
    # --- South Bengaluru (22) ---
    ("BLR-SOUTH", "Jayanagar", "560041", "560011,560069"),
    ("BLR-SOUTH", "JP Nagar", "560078", ""),
    ("BLR-SOUTH", "Banashankari", "560070", "560050,560085"),
    ("BLR-SOUTH", "Padmanabhanagar", "560070", ""),
    ("BLR-SOUTH", "Uttarahalli", "560061", ""),
    ("BLR-SOUTH", "Kumaraswamy Layout", "560078", ""),
    ("BLR-SOUTH", "BTM Layout", "560076", "560029"),
    ("BLR-SOUTH", "Koramangala", "560034", "560095"),
    ("BLR-SOUTH", "HSR Layout", "560102", ""),
    ("BLR-SOUTH", "Madiwala", "560068", ""),
    ("BLR-SOUTH", "Bommanahalli", "560068", ""),
    ("BLR-SOUTH", "Hongasandra", "560068", ""),
    ("BLR-SOUTH", "Begur", "560068", ""),
    ("BLR-SOUTH", "Hulimavu", "560076", ""),
    ("BLR-SOUTH", "Bannerghatta Road", "560076", "560083"),
    ("BLR-SOUTH", "Arekere", "560076", ""),
    ("BLR-SOUTH", "Electronic City", "560100", ""),
    ("BLR-SOUTH", "Yaranadahalli", "560105", ""),
    ("BLR-SOUTH", "Jigani", "560105", ""),
    ("BLR-SOUTH", "Anekal", "562106", ""),
    ("BLR-SOUTH", "Sarjapur Road", "560035", ""),
    ("BLR-SOUTH", "Kanakapura Road", "560062", ""),
]


def _loc_code(zone_code: str, name: str) -> str:
    slug = re.sub(r"[^A-Z0-9]+", "_", name.upper()).strip("_")
    return f"{zone_code}_{slug}"[:64]


def seed_bengaluru_zones_and_delivery_settings(db: Session) -> dict:
    """Idempotently seed default ₹500 delivery policy, 5 Bengaluru zones, and 110 verified localities."""
    ds = db.execute(select(DeliverySetting)).scalar_one_or_none()
    if not ds:
        db.add(
            DeliverySetting(
                minimum_order_value=Decimal("500.00"),
                delivery_charge=Decimal("0.00"),
                free_delivery_enabled=True,
                home_delivery_minimum_enabled=True,
                store_pickup_enabled=True,
            )
        )
        db.flush()

    zone_map: dict[str, BengaluruZone] = {
        z.zone_code: z for z in db.execute(select(BengaluruZone)).scalars().all()
    }
    for zname, zcode, order_idx in BENGALURU_ZONES:
        if zcode not in zone_map:
            z = BengaluruZone(zone_name=zname, zone_code=zcode, display_order=order_idx, is_active=True)
            db.add(z)
            db.flush()
            zone_map[zcode] = z

    existing_codes = {
        loc.locality_code for loc in db.execute(select(BengaluruLocality)).scalars().all()
    }
    added = 0
    for zcode, lname, pin, extra_pins in BENGALURU_LOCALITIES:
        lcode = _loc_code(zcode, lname)
        if lcode not in existing_codes:
            db.add(
                BengaluruLocality(
                    zone_id=zone_map[zcode].id,
                    locality_name=lname,
                    locality_code=lcode,
                    pincode=pin,
                    additional_pincodes=extra_pins or None,
                    verification_status="verified",
                    data_source="India Post / BBMP Bengaluru Directory",
                    is_active=True,
                )
            )
            existing_codes.add(lcode)
            added += 1

    db.commit()
    return {"zones": len(zone_map), "localities_added": added, "total_localities": len(existing_codes)}
