import { describe, expect, it } from "vitest";
import { NextResponse } from "next/server";

const { gestioneTokenValid, passwordMatches, setGestioneCookie, GESTIONE_COOKIE } = await import(
  "@/lib/http/gestione"
);
const { serverConfig } = await import("@/lib/config");

function issuedToken(): string {
  const response = NextResponse.next();
  setGestioneCookie(response);
  return response.cookies.get(GESTIONE_COOKIE)!.value;
}

describe("accesso all'area di gestione", () => {
  it("accetta solo la password giusta", () => {
    expect(passwordMatches(serverConfig.security.adminPassword)).toBe(true);
    expect(passwordMatches("sbagliata")).toBe(false);
    expect(passwordMatches("")).toBe(false);
  });

  it("il cookie emesso vale, uno manomesso o scaduto no", () => {
    const token = issuedToken();
    expect(gestioneTokenValid(token)).toBe(true);

    const [expiry, signature] = token.split(".");
    expect(gestioneTokenValid(`${Number(expiry) + 1}.${signature}`)).toBe(false);
    expect(gestioneTokenValid(`${expiry}.${signature}x`)).toBe(false);
    expect(gestioneTokenValid(`${Date.now() - 1000}.${signature}`)).toBe(false);
    expect(gestioneTokenValid(undefined)).toBe(false);
    expect(gestioneTokenValid("spazzatura")).toBe(false);
  });
});
