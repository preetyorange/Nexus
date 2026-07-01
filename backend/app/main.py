import datetime
import json
import random
from typing import List, Optional
from fastapi import FastAPI, Depends, HTTPException, Query, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session
from pydantic import BaseModel, EmailStr

from app.core.database import engine, Base, get_db
from app.core.auth import get_password_hash, verify_password, create_access_token, get_current_user
from app.models.models import User, Email, Draft, AIInsight
from app.services.ai_service import analyze_email_with_llm, generate_insights_with_llm, get_embedding
from app.services.search_service import search_emails

# Create database tables
Base.metadata.create_all(bind=engine)

app = FastAPI(title="Smart Email Assistant API")

# Configure CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # In production, specify exact origin
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Pydantic Schemas
class UserRegister(BaseModel):
    email: EmailStr
    password: str
    full_name: Optional[str] = None

class UserResponse(BaseModel):
    id: int
    email: str
    full_name: Optional[str] = None
    created_at: datetime.datetime

    class Config:
        from_attributes = True

class Token(BaseModel):
    access_token: str
    token_type: str
    user: UserResponse

class EmailCompose(BaseModel):
    subject: str
    recipient_email: str
    recipient_name: Optional[str] = ""
    body: str
    folder: Optional[str] = "sent"

class EmailUpdate(BaseModel):
    folder: Optional[str] = None
    is_starred: Optional[bool] = None
    is_read: Optional[bool] = None
    reply_status: Optional[str] = None
    follow_up_date: Optional[datetime.datetime] = None

class DraftCreate(BaseModel):
    email_id: Optional[int] = None
    subject: Optional[str] = ""
    body: Optional[str] = ""

# --- AUTH ROUTES ---

