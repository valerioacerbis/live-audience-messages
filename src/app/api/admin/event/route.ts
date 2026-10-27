import { NextResponse, type NextRequest } from "next/server";

import { accountFromRequest } from "@/lib/http/account";
import { createEventForUser } from "@/lib/service/accounts";

/**
 * Crea l'evento dell'account (form "Crea il tuo QR" in /admin) e porta alla
 * pagina che spiega i link (`/admin/start`). Se esiste gia', per un doppio
 * tap o una seconda scheda, si torna semplicemente al pannello: l'evento
 * c'e', che e' quello che si voleva.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const origin = request.nextUrl.origin;
  const account = await accountFromRequest(request);
  if (!account) return NextResponse.redirect(new URL("/admin/login", origin), 303);

  const form = await request.formData();
  const name = form.get("name");

  const admin = new URL("/admin", origin);
  // Appena creato, l'evento si presenta: quali link, su quale schermo.
  const guide = new URL("/admin/start?nuovo=1", origin);
  if (typeof name !== "string") {
    admin.searchParams.set("error", "invalid_name");
    return NextResponse.redirect(admin, 303);
  }

  let target = admin;
  try {
    const result = await createEventForUser(account.user, name);
    if (result.ok) target = guide;
    else if (result.error === "invalid_name") admin.searchParams.set("error", "invalid_name");
  } catch (error) {
    console.error("[api/admin/event]", error);
    admin.searchParams.set("error", "server");
  }

  const response = NextResponse.redirect(target, 303);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
