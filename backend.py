from pathlib import Path
import os

from dotenv import load_dotenv
from fastapi import (
    FastAPI,
    HTTPException,
    Depends
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import (
    HTTPBearer,
    HTTPAuthorizationCredentials
)
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from supabase import create_client

from services.ai_service import generate_response
from services.auth_service import (
    create_authenticated_client,
    get_client_for_token,
)


# =====================================
# ENVIRONMENT CONFIGURATION
# =====================================

load_dotenv()

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY")

if not SUPABASE_URL or not SUPABASE_KEY:
    raise RuntimeError("Supabase environment variables missing")


# =====================================
# FASTAPI APPLICATION
# =====================================

app = FastAPI(title="BizPilot AI API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:8000",
        "http://localhost:8000",
        "http://127.0.0.1:5500",
        "http://localhost:5500",
        "http://127.0.0.1:3000",
        "http://localhost:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

security = HTTPBearer(auto_error=False)


# =====================================
# REQUEST MODELS
# =====================================
class ChatRequest(BaseModel):
    message: str
    conversation_id: str | None = None
    tone: str | None = None
    language: str | None = None
    custom_instructions: str | None = None


class AIConfigRequest(BaseModel):
    tone: str = "Friendly"
    language: str = "English"
    custom_instructions: str = ""
    
class LoginRequest(BaseModel):
    email: str
    password: str


class BusinessProfileRequest(BaseModel):
    business_name: str = ""
    industry: str = ""
    description: str = ""
    business_email: str = ""
    business_phone: str = ""
    website: str = ""
    address: str = ""


class ServiceRequest(BaseModel):
    service_name: str
    description: str = ""
    price: float | int | str | None = None
    is_active: bool = True


class KnowledgeBaseRequest(BaseModel):
    question: str
    answer: str


class LeadCreateRequest(BaseModel):
    customer_name: str
    customer_email: str = ""
    customer_phone: str = ""
    service_name: str = ""
    message: str = ""


class LeadStatusUpdateRequest(BaseModel):
    status: str


class AutomationRuleCreateRequest(BaseModel):
    rule_name: str
    trigger_event: str
    action_type: str
    is_active: bool = True


class AutomationRuleToggleRequest(BaseModel):
    is_active: bool


class SettingsRequest(BaseModel):
    platform_name: str = "BizPilot AI"
    admin_email: str = ""
    default_language: str = "English"
    notifications_enabled: bool = True


# =====================================
# SUPABASE CLIENT
# =====================================

def get_supabase_client():
    return create_client(
        SUPABASE_URL,
        SUPABASE_KEY
    )


# =====================================
# HOME API
# =====================================

@app.get("/")
def home():
    return {
        "status": "success",
        "message": "BizPilot AI Backend is running!"
    }


# =====================================
# HEALTH API
# =====================================

@app.get("/health")
def health():
    return {
        "status": "healthy"
    }


# =====================================
# LOGIN / LOGOUT / SESSION API
# =====================================

@app.post("/login")
def login(data: LoginRequest):
    email = data.email.strip()
    password = data.password

    if not email or not password:
        raise HTTPException(
            status_code=400,
            detail="Email and password are required."
        )

    try:
        client, response = create_authenticated_client(email, password)

        if not response or not response.session or not response.user:
            raise HTTPException(
                status_code=401,
                detail="Invalid email or password."
            )

        access_token = response.session.access_token
        client.postgrest.auth(access_token)

        membership = (
            client.table("organization_members")
            .select("organization_id, role")
            .eq("user_id", response.user.id)
            .limit(1)
            .execute()
        )

        if not membership.data:
            raise HTTPException(
                status_code=403,
                detail="No organization membership found for this account."
            )

        return {
            "access_token": access_token,
            "token_type": "bearer",
            "user": {
                "id": response.user.id,
                "email": response.user.email,
                "role": membership.data[0].get("role", "member"),
            }
        }

    except HTTPException:
        raise

    except Exception:
        raise HTTPException(
            status_code=401,
            detail="Invalid email or password."
        )


# =====================================
# AUTHENTICATED USER CLIENT
# =====================================

def get_user_client(
    credentials: HTTPAuthorizationCredentials | None = Depends(security)
):
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=401,
            detail="Authentication required. Please log in."
        )

    token = credentials.credentials

    try:
        client, user = get_client_for_token(token)

        if not client or not user:
            raise HTTPException(
                status_code=401,
                detail="Session expired or invalid. Please log in again."
            )

        return client, user

    except HTTPException:
        raise

    except Exception:
        raise HTTPException(
            status_code=401,
            detail="Session expired or invalid. Please log in again."
        )


# =====================================
# ORGANIZATION MEMBERSHIP
# =====================================

def get_organization_member(client, user):
    membership = (
        client.table("organization_members")
        .select("organization_id, role")
        .eq("user_id", user.id)
        .limit(1)
        .execute()
    )

    if not membership.data:
        raise HTTPException(
            status_code=403,
            detail="Organization membership not found."
        )

    return membership.data[0]


def get_organization_id(client, user):
    return get_organization_member(client, user)["organization_id"]


@app.get("/me")
def get_current_session(auth=Depends(get_user_client)):
    client, user = auth
    member = get_organization_member(client, user)
    org_id = member["organization_id"]

    org_name = None
    try:
        org_res = (
            client.table("organizations")
            .select("id, name")
            .eq("id", org_id)
            .limit(1)
            .execute()
        )
        if org_res.data:
            org_name = org_res.data[0].get("name")
    except Exception:
        org_name = None

    return {
        "user": {
            "id": user.id,
            "email": user.email,
            "role": member.get("role", "member"),
        },
        "organization_name": org_name,
    }


@app.post("/logout")
def logout(auth=Depends(get_user_client)):
    client, _ = auth
    try:
        client.auth.sign_out()
    except Exception:
        pass
    return {"status": "success", "message": "Logged out successfully."}


# =====================================
# DASHBOARD API
# =====================================

@app.get("/dashboard")
def dashboard(auth=Depends(get_user_client)):

    client, user = auth

    try:
        org_id = get_organization_id(client, user)

        def get_count(
            table,
            extra_column=None,
            extra_value=None
        ):

            query = (
                client.table(table)
                .select("id", count="exact")
                .eq("organization_id", org_id)
            )

            if extra_column:
                query = query.eq(
                    extra_column,
                    extra_value
                )

            result = query.execute()

            return result.count or 0

        recent_leads_res = (
            client.table("leads")
            .select("id, customer_name, customer_email, service_name, status, created_at")
            .eq("organization_id", org_id)
            .order("created_at", desc=True)
            .limit(5)
            .execute()
        )

        business_profiles_count = get_count("business_profiles")

        return {
            "total_leads": get_count("leads"),
            "new_leads": get_count("leads", "status", "new"),
            "conversations": get_count("conversations"),
            "business_profiles": business_profiles_count,
            "active_businesses": business_profiles_count,
            "active_automation_rules": get_count(
                "automation_rules",
                "is_active",
                True
            ),
            "knowledge_base_entries": get_count(
                "knowledge_base"
            ),
            "recent_leads": recent_leads_res.data or [],
        }

    except HTTPException:
        raise

    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Could not load dashboard data"
        )


