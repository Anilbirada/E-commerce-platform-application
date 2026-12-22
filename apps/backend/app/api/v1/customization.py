from decimal import Decimal
import secrets
from typing import Any, Dict, Optional
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.database import get_db
from app.core.deps import get_current_user, require_permissions
from app.core.storage import ALLOWED_ARTWORK_EXTENSIONS, save_uploaded_file
from app.models.auth import User
from app.models.services import (
    CustomizationApproval,
    CustomizationArtwork,
    CustomizationProject,
    CustomizationTemplate,
)

router = APIRouter(prefix="/customization", tags=["Customized Gifts Studio"])


@router.get("/templates")
def list_templates(db: Session = Depends(get_db)):
    rows = db.execute(select(CustomizationTemplate).where(CustomizationTemplate.is_active == True)).scalars().all()
    return {
        "templates": [
            {
                "id": t.id,
                "product_type": t.product_type,
                "name": t.name,
                "base_price": float(t.base_price),
                "available_colors": t.available_colors,
                "available_sizes": t.available_sizes,
                "canvas_config": t.canvas_config,
            }
            for t in rows
        ]
    }


class TemplateUpdate(BaseModel):
    name: Optional[str] = None
    base_price: Optional[Decimal] = None
    is_active: Optional[bool] = None


@router.patch("/admin/templates/{template_id}")
def admin_update_template(
    template_id: int,
    payload: TemplateUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("customization:manage")),
):
    tmpl = db.get(CustomizationTemplate, template_id)
    if not tmpl:
        raise HTTPException(status_code=404, detail="Customization template not found.")
    updates = payload.model_dump(exclude_unset=True)
    if "base_price" in updates and updates["base_price"] is not None and updates["base_price"] < 0:
        raise HTTPException(status_code=400, detail="Base price cannot be negative.")
    for k, v in updates.items():
        setattr(tmpl, k, v)
    db.commit()
    db.refresh(tmpl)
    return {"id": tmpl.id, "name": tmpl.name, "base_price": float(tmpl.base_price), "is_active": tmpl.is_active}


class ProjectCreate(BaseModel):
    template_id: int
    selected_color: str
    selected_size: str
    quantity: int = Field(default=1, ge=1, le=1000)
    design_state: Dict[str, Any] = Field(default_factory=dict)
    preview_disclaimer_accepted: bool = True


@router.post("/projects", status_code=status.HTTP_201_CREATED)
def create_project(payload: ProjectCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    tmpl = db.get(CustomizationTemplate, payload.template_id)
    if not tmpl:
        raise HTTPException(status_code=404, detail="Customization template not found.")
    proj = CustomizationProject(
        project_number=f"CST-{secrets.token_hex(4).upper()}",
        user_id=user.id,
        template_id=tmpl.id,
        selected_color=payload.selected_color,
        selected_size=payload.selected_size,
        quantity=payload.quantity,
        design_state=payload.design_state,
        preview_disclaimer_accepted=payload.preview_disclaimer_accepted,
        quoted_price=(tmpl.base_price * payload.quantity).quantize(Decimal("0.01")),
        status="submitted",
    )
    db.add(proj)
    db.flush()
    proj.project_number = f"CST-{proj.id:06d}"
    db.commit()
    return {
        "id": proj.id,
        "project_number": proj.project_number,
        "quoted_price": float(proj.quoted_price),
        "status": proj.status,
    }


@router.post("/projects/{project_id}/artwork")
async def upload_artwork(
    project_id: int,
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    proj = db.get(CustomizationProject, project_id)
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found.")
    if not user.is_staff and proj.user_id != user.id:
        raise HTTPException(status_code=403, detail="Not authorized.")
    storage_key, sha256, _ = await save_uploaded_file(
        file, folder="customization", allowed_extensions=ALLOWED_ARTWORK_EXTENSIONS, is_private=True
    )
    art = CustomizationArtwork(
        project_id=proj.id,
        original_filename=file.filename or "artwork",
        storage_key=storage_key,
        sha256_hash=sha256,
    )
    db.add(art)
    db.commit()
    db.refresh(art)
    return {"id": art.id, "filename": art.original_filename}


@router.get("/projects")
def list_my_projects(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.execute(
        select(CustomizationProject).options(selectinload(CustomizationProject.artworks)).where(CustomizationProject.user_id == user.id).order_by(CustomizationProject.id.desc())
    ).scalars().all()
    return {
        "projects": [
            {
                "id": p.id,
                "project_number": p.project_number,
                "template_id": p.template_id,
                "selected_color": p.selected_color,
                "selected_size": p.selected_size,
                "quantity": p.quantity,
                "quoted_price": float(p.quoted_price) if p.quoted_price else None,
                "status": p.status,
                "created_at": p.created_at,
            }
            for p in rows
        ]
    }


class ApprovalDecision(BaseModel):
    decision: str  # approved | revision_requested | in_production | completed
    quoted_price: Optional[Decimal] = None
    comments: Optional[str] = None


@router.post("/staff/projects/{project_id}/review")
def review_project(
    project_id: int,
    payload: ApprovalDecision,
    db: Session = Depends(get_db),
    staff: User = Depends(require_permissions("customization:manage")),
):
    proj = db.get(CustomizationProject, project_id)
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found.")
    proj.status = payload.decision
    if payload.quoted_price is not None:
        proj.quoted_price = payload.quoted_price
    db.add(CustomizationApproval(
        project_id=proj.id,
        reviewer_id=staff.id,
        decision=payload.decision,
        comments=payload.comments,
    ))
    db.commit()
    return {"id": proj.id, "status": proj.status}
