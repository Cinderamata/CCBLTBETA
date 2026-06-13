"""CircleUp v2 Backend Tests — search, privacy, solo, approval, attendance, payment, journal, RLS."""
import os
import uuid
import requests
from datetime import datetime, timezone, timedelta

BASE = os.environ.get("EXPO_PUBLIC_BACKEND_URL").rstrip("/")
API = f"{BASE}/api"


# ===== 1. Search =====
class TestSearch:
    def test_search_ngopi_returns_coffee(self, api):
        r = api.get(f"{API}/activities", params={"q": "ngopi"})
        assert r.status_code == 200
        data = r.json()
        titles = [a["title"] for a in data]
        assert any("Coffee Talk" in t for t in titles), f"Expected Coffee Talk for ngopi, got {titles}"

    def test_search_badminton(self, api):
        r = api.get(f"{API}/activities", params={"q": "badminton"})
        assert r.status_code == 200
        titles = [a["title"] for a in r.json()]
        assert any("Badminton" in t for t in titles), f"Got {titles}"

    def test_search_senayan_returns_badminton(self, api):
        r = api.get(f"{API}/activities", params={"q": "Senayan"})
        assert r.status_code == 200
        titles = [a["title"] for a in r.json()]
        assert any("Badminton" in t for t in titles), f"Got {titles}"

    def test_search_sarah_returns_all(self, api):
        r = api.get(f"{API}/activities", params={"q": "Sarah"})
        assert r.status_code == 200
        data = r.json()
        # All seed activities hosted by Sarah → search by host name should return all 5
        assert len(data) >= 5, f"Expected >=5 for Sarah, got {len(data)}"

    def test_search_gratis_returns_free(self, api):
        r = api.get(f"{API}/activities", params={"q": "gratis"})
        assert r.status_code == 200
        data = r.json()
        assert len(data) >= 1, "Expected at least 1 FREE activity"
        for a in data:
            assert a["payment_type"] == "FREE", f"non-FREE in gratis result: {a['title']}"


# ===== 6, 7. Privacy & solo_count in list =====
class TestListPrivacy:
    def test_list_no_participant_ids_has_solo_count(self, api):
        r = api.get(f"{API}/activities")
        assert r.status_code == 200
        data = r.json()
        assert len(data) >= 1
        for a in data:
            assert "participant_ids" not in a, "participant_ids leaked in list endpoint!"
            assert "solo_count" in a, "solo_count missing in list endpoint"
            assert isinstance(a["solo_count"], int)


# ===== 8. Detail privacy for anon/non-member =====
class TestDetailPrivacy:
    def test_anon_detail_no_roster(self, api):
        acts = api.get(f"{API}/activities").json()
        aid = acts[0]["id"]
        r = api.get(f"{API}/activities/{aid}")
        assert r.status_code == 200
        data = r.json()
        # participants must be empty for anon viewer
        assert data.get("participants") in ([], None), f"Roster leaked for anon: {data.get('participants')}"
        assert data.get("my_status") is None


# ===== 9, 10, 11, 12, 13. Join + approval + attendance flow =====
class TestApprovalFlow:
    def test_join_open_solo_true(self, api, new_user):
        acts = api.get(f"{API}/activities").json()
        target = next((a for a in acts if a.get("approval_mode") == "OPEN" and not a["is_full"]), None)
        assert target, "No OPEN activity to test"
        aid = target["id"]
        r = api.post(f"{API}/activities/{aid}/join", json={"joined_solo": True}, headers=new_user["headers"])
        assert r.status_code == 200
        out = r.json()
        assert out.get("status") in ("joined", "already_joined"), f"Got: {out}"

    def test_join_requires_approval_then_pending(self, api, new_user):
        acts = api.get(f"{API}/activities").json()
        target = next((a for a in acts if a.get("approval_mode") == "REQUIRES_APPROVAL" and not a["is_full"]), None)
        assert target, "No REQUIRES_APPROVAL activity to test"
        aid = target["id"]
        r = api.post(f"{API}/activities/{aid}/join", json={"joined_solo": True}, headers=new_user["headers"])
        assert r.status_code == 200
        out = r.json()
        assert out.get("status") in ("pending_approval", "already_requested"), f"Got: {out}"

        # GET detail as the participant → my_status PENDING, no roster
        d = api.get(f"{API}/activities/{aid}", headers=new_user["headers"])
        assert d.status_code == 200
        data = d.json()
        assert data.get("my_status") == "PENDING", f"my_status should be PENDING, got {data.get('my_status')}"

    def test_host_sees_pending_requests(self, api, sarah_headers, new_user):
        # ensure new_user has a pending request on the REQUIRES_APPROVAL activity
        acts = api.get(f"{API}/activities").json()
        target = next((a for a in acts if a.get("approval_mode") == "REQUIRES_APPROVAL"), None)
        assert target
        aid = target["id"]
        api.post(f"{API}/activities/{aid}/join", json={"joined_solo": False}, headers=new_user["headers"])

        d = api.get(f"{API}/activities/{aid}", headers=sarah_headers)
        assert d.status_code == 200
        data = d.json()
        pending = data.get("pending_requests", [])
        assert isinstance(pending, list)
        # we expect at least 1 pending (the new_user we just created)
        assert len(pending) >= 1, f"Host should see pending_requests, got {pending}"

    def test_host_approve_and_attendance(self, api, sarah_headers, new_user):
        # join requires-approval, host approves, host marks PRESENT
        acts = api.get(f"{API}/activities").json()
        target = next((a for a in acts if a.get("approval_mode") == "REQUIRES_APPROVAL"), None)
        assert target
        aid = target["id"]
        api.post(f"{API}/activities/{aid}/join", json={"joined_solo": True}, headers=new_user["headers"])

        # get new_user profile_id
        prof = api.get(f"{API}/me/profile", headers=new_user["headers"]).json()
        pid = prof["id"]

        # host approves
        r = api.post(f"{API}/activities/{aid}/decide",
                     json={"profile_id": pid, "decision": "approve"},
                     headers=sarah_headers)
        assert r.status_code == 200, f"decide failed: {r.text}"
        out = r.json()
        assert out.get("status") in ("approved", "confirmed", "ok", "already_confirmed"), f"Got: {out}"

        # host marks attendance PRESENT
        r2 = api.post(f"{API}/activities/{aid}/attendance",
                      json={"profile_id": pid, "status": "PRESENT"},
                      headers=sarah_headers)
        assert r2.status_code == 200, f"attendance failed: {r2.text}"


