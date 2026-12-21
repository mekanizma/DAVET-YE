import { NextResponse } from "next/server";
import { listAdminUsers } from "@/lib/adminUsers";
import { createSupabaseServer } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** The middleware already limits /api/yonetim to admins; this list holds personal data, so check again here. */
async function isAdmin(): Promise<boolean> {
  try {
    const supabase = await createSupabaseServer();
    // getClaims verifies the session JWT locally, so this second check costs one small query.
    const { data: auth } = await supabase.auth.getClaims();
    const sub = auth?.claims?.sub;
    if (typeof sub !== "string" || !sub) return false;
    const { data } = await supabase.from("dv_profiles").select("role").eq("id", sub).maybeSingle();
    return data?.role === "admin";
  } catch {
    return false;
  }
}

export async function GET() {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "Giriş gerekli." }, { status: 401 });
  }
  const users = await listAdminUsers();
  if (!users) {
    return NextResponse.json({ error: "Kullanıcı listesi okunamadı. Sunucuda Supabase servis anahtarı tanımlı olmalı." }, { status: 503 });
  }
  return NextResponse.json({ users }, { headers: { "Cache-Control": "no-store" } });
}