# =====================================
# BUSINESS PROFILE & SERVICES API
# =====================================

def normalize_service_price(raw_price):
    if raw_price is None:
        return None
    if isinstance(raw_price, (int, float)):
        return raw_price
    text = str(raw_price).strip()
    if not text:
        return None
    try:
        num = float(text)
        return int(num) if num.is_integer() else num
    except ValueError:
        return text


@app.get("/business-profile")
def get_business_profile(
    auth=Depends(get_user_client)
):
    client, user = auth

    try:
        org_id = get_organization_id(client, user)

        profile_res = (
            client.table("business_profiles")
            .select("*")
            .eq("organization_id", org_id)
            .limit(1)
            .execute()
        )

        services_res = (
            client.table("services")
            .select("*")
            .eq("organization_id", org_id)
            .order("service_name")
            .execute()
        )

        return {
            "profile": (
                profile_res.data[0]
                if profile_res.data
                else None
            ),
            "services": services_res.data or [],
        }

    except HTTPException:
        raise

    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Could not load business profile"
        )


@app.put("/business-profile")
def update_business_profile(
    data: BusinessProfileRequest,
    auth=Depends(get_user_client)
):
    client, user = auth

    business_name = data.business_name.strip()
    industry = data.industry.strip() or "Other"
    description = data.description.strip()
    business_email = data.business_email.strip()
    business_phone = data.business_phone.strip()
    website = data.website.strip()
    address = data.address.strip()

    if not business_name or not description:
        raise HTTPException(
            status_code=400,
            detail="Business name and description are required."
        )

    if business_email and ("@" not in business_email or "." not in business_email.split("@")[-1]):
        raise HTTPException(
            status_code=400,
            detail="Please enter a valid business email address."
        )

    if website and not (website.startswith("http://") or website.startswith("https://")):
        raise HTTPException(
            status_code=400,
            detail="Website URL must start with http:// or https://."
        )

    try:
        org_id = get_organization_id(client, user)

        profile_data = {
            "organization_id": org_id,
            "business_name": business_name,
            "industry": industry,
            "description": description,
            "business_email": business_email,
            "business_phone": business_phone,
            "website": website,
            "address": address,
        }

        existing = (
            client.table("business_profiles")
            .select("id")
            .eq("organization_id", org_id)
            .limit(1)
            .execute()
        )

        if existing.data:
            result = (
                client.table("business_profiles")
                .update(profile_data)
                .eq("id", existing.data[0]["id"])
                .eq("organization_id", org_id)
                .execute()
            )
        else:
            result = (
                client.table("business_profiles")
                .insert(profile_data)
                .execute()
            )

        return {
            "message": "Business profile saved successfully.",
            "profile": (
                result.data[0]
                if result.data
                else profile_data
            )
        }

    except HTTPException:
        raise

    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Could not save business profile"
        )