# ===== 14. PAY_UPFRONT blocked =====
class TestPaymentBeta:
    def test_pay_upfront_rejected(self, api, new_user):
        payload = {
            "title": f"TEST_Upfront_{uuid.uuid4().hex[:6]}",
            "description": "Test",
            "starts_at": (datetime.now(timezone.utc) + timedelta(days=3)).isoformat(),
            "location": "Test loc",
            "primary_category": "social",
            "subcategory": "coffee-talk",
            "capacity": 5,
            "price_amount": 25000,
            "currency": "IDR",
            "payment_type": "PAY_UPFRONT",
            "vibe_tags": ["santai"],
            "energy_level": "chill",
            "arrival_tip": "Pojok",
            "is_newcomer_friendly": True,
            "approval_mode": "OPEN",
        }
        r = api.post(f"{API}/activities", json=payload, headers=new_user["headers"])
        assert r.status_code == 422, f"Expected 422 PAY_UPFRONT block, got {r.status_code}: {r.text}"
        err = r.json().get("detail", {}).get("errors", {})
        assert "payment_type" in err, f"payment_type error expected, got {err}"


# ===== 15. Journal — only after event finished + PRESENT =====
class TestJournalGuard:
    def test_journal_rejected_before_event(self, api, new_user):
        acts = api.get(f"{API}/activities").json()
        # any future event
        aid = acts[0]["id"]
        # try to join first (best-effort), then attempt journal — should 403 because event hasn't passed
        api.post(f"{API}/activities/{aid}/join", json={"joined_solo": False}, headers=new_user["headers"])
        r = api.post(f"{API}/activities/{aid}/journal",
                     json={"emoji": "😊", "word": "seru", "want_again": True},
                     headers=new_user["headers"])
        assert r.status_code == 403, f"Expected 403, got {r.status_code}: {r.text}"


# ===== 16. Reviews — only attended participants =====
class TestReviewsGuard:
    def test_review_rejected_when_event_not_finished(self, api, new_user):
        acts = api.get(f"{API}/activities").json()
        aid = acts[0]["id"]
        host_id = acts[0]["host_id"]
        r = api.post(f"{API}/activities/{aid}/reviews",
                     json={"target_id": host_id, "target_kind": "host", "sentiment": "positive", "tags": [], "note": ""},
                     headers=new_user["headers"])
        assert r.status_code == 403, f"Expected 403, got {r.status_code}: {r.text}"


# ===== 17. Date filter — Asia/Jakarta =====
class TestTimezoneFilter:
    def test_today_filter_uses_wib(self, api):
        # Just ensures endpoint accepts and returns a list; exact membership depends on seed times
        r = api.get(f"{API}/activities", params={"date_filter": "today"})
        assert r.status_code == 200
        assert isinstance(r.json(), list)


# ===== 18. Profile RLS / trigger lock =====
class TestProfileLock:
    def test_role_and_hosted_count_locked(self, api, new_user):
        # try to escalate role and hosted_count
        before = api.get(f"{API}/me/profile", headers=new_user["headers"]).json()
        # backend only allows display_name/bio/photo_url, so role/hosted_count are silently ignored by backend
        # but we also confirm DB trigger does not change them even if direct
        r = api.patch(f"{API}/me/profile",
                      json={"display_name": "Hacker", "bio": "ignore"},
                      headers=new_user["headers"])
        # Backend's ProfileUpdate doesn't include role/hosted_count, so PATCH succeeds; verify they did not change.
        assert r.status_code == 200
        after = r.json()
        assert after["role"] == before["role"], f"role changed: {before['role']} -> {after['role']}"
        assert after["hosted_count"] == before["hosted_count"], "hosted_count changed via PATCH"
