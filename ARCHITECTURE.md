
# BizPilot AI – System Architecture

```mermaid
flowchart TD
    U[Business User] --> UI[Streamlit Application]

    UI --> AUTH[Supabase Authentication]
    UI --> APP[Python Services]

    APP --> AI[Google Gemini API]
    APP --> DB[(Supabase PostgreSQL)]

    DB --> ORG[Business Profiles and Services]
    DB --> KB[Knowledge Base]
    DB --> LEADS[Lead Management]
    DB --> CHAT[Conversations and Messages]
    DB --> AUTO[Automation Rules]

    UI --> DASH[Dashboard]
    UI --> LM[Lead Management]
    LM --> AUTO
    AUTO --> DB
```

## Main Components

- **Frontend:** Streamlit
- **Backend:** Python
- **AI Integration:** Google Gemini API
- **Authentication:** Supabase Auth
- **Database:** Supabase PostgreSQL
- **Automation:** Lead submission triggers active automation rules.

## Data Flow

1. Business user interacts with the Streamlit application.
2. Supabase authenticates the business user.
3. Python services process application requests.
4. Gemini generates AI responses.
5. Supabase PostgreSQL stores business data, leads and conversations.
6. Lead submission triggers configured active automation rules.
7. Dashboard displays business activity and metrics.
