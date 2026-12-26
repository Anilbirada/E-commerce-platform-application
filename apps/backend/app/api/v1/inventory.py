import csv
from decimal import Decimal
import io
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile, status
from fastapi.responses import Response
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.cache import cache_invalidate_prefix
from app.core.database import get_db
from app.core.deps import record_audit_log, require_permissions
from app.models.auth import User
from app.models.catalogue import Product, ProductVariant
from app.models.inventory import (
    GoodsReceipt,
    Inventory,
    PurchaseOrder,
    PurchaseOrderItem,
    StockLocation,
    StockMovement,
    Supplier,
)

router = APIRouter(tags=["Inventory & Purchasing"])


class StockAdjustRequest(BaseModel):
    inventory_id: int
    quantity_delta: int
    movement_type: str = "adjustment"
    note: Optional[str] = None


@router.get("/inventory")
def list_inventory(
    low_stock_only: bool = False,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("inventory:manage")),
):
    rows = db.execute(
        select(Inventory, Product, ProductVariant, StockLocation)
        .join(Product, Inventory.product_id == Product.id)
        .join(ProductVariant, Inventory.variant_id == ProductVariant.id)
        .join(StockLocation, Inventory.location_id == StockLocation.id)
    ).all()
    items = []
    for inv, prod, var, loc in rows:
        avail = inv.quantity_available
        if low_stock_only and avail > inv.reorder_level:
            continue
        items.append({
            "inventory_id": inv.id,
            "location": loc.name,
            "product_id": prod.id,
            "product_name": prod.name,
            "variant_id": var.id,
            "sku": var.sku,
            "variant_title": var.title,
            "quantity_on_hand": inv.quantity_on_hand,
            "quantity_reserved": inv.quantity_reserved,
            "quantity_available": avail,
            "reorder_level": inv.reorder_level,
            "is_low_stock": avail <= inv.reorder_level,
        })
    return {"items": items}


@router.post("/inventory/adjust")
def adjust_stock(
    payload: StockAdjustRequest,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("inventory:manage")),
):
    inv = db.execute(select(Inventory).where(Inventory.id == payload.inventory_id).with_for_update()).scalar_one_or_none()
    if not inv:
        raise HTTPException(status_code=404, detail="Inventory record not found.")
    new_qty = inv.quantity_on_hand + payload.quantity_delta
    if new_qty < 0 or (payload.quantity_delta < 0 and new_qty < inv.quantity_reserved):
        raise HTTPException(status_code=400, detail="Cannot reduce stock below reserved quantity.")
    inv.quantity_on_hand = new_qty
    db.add(StockMovement(
        inventory_id=inv.id,
        movement_type=payload.movement_type,
        quantity_delta=payload.quantity_delta,
        balance_after=new_qty,
        reference_type="manual_adjustment",
        note=payload.note,
        actor_user_id=admin.id,
    ))
    record_audit_log(db, admin.id, "inventory.adjust", "inventory", str(inv.id), payload.model_dump(), request)
    db.commit()
    cache_invalidate_prefix("products:public:")
    return {"inventory_id": inv.id, "quantity_on_hand": inv.quantity_on_hand, "quantity_available": inv.quantity_available}


class BulkStockItem(BaseModel):
    inventory_id: int
    set_quantity: Optional[int] = None
    quantity_delta: Optional[int] = None
    reorder_level: Optional[int] = None
    note: Optional[str] = None


class BulkStockRequest(BaseModel):
    items: List[BulkStockItem]


