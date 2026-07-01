import os
import json
import random
import re
from typing import Dict, Any, List, Optional
import google.generativeai as genai
from openai import OpenAI

# Initialize APIs if keys are present
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY")

if GEMINI_API_KEY:
    genai.configure(api_key=GEMINI_API_KEY)

openai_client = None
if OPENAI_API_KEY:
    openai_client = OpenAI(api_key=OPENAI_API_KEY)

def analyze_email_with_llm(subject: str, sender: str, body: str) -> Dict[str, Any]:
    """
    Categorizes the email, scores priority, and extracts action required flag.
    Returns: { "category": str, "priority_score": int, "is_priority": bool, "action_required": bool, "summary": str }
    """
    prompt = f"""
    Analyze the following email and return a JSON object with:
    1. "category": Choose one of "primary", "updates", "promotions", "social".
    2. "priority_score": A score from 0 to 100 representing how urgent/important it is.
    3. "is_priority": true if priority_score >= 70, false otherwise.
    4. "action_required": true if the recipient needs to reply or take action, false otherwise.
    5. "summary": A brief 1-sentence summary of the email.

    Email Details:
    Sender: {sender}
    Subject: {subject}
    Body: {body}

    Respond ONLY with a valid JSON object.
    """
    
    # Try Gemini first
    if GEMINI_API_KEY:
        try:
            model = genai.GenerativeModel("gemini-1.5-flash")
            response = model.generate_content(prompt)
            result_text = response.text.strip()
            # Clean JSON codeblock notation if present
            if result_text.startswith("```json"):
                result_text = result_text[7:-3].strip()
            elif result_text.startswith("```"):
                result_text = result_text[3:-3].strip()
            return json.loads(result_text)
        except Exception as e:
            print(f"Gemini API error, falling back: {e}")
            
    # Try OpenAI
    if openai_client:
        try:
            response = openai_client.chat.completions.create(
                model="gpt-4o-mini",
                messages=[{"role": "user", "content": prompt}],
                response_format={"type": "json_object"}
            )
            return json.loads(response.choices[0].message.content)
        except Exception as e:
            print(f"OpenAI API error, falling back: {e}")

    # Fallback to local heuristic rule-based analyzer
    return analyze_email_heuristics(subject, sender, body)

def generate_insights_with_llm(subject: str, sender: str, body: str) -> Dict[str, str]:
    """
    Generates a thread summary and a suggested response.
    Returns: { "thread_summary": str, "suggested_reply": str }
    """
    prompt = f"""
    Analyze the email and write:
    1. A detailed bulleted thread summary (2-3 bullets) showing the context and key points.
    2. A professional draft reply (1-2 short paragraphs) that the recipient could send in response.

    Email Details:
    Sender: {sender}
    Subject: {subject}
    Body: {body}

    Respond ONLY with a JSON object containing "thread_summary" (markdown bullet points) and "suggested_reply" (plain text).
    """

    if GEMINI_API_KEY:
        try:
            model = genai.GenerativeModel("gemini-1.5-flash")
            response = model.generate_content(prompt)
            result_text = response.text.strip()
            if result_text.startswith("```json"):
                result_text = result_text[7:-3].strip()
            elif result_text.startswith("```"):
                result_text = result_text[3:-3].strip()
            return json.loads(result_text)
        except Exception as e:
            print(f"Gemini API error, falling back: {e}")

    if openai_client:
        try:
            response = openai_client.chat.completions.create(
                model="gpt-4o-mini",
                messages=[{"role": "user", "content": prompt}],
                response_format={"type": "json_object"}
            )
            return json.loads(response.choices[0].message.content)
        except Exception as e:
            print(f"OpenAI API error, falling back: {e}")

    # Fallback to heuristics
    return generate_insights_heuristics(subject, sender, body)

def get_embedding(text: str) -> List[float]:
    """
    Generates text embedding using OpenAI or Gemini.
    Falls back to a simple local character/word-hash vector if no API keys are present.
    """
    # Try OpenAI Embeddings
    if openai_client:
        try:
            response = openai_client.embeddings.create(
                input=[text],
                model="text-embedding-3-small"
            )
            return response.data[0].embedding
        except Exception as e:
            print(f"OpenAI Embedding error, falling back: {e}")

    # Try Gemini Embeddings
    if GEMINI_API_KEY:
        try:
            result = genai.embed_content(
                model="models/text-embedding-004",
                content=text,
                task_type="retrieval_document"
            )
            return result['embedding']
        except Exception as e:
            print(f"Gemini Embedding error, falling back: {e}")

    # Fallback: Simple character-frequency / word-hash mock embedding (128-dim) for cosine similarity
    words = re.findall(r'\w+', text.lower())
    vector = [0.0] * 128
    for w in words:
        h = hash(w) % 128
        vector[h] += 1.0
    
    # Normalize vector
    magnitude = sum(x*x for x in vector) ** 0.5
    if magnitude > 0:
        vector = [x / magnitude for x in vector]
    return vector

