import { NextResponse, type NextRequest } from "next/server";

import { setSessionCookie } from "@/lib/http/account";
import { login } from "@/lib/service/accounts";

/**
 * Scambia username e password del form di login con un cookie httpOnly.
 *
 * Form HTML puro (niente `fetch`/JS in mezzo): un POST che il browser sa fare
 * anche se qualcosa nella pagina va storto, ed è quello che conta la sera
 * dell'evento. Un login sbagliato rimbalza su `/admin/login?error=1`, uno
 * corretto su `/admin` con il cookie impostato. Il messaggio d'errore è lo
 * stesso per username inesistente e password sbagliata, apposta.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const form = await request.formData();
  const username = form.get("username");
  const password = form.get("password");

  const loginPage = new URL("/admin/login", request.nextUrl.origin);
  const admin = new URL("/admin", request.nextUrl.origin);

  const result =
    typeof username === "string" && typeof password === "string"
      ? await login(username, password)
      : { ok: false as const };

  if (!result.ok) {
    loginPage.searchParams.set("error", "1");
    const response = NextResponse.redirect(loginPage, 303);
    response.headers.set("Cache-Control", "no-store");
    return response;
  }

  const response = NextResponse.redirect(admin, 303);
  response.headers.set("Cache-Control", "no-store");
  setSessionCookie(response, result.token);
  return response;
}
