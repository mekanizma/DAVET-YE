import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { supabaseUrl } from "@/lib/supabase/env";

/** One registered account, as the admin panel lists it. Read-only: nothing here changes an account. */
export type AdminUser = {
  id: string;
  email: string;
  name: string;
  phone: string;
  role: "customer" | "admin";
  provider: string;
  createdAt: string;
  lastSignInAt: string | null;
  confirmed: boolean;
  banned: boolean;
  orders: number;
  paidOrders: number;
  paidTotal: number;
  lastOrderAt: string | null;
};

const PER_PAGE = 1000;
const MAX_PAGES = 20;
const MAX_ORDER_ROWS = 20000;

function serviceDb(): SupabaseClient | null {
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!key || !process.env.NEXT_PUBLIC_SUPABASE_URL) return null;
  return createClient(supabaseUrl(), key, { auth: { persistSession: false, autoRefreshToken: false } });
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

async function allAuthUsers(db: SupabaseClient): Promise<User[] | null> {
  const users: User[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: PER_PAGE });
    if (error) {
      console.error("listUsers", error.message);
      return page === 1 ? null : users;
    }
    users.push(...data.users);
    if (data.users.length < PER_PAGE) break;
  }
  return users;
}

type OrderStats = { orders: number; paidOrders: number; paidTotal: number; lastOrderAt: string | null };

async function orderStatsByUser(db: SupabaseClient): Promise<Map<string, OrderStats>> {
  const stats = new Map<string, OrderStats>();
  const { data, error } = await db
    .from("dv_orders")
    .select("user_id,status,total,created_at")
    .not("user_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(MAX_ORDER_ROWS);
  if (error || !data) return stats;
  for (const row of data as { user_id: string; status: string; total: number | null; created_at: string }[]) {
    const entry = stats.get(row.user_id) ?? { orders: 0, paidOrders: 0, paidTotal: 0, lastOrderAt: null };
    entry.orders += 1;
    if (row.status === "onaylandi") {
      entry.paidOrders += 1;
      entry.paidTotal += Number(row.total) || 0;
    }
    if (!entry.lastOrderAt || row.created_at > entry.lastOrderAt) entry.lastOrderAt = row.created_at;
    stats.set(row.user_id, entry);
  }
  return stats;
}

async function profilesById(db: SupabaseClient): Promise<Map<string, { role: string; fullName: string }>> {
  const map = new Map<string, { role: string; fullName: string }>();
  const { data, error } = await db.from("dv_profiles").select("id,role,full_name").limit(PER_PAGE * MAX_PAGES);
  if (error || !data) return map;
  for (const row of data as { id: string; role: string; full_name: string | null }[]) {
    map.set(row.id, { role: row.role, fullName: text(row.full_name) });
  }
  return map;
}

/** Every registered account with its order totals, newest first. Null when the service key is missing. */
export async function listAdminUsers(): Promise<AdminUser[] | null> {
  const db = serviceDb();
  if (!db) return null;
  const [users, profiles, stats] = await Promise.all([allAuthUsers(db), profilesById(db), orderStatsByUser(db)]);
  if (!users) return null;
  const now = Date.now();
  return users
    .map((user): AdminUser => {
      const profile = profiles.get(user.id);
      const meta = user.user_metadata ?? {};
      const orders = stats.get(user.id);
      const bannedUntil = (user as User & { banned_until?: string | null }).banned_until;
      return {
        id: user.id,
        email: user.email ?? "",
        name: text(meta.full_name) || text(meta.name) || profile?.fullName || "",
        phone: user.phone || text(meta.phone),
        role: profile?.role === "admin" ? "admin" : "customer",
        provider: text(user.app_metadata?.provider) || "email",
        createdAt: user.created_at,
        lastSignInAt: user.last_sign_in_at ?? null,
        confirmed: Boolean(user.email_confirmed_at || user.phone_confirmed_at),
        banned: Boolean(bannedUntil && Date.parse(bannedUntil) > now),
        orders: orders?.orders ?? 0,
        paidOrders: orders?.paidOrders ?? 0,
        paidTotal: orders?.paidTotal ?? 0,
        lastOrderAt: orders?.lastOrderAt ?? null,
      };
    })
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
}