@app.post("/api/auth/register", response_model=UserResponse)
def register(user_in: UserRegister, db: Session = Depends(get_db)):
    db_user = db.query(User).filter(User.email == user_in.email).first()
    if db_user:
        raise HTTPException(status_code=400, detail="Email already registered")
    
    hashed_pw = get_password_hash(user_in.password)
    user = User(
        email=user_in.email,
        hashed_password=hashed_pw,
        full_name=user_in.full_name
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user

@app.post("/api/auth/login", response_model=Token)
def login(form_data: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == form_data.username).first()
    if not user or not verify_password(form_data.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    
    access_token = create_access_token(data={"sub": user.email})
    return {
        "access_token": access_token,
        "token_type": "bearer",
        "user": user
    }

@app.get("/api/auth/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)):
    return current_user

# --- EMAIL ROUTES ---

@app.get("/api/emails")
def get_emails(
    folder: Optional[str] = None,
    category: Optional[str] = None,
    is_starred: Optional[bool] = None,
    is_priority: Optional[bool] = None,
    is_read: Optional[bool] = None,
    search: Optional[str] = None,
    search_mode: str = "keyword",
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    # If search query is provided, use the search service
    if search:
        emails = search_emails(db, current_user.id, search, search_mode)
    else:
        query = db.query(Email).filter(Email.user_id == current_user.id)
        if folder:
            if folder == "follow-ups":
                query = query.filter(Email.follow_up_date != None)
            else:
                query = query.filter(Email.folder == folder)
        if category:
            query = query.filter(Email.category == category)
        if is_starred is not None:
            query = query.filter(Email.is_starred == is_starred)
        if is_priority is not None:
            query = query.filter(Email.is_priority == is_priority)
        if is_read is not None:
            query = query.filter(Email.is_read == is_read)
        
        emails = query.order_by(Email.received_at.desc()).all()

    # Convert to response dictionary
    result = []
    for email in emails:
        result.append({
            "id": email.id,
            "message_id": email.message_id,
            "thread_id": email.thread_id,
            "subject": email.subject,
            "sender_name": email.sender_name,
            "sender_email": email.sender_email,
            "recipient_name": email.recipient_name,
            "recipient_email": email.recipient_email,
            "body": email.body,
            "plain_body": email.plain_body,
            "received_at": email.received_at,
            "folder": email.folder,
            "priority_score": email.priority_score,
            "category": email.category,
            "is_priority": email.is_priority,
            "is_read": email.is_read,
            "is_starred": email.is_starred,
            "reply_status": email.reply_status,
            "follow_up_date": email.follow_up_date,
            "summary": email.summary,
            "action_required": email.action_required
        })
    return result

@app.get("/api/emails/{email_id}")
def get_email(
    email_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    email = db.query(Email).filter(Email.id == email_id, Email.user_id == current_user.id).first()
    if not email:
        raise HTTPException(status_code=404, detail="Email not found")
    
    # Mark as read
    if not email.is_read:
        email.is_read = True
        db.commit()

    # Fetch or generate AI Insights if missing or requested
    insight = db.query(AIInsight).filter(AIInsight.email_id == email.id).first()
    if not insight:
        insights_data = generate_insights_with_llm(email.subject, email.sender_email, email.plain_body or email.body)
        insight = AIInsight(
            email_id=email.id,
            thread_summary=insights_data.get("thread_summary", ""),
            suggested_reply=insights_data.get("suggested_reply", "")
        )
        db.add(insight)
        db.commit()
        db.refresh(insight)

    return {
        "email": {
            "id": email.id,
            "message_id": email.message_id,
            "thread_id": email.thread_id,
            "subject": email.subject,
            "sender_name": email.sender_name,
            "sender_email": email.sender_email,
            "recipient_name": email.recipient_name,
            "recipient_email": email.recipient_email,
            "body": email.body,
            "plain_body": email.plain_body,
            "received_at": email.received_at,
            "folder": email.folder,
            "priority_score": email.priority_score,
            "category": email.category,
            "is_priority": email.is_priority,
            "is_read": email.is_read,
            "is_starred": email.is_starred,
            "reply_status": email.reply_status,
            "follow_up_date": email.follow_up_date,
            "summary": email.summary,
            "action_required": email.action_required
        },
        "insights": {
            "thread_summary": insight.thread_summary,
            "suggested_reply": insight.suggested_reply,
            "generated_at": insight.generated_at
        }
    }

@app.patch("/api/emails/{email_id}")
def update_email(
    email_id: int,
    email_update: EmailUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    email = db.query(Email).filter(Email.id == email_id, Email.user_id == current_user.id).first()
    if not email:
        raise HTTPException(status_code=404, detail="Email not found")
        
    update_data = email_update.dict(exclude_unset=True)
    for key, value in update_data.items():
        setattr(email, key, value)
        
    db.commit()
    db.refresh(email)
    return email

@app.delete("/api/emails/{email_id}")
def delete_email(
    email_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    email = db.query(Email).filter(Email.id == email_id, Email.user_id == current_user.id).first()
    if not email:
        raise HTTPException(status_code=404, detail="Email not found")
        
    # If in trash, delete permanently; otherwise move to trash
    if email.folder == "trash":
        db.delete(email)
    else:
        email.folder = "trash"
        
    db.commit()
    return {"message": "Email processed"}

@app.post("/api/emails/compose")
def compose_email(
    composed: EmailCompose,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    # Analyze draft as a sent email or new message
    ai_result = analyze_email_with_llm(composed.subject, current_user.email, composed.body)
    embedding_vector = get_embedding(composed.body)

    new_email = Email(
        user_id=current_user.id,
        subject=composed.subject,
        sender_name=current_user.full_name or current_user.email,
        sender_email=current_user.email,
        recipient_name=composed.recipient_name,
        recipient_email=composed.recipient_email,
        body=composed.body,
        plain_body=composed.body,
        received_at=datetime.datetime.utcnow(),
        folder=composed.folder,
        category=ai_result.get("category", "primary"),
        priority_score=ai_result.get("priority_score", 0),
        is_priority=ai_result.get("is_priority", False),
        is_read=True,
        embedding=json.dumps(embedding_vector)
    )
    db.add(new_email)
    db.commit()
    db.refresh(new_email)
    return new_email

# --- DRAFT ROUTES ---

@app.post("/api/drafts")
def create_draft(
    draft_in: DraftCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    # Check if a draft exists for the email_id
    if draft_in.email_id:
        existing_draft = db.query(Draft).filter(Draft.email_id == draft_in.email_id).first()
        if existing_draft:
            existing_draft.subject = draft_in.subject
            existing_draft.body = draft_in.body
            existing_draft.updated_at = datetime.datetime.utcnow()
            db.commit()
            db.refresh(existing_draft)
            return existing_draft

    new_draft = Draft(
        email_id=draft_in.email_id,
        subject=draft_in.subject,
        body=draft_in.body
    )
    db.add(new_draft)
    db.commit()
    db.refresh(new_draft)
    return new_draft

# --- EMAIL SIMULATOR ---

@app.post("/api/emails/simulate")
def simulate_emails(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    mock_templates = [
        {
            "sender_name": "Sarah Jenkins",
            "sender_email": "sarah.jenkins@company.com",
            "subject": "URGENT: Review slides for Q3 Product Review",
            "body": "Hi team, we have the executive review in 3 hours. Please check the attached slides, particularly slide 4 and slide 7 regarding user acquisition costs. I need your comments and approval by 1:00 PM. Thanks!",
            "date_offset": 0.01  # hours ago
        },
        {
            "sender_name": "Github",
            "sender_email": "noreply@github.com",
            "subject": "[GitHub] Run Failed: deploy-prod (workflow #482)",
            "body": "Your workflow deploy-prod run failed for commit 8d3ea74c. Run URL: https://github.com/company/email-assistant/actions/runs/482. Error: compilation failed in step 'Build Frontend Assets'.",
            "date_offset": 0.5
        },
        {
            "sender_name": "Netflix Deals",
            "sender_email": "offers@netflix.com",
            "subject": "Upgrade to Premium Ultra HD: 3 months free!",
            "body": "Special limited-time discount! Upgrade your Netflix subscription today to Premium Ultra HD and stream on 4 devices concurrently with HDR support. Click here to claim your 3 months free trial.",
            "date_offset": 1.2
        },
        {
            "sender_name": "Alex Rivera",
            "sender_email": "alex.rivera@linkedin.com",
            "subject": "Alex Rivera invited you to connect on LinkedIn",
            "body": "Hi there! I noticed we both work in email productivity products. Let's connect and share industry insights. Best regards, Alex Rivera, Senior Product Manager.",
            "date_offset": 2.0
        },
        {
            "sender_name": "David Miller",
            "sender_email": "david.miller@company.com",
            "subject": "Notes from weekly team sync & action items",
            "body": "Hey everyone, here is the list of deliverables from this morning's meeting:\n- David: Write backend schema migration script.\n- You: Review API documentation and clarify authentication middleware specs.\n- Sarah: Finalize wireframes for the details pane.\nLet's get this done before Friday's review.",
            "date_offset": 3.5
        },
        {
            "sender_name": "Slack Notifications",
            "sender_email": "notification@slack.com",
            "subject": "Direct message from Marc (slack-sync)",
            "body": "Marc: 'Hey, are you joining the design sync in 10 minutes? We need to lock down the colors for the dashboard components. Please join when you can: https://zoom.us/j/908127391.'",
            "date_offset": 0.2
        },
        {
            "sender_name": "Product Hunt",
            "sender_email": "digest@producthunt.com",
            "subject": "Product Hunt Daily Digest: Top 10 Launches!",
            "body": "Here are today's featured launches:\n1. SuperMail AI - Automate inbox responses with AI.\n2. VisualCode Editor - Web-based collaborative editor.\n3. FlexiTask - Lightweight drag and drop project tracker.",
            "date_offset": 5.0
        },
        {
            "sender_name": "Vercel Support",
            "sender_email": "support@vercel.com",
            "subject": "Invoice for billing cycle May-June 2026",
            "body": "Your invoice for $20.00 has been successfully charged to your card ending in 4111. You can access the full PDF receipt under your account dashboard dashboard settings.",
            "date_offset": 8.0
        }
    ]

    simulated_count = 0
    now = datetime.datetime.utcnow()

    for template in mock_templates:
        # Check if email already exists to avoid duplication
        exists = db.query(Email).filter(
            Email.user_id == current_user.id,
            Email.subject == template["subject"]
        ).first()
        if exists:
            continue

        # Process with AI analyzer (or its fallback)
        ai_res = analyze_email_with_llm(template["subject"], template["sender_email"], template["body"])
        embedding_vector = get_embedding(template["body"])

        email_date = now - datetime.timedelta(hours=template["date_offset"])

        new_email = Email(
            user_id=current_user.id,
            message_id=f"msg_{random.randint(100000, 999999)}@smartemail.com",
            thread_id=f"thread_{random.randint(10000, 99999)}",
            subject=template["subject"],
            sender_name=template["sender_name"],
            sender_email=template["sender_email"],
            recipient_name=current_user.full_name or current_user.email,
            recipient_email=current_user.email,
            body=f"<div style='font-family: sans-serif;'><p>{template['body'].replace(chr(10), '<br>')}</p></div>",
            plain_body=template["body"],
            received_at=email_date,
            folder="inbox",
            category=ai_res.get("category", "primary"),
            priority_score=ai_res.get("priority_score", 0),
            is_priority=ai_res.get("is_priority", False),
            is_read=False,
            reply_status="unreplied" if ai_res.get("action_required") else "no_reply_needed",
            action_required=ai_res.get("action_required", False),
            follow_up_date=email_date + datetime.timedelta(days=1) if ai_res.get("action_required") else None,
            summary=ai_res.get("summary", ""),
            embedding=json.dumps(embedding_vector)
        )
        db.add(new_email)
        simulated_count += 1

    db.commit()
    return {"message": f"Successfully simulated and processed {simulated_count} emails."}

# --- ANALYTICS ROUTE ---

@app.get("/api/analytics")
def get_analytics(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    emails = db.query(Email).filter(Email.user_id == current_user.id).all()
    
    # 1. Category breakdown
    categories = {"primary": 0, "updates": 0, "promotions": 0, "social": 0}
    for e in emails:
        cat = e.category.lower() if e.category else "primary"
        if cat in categories:
            categories[cat] += 1
            
    # 2. Priority statistics
    total_emails = len(emails)
    priority_count = sum(1 for e in emails if e.is_priority)
    avg_priority = sum(e.priority_score for e in emails) / total_emails if total_emails > 0 else 0

    # 3. Action items breakdown
    action_items_total = sum(1 for e in emails if e.action_required)
    action_items_resolved = sum(1 for e in emails if e.action_required and e.reply_status == "replied")
    action_items_pending = action_items_total - action_items_resolved

    # 4. Volume timeline (counts per last 7 days)
    volume_by_day = {}
    now = datetime.date.today()
    for i in range(7):
        day_date = now - datetime.timedelta(days=i)
        volume_by_day[day_date.isoformat()] = 0
        
    for e in emails:
        date_str = e.received_at.date().isoformat()
        if date_str in volume_by_day:
            volume_by_day[date_str] += 1

    # Formatting volume list for recharts
    timeline = []
    for day in sorted(volume_by_day.keys()):
        # Convert date to display format (e.g. "Jul 2")
        dt = datetime.date.fromisoformat(day)
        day_name = dt.strftime("%b %d")
        timeline.append({"day": day_name, "emails": volume_by_day[day]})

    # Category pie chart format
    cat_distribution = [
        {"name": "Primary", "value": categories["primary"], "color": "#6366f1"},  # Indigo
        {"name": "Updates", "value": categories["updates"], "color": "#38bdf8"},  # Sky
        {"name": "Promotions", "value": categories["promotions"], "color": "#facc15"},  # Yellow
        {"name": "Social", "value": categories["social"], "color": "#f472b6"}   # Pink
    ]

    return {
        "total_emails": total_emails,
        "priority_emails_count": priority_count,
        "average_priority_score": round(avg_priority, 1),
        "action_items": {
            "total": action_items_total,
            "pending": action_items_pending,
            "resolved": action_items_resolved
        },
        "category_distribution": cat_distribution,
        "volume_timeline": timeline,
        "productivity_metrics": {
            "inbox_zero_rate": round((sum(1 for e in emails if e.folder == "archive") / total_emails * 100) if total_emails > 0 else 0, 1),
            "read_rate": round((sum(1 for e in emails if e.is_read) / total_emails * 100) if total_emails > 0 else 0, 1),
            "average_response_time_hrs": 1.4  # Simulated
        }
    }
