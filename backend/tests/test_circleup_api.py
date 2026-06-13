"""CircleUp Backend Tests — Pytest"""
import os
import requests
import time
import uuid
from datetime import datetime, timezone, timedelta

if "EXPO_PUBLIC_BACKEND_URL" not in os.environ:
    raise RuntimeError("EXPO_PUBLIC_BACKEND_URL must be set for backend tests")
BASE = os.environ["EXPO_PUBLIC_BACKEND_URL"].rstrip("/")
if "SUPABASE_URL" not in os.environ or "SUPABASE_ANON_KEY" not in os.environ:
    raise RuntimeError("SUPABASE_URL and SUPABASE_ANON_KEY must be set for backend tests")
SUPABASE_URL = os.environ["SUPABASE_URL"]
SUPABASE_ANON_KEY = os.environ["SUPABASE_ANON_KEY"]
API = f"{BASE}/api"


# ===== Health & Public =====
class TestPublic:
    def test_root_health(self, api):
        r = api.get(f"{API}/")
        assert r.status_code == 200
        assert r.json().get("app") == "circleup"

    def test_categories_count_15(self, api):
        r = api.get(f"{API}/categories")
        assert r.status_code == 200
        data = r.json()
        assert len(data) == 15, f"Expected 15 categories, got {len(data)}"
        primaries = [c for c in data if c["parent_id"] is None]
        subs = [c for c in data if c["parent_id"] is not None]
        assert len(primaries) == 8, f"Expected 8 primaries, got {len(primaries)}"
        assert len(subs) == 7, f"Expected 7 subs, got {len(subs)}"
        # Indonesian labels present
        labels = {c["label"] for c in primaries}
        assert {"Olahraga", "Permainan", "Sosial", "Kreatif", "Alam"}.issubset(labels)

    def test_activities_list_5_demo(self, api):
        r = api.get(f"{API}/activities")
        assert r.status_code == 200
        data = r.json()
        assert len(data) == 5, f"Expected 5 demo activities, got {len(data)}"
        first = data[0]
        # money model: integer
        assert isinstance(first["price_amount"], int), "price_amount must be integer"
        # host hydrated
        assert first.get("host") is not None
        assert "display_name" in first["host"]
        # counts present
        assert "participant_count" in first
        assert "is_full" in first
        # _id excluded (Mongo not used, but ensure no internal id leak)
        assert "_id" not in first

    def test_activity_detail(self, api):
        r = api.get(f"{API}/activities")
        aid = r.json()[0]["id"]
        r2 = api.get(f"{API}/activities/{aid}")
        assert r2.status_code == 200
        data = r2.json()
        assert data["id"] == aid
        assert "participants" in data

    def test_activity_detail_404(self, api):
        r = api.get(f"{API}/activities/00000000-0000-0000-0000-000000000000")
        assert r.status_code == 404


# ===== Date filters =====
class TestDateFilters:
    def test_date_filter_today(self, api):
        r = api.get(f"{API}/activities", params={"date_filter": "today"})
        assert r.status_code == 200
        # Should return a list (may be empty)
        assert isinstance(r.json(), list)

    def test_date_filter_week(self, api):
        r = api.get(f"{API}/activities", params={"date_filter": "week"})
        assert r.status_code == 200
        data = r.json()
        # All seed activities are within next 7 days → expect all 5
        assert len(data) >= 4

    def test_date_filter_tomorrow(self, api):
        r = api.get(f"{API}/activities", params={"date_filter": "tomorrow"})
        assert r.status_code == 200

    def test_date_filter_weekend(self, api):
        r = api.get(f"{API}/activities", params={"date_filter": "weekend"})
        assert r.status_code == 200

    def test_date_filter_custom(self, api):
        tomorrow = (datetime.now(timezone.utc) + timedelta(days=1)).strftime("%Y-%m-%d")
        r = api.get(f"{API}/activities", params={"date_filter": "custom", "custom_date": tomorrow})
        assert r.status_code == 200

    def test_filter_primary_category(self, api):
        r = api.get(f"{API}/activities", params={"primary_category": "social"})
        assert r.status_code == 200
        data = r.json()
        for a in data:
            assert a["primary_category"] == "social"