@app.get("/services")
def list_services(auth=Depends(get_user_client)):
    client, user = auth

    try:
        org_id = get_organization_id(client, user)
        result = (
            client.table("services")
            .select("*")
            .eq("organization_id", org_id)
            .order("service_name")
            .execute()
        )
        return {"services": result.data or []}
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Could not load services"
        )


@app.post("/services", status_code=201)
def create_service(data: ServiceRequest, auth=Depends(get_user_client)):
    client, user = auth
    service_name = data.service_name.strip()
    if not service_name:
        raise HTTPException(
            status_code=400,
            detail="Service name is required."
        )

    try:
        org_id = get_organization_id(client, user)
        payload = {
            "organization_id": org_id,
            "service_name": service_name,
            "description": data.description.strip(),
            "is_active": bool(data.is_active),
        }
        price_val = normalize_service_price(data.price)
        if price_val is not None:
            payload["price"] = price_val

        result = client.table("services").insert(payload).execute()
        return {
            "message": "Service added successfully.",
            "service": result.data[0] if result.data else payload,
        }
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Could not create service"
        )


@app.put("/services/{service_id}")
def update_service(
    service_id: str,
    data: ServiceRequest,
    auth=Depends(get_user_client)
):
    client, user = auth
    service_name = data.service_name.strip()
    if not service_name:
        raise HTTPException(
            status_code=400,
            detail="Service name is required."
        )

    try:
        org_id = get_organization_id(client, user)
        existing = (
            client.table("services")
            .select("id")
            .eq("id", service_id)
            .eq("organization_id", org_id)
            .limit(1)
            .execute()
        )
        if not existing.data:
            raise HTTPException(
                status_code=404,
                detail="Service not found"
            )

        payload = {
            "service_name": service_name,
            "description": data.description.strip(),
            "is_active": bool(data.is_active),
            "price": normalize_service_price(data.price),
        }

        result = (
            client.table("services")
            .update(payload)
            .eq("id", service_id)
            .eq("organization_id", org_id)
            .execute()
        )
        return {
            "message": "Service updated successfully.",
            "service": result.data[0] if result.data else payload,
        }
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Could not update service"
        )


@app.delete("/services/{service_id}")
def delete_service(service_id: str, auth=Depends(get_user_client)):
    client, user = auth
    try:
        org_id = get_organization_id(client, user)
        existing = (
            client.table("services")
            .select("id")
            .eq("id", service_id)
            .eq("organization_id", org_id)
            .limit(1)
            .execute()
        )
        if not existing.data:
            raise HTTPException(
                status_code=404,
                detail="Service not found"
            )

        client.table("services").delete().eq("id", service_id).eq("organization_id", org_id).execute()
        return {"message": "Service deleted successfully."}
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Could not delete service"
        )




# =====================================
# AI ASSISTANT & CONFIGURATION API
# =====================================

ALLOWED_TONES = {"Friendly", "Professional", "Casual"}
ALLOWED_LANGUAGES = {"English", "Hindi", "Marathi"}


@app.get("/ai-config")
def get_ai_config(auth=Depends(get_user_client)):
    client, user = auth
    try:
        org_id = get_organization_id(client, user)
        result = (
            client.table("ai_configurations")
            .select("*")
            .eq("organization_id", org_id)
            .limit(1)
            .execute()
        )
        config = (
            result.data[0]
            if result.data
            else {
                "tone": "Friendly",
                "language": "English",
                "custom_instructions": "",
            }
        )
        return {"config": config}
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Could not load AI configuration"
        )


