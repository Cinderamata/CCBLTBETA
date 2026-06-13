"""Shared fixtures for CircleUp backend tests."""
import os
import requests
import pytest
from dotenv import load_dotenv
from pathlib import Path

load_dotenv(Path(__file__).resolve().parents[2] / "frontend" / ".env")
load_dotenv(Path(__file__).resolve().parents[1] / ".env")

BASE_URL = os.environ["EXPO_PUBLIC_BACKEND_URL"].rstrip("/")
SUPABASE_URL = os.environ["SUPABASE_URL"].rstrip("/")
SUPABASE_ANON_KEY = os.environ["SUPABASE_ANON_KEY"]

SARAH_EMAIL = "sarah@circleup.demo"
SARAH_PASSWORD = "Demo#CircleUp2026"


@pytest.fixture(scope="session")
def base_url() -> str:
    return BASE_URL


@pytest.fixture(scope="session")
def api():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


def _supabase_login(email: str, password: str) -> dict:
    r = requests.post(
        f"{SUPABASE_URL}/auth/v1/token?grant_type=password",
        headers={"apikey": SUPABASE_ANON_KEY, "Content-Type": "application/json"},
        json={"email": email, "password": password},
        timeout=20,
    )
    r.raise_for_status()
    return r.json()


def _supabase_signup(email: str, password: str) -> dict:
    r = requests.post(
        f"{SUPABASE_URL}/auth/v1/signup",
        headers={"apikey": SUPABASE_ANON_KEY, "Content-Type": "application/json"},
        json={"email": email, "password": password},
        timeout=20,
    )
    r.raise_for_status()
    return r.json()


@pytest.fixture(scope="session")
def sarah_token() -> str:
    data = _supabase_login(SARAH_EMAIL, SARAH_PASSWORD)
    tok = data.get("access_token")
    if not tok:
        pytest.skip(f"Cannot login Sarah: {data}")
    return tok


@pytest.fixture(scope="session")
def sarah_headers(sarah_token):
    return {"Authorization": f"Bearer {sarah_token}", "Content-Type": "application/json"}


@pytest.fixture(scope="session")
def new_user():
    """Create a fresh test user for join/journal flows."""
    import uuid
    email = f"test_user_{uuid.uuid4().hex[:8]}@circleup.test"
    password = "TestUser#2026"
    try:
        data = _supabase_signup(email, password)
        tok = data.get("access_token")
        if not tok:
            # try login (maybe already exists)
            data = _supabase_login(email, password)
            tok = data.get("access_token")
        if not tok:
            pytest.skip(f"Cannot create test user: {data}")
        return {"email": email, "password": password, "token": tok,
                "headers": {"Authorization": f"Bearer {tok}", "Content-Type": "application/json"}}
    except Exception as e:
        pytest.skip(f"Signup failed: {e}")