# ===== Auth-protected =====
class TestAuth:
    def test_protected_without_token(self, api):
        r = api.get(f"{API}/me/profile")
        assert r.status_code == 401

    def test_protected_invalid_token(self, api):
        r = api.get(f"{API}/me/profile", headers={"Authorization": "Bearer garbage_token"})
        assert r.status_code == 401

    def test_sarah_profile(self, api, sarah_headers):
        r = api.get(f"{API}/me/profile", headers=sarah_headers)
        assert r.status_code == 200
        p = r.json()
        assert p["display_name"] == "Sarah"
        assert p["hosted_count"] >= 5, f"Sarah should have hosted_count>=5, got {p['hosted_count']}"
        assert p["role"] == "host"

    def test_sarah_hosted_activities(self, api, sarah_headers):
        r = api.get(f"{API}/me/activities", params={"role": "host"}, headers=sarah_headers)
        assert r.status_code == 200
        data = r.json()
        assert len(data) >= 5, f"Sarah should host >=5 activities, got {len(data)}"

    def test_sarah_participant_empty(self, api, sarah_headers):
        r = api.get(f"{API}/me/activities", params={"role": "participant"}, headers=sarah_headers)
        assert r.status_code == 200
        assert isinstance(r.json(), list)


# ===== Create activity validation =====
class TestCreateActivityValidation:
    def _base_payload(self):
        return {
            "title": "TEST_Activity",
            "description": "Test description for activity",
            "starts_at": (datetime.now(timezone.utc) + timedelta(days=3)).isoformat(),
            "location": "Test Location",
            "primary_category": "social",
            "subcategory": "coffee-talk",
            "capacity": 5,
            "price_amount": 0,
            "currency": "IDR",
            "payment_type": "FREE",
            "vibe_tags": ["santai"],
            "energy_level": "chill",
            "arrival_tip": "Cari di pojok",
            "is_newcomer_friendly": True,
            "approval_mode": "OPEN",
        }

    def test_paid_zero_amount_rejected(self, api, new_user):
        p = self._base_payload()
        p["title"] = "TEST_PaidZero"
        p["payment_type"] = "PAY_UPFRONT"
        p["price_amount"] = 0
        r = api.post(f"{API}/activities", json=p, headers=new_user["headers"])
        assert r.status_code == 422
        err = r.json().get("detail", {}).get("errors", {})
        assert "price_amount" in err

    def test_missing_vibe_tags_rejected(self, api, new_user):
        p = self._base_payload()
        p["title"] = "TEST_NoVibe"
        p["vibe_tags"] = []
        r = api.post(f"{API}/activities", json=p, headers=new_user["headers"])
        assert r.status_code == 422
        assert "vibe_tags" in r.json().get("detail", {}).get("errors", {})

    def test_missing_energy_level_rejected(self, api, new_user):
        p = self._base_payload()
        p["title"] = "TEST_NoEnergy"
        p["energy_level"] = None
        r = api.post(f"{API}/activities", json=p, headers=new_user["headers"])
        assert r.status_code == 422

    def test_past_starts_at_rejected(self, api, new_user):
        p = self._base_payload()
        p["title"] = "TEST_PastDate"
        p["starts_at"] = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()
        r = api.post(f"{API}/activities", json=p, headers=new_user["headers"])
        assert r.status_code == 422

    def test_missing_subcategory_rejected(self, api, new_user):
        p = self._base_payload()
        p["title"] = "TEST_NoSub"
        p["subcategory"] = None
        r = api.post(f"{API}/activities", json=p, headers=new_user["headers"])
        assert r.status_code == 422

    def test_subcategory_mismatch_rejected(self, api, new_user):
        p = self._base_payload()
        p["title"] = "TEST_SubMismatch"
        p["primary_category"] = "social"
        p["subcategory"] = "badminton"  # belongs to sports
        r = api.post(f"{API}/activities", json=p, headers=new_user["headers"])
        assert r.status_code == 422

    def test_create_valid_and_persist(self, api, new_user):
        p = self._base_payload()
        p["title"] = f"TEST_Valid_{datetime.now().timestamp():.0f}"
        r = api.post(f"{API}/activities", json=p, headers=new_user["headers"])
        assert r.status_code == 201, f"Create failed: {r.text}"
        created = r.json()
        assert created["title"] == p["title"]
        assert created["price_amount"] == 0
        aid = created["id"]
        # verify via GET
        g = api.get(f"{API}/activities/{aid}")
        assert g.status_code == 200
        assert g.json()["title"] == p["title"]
        # profile bumped to host
        prof = api.get(f"{API}/me/profile", headers=new_user["headers"]).json()
        assert prof["role"] == "host"