@app.put("/ai-config")
def save_ai_config(data: AIConfigRequest, auth=Depends(get_user_client)):
    client, user = auth
    tone = data.tone.strip() or "Friendly"
    language = data.language.strip() or "English"
    custom_instructions = data.custom_instructions.strip()

    if tone not in ALLOWED_TONES:
        raise HTTPException(
            status_code=400,
            detail=f"Tone must be one of: {', '.join(sorted(ALLOWED_TONES))}."
        )
    if language not in ALLOWED_LANGUAGES:
        raise HTTPException(
            status_code=400,
            detail=f"Language must be one of: {', '.join(sorted(ALLOWED_LANGUAGES))}."
        )

    try:
        org_id = get_organization_id(client, user)
        payload = {
            "organization_id": org_id,
            "tone": tone,
            "language": language,
            "custom_instructions": custom_instructions,
        }

        existing = (
            client.table("ai_configurations")
            .select("id")
            .eq("organization_id", org_id)
            .limit(1)
            .execute()
        )

        if existing.data:
            result = (
                client.table("ai_configurations")
                .update(payload)
                .eq("id", existing.data[0]["id"])
                .eq("organization_id", org_id)
                .execute()
            )
        else:
            result = (
                client.table("ai_configurations")
                .insert(payload)
                .execute()
            )

        return {
            "message": "AI configuration saved successfully.",
            "config": result.data[0] if result.data else payload,
        }
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Could not save AI configuration"
        )


@app.post("/chat")
def chat(
    data: ChatRequest,
    auth=Depends(get_user_client)
):
    client, user = auth

    message = data.message.strip()

    if not message:
        raise HTTPException(
            status_code=400,
            detail="Message cannot be empty"
        )

    try:
        # 1. Get organization
        org_id = get_organization_id(client, user)

        # 2. Reuse existing conversation or create new one
        if data.conversation_id:
            existing = (
                client.table("conversations")
                .select("id")
                .eq("id", data.conversation_id)
                .eq("organization_id", org_id)
                .limit(1)
                .execute()
            )

            if not existing.data:
                raise HTTPException(
                    status_code=404,
                    detail="Conversation not found"
                )

            conversation_id = existing.data[0]["id"]
        else:
            conversation_result = (
                client.table("conversations")
                .insert({
                    "organization_id": org_id,
                    "visitor_name": user.email,
                    "visitor_email": user.email
                })
                .execute()
            )

            if not conversation_result.data:
                raise HTTPException(
                    status_code=500,
                    detail="Could not create conversation"
                )

            conversation_id = conversation_result.data[0]["id"]

        # 3. Fetch recent conversation history (up to 20 most recent messages)
        history_result = (
            client.table("messages")
            .select("sender_type, message_content, created_at")
            .eq("conversation_id", conversation_id)
            .eq("organization_id", org_id)
            .order("created_at", desc=True)
            .limit(20)
            .execute()
        )

        conversation_history = list(reversed(history_result.data or []))

        # 4. Save current user message
        client.table("messages").insert({
            "conversation_id": conversation_id,
            "organization_id": org_id,
            "sender_type": "user",
            "message_content": message
        }).execute()

        # 5. Fetch AI configuration + apply request overrides if supplied
        ai_cfg_res = (
            client.table("ai_configurations")
            .select("tone, language, custom_instructions")
            .eq("organization_id", org_id)
            .limit(1)
            .execute()
        )
        saved_cfg = ai_cfg_res.data[0] if ai_cfg_res.data else {}
        tone = (data.tone if data.tone is not None else saved_cfg.get("tone")) or "Friendly"
        language = (data.language if data.language is not None else saved_cfg.get("language")) or "English"
        instructions = (
            data.custom_instructions
            if data.custom_instructions is not None
            else saved_cfg.get("custom_instructions", "")
        ) or ""

        # 6. Fetch business profile
        profile_result = (
            client.table("business_profiles")
            .select("*")
            .eq("organization_id", org_id)
            .limit(1)
            .execute()
        )

        profile = (
            profile_result.data[0]
            if profile_result.data else {}
        )

        # 7. Fetch active services
        services_result = (
            client.table("services")
            .select("service_name, description, price")
            .eq("organization_id", org_id)
            .eq("is_active", True)
            .execute()
        )

        # 8. Fetch knowledge base
        knowledge_result = (
            client.table("knowledge_base")
            .select("question, answer")
            .eq("organization_id", org_id)
            .execute()
        )

        # 9. Prepare business context prompt
        prompt = f"""
You are BizPilot AI, a helpful AI business assistant.

BUSINESS PROFILE:
{profile}

ACTIVE BUSINESS SERVICES:
{services_result.data or []}

KNOWLEDGE BASE:
{knowledge_result.data or []}

COMMUNICATION TONE:
{tone}

RESPONSE LANGUAGE:
{language}

CUSTOM INSTRUCTIONS:
{instructions}

RULES:
1. Answer using the provided business information, active services, and knowledge base.
2. Do not invent business information, services, prices, phone numbers, or email addresses.
3. If information is unavailable, politely say so.
4. Maintain context from the recent conversation history.
5. Follow the selected communication tone and response language strictly.
6. Give clear and helpful answers.

CUSTOMER MESSAGE:
{message}
"""

        # 10. Prepare Gemini conversation history
        gemini_contents = []

        for msg in conversation_history:
            if msg.get("sender_type") == "assistant":
                role = "model"
            elif msg.get("sender_type") == "user":
                role = "user"
            else:
                continue

            gemini_contents.append({
                "role": role,
                "parts": [{"text": msg["message_content"]}]
            })

        gemini_contents.append({
            "role": "user",
            "parts": [{"text": prompt}]
        })

        # 11. Generate Gemini response via existing ai_service
        try:
            answer = generate_response(gemini_contents)
        except ValueError as cfg_err:
            raise HTTPException(status_code=500, detail=str(cfg_err))

        if not answer:
            raise HTTPException(
                status_code=502,
                detail="Empty Gemini response"
            )

        # 12. Save assistant response
        client.table("messages").insert({
            "conversation_id": conversation_id,
            "organization_id": org_id,
            "sender_type": "assistant",
            "message_content": answer
        }).execute()

        # 13. Return response
        return {
            "status": "success",
            "conversation_id": conversation_id,
            "question": message,
            "answer": answer,
            "tone": tone,
            "language": language,
        }

    except HTTPException:
        raise

    except Exception as e:
        print("CHAT ERROR:", repr(e))

        raise HTTPException(
            status_code=500,
            detail="Chat processing failed. Check backend logs."
        )


