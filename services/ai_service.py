
import os
from dotenv import load_dotenv
from google import genai

load_dotenv()

def generate_response(prompt):
    api_key = os.getenv("GEMINI_API_KEY")

    if not api_key:
        raise ValueError("GEMINI_API_KEY missing from .env file")

    client = genai.Client(api_key=api_key)
    model_name = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")

    response = client.models.generate_content(
        model=model_name,
        contents=prompt
    )

    return response.text or "No response received."
