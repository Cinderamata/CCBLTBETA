"""
CircleUp - FastAPI Backend (v2).

Perubahan dari iterasi sebelumnya:
- Search: GET /activities?q=... (title, description, location, vibe_tags, host name)
- Timezone: filter tanggal pakai Asia/Jakarta (WIB), bukan UTC.
- Privacy: participant_ids TIDAK PERNAH bocor di list endpoint; detail endpoint
  hanya membuka roster lengkap untuk host atau peserta confirmed.
- Solo signal: join menerima joined_solo, detail mengembalikan solo_count agregat.
- Approval mode: REQUIRES_APPROVAL benar-benar menyimpan PENDING (lihat RPC v2).
- Payment beta: PAY_UPFRONT diblokir di create activity (paksa FREE/PAY_AT_EVENT).
- Journal: hanya peserta dengan attendance PRESENT dan event sudah berlalu.
- Reviews: scaffold POST /reviews + GET /activities/{id}/reviews.
- Attendance & approval: endpoint host-only.
- Seed: hanya jalan di APP_ENV=development; waktu activity dibulatkan ke jam WIB.
"""
from __future__ import annotations

import logging
import os
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

from dotenv import load_dotenv
from fastapi import APIRouter, Depends, FastAPI, HTTPException, Header, Query, status
from pydantic import BaseModel, Field, field_validator
from starlette.middleware.cors import CORSMiddleware
from supabase import Client, create_client

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

SUPABASE_URL = os.environ["SUPABASE_URL"]
SUPABASE_SERVICE_ROLE_KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
APP_ENV = os.environ.get("APP_ENV", "development").lower()
WIB = ZoneInfo("Asia/Jakarta")

logger = logging.getLogger("circleup")
logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")

sb: Client = create_client(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)