@app.get("/conversations")
def get_conversations(auth=Depends(get_user_client)):
    client, user = auth

    try:
        org_id = get_organization_id(client, user)

        result = (
            client.table("conversations")
            .select("*")
            .eq("organization_id", org_id)
            .order("created_at", desc=True)
            .execute()
        )

        return {"conversations": result.data or []}

    except HTTPException:
        raise

    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Could not load conversations"
        )


@app.get("/conversations/{conversation_id}/messages")
def get_conversation_messages(
    conversation_id: str,
    auth=Depends(get_user_client)
):
    client, user = auth

    try:
        org_id = get_organization_id(client, user)

        # Verify conversation belongs to this organization
        conversation = (
            client.table("conversations")
            .select("id")
            .eq("id", conversation_id)
            .eq("organization_id", org_id)
            .limit(1)
            .execute()
        )

        if not conversation.data:
            raise HTTPException(
                status_code=404,
                detail="Conversation not found"
            )

        result = (
            client.table("messages")
            .select("*")
            .eq("conversation_id", conversation_id)
            .eq("organization_id", org_id)
            .order("created_at")
            .execute()
        )

        return {"messages": result.data or []}

    except HTTPException:
        raise

    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Could not load conversation messages"
        )


# =====================================
# KNOWLEDGE BASE API
# =====================================

@app.get("/knowledge-base")
def list_knowledge_base(auth=Depends(get_user_client)):
    client, user = auth
    try:
        org_id = get_organization_id(client, user)
        result = (
            client.table("knowledge_base")
            .select("*")
            .eq("organization_id", org_id)
            .order("id", desc=True)
            .execute()
        )
        return {"entries": result.data or []}
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Could not load knowledge base entries"
        )


@app.post("/knowledge-base", status_code=201)
def create_knowledge_base_entry(
    data: KnowledgeBaseRequest,
    auth=Depends(get_user_client)
):
    client, user = auth
    question = data.question.strip()
    answer = data.answer.strip()

    if not question or not answer:
        raise HTTPException(
            status_code=400,
            detail="Both question and answer are required."
        )

    try:
        org_id = get_organization_id(client, user)
        payload = {
            "organization_id": org_id,
            "question": question,
            "answer": answer,
        }
        result = client.table("knowledge_base").insert(payload).execute()
        return {
            "message": "Knowledge base entry added successfully.",
            "entry": result.data[0] if result.data else payload,
        }
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Could not save knowledge base entry"
        )