@router.post("/inventory/bulk-adjust")
def bulk_adjust_stock(
    payload: BulkStockRequest,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("inventory:manage")),
):
    """Bulk add/set stock and low-stock thresholds across multiple imported products atomically."""
    updated = []
    for row in payload.items:
        inv = db.execute(select(Inventory).where(Inventory.id == row.inventory_id).with_for_update()).scalar_one_or_none()
        if not inv:
            continue
        old_qty = inv.quantity_on_hand
        if row.set_quantity is not None:
            new_qty = row.set_quantity
            delta = new_qty - old_qty
        elif row.quantity_delta is not None:
            delta = row.quantity_delta
            new_qty = old_qty + delta
        else:
            delta = 0
            new_qty = old_qty
        if new_qty < 0 or new_qty < inv.quantity_reserved:
            raise HTTPException(
                status_code=400,
                detail=f"Inventory #{inv.id}: stock ({new_qty}) cannot be negative or below reserved ({inv.quantity_reserved}).",
            )
        inv.quantity_on_hand = new_qty
        if row.reorder_level is not None and row.reorder_level >= 0:
            inv.reorder_level = row.reorder_level
        if delta != 0:
            db.add(StockMovement(
                inventory_id=inv.id,
                movement_type="bulk_adjustment",
                quantity_delta=delta,
                balance_after=new_qty,
                reference_type="bulk_stock_update",
                note=row.note or "Bulk Admin Stock Update",
                actor_user_id=admin.id,
            ))
        updated.append({"inventory_id": inv.id, "old_qty": old_qty, "new_qty": new_qty, "available": inv.quantity_available})
    record_audit_log(db, admin.id, "inventory.bulk_adjust", "inventory", "bulk", {"count": len(updated)}, request)
    db.commit()
    cache_invalidate_prefix("products:public:")
    return {"updated_count": len(updated), "items": updated}


@router.get("/inventory/movements")
def list_movements(
    inventory_id: Optional[int] = None,
    limit: int = 100,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("inventory:manage")),
):
    stmt = (
        select(StockMovement, Inventory, Product, ProductVariant)
        .join(Inventory, Inventory.id == StockMovement.inventory_id)
        .join(Product, Product.id == Inventory.product_id)
        .join(ProductVariant, ProductVariant.id == Inventory.variant_id)
        .order_by(StockMovement.id.desc())
        .limit(limit)
    )
    if inventory_id:
        stmt = stmt.where(StockMovement.inventory_id == inventory_id)
    rows = db.execute(stmt).all()
    return {
        "movements": [
            {
                "id": m.id,
                "inventory_id": m.inventory_id,
                "product_id": prod.id,
                "sku": var.sku,
                "product_name": prod.name,
                "variant_title": var.title,
                "previous_stock": m.balance_after - m.quantity_delta,
                "quantity_delta": m.quantity_delta,
                "quantity_added": m.quantity_delta if m.quantity_delta > 0 else 0,
                "quantity_removed": abs(m.quantity_delta) if m.quantity_delta < 0 else 0,
                "updated_stock": m.balance_after,
                "balance_after": m.balance_after,
                "movement_type": m.movement_type,
                "reference_type": m.reference_type,
                "reference_id": m.reference_id,
                "reason": m.note,
                "note": m.note,
                "admin_id": m.actor_user_id,
                "created_at": m.created_at,
            }
            for m, inv, prod, var in rows
        ]
    }


@router.get("/inventory/export-csv")
def export_inventory_csv(
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("inventory:manage")),
):
    rows = db.execute(
        select(Inventory, Product, ProductVariant, StockLocation)
        .join(Product, Product.id == Inventory.product_id)
        .join(ProductVariant, ProductVariant.id == Inventory.variant_id)
        .join(StockLocation, StockLocation.id == Inventory.location_id)
        .order_by(Product.sku.asc())
    ).all()
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow([
        "inventory_id",
        "sku",
        "product_name",
        "variant_title",
        "location",
        "current_on_hand",
        "reserved",
        "available",
        "reorder_level",
        "new_on_hand",
        "quantity_delta",
        "reason",
    ])
    for inv, prod, var, loc in rows:
        w.writerow([
            inv.id,
            var.sku,
            prod.name,
            var.title,
            loc.name,
            inv.quantity_on_hand,
            inv.quantity_reserved,
            inv.quantity_available,
            inv.reorder_level,
            inv.quantity_on_hand,
            "",
            "",
        ])
    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="adhya_inventory_report.csv"'},
    )