# ---------------------------------------------------------------------------
# Auth helpers
# ---------------------------------------------------------------------------
async def get_current_user(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Missing bearer token")
    token = authorization.split(" ", 1)[1].strip()
    try:
        resp = sb.auth.get_user(token)
        user = resp.user
        if user is None:
            raise ValueError("no user")
        return {"id": str(user.id), "email": user.email}
    except Exception as exc:
        logger.warning("auth.get_user failed: %s", exc)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid token") from exc


async def get_optional_user(authorization: str | None = Header(default=None)) -> dict[str, Any] | None:
    if not authorization:
        return None
    try:
        return await get_current_user(authorization)
    except HTTPException:
        return None


# ---------------------------------------------------------------------------
# Pydantic models
# ---------------------------------------------------------------------------
class CategoryOut(BaseModel):
    id: str
    label: str
    parent_id: str | None = None
    sort_order: int = 0
    emoji_icon: str | None = None


class ProfileOut(BaseModel):
    id: str
    display_name: str
    bio: str = ""
    photo_url: str | None = None
    role: str = "user"
    hosted_count: int = 0
    is_newcomer: bool = True


class ProfileUpdate(BaseModel):
    display_name: str | None = None
    bio: str | None = None
    photo_url: str | None = None


class ActivityCreate(BaseModel):
    title: str = Field(min_length=2, max_length=120)
    description: str = Field(default="", max_length=2000)
    starts_at: datetime
    location: str = Field(min_length=2, max_length=200)
    primary_category: str
    subcategory: str | None = None
    capacity: int = Field(ge=2, le=200)
    price_amount: int = Field(ge=0)
    currency: str = "IDR"
    payment_type: str
    vibe_tags: list[str] = Field(default_factory=list)
    energy_level: str | None = None
    arrival_tip: str = ""
    is_newcomer_friendly: bool = False
    approval_mode: str = "OPEN"
    hero_image_url: str | None = None

    @field_validator("payment_type")
    @classmethod
    def _pt(cls, v: str) -> str:
        if v not in {"FREE", "PAY_UPFRONT", "PAY_AT_EVENT"}:
            raise ValueError("payment_type invalid")
        return v

    @field_validator("approval_mode")
    @classmethod
    def _am(cls, v: str) -> str:
        if v not in {"OPEN", "REQUIRES_APPROVAL"}:
            raise ValueError("approval_mode invalid")
        return v

    @field_validator("energy_level")
    @classmethod
    def _el(cls, v: str | None) -> str | None:
        if v and v not in {"quiet", "chill", "social"}:
            raise ValueError("energy_level invalid")
        return v


class JournalIn(BaseModel):
    emoji: str = Field(min_length=1, max_length=10)
    word: str = Field(min_length=1, max_length=40)
    want_again: bool


class JoinIn(BaseModel):
    joined_solo: bool | None = None


class ReviewIn(BaseModel):
    target_id: str
    target_kind: str  # 'host' | 'participant'
    sentiment: str    # 'positive' | 'neutral' | 'negative'
    tags: list[str] = Field(default_factory=list)
    note: str = ""


class AttendanceIn(BaseModel):
    profile_id: str
    status: str  # 'PRESENT'|'ABSENT'|'NO_SHOW'


class DecisionIn(BaseModel):
    profile_id: str
    decision: str  # 'approve'|'reject'


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def _ensure_profile(user_id: str, email: str | None) -> dict[str, Any]:
    res = sb.table("profiles").select("*").eq("id", user_id).limit(1).execute()
    if res.data:
        return res.data[0]
    default_name = (email or "").split("@", 1)[0] or "Anggota CircleUp"
    sb.table("profiles").insert({"id": user_id, "display_name": default_name}).execute()
    res = sb.table("profiles").select("*").eq("id", user_id).limit(1).execute()
    return res.data[0]


def _date_window(date_filter: str | None, custom_date: str | None) -> tuple[str, str] | None:
    """Compute date window in user's local timezone (WIB) but return UTC ISO."""
    if not date_filter or date_filter == "all":
        return None
    now_local = datetime.now(WIB)
    today_local = now_local.replace(hour=0, minute=0, second=0, microsecond=0)
    if date_filter == "today":
        s, e = today_local, today_local + timedelta(days=1)
    elif date_filter == "tomorrow":
        s = today_local + timedelta(days=1)
        e = s + timedelta(days=1)
    elif date_filter == "week":
        s, e = today_local, today_local + timedelta(days=7)
    elif date_filter == "weekend":
        wd = today_local.weekday()
        days_to_sat = (5 - wd) % 7
        s = today_local + timedelta(days=days_to_sat)
        e = s + timedelta(days=2)
    elif date_filter == "custom" and custom_date:
        try:
            d = datetime.fromisoformat(custom_date).replace(hour=0, minute=0, second=0, microsecond=0)
            d = d.replace(tzinfo=WIB)
            s = d
            e = s + timedelta(days=1)
        except Exception:
            return None
    else:
        return None
    return s.astimezone(timezone.utc).isoformat(), e.astimezone(timezone.utc).isoformat()


def _hydrate_list(row: dict[str, Any]) -> dict[str, Any]:
    """List view: count saja, TIDAK ada participant_ids/participants."""
    host = sb.table("profiles").select("id,display_name,photo_url,hosted_count,is_newcomer").eq("id", row["host_id"]).limit(1).execute().data
    row["host"] = host[0] if host else None
    parts = sb.table("activity_participants").select("status,joined_solo").eq("activity_id", row["id"]).execute().data or []
    confirmed = [p for p in parts if p["status"] == "CONFIRMED"]
    row["participant_count"] = len(confirmed)
    row["is_full"] = len(confirmed) >= int(row.get("capacity", 0))
    row["solo_count"] = sum(1 for p in confirmed if p.get("joined_solo") is True)
    return row


def _hydrate_detail(row: dict[str, Any], viewer_id: str | None) -> dict[str, Any]:
    """Detail view: roster lengkap hanya untuk host atau peserta confirmed."""
    host = sb.table("profiles").select("id,display_name,photo_url,hosted_count,is_newcomer").eq("id", row["host_id"]).limit(1).execute().data
    row["host"] = host[0] if host else None
    parts = sb.table("activity_participants").select("profile_id,status,joined_solo,attendance_status").eq("activity_id", row["id"]).execute().data or []
    confirmed = [p for p in parts if p["status"] == "CONFIRMED"]
    pending = [p for p in parts if p["status"] == "PENDING"]
    row["participant_count"] = len(confirmed)
    row["is_full"] = len(confirmed) >= int(row.get("capacity", 0))
    row["solo_count"] = sum(1 for p in confirmed if p.get("joined_solo") is True)

    is_host = viewer_id == row["host_id"]
    my = next((p for p in parts if p["profile_id"] == viewer_id), None)
    is_member = bool(my and my.get("status") == "CONFIRMED")
    if is_host or is_member:
        ids = [p["profile_id"] for p in confirmed]
        if ids:
            profs = sb.table("profiles").select("id,display_name,photo_url").in_("id", ids).execute().data or []
            row["participants"] = profs
        else:
            row["participants"] = []
    else:
        row["participants"] = []

    row["my_status"] = my["status"] if my else None
    row["my_attendance"] = my.get("attendance_status") if my else None

    if is_host:
        row["pending_requests"] = [
            {"profile_id": p["profile_id"], "joined_solo": p.get("joined_solo")} for p in pending
        ]
        row["attendance"] = [
            {"profile_id": p["profile_id"], "status": p.get("attendance_status")} for p in confirmed
        ]
    else:
        row["pending_requests"] = []
        row["attendance"] = []

    return row


# ---------------------------------------------------------------------------
# Seed (only in development)
# ---------------------------------------------------------------------------
SEED_HEROES = {
    "coffee":   "https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?crop=entropy&cs=srgb&fm=jpg&w=1200&q=85",
    "board":    "https://images.unsplash.com/photo-1677188010559-0667a1ed33a0?crop=entropy&cs=srgb&fm=jpg&w=1200&q=85",
    "hike":     "https://images.unsplash.com/photo-1551632811-561732d1e306?crop=entropy&cs=srgb&fm=jpg&w=1200&q=85",
    "badminton":"https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?crop=entropy&cs=srgb&fm=jpg&w=1200&q=85",
    "music":    "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?crop=entropy&cs=srgb&fm=jpg&w=1200&q=85",
}

CATEGORIES_SEED = [
    {"id": "sports",     "label": "Olahraga",   "parent_id": None, "sort_order": 1, "emoji_icon": None},
    {"id": "games",      "label": "Permainan",  "parent_id": None, "sort_order": 2, "emoji_icon": None},
    {"id": "social",     "label": "Sosial",     "parent_id": None, "sort_order": 3, "emoji_icon": None},
    {"id": "creative",   "label": "Kreatif",    "parent_id": None, "sort_order": 4, "emoji_icon": None},
    {"id": "outdoor",    "label": "Alam",       "parent_id": None, "sort_order": 5, "emoji_icon": None},
    {"id": "learning",   "label": "Belajar",    "parent_id": None, "sort_order": 6, "emoji_icon": None},
    {"id": "networking", "label": "Networking", "parent_id": None, "sort_order": 7, "emoji_icon": None},
    {"id": "services",   "label": "Jasa",       "parent_id": None, "sort_order": 8, "emoji_icon": None},
    {"id": "badminton",   "label": "Badminton",   "parent_id": "sports",   "sort_order": 1},
    {"id": "running",     "label": "Lari",        "parent_id": "sports",   "sort_order": 2},
    {"id": "board-games", "label": "Board Games", "parent_id": "games",    "sort_order": 1},
    {"id": "tabletop",    "label": "Tabletop",    "parent_id": "games",    "sort_order": 2},
    {"id": "coffee-talk", "label": "Coffee Talk", "parent_id": "social",   "sort_order": 1},
    {"id": "music-jam",   "label": "Music Jam",   "parent_id": "creative", "sort_order": 1},
    {"id": "hiking",      "label": "Hiking",      "parent_id": "outdoor",  "sort_order": 1},
]

SARAH_EMAIL = "sarah@circleup.demo"
SARAH_PASSWORD = "Demo#CircleUp2026"


def _wib(days_from_now: int, hour: int, minute: int = 0) -> str:
    base = datetime.now(WIB).replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(days=days_from_now)
    return base.replace(hour=hour, minute=minute).astimezone(timezone.utc).isoformat()


def _seed_categories() -> None:
    sb.table("categories").upsert(CATEGORIES_SEED, on_conflict="id").execute()


def _ensure_sarah() -> str | None:
    try:
        existing = sb.auth.admin.list_users()
        for u in existing:
            if (u.email or "").lower() == SARAH_EMAIL:
                sid = str(u.id)
                sb.table("profiles").upsert({
                    "id": sid, "display_name": "Sarah",
                    "bio": "Senang ketemu orang baru sambil ngobrol santai.",
                    "role": "host", "hosted_count": 20, "is_newcomer": False,
                }, on_conflict="id").execute()
                return sid
        created = sb.auth.admin.create_user({
            "email": SARAH_EMAIL, "password": SARAH_PASSWORD, "email_confirm": True,
            "user_metadata": {"display_name": "Sarah"},
        })
        sid = str(created.user.id)
        sb.table("profiles").upsert({
            "id": sid, "display_name": "Sarah",
            "bio": "Senang ketemu orang baru sambil ngobrol santai.",
            "role": "host", "hosted_count": 20, "is_newcomer": False,
        }, on_conflict="id").execute()
        return sid
    except Exception as exc:
        logger.warning("ensure_sarah failed: %s", exc)
        return None


def _seed_activities(host_id: str) -> None:
    rows = [
        {"title": "Coffee Talk Senin Pagi", "starts_at": _wib(1, 9, 0),
         "description": "Ngopi bareng sambil cerita awal minggu. Datang sendiri pun nyaman.",
         "location": "Sejiwa Coffee, Dago Bandung", "primary_category": "social", "subcategory": "coffee-talk",
         "capacity": 6, "host_id": host_id, "price_amount": 35000, "currency": "IDR", "payment_type": "PAY_AT_EVENT",
         "vibe_tags": ["santai", "ngobrol pelan"], "energy_level": "chill",
         "arrival_tip": "Cari meja di pojok dekat jendela.", "is_newcomer_friendly": True,
         "approval_mode": "OPEN", "hero_image_url": SEED_HEROES["coffee"]},
        {"title": "Board Games Sabtu Sore", "starts_at": _wib(5, 16, 0),
         "description": "Catan, Codenames, Splendor. Aturannya kami ajarin ke pemain baru.",
         "location": "Dice Den Cafe, Kemang", "primary_category": "games", "subcategory": "board-games",
         "capacity": 8, "host_id": host_id, "price_amount": 50000, "currency": "IDR", "payment_type": "PAY_AT_EVENT",
         "vibe_tags": ["welcoming", "kompetitif sehat"], "energy_level": "social",
         "arrival_tip": "Belok kiri setelah pintu masuk, meja merah.", "is_newcomer_friendly": True,
         "approval_mode": "OPEN", "hero_image_url": SEED_HEROES["board"]},
        {"title": "Hiking Santai Gunung Pancar", "starts_at": _wib(6, 5, 30),
         "description": "Trek mudah 2 jam, foto-foto, sarapan bareng di atas.",
         "location": "Pos 1 Gunung Pancar, Sentul", "primary_category": "outdoor", "subcategory": "hiking",
         "capacity": 10, "host_id": host_id, "price_amount": 75000, "currency": "IDR", "payment_type": "PAY_AT_EVENT",
         "vibe_tags": ["energik tapi inklusif"], "energy_level": "social",
         "arrival_tip": "Kumpul jam 5.30 pagi di meeting point.", "is_newcomer_friendly": True,
         "approval_mode": "REQUIRES_APPROVAL", "hero_image_url": SEED_HEROES["hike"]},
        {"title": "Badminton Beginner Friendly", "starts_at": _wib(2, 19, 0),
         "description": "Sesi rekreasi, fokus seru-seruan bukan menang.",
         "location": "GOR Senayan Lapangan 3", "primary_category": "sports", "subcategory": "badminton",
         "capacity": 8, "host_id": host_id, "price_amount": 40000, "currency": "IDR", "payment_type": "PAY_AT_EVENT",
         "vibe_tags": ["santai", "no skill judgment"], "energy_level": "chill",
         "arrival_tip": "Bawa raket atau pinjam dari host.", "is_newcomer_friendly": True,
         "approval_mode": "OPEN", "hero_image_url": SEED_HEROES["badminton"]},
        {"title": "Music Jam Akustik Akhir Pekan", "starts_at": _wib(4, 15, 0),
         "description": "Bawa gitar/ukulele atau cukup datang & nyanyi. Bebas saja.",
         "location": "Studio Lokananta, Jakarta Selatan", "primary_category": "creative", "subcategory": "music-jam",
         "capacity": 12, "host_id": host_id, "price_amount": 0, "currency": "IDR", "payment_type": "FREE",
         "vibe_tags": ["welcoming", "kreatif"], "energy_level": "chill",
         "arrival_tip": "Cari yang pegang gitar oranye.", "is_newcomer_friendly": True,
         "approval_mode": "OPEN", "hero_image_url": SEED_HEROES["music"]},
    ]
    existing = sb.table("activities").select("title").eq("host_id", host_id).execute().data or []
    existing_titles = {row["title"] for row in existing}
    new_rows = [r for r in rows if r["title"] not in existing_titles]
    if new_rows:
        sb.table("activities").insert(new_rows).execute()


def run_seed() -> None:
    if APP_ENV not in {"development", "dev", "local"}:
        logger.info("seed skipped (APP_ENV=%s)", APP_ENV)
        return
    try:
        _seed_categories()
        sid = _ensure_sarah()
        if sid:
            _seed_activities(sid)
        logger.info("seed completed")
    except Exception as exc:
        logger.warning("seed failed: %s", exc)


# ---------------------------------------------------------------------------
# App
# ---------------------------------------------------------------------------
@asynccontextmanager
async def lifespan(app: FastAPI):
    run_seed()
    yield


app = FastAPI(lifespan=lifespan)
api = APIRouter(prefix="/api")


@api.get("/")
async def root() -> dict[str, str]:
    return {"app": "circleup", "status": "ok"}


# --- profile -----------------------------------------------------------------
@api.get("/me/profile", response_model=ProfileOut)
async def me_profile(user=Depends(get_current_user)) -> ProfileOut:
    row = _ensure_profile(user["id"], user.get("email"))
    return ProfileOut(**row)


@api.patch("/me/profile", response_model=ProfileOut)
async def update_profile(payload: ProfileUpdate, user=Depends(get_current_user)) -> ProfileOut:
    _ensure_profile(user["id"], user.get("email"))
    # Kolom role / hosted_count / is_newcomer dijaga oleh trigger DB.
    data = {k: v for k, v in payload.model_dump().items() if v is not None}
    if data:
        sb.table("profiles").update(data).eq("id", user["id"]).execute()
    row = sb.table("profiles").select("*").eq("id", user["id"]).limit(1).execute().data[0]
    return ProfileOut(**row)


# --- categories --------------------------------------------------------------
@api.get("/categories", response_model=list[CategoryOut])
async def list_categories() -> list[CategoryOut]:
    res = sb.table("categories").select("*").order("sort_order").execute()
    return [CategoryOut(**row) for row in (res.data or [])]


# --- activities --------------------------------------------------------------
def _match_query(row: dict[str, Any], q: str, host_name: str | None) -> bool:
    q = q.lower()
    haystack = " ".join([
        row.get("title", ""),
        row.get("description", ""),
        row.get("location", ""),
        row.get("primary_category", "") or "",
        row.get("subcategory", "") or "",
        " ".join(row.get("vibe_tags", []) or []),
        host_name or "",
    ]).lower()
    if "gratis" in q and row.get("payment_type") == "FREE":
        return True
    return q in haystack


@api.get("/activities")
async def list_activities(
    date_filter: str | None = Query(default=None),
    custom_date: str | None = Query(default=None),
    primary_category: str | None = Query(default=None),
    subcategory: str | None = Query(default=None),
    q: str | None = Query(default=None),
) -> list[dict[str, Any]]:
    query = sb.table("activities").select("*").order("starts_at")
    win = _date_window(date_filter, custom_date)
    if win:
        query = query.gte("starts_at", win[0]).lt("starts_at", win[1])
    else:
        query = query.gte("starts_at", datetime.now(timezone.utc).isoformat())
    if primary_category and primary_category != "all":
        query = query.eq("primary_category", primary_category)
    if subcategory:
        query = query.eq("subcategory", subcategory)
    rows = query.execute().data or []

    hydrated = [_hydrate_list(r) for r in rows]

    # search filter di server (case-insensitive)
    if q and q.strip():
        qs = q.strip()
        hydrated = [r for r in hydrated if _match_query(r, qs, (r.get("host") or {}).get("display_name"))]
    return hydrated


@api.get("/activities/{aid}")
async def get_activity(aid: str, viewer=Depends(get_optional_user)) -> dict[str, Any]:
    rows = sb.table("activities").select("*").eq("id", aid).limit(1).execute().data or []
    if not rows:
        raise HTTPException(404, "Activity tidak ditemukan")
    return _hydrate_detail(rows[0], viewer["id"] if viewer else None)


@api.post("/activities", status_code=201)
async def create_activity(payload: ActivityCreate, user=Depends(get_current_user)) -> dict[str, Any]:
    _ensure_profile(user["id"], user.get("email"))
    errors: dict[str, str] = {}

    if payload.payment_type == "PAY_UPFRONT":
        errors["payment_type"] = "Untuk beta, pembayaran upfront belum aktif. Pilih Gratis atau Bayar di tempat."

    if payload.payment_type in {"PAY_UPFRONT", "PAY_AT_EVENT"} and payload.price_amount <= 0:
        errors["price_amount"] = "Activity berbayar harus punya nominal > 0."
    if payload.payment_type == "FREE" and payload.price_amount != 0:
        errors["price_amount"] = "Activity gratis harus bernominal 0."
    if not payload.description.strip():
        errors["description"] = "Deskripsi wajib diisi."
    if not payload.subcategory:
        errors["subcategory"] = "Subkategori wajib dipilih."
    if not payload.vibe_tags:
        errors["vibe_tags"] = "Pilih minimal 1 vibe tag."
    if not payload.energy_level:
        errors["energy_level"] = "Pilih energi sosial activity ini."
    if not payload.arrival_tip.strip():
        errors["arrival_tip"] = "Tulis tip kedatangan singkat untuk peserta."
    if payload.starts_at < datetime.now(timezone.utc):
        errors["starts_at"] = "Tanggal mulai harus di masa depan."
    if errors:
        raise HTTPException(422, detail={"errors": errors})

    cats = sb.table("categories").select("id,parent_id").execute().data or []
    by_id = {c["id"]: c for c in cats}
    pc = by_id.get(payload.primary_category)
    sc = by_id.get(payload.subcategory or "")
    if not pc or pc["parent_id"] is not None:
        raise HTTPException(422, detail={"errors": {"primary_category": "Kategori utama tidak valid."}})
    if not sc or sc["parent_id"] != payload.primary_category:
        raise HTTPException(422, detail={"errors": {"subcategory": "Subkategori tidak cocok dengan kategori utama."}})

    row = payload.model_dump()
    row["starts_at"] = payload.starts_at.astimezone(timezone.utc).isoformat()
    row["host_id"] = user["id"]
    inserted = sb.table("activities").insert(row).execute().data[0]

    profile = sb.table("profiles").select("hosted_count").eq("id", user["id"]).limit(1).execute().data[0]
    sb.table("profiles").update({
        "hosted_count": int(profile["hosted_count"]) + 1,
        "is_newcomer": False, "role": "host",
    }).eq("id", user["id"]).execute()
    return _hydrate_detail(inserted, user["id"])


# --- join --------------------------------------------------------------------
@api.post("/activities/{aid}/join")
async def join_activity(aid: str, payload: JoinIn = JoinIn(), user=Depends(get_current_user)) -> dict[str, Any]:
    _ensure_profile(user["id"], user.get("email"))
    try:
        res = sb.rpc("rpc_join_activity", {
            "p_activity_id": aid,
            "p_profile_id":  user["id"],
            "p_joined_solo": payload.joined_solo,
        }).execute()
        out = res.data if isinstance(res.data, dict) else (res.data[0] if res.data else {"status": "error"})
        return out
    except Exception as exc:
        logger.warning("rpc_join_activity failed: %s", exc)
        raise HTTPException(500, "Gagal memproses join")


# --- leave -------------------------------------------------------------------
@api.post("/activities/{aid}/leave")
async def leave_activity(aid: str, user=Depends(get_current_user)) -> dict[str, str]:
    _ensure_profile(user["id"], user.get("email"))
    arow = sb.table("activities").select("starts_at, host_id").eq("id", aid).limit(1).execute().data
    if not arow:
        raise HTTPException(404, "Activity tidak ditemukan")

    starts_at = datetime.fromisoformat(arow[0]["starts_at"].replace("Z", "+00:00"))
    if datetime.now(timezone.utc) >= starts_at:
        raise HTTPException(403, "Tidak bisa batal setelah aktivitas dimulai.")
    if arow[0]["host_id"] == user["id"]:
        raise HTTPException(403, "Host tidak bisa membatalkan keikutsertaan sebagai peserta.")

    participant = sb.table("activity_participants").select("status").eq("activity_id", aid).eq("profile_id", user["id"]).limit(1).execute().data
    if not participant:
        raise HTTPException(403, "Hanya peserta bisa membatalkan keikutsertaan.")

    status = participant[0]["status"]
    if status == "CANCELLED":
        raise HTTPException(status_code=409, detail="Kamu sudah membatalkan keikutsertaan.")
    if status not in {"PENDING", "CONFIRMED"}:
        raise HTTPException(403, "Status keikutsertaan tidak bisa dibatalkan.")

    res = sb.table("activity_participants").update({"status": "CANCELLED"})
    res = res.eq("activity_id", aid).eq("profile_id", user["id"]).eq("status", status).execute()
    if not res.data:
        raise HTTPException(status_code=409, detail="Kamu sudah membatalkan keikutsertaan.")

    return {"status": "cancelled"}


# --- approval (host only) ----------------------------------------------------
@api.post("/activities/{aid}/decide")
async def decide_request(aid: str, payload: DecisionIn, user=Depends(get_current_user)) -> dict[str, Any]:
    res = sb.rpc("rpc_decide_request", {
        "p_activity_id": aid,
        "p_target_profile": payload.profile_id,
        "p_caller_profile": user["id"],
        "p_decision": payload.decision,
    }).execute()
    out = res.data if isinstance(res.data, dict) else (res.data[0] if res.data else {"status": "error"})
    return out


# --- attendance (host only) --------------------------------------------------
@api.post("/activities/{aid}/attendance")
async def mark_attendance(aid: str, payload: AttendanceIn, user=Depends(get_current_user)) -> dict[str, Any]:
    res = sb.rpc("rpc_mark_attendance", {
        "p_activity_id": aid,
        "p_target_profile": payload.profile_id,
        "p_caller_profile": user["id"],
        "p_status": payload.status,
    }).execute()
    return res.data if isinstance(res.data, dict) else (res.data[0] if res.data else {"status": "error"})


# --- reviews -----------------------------------------------------------------
@api.post("/activities/{aid}/reviews", status_code=201)
async def submit_review(aid: str, payload: ReviewIn, user=Depends(get_current_user)) -> dict[str, Any]:
    # validation: aktivitas sudah selesai
    arow = sb.table("activities").select("starts_at, host_id").eq("id", aid).limit(1).execute().data
    if not arow:
        raise HTTPException(404, "Activity tidak ditemukan")
    if datetime.fromisoformat(arow[0]["starts_at"].replace("Z", "+00:00")) > datetime.now(timezone.utc):
        raise HTTPException(403, "Review hanya bisa diberikan setelah aktivitas selesai.")

    # reviewer harus pernah confirmed
    me = sb.table("activity_participants").select("status,attendance_status").eq("activity_id", aid).eq("profile_id", user["id"]).limit(1).execute().data
    # host boleh review participant
    is_host = arow[0]["host_id"] == user["id"]
    if not is_host:
        if not me or me[0]["status"] != "CONFIRMED" or me[0].get("attendance_status") != "PRESENT":
            raise HTTPException(403, "Hanya peserta hadir yang bisa memberi review.")

    if payload.target_kind not in {"host", "participant"}:
        raise HTTPException(422, "target_kind tidak valid")
    if payload.sentiment not in {"positive", "neutral", "negative"}:
        raise HTTPException(422, "sentiment tidak valid")
    if payload.target_id == user["id"]:
        raise HTTPException(422, "Tidak bisa review diri sendiri")

    row = {
        "activity_id": aid,
        "reviewer_id": user["id"],
        "target_id": payload.target_id,
        "target_kind": payload.target_kind,
        "sentiment": payload.sentiment,
        "tags": payload.tags,
        "note": payload.note.strip(),
    }
    sb.table("event_reviews").upsert(row, on_conflict="activity_id,reviewer_id,target_id,target_kind").execute()
    return {"status": "ok"}


@api.get("/activities/{aid}/reviews")
async def list_reviews(aid: str) -> list[dict[str, Any]]:
    rows = sb.table("event_reviews").select("*").eq("activity_id", aid).order("created_at", desc=True).execute().data or []
    return rows


# --- post-event journaling --------------------------------------------------
@api.post("/activities/{aid}/journal")
async def submit_journal(aid: str, payload: JournalIn, user=Depends(get_current_user)) -> dict[str, Any]:
    _ensure_profile(user["id"], user.get("email"))
    arow = sb.table("activities").select("starts_at").eq("id", aid).limit(1).execute().data
    if not arow:
        raise HTTPException(404, "Activity tidak ditemukan")
    if datetime.fromisoformat(arow[0]["starts_at"].replace("Z", "+00:00")) > datetime.now(timezone.utc):
        raise HTTPException(403, "Journal hanya bisa diisi setelah aktivitas selesai.")

    p = sb.table("activity_participants").select("status,attendance_status").eq("activity_id", aid).eq("profile_id", user["id"]).limit(1).execute().data
    if not p or p[0]["status"] != "CONFIRMED":
        raise HTTPException(403, "Hanya peserta confirmed yang bisa journal.")
    if p[0].get("attendance_status") != "PRESENT":
        raise HTTPException(403, "Journal hanya tersedia setelah host menandai kehadiranmu.")

    row = {
        "activity_id": aid,
        "profile_id": user["id"],
        "emoji": payload.emoji,
        "word": payload.word.strip(),
        "want_again": payload.want_again,
    }
    sb.table("post_event_responses").upsert(row, on_conflict="activity_id,profile_id").execute()
    return {"status": "ok"}


@api.get("/activities/{aid}/journal")
async def get_journal(aid: str, user=Depends(get_current_user)) -> dict[str, Any] | None:
    res = sb.table("post_event_responses").select("*").eq("activity_id", aid).eq("profile_id", user["id"]).limit(1).execute().data
    return res[0] if res else None


# --- my activities -----------------------------------------------------------
@api.get("/me/activities")
async def my_activities(role: str = Query(default="participant"), user=Depends(get_current_user)) -> list[dict[str, Any]]:
    _ensure_profile(user["id"], user.get("email"))
    if role == "host":
        rows = sb.table("activities").select("*").eq("host_id", user["id"]).order("starts_at", desc=True).execute().data or []
    else:
        parts = sb.table("activity_participants").select("activity_id").eq("profile_id", user["id"]).neq("status", "CANCELLED").execute().data or []
        ids = [p["activity_id"] for p in parts]
        if not ids:
            return []
        rows = sb.table("activities").select("*").in_("id", ids).order("starts_at", desc=True).execute().data or []
    return [_hydrate_list(r) for r in rows]


# ---------------------------------------------------------------------------
app.include_router(api)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)