@app.put("/knowledge-base/{entry_id}")
def update_knowledge_base_entry(
    entry_id: str,
    data: KnowledgeBaseRequest,
    auth=Depends(get_user_client)
):
    client, user = auth
    question = data.question.strip()
    answer = data.answer.strip()

    if not question or not answer:
        raise HTTPException(
            status_code=400,
            detail="Both question and answer are required."
        )

    try:
        org_id = get_organization_id(client, user)
        existing = (
            client.table("knowledge_base")
            .select("id")
            .eq("id", entry_id)
            .eq("organization_id", org_id)
            .limit(1)
            .execute()
        )
        if not existing.data:
            raise HTTPException(
                status_code=404,
                detail="Knowledge base entry not found"
            )

        payload = {"question": question, "answer": answer}
        result = (
            client.table("knowledge_base")
            .update(payload)
            .eq("id", entry_id)
            .eq("organization_id", org_id)
            .execute()
        )
        return {
            "message": "Knowledge base entry updated successfully.",
            "entry": result.data[0] if result.data else payload,
        }
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Could not update knowledge base entry"
        )


@app.delete("/knowledge-base/{entry_id}")
def delete_knowledge_base_entry(
    entry_id: str,
    auth=Depends(get_user_client)
):
    client, user = auth
    try:
        org_id = get_organization_id(client, user)
        existing = (
            client.table("knowledge_base")
            .select("id")
            .eq("id", entry_id)
            .eq("organization_id", org_id)
            .limit(1)
            .execute()
        )
        if not existing.data:
            raise HTTPException(
                status_code=404,
                detail="Knowledge base entry not found"
            )

        client.table("knowledge_base").delete().eq("id", entry_id).eq("organization_id", org_id).execute()
        return {"message": "Knowledge base entry deleted successfully."}
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Could not delete knowledge base entry"
        )


# =====================================
# LEAD MANAGEMENT API
# =====================================

ALLOWED_LEAD_STATUSES = {"new", "contacted", "converted", "lost"}


def execute_new_lead_automations(client, org_id: str, lead: dict) -> list[dict]:
    notifications = []
    try:
        rules_res = (
            client.table("automation_rules")
            .select("*")
            .eq("organization_id", org_id)
            .eq("trigger_event", "New Lead Received")
            .eq("is_active", True)
            .execute()
        )
        for rule in (rules_res.data or []):
            action_type = rule.get("action_type")
            rule_name = rule.get("rule_name", "Automation Rule")

            if action_type == "Display Success Notification":
                notifications.append({
                    "rule_id": rule.get("id"),
                    "rule_name": rule_name,
                    "type": "success",
                    "message": f"Automation Executed ({rule_name}): New lead received from {lead.get('customer_name', 'Customer')}.",
                })
            elif action_type == "Mark Lead as New":
                if lead.get("id"):
                    (
                        client.table("leads")
                        .update({"status": "new"})
                        .eq("id", lead["id"])
                        .eq("organization_id", org_id)
                        .execute()
                    )
                    lead["status"] = "new"
                notifications.append({
                    "rule_id": rule.get("id"),
                    "rule_name": rule_name,
                    "type": "info",
                    "message": f"Automation Executed ({rule_name}): Lead marked as new.",
                })
            elif action_type == "Send Email Notification":
                notifications.append({
                    "rule_id": rule.get("id"),
                    "rule_name": rule_name,
                    "type": "warning",
                    "message": f"Automation ({rule_name}): Email automation requires email service configuration.",
                })
    except Exception as exc:
        notifications.append({
            "rule_id": None,
            "rule_name": "Automation",
            "type": "error",
            "message": f"Automation execution warning: {exc}",
        })
    return notifications


@app.get("/leads")
def list_leads(
    search: str = "",
    status: str = "",
    auth=Depends(get_user_client)
):
    client, user = auth
    status_filter = status.strip().lower()
    if status_filter and status_filter != "all" and status_filter not in ALLOWED_LEAD_STATUSES:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid status filter. Must be one of: All, {', '.join(sorted(ALLOWED_LEAD_STATUSES))}."
        )

    try:
        org_id = get_organization_id(client, user)
        query = (
            client.table("leads")
            .select("*")
            .eq("organization_id", org_id)
        )
        if status_filter and status_filter != "all":
            query = query.eq("status", status_filter)

        result = query.order("created_at", desc=True).execute()
        leads = result.data or []

        search_q = search.strip().lower()
        if search_q:
            leads = [
                lead for lead in leads
                if search_q in (lead.get("customer_name") or "").lower()
                or search_q in (lead.get("customer_email") or "").lower()
                or search_q in (lead.get("customer_phone") or "").lower()
                or search_q in (lead.get("service_name") or "").lower()
            ]

        return {"leads": leads}
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Could not load leads"
        )


