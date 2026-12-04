import { NextResponse, type NextRequest } from "next/server";

import { clearGestioneCookie } from "@/lib/http/gestione";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const response = NextResponse.redirect(new URL("/gestione/login", request.nextUrl.origin), 303);
  response.headers.set("Cache-Control", "no-store");
  clearGestioneCookie(response);
  return response;
}
