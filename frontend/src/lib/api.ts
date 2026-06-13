/**
 * Typed API client untuk FastAPI backend CircleUp.
 * Selalu menambahkan Authorization: Bearer <access_token> jika user sudah sign-in.
 */
import { supabase } from "@/src/lib/supabase";

const BASE = process.env.EXPO_PUBLIC_BACKEND_URL ?? "";

async function authHeader(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function request<T>(
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
    ...(init.headers as Record<string, string> | undefined),
    ...(await authHeader()),
  };
  const res = await fetch(`${BASE}/api${path}`, { ...init, headers });
  const text = await res.text();
  const body = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const detail =
      (body && (body.detail?.errors || body.detail || body.message)) ||
      `HTTP ${res.status}`;
    const err = new Error(typeof detail === "string" ? detail : "Permintaan gagal") as Error & {
      detail?: unknown;
      status?: number;
    };
    err.detail = detail;
    err.status = res.status;
    throw err;
  }
  return body as T;
}

// ----- Types ----------------------------------------------------------------
export type Category = {
  id: string;
  label: string;
  parent_id: string | null;
  sort_order: number;
  emoji_icon: string | null;
};

export type Profile = {
  id: string;
  display_name: string;
  bio: string;
  photo_url: string | null;
  role: "user" | "host" | "admin";
  hosted_count: number;
  is_newcomer: boolean;
};

export type Participant = { id: string; display_name: string; photo_url: string | null };

export type Activity = {
  id: string;
  title: string;
  description: string;
  starts_at: string;
  location: string;
  primary_category: string;
  subcategory: string | null;
  capacity: number;
  host_id: string;
  price_amount: number;
  currency: string;
  payment_type: "FREE" | "PAY_UPFRONT" | "PAY_AT_EVENT";
  vibe_tags: string[];
  energy_level: "quiet" | "chill" | "social" | null;
  arrival_tip: string;
  is_newcomer_friendly: boolean;
  approval_mode: "OPEN" | "REQUIRES_APPROVAL";
  hero_image_url: string | null;
  host?: { id: string; display_name: string; photo_url: string | null; hosted_count: number; is_newcomer: boolean } | null;
  participant_count?: number;
  is_full?: boolean;
  solo_count?: number;
  // hanya pada detail
  participants?: Participant[];
  my_status?: "PENDING" | "CONFIRMED" | "CANCELLED" | null;
  my_attendance?: "PRESENT" | "ABSENT" | "NO_SHOW" | null;
  pending_requests?: { profile_id: string; joined_solo: boolean | null }[];
  attendance?: { profile_id: string; status: string | null }[];
};

export type DateFilter = "all" | "today" | "tomorrow" | "weekend" | "week" | "custom";

export type JoinResult = { status: "joined" | "pending_approval" | "already_joined" | "full" | "past" | "host_self" | "not_found" | "error" };

export type Review = {
  id: string;
  activity_id: string;
  reviewer_id: string;
  target_id: string;
  target_kind: "host" | "participant";
  sentiment: "positive" | "neutral" | "negative";
  tags: string[];
  note: string;
  created_at: string;
};

// ----- API surface ----------------------------------------------------------
export const api = {
  profile: () => request<Profile>("/me/profile"),
  updateProfile: (p: Partial<Pick<Profile, "display_name" | "bio" | "photo_url">>) =>
    request<Profile>("/me/profile", { method: "PATCH", body: JSON.stringify(p) }),

  categories: () => request<Category[]>("/categories"),

  activities: (params: {
    dateFilter?: DateFilter;
    customDate?: string;
    primaryCategory?: string;
    subcategory?: string;
    q?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params.dateFilter) qs.set("date_filter", params.dateFilter);
    if (params.customDate) qs.set("custom_date", params.customDate);
    if (params.primaryCategory) qs.set("primary_category", params.primaryCategory);
    if (params.subcategory) qs.set("subcategory", params.subcategory);
    if (params.q) qs.set("q", params.q);
    const q = qs.toString();
    return request<Activity[]>(`/activities${q ? `?${q}` : ""}`);
  },

  activity: (id: string) => request<Activity>(`/activities/${id}`),

  createActivity: (payload: Record<string, unknown>) =>
    request<Activity>("/activities", { method: "POST", body: JSON.stringify(payload) }),

  joinActivity: (id: string, joinedSolo: boolean | null) =>
    request<JoinResult>(`/activities/${id}/join`, {
      method: "POST",
      body: JSON.stringify({ joined_solo: joinedSolo }),
    }),

  leaveActivity: (id: string) =>
    request<{ status: string }>(`/activities/${id}/leave`, {
      method: "POST",
    }),

  decideRequest: (id: string, profileId: string, decision: "approve" | "reject") =>
    request<{ status: string }>(`/activities/${id}/decide`, {
      method: "POST",
      body: JSON.stringify({ profile_id: profileId, decision }),
    }),

  markAttendance: (id: string, profileId: string, status: "PRESENT" | "ABSENT" | "NO_SHOW") =>
    request<{ status: string }>(`/activities/${id}/attendance`, {
      method: "POST",
      body: JSON.stringify({ profile_id: profileId, status }),
    }),

  submitReview: (id: string, payload: { target_id: string; target_kind: "host" | "participant"; sentiment: "positive" | "neutral" | "negative"; tags: string[]; note: string }) =>
    request<{ status: string }>(`/activities/${id}/reviews`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listReviews: (id: string) => request<Review[]>(`/activities/${id}/reviews`),

  submitJournal: (id: string, payload: { emoji: string; word: string; want_again: boolean }) =>
    request<{ status: string }>(`/activities/${id}/journal`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getJournal: (id: string) =>
    request<{ emoji: string; word: string; want_again: boolean } | null>(`/activities/${id}/journal`),

  myActivities: (role: "participant" | "host") =>
    request<Activity[]>(`/me/activities?role=${role}`),
};