@app.post("/leads", status_code=201)
def create_lead(data: LeadCreateRequest, auth=Depends(get_user_client)):
    client, user = auth
    customer_name = data.customer_name.strip()
    customer_email = data.customer_email.strip()
    customer_phone = data.customer_phone.strip()
    service_name = data.service_name.strip()
    message = data.message.strip()

    if not customer_name:
        raise HTTPException(
            status_code=400,
            detail="Customer name is required."
        )
    if not customer_email and not customer_phone:
        raise HTTPException(
            status_code=400,
            detail="Please provide at least a customer email or phone number."
        )
    if customer_email and ("@" not in customer_email or "." not in customer_email.split("@")[-1]):
        raise HTTPException(
            status_code=400,
            detail="Please enter a valid customer email address."
        )

    try:
        org_id = get_organization_id(client, user)
        payload = {
            "organization_id": org_id,
            "customer_name": customer_name,
            "customer_email": customer_email,
            "customer_phone": customer_phone,
            "service_name": service_name,
            "message": message,
            "status": "new",
        }
        result = client.table("leads").insert(payload).execute()
        created_lead = result.data[0] if result.data else payload
        notifications = execute_new_lead_automations(client, org_id, created_lead)

        return {
            "message": "Customer enquiry saved successfully.",
            "lead": created_lead,
            "notifications": notifications,
        }
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Could not save lead"
        )


@app.patch("/leads/{lead_id}/status")
def update_lead_status(
    lead_id: str,
    data: LeadStatusUpdateRequest,
    auth=Depends(get_user_client)
):
    client, user = auth
    new_status = data.status.strip().lower()
    if new_status not in ALLOWED_LEAD_STATUSES:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid status. Must be one of: {', '.join(sorted(ALLOWED_LEAD_STATUSES))}."
        )

    try:
        org_id = get_organization_id(client, user)
        existing = (
            client.table("leads")
            .select("id")
            .eq("id", lead_id)
            .eq("organization_id", org_id)
            .limit(1)
            .execute()
        )
        if not existing.data:
            raise HTTPException(
                status_code=404,
                detail="Lead not found"
            )

        result = (
            client.table("leads")
            .update({"status": new_status})
            .eq("id", lead_id)
            .eq("organization_id", org_id)
            .execute()
        )
        return {
            "message": "Lead status updated successfully.",
            "lead": result.data[0] if result.data else {"id": lead_id, "status": new_status},
        }
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Could not update lead status"
        )


# =====================================
# AUTOMATION RULES API
# =====================================

ALLOWED_TRIGGERS = {
    "New Lead Received",
    "New Conversation Started",
    "Customer Message Received",
}
ALLOWED_ACTIONS = {
    "Display Success Notification",
    "Mark Lead as New",
    "Send Email Notification",
}


@app.get("/automation-rules")
def list_automation_rules(auth=Depends(get_user_client)):
    client, user = auth
    try:
        org_id = get_organization_id(client, user)
        result = (
            client.table("automation_rules")
            .select("*")
            .eq("organization_id", org_id)
            .order("id", desc=True)
            .execute()
        )
        return {"rules": result.data or []}
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Could not load automation rules"
        )


@app.post("/automation-rules", status_code=201)
def create_automation_rule(
    data: AutomationRuleCreateRequest,
    auth=Depends(get_user_client)
):
    client, user = auth
    rule_name = data.rule_name.strip()
    trigger_event = data.trigger_event.strip()
    action_type = data.action_type.strip()

    if not rule_name:
        raise HTTPException(
            status_code=400,
            detail="Automation rule name is required."
        )
    if trigger_event not in ALLOWED_TRIGGERS:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid trigger event. Must be one of: {', '.join(sorted(ALLOWED_TRIGGERS))}."
        )
    if action_type not in ALLOWED_ACTIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid action type. Must be one of: {', '.join(sorted(ALLOWED_ACTIONS))}."
        )

    try:
        org_id = get_organization_id(client, user)
        payload = {
            "organization_id": org_id,
            "rule_name": rule_name,
            "trigger_event": trigger_event,
            "action_type": action_type,
            "action_config": {},
            "is_active": bool(data.is_active),
        }
        result = client.table("automation_rules").insert(payload).execute()
        return {
            "message": "Automation rule created successfully.",
            "rule": result.data[0] if result.data else payload,
        }
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Could not create automation rule"
        )


