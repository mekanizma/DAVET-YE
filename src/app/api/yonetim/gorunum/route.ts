import { NextResponse } from "next/server";
import { getSiteLook, saveSiteLook } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Admin only: middleware checks the admin role for every /api/yonetim request. */
export async function GET() {
  return NextResponse.json(await getSiteLook());
}

export async function PUT(req: Request) {
  let body: { snow?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  if (typeof body.snow !== "boolean") {
    return NextResponse.json({ error: "Geçersiz istek." }, { status: 400 });
  }
  try {
    return NextResponse.json({ ok: true, ...(await saveSiteLook({ snow: body.snow })) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Kaydedilemedi." }, { status: 500 });
  }
}
