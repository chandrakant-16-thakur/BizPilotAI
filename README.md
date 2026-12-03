# 🤖 BizPilot AI – AI-Powered Business Automation Assistant

BizPilot AI is an AI-powered business management platform designed to help businesses manage customer enquiries, generate intelligent responses, store business knowledge, and automate workflows.

## 🚀 Features

- **AI Assistant:** Generate intelligent business responses using Google Gemini.
- **Lead Management:** Capture, search, filter, and manage customer leads.
- **Dashboard:** View business metrics, leads, conversations, and automation activity.
- **Knowledge Base:** Store business questions and answers for AI assistance.
- **Business Configuration:** Configure business details and services.
- **Automation:** Create and execute basic lead-related automation rules.
- **Authentication:** Secure login using Supabase Authentication.
- **Database:** Store business data using Supabase.

## 🛠️ Technology Stack

- Python
- Streamlit
- Google Gemini API
- Supabase
- PostgreSQL
- Git and GitHub

## 📁 Project Structure

```text
BizPilotAI/
│
├── app.py
├── requirements.txt
├── .gitignore
│
└── services/
    ├── ai_service.py
    ├── auth_service.py
    └── supabase_client.py
```

## ⚙️ Local Installation

1. Clone the repository:

```bash
git clone https://github.com/chandrakant-16-thakur/BizPilotAI.git
```

2. Open the project folder:

```bash
cd BizPilotAI
```

3. Create a virtual environment:

```bash
python -m venv venv
```

4. Activate it on Windows:

```bash
venv\Scripts\activate
```

5. Install dependencies:

```bash
pip install -r requirements.txt
```

## 🔑 Environment Configuration

Create a `.env` file in the project root:

```env
SUPABASE_URL=your_supabase_url
SUPABASE_KEY=your_supabase_key
GEMINI_API_KEY=your_gemini_api_key
```

Never upload your actual API keys or `.env` file to GitHub.

## ▶️ Run the Application

```bash
streamlit run app.py
```

## 🎯 Project Objective

The objective of BizPilot AI is to demonstrate practical AI integration, lead management, database operations, and business automation in a unified application.

## 👨‍💻 Project

## 👨‍💻 About

BizPilot AI is an independent project demonstrating AI-powered business assistance, customer relationship management, and workflow automation.