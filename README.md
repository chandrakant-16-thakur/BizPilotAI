# BizPilot AI — Multi-Tenant Business Management Platform

BizPilot AI is a multi-tenant business management and AI workflow platform built with a **FastAPI** backend, a **plain HTML/CSS/JavaScript** dark UI, **Supabase** (PostgreSQL + Auth + Row-Level Security), and **Google Gemini**. The original Streamlit application (`app.py`) is also preserved and supported.

## Features

- **Authentication & Session Management**: Supabase Auth login/logout, bearer-token verification on every protected API route, and automatic return to login on expired sessions.
- **Dashboard**: Real-time counts for total leads, new leads, conversations, business profiles, active automation rules, knowledge base entries, and the 5 most recent leads.
- **Business Configuration**: Load, create, and update your business profile and manage active/inactive business services.
- **AI Assistant**: Chat powered by Google Gemini using your business profile, active services, knowledge base, communication tone, language, custom instructions, and recent conversation history.
- **Knowledge Base**: Add, search, edit, and delete organization FAQs.
- **Lead Management**: Create leads, search and filter by status, inspect full details, and update lead statuses (`new`, `contacted`, `converted`, `lost`).
- **Automation**: Create, list, and enable/disable automation rules; active `"New Lead Received"` rules trigger live notifications when a lead is created.
- **Settings**: Load and save organization platform preferences (`organization_settings`).

## Technology Stack

- **Backend API**: Python, FastAPI, Uvicorn
- **Web Frontend**: Plain HTML5, CSS3, Vanilla JavaScript (no frameworks)
- **Legacy UI**: Streamlit (`app.py`)
- **Database & Auth**: Supabase PostgreSQL + Supabase Auth with RLS
- **AI**: Google Gemini (`google-genai`)

## Project Structure

```text
BizPilotAI/
├── app.py                  # Preserved Streamlit application
├── backend.py              # FastAPI REST API + static frontend mount (/app)
├── requirements.txt        # Python dependencies
├── .env                    # Environment variables (never commit)
├── services/
│   ├── ai_service.py       # Google Gemini helper
│   ├── auth_service.py     # Supabase auth & token verification helpers
│   └── supabase_client.py  # Supabase client initialization
└── frontend/
    ├── index.html          # Dark responsive SPA shell
    ├── css/style.css       # Dark theme & responsive styles
    └── js/app.js           # Client-side state, routing, and API calls
```

## Local Setup

1. Clone the repository and open the project folder:

```bash
git clone https://github.com/chandrakant-16-thakur/BizPilotAI.git
cd BizPilotAI
```

2. Create and activate a virtual environment:

```bash
python -m venv venv
# Windows (PowerShell)
.\venv\Scripts\Activate.ps1
# macOS / Linux
source venv/bin/activate
```

3. Install dependencies:

```bash
pip install -r requirements.txt
```

4. Configure `.env` in the project root (never commit `.env` or use the `service_role` key):

```env
SUPABASE_URL=your_supabase_project_url
SUPABASE_KEY=your_supabase_anon_key
GEMINI_API_KEY=your_gemini_api_key
# Optional:
GEMINI_MODEL=gemini-3.5-flash-lite
```

5. **(For Settings page)** Ensure the `organization_settings` table and RLS policies exist in Supabase PostgreSQL:

```sql
CREATE TABLE IF NOT EXISTS public.organization_settings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL UNIQUE REFERENCES public.organizations(id) ON DELETE CASCADE,
    platform_name text NOT NULL DEFAULT 'BizPilot AI',
    admin_email text NOT NULL DEFAULT '',
    default_language text NOT NULL DEFAULT 'English',
    notifications_enabled boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.organization_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Members can view organization settings"
ON public.organization_settings FOR SELECT
USING (
    EXISTS (
        SELECT 1 FROM public.organization_members om
        WHERE om.organization_id = organization_settings.organization_id
          AND om.user_id = auth.uid()
    )
);

CREATE POLICY "Members can insert organization settings"
ON public.organization_settings FOR INSERT
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.organization_members om
        WHERE om.organization_id = organization_settings.organization_id
          AND om.user_id = auth.uid()
    )
);

CREATE POLICY "Members can update organization settings"
ON public.organization_settings FOR UPDATE
USING (
    EXISTS (
        SELECT 1 FROM public.organization_members om
        WHERE om.organization_id = organization_settings.organization_id
          AND om.user_id = auth.uid()
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.organization_members om
        WHERE om.organization_id = organization_settings.organization_id
          AND om.user_id = auth.uid()
    )
);
```

## Running Locally

### Option 1: FastAPI Backend + Web UI (Recommended)

```bash
uvicorn backend:app --reload --host 127.0.0.1 --port 8000
```

- Web UI: `http://127.0.0.1:8000/app/`
- API Docs: `http://127.0.0.1:8000/docs`
- Health Check: `http://127.0.0.1:8000/health`

*(Optional)* If serving `frontend/` separately on port `5500` (e.g., VS Code Live Server), `backend.py` already allows `http://127.0.0.1:5500` and `http://localhost:5500` via CORS.

### Option 2: Legacy Streamlit App

```bash
streamlit run app.py
```

## Deployment Steps

1. **Database**: Confirm all Supabase tables (`organizations`, `organization_members`, `business_profiles`, `services`, `ai_configurations`, `conversations`, `messages`, `knowledge_base`, `leads`, `automation_rules`, and `organization_settings`) have Row-Level Security enabled with policies scoped to `organization_members` (`auth.uid()`).
2. **Environment Variables**: Set `SUPABASE_URL`, `SUPABASE_KEY` (anon/publishable key only), `GEMINI_API_KEY`, and optionally `GEMINI_MODEL` in your hosting provider's secret manager (Render, Railway, Fly.io, Cloud Run, etc.).
3. **CORS**: If hosting the static frontend on a separate domain from the FastAPI backend, add your frontend origin URL to `allow_origins` in `backend.py` (or serve both together from FastAPI at `/app`).
4. **Start Command**:

```bash
uvicorn backend:app --host 0.0.0.0 --port ${PORT:-8000}
```

5. **Health Probe**: Point your platform's health check to `GET /health` (returns `200 {"status": "healthy"}`).
