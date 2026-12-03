
from services.supabase_client import supabase


def login_user(email, password):
    try:
        response = supabase.auth.sign_in_with_password({
            "email": email,
            "password": password
        })

        return response

    except Exception as e:
        print("Login error:", e)
        return None

from supabase import create_client
from services.supabase_client import SUPABASE_URL, SUPABASE_KEY


def create_authenticated_client(email, password):
    client = create_client(SUPABASE_URL, SUPABASE_KEY)

    response = client.auth.sign_in_with_password({
        "email": email,
        "password": password
    })

    return client, response
