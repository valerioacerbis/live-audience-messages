import { NextResponse, type NextRequest } from "next/server";

import { setSessionCookie } from "@/lib/http/account";
import { signup } from "@/lib/service/accounts";

/**
 * Registrazione su invito. Come il login: form HTML puro, risposta sempre
 * con un redirect. In caso d'errore si torna al form con il codice d'invito
 * e lo username gia' compilati, cosi' basta correggere la parte sbagliata.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const form = await request.formData();
  const invite = form.get("invite");
  const username = form.get("username");
  const password = form.get("password");
  const confirm = form.get("confirm");

  const back = (error: string) => {
    const url = new URL("/admin/signup", request.nextUrl.origin);
    if (typeof invite === "string") url.searchParams.set("invito", invite);
    if (typeof username === "string") url.searchParams.set("u", username);
    url.searchParams.set("error", error);
    const response = NextResponse.redirect(url, 303);
    response.headers.set("Cache-Control", "no-store");
    return response;
  };

  if (
    typeof invite !== "string" ||
    typeof username !== "string" ||
    typeof password !== "string" ||
    typeof confirm !== "string"
  ) {
    return back("invalid_invite");
  }
  if (password !== confirm) return back("mismatch");

  try {
    const result = await signup({ invite, username, password });
    if (!result.ok) return back(result.error);

    const response = NextResponse.redirect(new URL("/admin", request.nextUrl.origin), 303);
    response.headers.set("Cache-Control", "no-store");
    setSessionCookie(response, result.token);
    return response;
  } catch (error) {
    console.error("[api/admin/signup]", error);
    return back("server");
  }
}
