from sqlalchemy import Column, Integer, String, Boolean, DateTime, ForeignKey, Text
from sqlalchemy.orm import relationship
import datetime
from app.core.database import Base

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String, unique=True, index=True, nullable=False)
    hashed_password = Column(String, nullable=False)
    full_name = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    emails = relationship("Email", back_populates="user", cascade="all, delete-orphan")

class Email(Base):
    __tablename__ = "emails"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    message_id = Column(String, index=True, nullable=True)
    thread_id = Column(String, index=True, nullable=True)
    
    subject = Column(String, index=True, nullable=True)
    sender_name = Column(String, nullable=True)
    sender_email = Column(String, index=True, nullable=False)
    recipient_name = Column(String, nullable=True)
    recipient_email = Column(String, nullable=False)
    
    body = Column(Text, nullable=True)  # Rich text/HTML representation
    plain_body = Column(Text, nullable=True)  # Stripped plain text
    received_at = Column(DateTime, default=datetime.datetime.utcnow)
    
    folder = Column(String, default="inbox", index=True)  # inbox, sent, archive, trash, drafts
    priority_score = Column(Integer, default=0)
    category = Column(String, default="primary", index=True)  # primary, social, promotions, updates
    is_priority = Column(Boolean, default=False, index=True)
    is_read = Column(Boolean, default=False)
    is_starred = Column(Boolean, default=False)
    reply_status = Column(String, default="unreplied")  # unreplied, pending, replied, no_reply_needed
    follow_up_date = Column(DateTime, nullable=True)
    
    summary = Column(Text, nullable=True)
    action_required = Column(Boolean, default=False)
    embedding = Column(Text, nullable=True)  # Serialized float array for semantic similarity search

    user = relationship("User", back_populates="emails")
    drafts = relationship("Draft", back_populates="email", cascade="all, delete-orphan")
    ai_insights = relationship("AIInsight", back_populates="email", cascade="all, delete-orphan")

class Draft(Base):
    __tablename__ = "drafts"

    id = Column(Integer, primary_key=True, index=True)
    email_id = Column(Integer, ForeignKey("emails.id", ondelete="CASCADE"), nullable=True)
    subject = Column(String, nullable=True)
    body = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    email = relationship("Email", back_populates="drafts")

class AIInsight(Base):
    __tablename__ = "ai_insights"

    id = Column(Integer, primary_key=True, index=True)
    email_id = Column(Integer, ForeignKey("emails.id", ondelete="CASCADE"), nullable=False, unique=True)
    thread_summary = Column(Text, nullable=True)
    suggested_reply = Column(Text, nullable=True)
    generated_at = Column(DateTime, default=datetime.datetime.utcnow)

    email = relationship("Email", back_populates="ai_insights")