@router.post("/inventory/import-csv")
async def import_inventory_csv(
    request: Request,
    file: UploadFile = File(...),
    confirm: bool = Query(False),
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("inventory:manage")),
):
    raw = await file.read()
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = raw.decode("latin-1")

    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames or not any(f.strip().lower() in ("sku", "inventory_id") for f in reader.fieldnames):
        raise HTTPException(status_code=400, detail="CSV must include 'sku' or 'inventory_id' and 'new_on_hand' or 'quantity_delta'.")

    changes: List[Dict[str, Any]] = []
    errors: List[Dict[str, Any]] = []
    skipped = 0

    for row_idx, raw_row in enumerate(reader, start=2):
        row = {(k or "").strip().lower(): (v or "").strip() for k, v in raw_row.items()}
        inv_id_str = row.get("inventory_id", "")
        sku = row.get("sku", "")
        new_qty_str = row.get("new_on_hand", "")
        delta_str = row.get("quantity_delta", "")
        reorder_str = row.get("reorder_level", "")
        reason = row.get("reason", "") or "Admin CSV Stock Import"

        if not new_qty_str and not delta_str and not reorder_str:
            skipped += 1
            continue

        inv = None
        if inv_id_str.isdigit():
            inv = db.execute(select(Inventory).where(Inventory.id == int(inv_id_str)).with_for_update()).scalar_one_or_none()
        if not inv and sku:
            inv = db.execute(
                select(Inventory)
                .join(ProductVariant, ProductVariant.id == Inventory.variant_id)
                .where(ProductVariant.sku == sku)
                .with_for_update()
            ).scalar_one_or_none()
        if not inv:
            errors.append({"row": row_idx, "sku": sku or inv_id_str, "error": "Inventory record not found"})
            continue

        try:
            old_qty = inv.quantity_on_hand
            if delta_str:
                delta = int(delta_str)
                new_qty = old_qty + delta
            elif new_qty_str:
                new_qty = int(new_qty_str)
                delta = new_qty - old_qty
            else:
                new_qty = old_qty
                delta = 0
            new_reorder = int(reorder_str) if reorder_str else None
        except ValueError:
            errors.append({"row": row_idx, "sku": sku or str(inv.id), "error": "Invalid integer quantity"})
            continue

        if new_qty < 0 or new_qty < inv.quantity_reserved:
            errors.append({
                "row": row_idx,
                "sku": sku or str(inv.id),
                "error": f"Resulting stock ({new_qty}) cannot be negative or below reserved ({inv.quantity_reserved})",
            })
            continue
        if new_reorder is not None and new_reorder < 0:
            errors.append({"row": row_idx, "sku": sku or str(inv.id), "error": "Reorder level cannot be negative"})
            continue

        if delta == 0 and (new_reorder is None or new_reorder == inv.reorder_level):
            skipped += 1
            continue

        changes.append({
            "row": row_idx,
            "inventory_id": inv.id,
            "sku": sku or str(inv.id),
            "previous_stock": old_qty,
            "quantity_delta": delta,
            "updated_stock": new_qty,
            "reason": reason,
        })

        if confirm:
            inv.quantity_on_hand = new_qty
            if new_reorder is not None:
                inv.reorder_level = new_reorder
            if delta != 0:
                db.add(StockMovement(
                    inventory_id=inv.id,
                    movement_type="purchase_in" if delta > 0 else "adjustment",
                    quantity_delta=delta,
                    balance_after=new_qty,
                    reference_type="csv_stock_import",
                    note=reason,
                    actor_user_id=admin.id,
                ))

    if confirm and changes:
        record_audit_log(
            db,
            admin.id,
            "inventory.csv_import",
            "inventory",
            "csv_bulk",
            {"updated_count": len(changes), "error_count": len(errors)},
            request,
        )
        db.commit()
        cache_invalidate_prefix("products:public:")

    return {
        "confirmed": confirm,
        "affected_count": len(changes),
        "skipped_count": skipped,
        "error_count": len(errors),
        "errors": errors[:50],
        "changes": changes[:100],
    }


