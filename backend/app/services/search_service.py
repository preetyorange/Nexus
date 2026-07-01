import json
from typing import List, Tuple
from sqlalchemy.orm import Session
from app.models.models import Email
from app.services.ai_service import get_embedding

def cosine_similarity(v1: List[float], v2: List[float]) -> float:
    """Computes the cosine similarity between two vectors."""
    if not v1 or not v2 or len(v1) != len(v2):
        return 0.0
    dot_product = sum(x * y for x, y in zip(v1, v2))
    magnitude_v1 = sum(x * x for x in v1) ** 0.5
    magnitude_v2 = sum(x * x for x in v2) ** 0.5
    if magnitude_v1 * magnitude_v2 == 0:
        return 0.0
    return dot_product / (magnitude_v1 * magnitude_v2)

def search_emails(db: Session, user_id: int, query: str, mode: str = "keyword") -> List[Email]:
    """
    Searches a user's emails.
    mode can be "keyword" or "semantic".
    """
    if not query.strip():
        return db.query(Email).filter(Email.user_id == user_id).order_by(Email.received_at.desc()).all()

    # Keyword Search (Always runs as initial filter or primary method)
    keyword_query = f"%{query}%"
    db_results = db.query(Email).filter(
        Email.user_id == user_id,
        (Email.subject.ilike(keyword_query) |
         Email.sender_name.ilike(keyword_query) |
         Email.sender_email.ilike(keyword_query) |
         Email.body.ilike(keyword_query))
    ).all()

    if mode == "keyword":
        # Sort keyword results by date
        db_results.sort(key=lambda x: x.received_at, reverse=True)
        return db_results

    # Semantic Search Flow
    # 1. Generate query embedding
    query_emb = get_embedding(query)
    
    # 2. Get all emails for this user that have embeddings
    all_emails = db.query(Email).filter(Email.user_id == user_id).all()
    
    scored_emails: List[Tuple[Email, float]] = []
    for email in all_emails:
        if email.embedding:
            try:
                email_emb = json.loads(email.embedding)
                sim = cosine_similarity(query_emb, email_emb)
                # Keep high-matching results or all results with their similarity score
                # Set a mild threshold so we don't return completely unrelated matches
                if sim >= 0.15: 
                    scored_emails.append((email, sim))
            except Exception as e:
                print(f"Error parsing embedding for email {email.id}: {e}")
                continue
                
    # If no semantic matches were found, fall back to keyword search
    if not scored_emails:
        db_results.sort(key=lambda x: x.received_at, reverse=True)
        return db_results

    # Sort by similarity score in descending order
    scored_emails.sort(key=lambda x: x[1], reverse=True)
    return [item[0] for item in scored_emails]