@app.patch("/automation-rules/{rule_id}")
def toggle_automation_rule(
    rule_id: str,
    data: AutomationRuleToggleRequest,
    auth=Depends(get_user_client)
):
    client, user = auth
    try:
        org_id = get_organization_id(client, user)
        existing = (
            client.table("automation_rules")
            .select("id")
            .eq("id", rule_id)
            .eq("organization_id", org_id)
            .limit(1)
            .execute()
        )
        if not existing.data:
            raise HTTPException(
                status_code=404,
                detail="Automation rule not found"
            )

        result = (
            client.table("automation_rules")
            .update({"is_active": bool(data.is_active)})
            .eq("id", rule_id)
            .eq("organization_id", org_id)
            .execute()
        )
        return {
            "message": f"Automation rule {'enabled' if data.is_active else 'disabled'}.",
            "rule": result.data[0] if result.data else {"id": rule_id, "is_active": bool(data.is_active)},
        }
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Could not update automation rule"
        )


# =====================================
# SETTINGS API
# =====================================

@app.get("/settings")
def get_settings(auth=Depends(get_user_client)):
    client, user = auth
    try:
        org_id = get_organization_id(client, user)
        result = (
            client.table("organization_settings")
            .select("*")
            .eq("organization_id", org_id)
            .limit(1)
            .execute()
        )
        if result.data:
            return {"settings": result.data[0], "persisted": True}
        return {
            "settings": {
                "platform_name": "BizPilot AI",
                "admin_email": user.email or "",
                "default_language": "English",
                "notifications_enabled": True,
            },
            "persisted": False,
        }
    except HTTPException:
        raise
    except Exception as exc:
        err_text = str(exc)
        if "organization_settings" in err_text or "PGRST205" in err_text or "42P01" in err_text:
            raise HTTPException(
                status_code=503,
                detail="Table organization_settings does not exist yet. Run the Settings SQL migration in Supabase."
            )
        raise HTTPException(
            status_code=500,
            detail="Could not load settings"
        )


@app.put("/settings")
def save_settings(data: SettingsRequest, auth=Depends(get_user_client)):
    client, user = auth
    platform_name = data.platform_name.strip()
    admin_email = data.admin_email.strip()
    default_language = data.default_language.strip() or "English"
    notifications_enabled = bool(data.notifications_enabled)

    if not platform_name:
        raise HTTPException(
            status_code=400,
            detail="Platform name is required."
        )
    if admin_email and ("@" not in admin_email or "." not in admin_email.split("@")[-1]):
        raise HTTPException(
            status_code=400,
            detail="Please enter a valid administrator email address."
        )
    if default_language not in ALLOWED_LANGUAGES:
        raise HTTPException(
            status_code=400,
            detail=f"Default language must be one of: {', '.join(sorted(ALLOWED_LANGUAGES))}."
        )

    try:
        org_id = get_organization_id(client, user)
        payload = {
            "organization_id": org_id,
            "platform_name": platform_name,
            "admin_email": admin_email,
            "default_language": default_language,
            "notifications_enabled": notifications_enabled,
        }

        existing = (
            client.table("organization_settings")
            .select("id")
            .eq("organization_id", org_id)
            .limit(1)
            .execute()
        )
        if existing.data:
            result = (
                client.table("organization_settings")
                .update(payload)
                .eq("id", existing.data[0]["id"])
                .eq("organization_id", org_id)
                .execute()
            )
        else:
            result = (
                client.table("organization_settings")
                .insert(payload)
                .execute()
            )

        return {
            "message": "Settings saved successfully.",
            "settings": result.data[0] if result.data else payload,
        }
    except HTTPException:
        raise
    except Exception as exc:
        err_text = str(exc)
        if "organization_settings" in err_text or "PGRST205" in err_text or "42P01" in err_text:
            raise HTTPException(
                status_code=503,
                detail="Table organization_settings does not exist yet. Run the Settings SQL migration in Supabase."
            )
        raise HTTPException(
            status_code=500,
            detail="Could not save settings"
        )


# Serve static frontend at /app
FRONTEND_DIR = Path(__file__).resolve().parent / "frontend"
if FRONTEND_DIR.exists():
    app.mount("/app", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")
