import { NextResponse, type NextRequest } from "next/server";

import { passwordMatches, setGestioneCookie } from "@/lib/http/gestione";

/** Pausa dopo una password sbagliata: rende lenti i tentativi a raffica. */
const WRONG_PASSWORD_DELAY_MS = 1000;

/**
 * Scambia la password di gestione (`ADMIN_PASSWORD`) con un cookie httpOnly.
 * Form HTML puro, come il login degli account: niente JS in mezzo.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const form = await request.formData();
  const password = form.get("password");
  const ok = typeof password === "string" && passwordMatches(password);

  if (!ok) {
    await new Promise((resolve) => setTimeout(resolve, WRONG_PASSWORD_DELAY_MS));
    const response = NextResponse.redirect(new URL("/gestione/login?error=1", request.nextUrl.origin), 303);
    response.headers.set("Cache-Control", "no-store");
    return response;
  }

  const response = NextResponse.redirect(new URL("/gestione", request.nextUrl.origin), 303);
  response.headers.set("Cache-Control", "no-store");
  setGestioneCookie(response);
  return response;
}
