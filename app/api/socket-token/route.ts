import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/auth";
import { generateSocketToken } from "@/lib/jwt";

export async function GET() {
  const user = await getAuthUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const token = await generateSocketToken({ sub: user.sub, name: user.name });
  return NextResponse.json({ token }, { headers: { "Cache-Control": "no-store" } });
}