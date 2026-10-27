import { NextResponse, type NextRequest } from "next/server";

import { clearSessionCookie } from "@/lib/http/account";
import { SESSION_COOKIE } from "@/lib/http/request";
import { logout } from "@/lib/service/accounts";

/** Chiude la sessione sul server, non solo nel browser: il token non vale piu'. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (token) {
    try {
      await logout(token);
    } catch (error) {
      // Si esce comunque: il cookie viene cancellato e la sessione scade da sola.
      console.error("[api/admin/logout]", error);
    }
  }

  const response = NextResponse.redirect(new URL("/admin/login", request.nextUrl.origin), 303);
  response.headers.set("Cache-Control", "no-store");
  clearSessionCookie(response);
  return response;
}