# --- HEURISTIC FALLBACKS ---

def analyze_email_heuristics(subject: str, sender: str, body: str) -> Dict[str, Any]:
    subject_lower = subject.lower()
    body_lower = body.lower()
    sender_lower = sender.lower()

    # Determine category
    category = "primary"
    priority_score = 45
    action_required = False

    # Promotions heuristic
    promo_keywords = ["off", "sale", "discount", "deal", "coupon", "limited time", "subscribe", "newsletter", "shop"]
    if any(k in subject_lower or k in body_lower for k in promo_keywords) or "newsletter" in sender_lower:
        category = "promotions"
        priority_score = random.randint(10, 30)
    
    # Social heuristic
    social_keywords = ["facebook", "linkedin", "twitter", "instagram", "connection", "followed you", "tagged you", "friend request"]
    if any(k in subject_lower or k in body_lower for k in social_keywords) or any(k in sender_lower for k in ["linkedin", "facebook", "twitter", "social"]):
        category = "social"
        priority_score = random.randint(15, 35)

    # Updates heuristic
    updates_keywords = ["security alert", "build failed", "ticket #", "receipt", "invoice", "payment confirmed", "notification", "digest", "status report"]
    if any(k in subject_lower or k in body_lower for k in updates_keywords):
        category = "updates"
        priority_score = random.randint(30, 60)

    # Primary / High Priority heuristic
    urgent_keywords = ["urgent", "asap", "immediate", "production down", "critical", "deadline", "important request", "action required"]
    boss_senders = ["ceo", "cto", "vp", "director", "manager", "lead", "boss"]
    
    if category == "primary":
        priority_score = random.randint(40, 75)
        # Check for urgent signals
        if any(k in subject_lower or k in body_lower for k in urgent_keywords) or any(k in sender_lower for k in boss_senders):
            priority_score = random.randint(80, 98)
            action_required = True
        
        # Check if contains question marks (likely requires action/reply)
        if "?" in body_lower or "please" in body_lower or "could you" in body_lower or "need you to" in body_lower:
            action_required = True
            if priority_score < 70:
                priority_score += 15

    # Summary generator fallback
    summary = ""
    sentences = [s.strip() for s in re.split(r'[.!?]', body) if s.strip()]
    if sentences:
        summary = sentences[0]
        if len(summary) > 100:
            summary = summary[:97] + "..."
    else:
        summary = f"Email from {sender} regarding '{subject}'."

    return {
        "category": category,
        "priority_score": min(100, max(0, priority_score)),
        "is_priority": priority_score >= 70,
        "action_required": action_required,
        "summary": summary
    }

def generate_insights_heuristics(subject: str, sender: str, body: str) -> Dict[str, str]:
    # Extract topics based on keywords
    summary_bullets = []
    
    sender_name = sender.split("<")[0].strip() if "<" in sender else sender
    
    summary_bullets.append(f"Received a conversation from **{sender_name}** regarding **{subject}**.")
    
    if "?" in body:
        summary_bullets.append("The sender is asking questions that require specific answers or updates.")
    if any(k in body.lower() or k in subject.lower() for k in ["urgent", "asap", "deadline", "date"]):
        summary_bullets.append("There is a deadline or time-sensitive request mentioned in the discussion.")
    else:
        summary_bullets.append("The message appears to be informational with standard response timelines.")
        
    summary_bullets.append("Key points: Review the message contents and coordinate any necessary action items.")

    thread_summary = "\n".join([f"- {b}" for b in summary_bullets])

    # Dynamic suggested replies
    reply_template = (
        f"Hi {sender_name.split()[0] if sender_name else 'there'},\n\n"
        f"Thanks for reaching out regarding '{subject}'. "
        "I have received your message and am looking into this. "
        "I will review the details and get back to you with an update shortly.\n\n"
        "Best regards,\n[Your Name]"
    )
    
    if "urgent" in body.lower() or "asap" in body.lower():
        reply_template = (
            f"Hi {sender_name.split()[0] if sender_name else 'there'},\n\n"
            f"Thank you for the urgent note. I'm prioritizing your request regarding '{subject}' immediately. "
            "I'll gather the necessary details and follow up within the next couple of hours.\n\n"
            "Best,\n[Your Name]"
        )
    elif "off" in subject.lower() or "sale" in subject.lower() or "coupon" in subject.lower():
        reply_template = (
            f"Hi {sender_name.split()[0] if sender_name else 'there'},\n\n"
            f"Thank you for sharing this offer for '{subject}'. "
            "I will take a look at the details when I have a moment.\n\n"
            "Best,\n[Your Name]"
        )

    return {
        "thread_summary": thread_summary,
        "suggested_reply": reply_template
    }