class SupplierCreate(BaseModel):
    name: str
    contact_person: Optional[str] = None
    phone: str
    email: Optional[str] = None
    gstin: Optional[str] = None
    address: Optional[str] = None


@router.get("/suppliers")
def list_suppliers(db: Session = Depends(get_db), _: User = Depends(require_permissions("purchases:manage"))):
    rows = db.execute(select(Supplier).order_by(Supplier.name)).scalars().all()
    return {"suppliers": [{"id": s.id, "name": s.name, "phone": s.phone, "email": s.email, "gstin": s.gstin} for s in rows]}


@router.post("/suppliers", status_code=status.HTTP_201_CREATED)
def create_supplier(
    payload: SupplierCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("purchases:manage")),
):
    sup = Supplier(**payload.model_dump())
    db.add(sup)
    db.commit()
    db.refresh(sup)
    return {"id": sup.id, "name": sup.name}


class PurchaseOrderItemIn(BaseModel):
    variant_id: int
    quantity_ordered: int
    unit_cost: Decimal


class PurchaseOrderCreate(BaseModel):
    supplier_id: int
    notes: Optional[str] = None
    items: List[PurchaseOrderItemIn]


@router.post("/purchases", status_code=status.HTTP_201_CREATED)
def create_purchase_order(
    payload: PurchaseOrderCreate,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("purchases:manage")),
):
    loc = db.execute(select(StockLocation).where(StockLocation.is_primary == True)).scalar_one_or_none()
    if not loc:
        raise HTTPException(status_code=400, detail="Primary stock location missing.")
    total = sum(i.unit_cost * i.quantity_ordered for i in payload.items)
    po = PurchaseOrder(
        po_number=f"PO-{int(total)}-{len(payload.items)}-{admin.id}",
        supplier_id=payload.supplier_id,
        location_id=loc.id,
        status="ordered",
        total_amount=total,
        notes=payload.notes,
        created_by_id=admin.id,
    )
    db.add(po)
    db.flush()
    import time
    po.po_number = f"PO-{int(time.time())}-{po.id}"
    for item in payload.items:
        db.add(PurchaseOrderItem(purchase_order_id=po.id, **item.model_dump()))
    db.commit()
    return {"id": po.id, "po_number": po.po_number, "total_amount": float(po.total_amount)}


@router.post("/purchases/{po_id}/receive")
def receive_purchase_order(
    po_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("purchases:manage")),
):
    po = db.get(PurchaseOrder, po_id)
    if not po:
        raise HTTPException(status_code=404, detail="Purchase order not found.")
    if po.status == "received":
        raise HTTPException(status_code=400, detail="Purchase order already received.")

    items = db.execute(select(PurchaseOrderItem).where(PurchaseOrderItem.purchase_order_id == po.id)).scalars().all()
    for item in items:
        qty_to_receive = item.quantity_ordered - item.quantity_received
        if qty_to_receive <= 0:
            continue
        inv = db.execute(
            select(Inventory).where(Inventory.location_id == po.location_id, Inventory.variant_id == item.variant_id).with_for_update()
        ).scalar_one_or_none()
        if not inv:
            var = db.get(ProductVariant, item.variant_id)
            inv = Inventory(location_id=po.location_id, product_id=var.product_id, variant_id=var.id, quantity_on_hand=0, quantity_reserved=0)
            db.add(inv)
            db.flush()
        inv.quantity_on_hand += qty_to_receive
        item.quantity_received += qty_to_receive
        db.add(StockMovement(
            inventory_id=inv.id,
            movement_type="purchase_in",
            quantity_delta=qty_to_receive,
            balance_after=inv.quantity_on_hand,
            reference_type="purchase_order",
            reference_id=str(po.id),
            note=f"Received PO {po.po_number}",
            actor_user_id=admin.id,
        ))
    po.status = "received"
    db.add(GoodsReceipt(purchase_order_id=po.id, received_by_id=admin.id))
    db.commit()
    return {"message": "Stock received and ledger updated", "po_number": po.po_number}
