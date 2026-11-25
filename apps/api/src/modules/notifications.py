import json
from typing import Optional
from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from packages.db.session import get_db
from packages.db.models import NotificationLog, Vendor
from apps.api.src.core.security import get_current_user, require_roles, log_audit_event

router = APIRouter(prefix="/notifications", tags=["Notifications & WhatsApp Assistant"])

class DispatchNotificationRequest(BaseModel):
    recipient_phone: str
    template_name: str
    vendor_id: Optional[str] = None
    parameters: dict

class WhatsAppWebhookEvent(BaseModel):
    event_type: str # message_delivered, message_read, opt_out, quote_response
    from_phone: str
    text: Optional[str] = None

@router.post("/dispatch")
def dispatch_notification(
    req: DispatchNotificationRequest,
    user = Depends(require_roles("buyer", "admin")),
    db: Session = Depends(get_db)
):
    """
    Mock dispatcher for WhatsApp/SMS notifications.
    Checks vendor opt-in consent before dispatching.
    """
    if req.vendor_id:
        v = db.query(Vendor).filter(Vendor.id == req.vendor_id).first()
        if v and not v.whatsapp_opt_in:
            raise HTTPException(
                status_code=400,
                detail=f"Vendor {v.name} has not opted in for automated WhatsApp communications under DPDP Act 2023."
            )

    log_entry = NotificationLog(
        channel="whatsapp",
        recipient=req.recipient_phone,
        template_name=req.template_name,
        status="sent",
        payload=json.dumps(req.parameters)
    )
    db.add(log_entry)
    db.commit()

    return {
        "status": "success",
        "message": f"Notification queued via template: {req.template_name}",
        "notification_id": log_entry.id
    }

@router.post("/whatsapp/webhook")
def handle_whatsapp_webhook(event: WhatsAppWebhookEvent, db: Session = Depends(get_db)):
    """Handle incoming WhatsApp webhook events (opt-out, delivery receipts)"""
    if event.event_type == "opt_out" or (event.text and event.text.strip().upper() == "STOP"):
        v = db.query(Vendor).filter(Vendor.phone.contains(event.from_phone)).first()
        if v:
            v.whatsapp_opt_in = False
            db.commit()
            log_audit_event(db, "VENDOR_WHATSAPP_OPT_OUT", "vendor", v.id, details={"phone": event.from_phone})
            return {"status": "success", "message": f"Vendor {v.id} opted out successfully"}

    return {"status": "received", "event": event.event_type}

@router.get("/logs")
def list_notification_logs(
    limit: int = Query(50, ge=1, le=100),
    user = Depends(require_roles("admin")),
    db: Session = Depends(get_db)
):
    logs = db.query(NotificationLog).order_by(NotificationLog.created_at.desc()).limit(limit).all()
    return [
        {
            "id": l.id,
            "channel": l.channel,
            "recipient": l.recipient,
            "template_name": l.template_name,
            "status": l.status,
            "created_at": l.created_at.isoformat()
        } for l in logs
    ]
