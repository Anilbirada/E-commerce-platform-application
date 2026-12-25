from decimal import Decimal
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Request, status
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
    stmt = select(StockMovement).order_by(StockMovement.id.desc()).limit(limit)
    if inventory_id:
        stmt = stmt.where(StockMovement.inventory_id == inventory_id)
    rows = db.execute(stmt).scalars().all()
    return {
        "movements": [
            {
                "id": m.id,
                "inventory_id": m.inventory_id,
                "movement_type": m.movement_type,
                "quantity_delta": m.quantity_delta,
                "balance_after": m.balance_after,
                "reference_type": m.reference_type,
                "reference_id": m.reference_id,
                "note": m.note,
                "created_at": m.created_at,
            }
            for m in rows
        ]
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