# ===== Join activity (race-safe) =====
class TestJoin:
    def test_host_cannot_join_own(self, api, sarah_headers):
        acts = api.get(f"{API}/activities").json()
        aid = acts[0]["id"]
        r = api.post(f"{API}/activities/{aid}/join", headers=sarah_headers)
        assert r.status_code == 200
        out = r.json()
        # Should indicate cannot join own (host_self / error status)
        assert out.get("status") in ("host_self", "error", "already_host"), f"Unexpected: {out}"

    def test_join_then_already_joined(self, api, new_user):
        acts = api.get(f"{API}/activities").json()
        # find non-full, OPEN approval
        target = next((a for a in acts if not a["is_full"] and a.get("approval_mode") == "OPEN"), acts[0])
        aid = target["id"]
        r1 = api.post(f"{API}/activities/{aid}/join", headers=new_user["headers"])
        assert r1.status_code == 200
        out1 = r1.json()
        assert out1.get("status") in ("joined", "confirmed", "requested", "ok"), f"First join: {out1}"
        # second time
        r2 = api.post(f"{API}/activities/{aid}/join", headers=new_user["headers"])
        assert r2.status_code == 200
        out2 = r2.json()
        assert out2.get("status") in ("already_joined", "already_requested", "duplicate"), f"Second join: {out2}"


class TestLeaveActivity:
    def _create_activity(self, api, headers, approval_mode="OPEN", starts_at=None):
        payload = {
            "title": f"TEST_Leave_{uuid.uuid4().hex[:8]}",
            "description": "Test leave activity",
            "starts_at": (starts_at or (datetime.now(timezone.utc) + timedelta(days=3))).isoformat(),
            "location": "Test Location",
            "primary_category": "social",
            "subcategory": "coffee-talk",
            "capacity": 2,
            "price_amount": 0,
            "currency": "IDR",
            "payment_type": "FREE",
            "vibe_tags": ["santai"],
            "energy_level": "chill",
            "arrival_tip": "Cari di pojok",
            "is_newcomer_friendly": True,
            "approval_mode": approval_mode,
        }
        r = api.post(f"{API}/activities", json=payload, headers=headers)
        assert r.status_code == 201, r.text
        return r.json()

    def _register_user(self):
        supabase_url = SUPABASE_URL
        supabase_anon_key = SUPABASE_ANON_KEY
        if not supabase_url or not supabase_anon_key:
            raise RuntimeError("SUPABASE_URL and SUPABASE_ANON_KEY must be set for backend tests")
        email = f"test_leave_{uuid.uuid4().hex[:8]}@circleup.test"
        password = "TestUser#2026"
        r = requests.post(
            f"{supabase_url}/auth/v1/signup",
            headers={"apikey": supabase_anon_key, "Content-Type": "application/json"},
            json={"email": email, "password": password},
            timeout=20,
        )
        r.raise_for_status()
        data = r.json()
        token = data.get("access_token")
        if not token:
            r = requests.post(
                f"{SUPABASE_URL}/auth/v1/token?grant_type=password",
                headers={"apikey": SUPABASE_ANON_KEY, "Content-Type": "application/json"},
                json={"email": email, "password": password},
            )
            r.raise_for_status()
            token = r.json().get("access_token")
        assert token, "failed to create second test user"
        return {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}

    def test_confirmed_participant_can_leave(self, api, sarah_headers, new_user):
        activity = self._create_activity(api, sarah_headers, approval_mode="OPEN")
        r = api.post(f"{API}/activities/{activity['id']}/join", headers=new_user["headers"])
        assert r.status_code == 200
        out = r.json()
        assert out.get("status") in ("joined", "confirmed", "ok")

        leave = api.post(f"{API}/activities/{activity['id']}/leave", headers=new_user["headers"])
        assert leave.status_code == 200
        assert leave.json().get("status") == "cancelled"

        detail = api.get(f"{API}/activities/{activity['id']}", headers=new_user["headers"]).json()
        assert detail["my_status"] == "CANCELLED"
        assert detail["participant_count"] == 0
        assert detail["is_full"] is False

        me = api.get(f"{API}/me/activities", params={"role": "participant"}, headers=new_user["headers"]).json()
        assert activity["id"] not in [item["id"] for item in me]

    def test_pending_participant_can_leave(self, api, sarah_headers, new_user):
        activity = self._create_activity(api, sarah_headers, approval_mode="REQUIRES_APPROVAL")
        r = api.post(f"{API}/activities/{activity['id']}/join", headers=new_user["headers"])
        assert r.status_code == 200
        out = r.json()
        assert out.get("status") == "pending_approval"

        leave = api.post(f"{API}/activities/{activity['id']}/leave", headers=new_user["headers"])
        assert leave.status_code == 200
        assert leave.json().get("status") == "cancelled"

        detail = api.get(f"{API}/activities/{activity['id']}", headers=new_user["headers"]).json()
        assert detail["my_status"] == "CANCELLED"
        assert detail["participant_count"] == 0

    def test_cancelled_participant_cannot_leave_again(self, api, sarah_headers, new_user):
        activity = self._create_activity(api, sarah_headers, approval_mode="OPEN")
        r = api.post(f"{API}/activities/{activity['id']}/join", headers=new_user["headers"])
        assert r.status_code == 200

        leave = api.post(f"{API}/activities/{activity['id']}/leave", headers=new_user["headers"])
        assert leave.status_code == 200

        retry = api.post(f"{API}/activities/{activity['id']}/leave", headers=new_user["headers"])
        assert retry.status_code == 409
        assert "sudah membatalkan" in retry.json().get("detail", "")

    def test_rejected_participant_cannot_leave(self, api, sarah_headers, new_user):
        activity = self._create_activity(api, sarah_headers, approval_mode="REQUIRES_APPROVAL")
        join = api.post(f"{API}/activities/{activity['id']}/join", headers=new_user["headers"])
        assert join.status_code == 200
        target_id = api.get(f"{API}/me/profile", headers=new_user["headers"]).json()["id"]

        reject = api.post(
            f"{API}/activities/{activity['id']}/decide",
            headers=sarah_headers,
            json={"profile_id": target_id, "decision": "reject"},
        )
        assert reject.status_code == 200
        assert reject.json().get("status") == "rejected"

        leave = api.post(f"{API}/activities/{activity['id']}/leave", headers=new_user["headers"])
        assert leave.status_code == 403

    def test_host_cannot_use_participant_leave(self, api, sarah_headers):
        activity = self._create_activity(api, sarah_headers, approval_mode="OPEN")
        leave = api.post(f"{API}/activities/{activity['id']}/leave", headers=sarah_headers)
        assert leave.status_code == 403
        assert "Host tidak bisa" in leave.json().get("detail", "")

    def test_participant_cannot_leave_after_activity_starts(self, api, sarah_headers, new_user):
        starts_at = (datetime.now(timezone.utc) + timedelta(seconds=6)).isoformat()
        activity = self._create_activity(api, sarah_headers, approval_mode="OPEN", starts_at=starts_at)
        r = api.post(f"{API}/activities/{activity['id']}/join", headers=new_user["headers"])
        assert r.status_code == 200
        time.sleep(7)

        leave = api.post(f"{API}/activities/{activity['id']}/leave", headers=new_user["headers"])
        assert leave.status_code == 403
        assert "setelah aktivitas dimulai" in leave.json().get("detail", "")

    def test_cancelled_row_excluded_from_solo_count_and_capacity(self, api, sarah_headers, new_user):
        activity = self._create_activity(api, sarah_headers, approval_mode="OPEN")
        r = api.post(
            f"{API}/activities/{activity['id']}/join",
            headers=new_user["headers"],
            json={"joined_solo": True},
        )
        assert r.status_code == 200

        leave = api.post(f"{API}/activities/{activity['id']}/leave", headers=new_user["headers"])
        assert leave.status_code == 200

        detail = api.get(f"{API}/activities/{activity['id']}", headers=new_user["headers"]).json()
        assert detail["participant_count"] == 0
        assert detail["solo_count"] == 0
        assert detail["is_full"] is False

    def test_cancelled_participant_receives_empty_roster(self, api, sarah_headers, new_user):
        activity = self._create_activity(api, sarah_headers, approval_mode="OPEN")
        r = api.post(f"{API}/activities/{activity['id']}/join", headers=new_user["headers"])
        assert r.status_code == 200
        leave = api.post(f"{API}/activities/{activity['id']}/leave", headers=new_user["headers"])
        assert leave.status_code == 200

        detail = api.get(f"{API}/activities/{activity['id']}", headers=new_user["headers"]).json()
        assert detail["my_status"] == "CANCELLED"
        assert detail["participants"] == []

    def test_pending_participant_cannot_see_confirmed_roster(self, api, sarah_headers, new_user):
        activity = self._create_activity(api, sarah_headers, approval_mode="REQUIRES_APPROVAL")
        r = api.post(f"{API}/activities/{activity['id']}/join", headers=new_user["headers"])
        assert r.status_code == 200
        assert r.json().get("status") == "pending_approval"

        detail = api.get(f"{API}/activities/{activity['id']}", headers=new_user["headers"]).json()
        assert detail["my_status"] == "PENDING"
        assert detail["participants"] == []

    def test_confirmed_participant_can_see_roster(self, api, sarah_headers, new_user):
        activity = self._create_activity(api, sarah_headers, approval_mode="OPEN")
        r = api.post(f"{API}/activities/{activity['id']}/join", headers=new_user["headers"])
        assert r.status_code == 200
        assert r.json().get("status") in ("joined", "confirmed", "ok")

        detail = api.get(f"{API}/activities/{activity['id']}", headers=new_user["headers"]).json()
        assert detail["my_status"] == "CONFIRMED"
        assert isinstance(detail["participants"], list)
        assert any(p["id"] == api.get(f"{API}/me/profile", headers=new_user["headers"]).json()["id"] for p in detail["participants"])

    def test_host_can_still_see_roster(self, api, sarah_headers, new_user):
        activity = self._create_activity(api, sarah_headers, approval_mode="OPEN")
        r = api.post(f"{API}/activities/{activity['id']}/join", headers=new_user["headers"])
        assert r.status_code == 200

        new_profile = api.get(f"{API}/me/profile", headers=new_user["headers"]).json()
        detail = api.get(f"{API}/activities/{activity['id']}", headers=sarah_headers).json()
        assert detail["pending_requests"] == []
        assert isinstance(detail["participants"], list)
        assert len(detail["participants"]) >= 1
        assert any(p["id"] == new_profile["id"] for p in detail["participants"])

    def test_unauthenticated_leave_is_rejected(self, api, new_user):
        activity = api.post(
            f"{API}/activities",
            json={
                "title": f"TEST_Leave_{uuid.uuid4().hex[:8]}",
                "description": "Test leave unauthenticated",
                "starts_at": (datetime.now(timezone.utc) + timedelta(days=3)).isoformat(),
                "location": "Test Location",
                "primary_category": "social",
                "subcategory": "coffee-talk",
                "capacity": 2,
                "price_amount": 0,
                "currency": "IDR",
                "payment_type": "FREE",
                "vibe_tags": ["santai"],
                "energy_level": "chill",
                "arrival_tip": "Cari di pojok",
                "is_newcomer_friendly": True,
                "approval_mode": "OPEN",
            },
            headers=sarah_headers,
        )
        assert activity.status_code == 201
        aid = activity.json()["id"]

        leave = api.post(f"{API}/activities/{aid}/leave")
        assert leave.status_code == 401

    def test_user_cannot_cancel_another_participant(self, api, sarah_headers, new_user):
        activity = self._create_activity(api, sarah_headers, approval_mode="OPEN")
        r = api.post(f"{API}/activities/{activity['id']}/join", headers=new_user["headers"])
        assert r.status_code == 200

        other_headers = self._register_user()
        leave = api.post(f"{API}/activities/{activity['id']}/leave", headers=other_headers)
        assert leave.status_code == 403
        assert "Hanya peserta" in leave.json().get("detail", "")
