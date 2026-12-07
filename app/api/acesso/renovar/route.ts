import { NextRequest, NextResponse } from "next/server";
import { handlers } from "@/lib/auth";
import { COOKIE_RENOVOU, RENOVOU_SEG, destinoAposRenovar } from "@/lib/acesso/renovar";

export const dynamic = "force-dynamic";

/**
 * Regrava o cookie da sessão com o acesso do cadastro de agora e volta ao endereço pedido (`de`), na MESMA resposta: o
 * redirecionamento leva o Set-Cookie do Auth.js, e o navegador o grava antes de seguir. Usado por /sem-permissao e pelo
 * app do técnico quando o portão do middleware barrou com o acesso antigo do cookie (lib/acesso/renovar).
 */
export async function GET(req: NextRequest) {
  const de = req.nextUrl.searchParams.get("de");
  // A mesma leitura de /api/auth/session (callback jwt do runtime Node: confere o cadastro e regrava o cookie)
  const r = await handlers.GET(new NextRequest(new URL("/api/auth/session", req.nextUrl.origin), { headers: req.headers }));
  const sessao = r.ok ? await r.json().catch(() => null) : null;
  const res = NextResponse.redirect(new URL(destinoAposRenovar(de, sessao?.user ?? null), req.nextUrl.origin), 303);
  // A marca primeiro: `res.cookies.set` regrava o cabeçalho Set-Cookie a partir do que ele mesmo guarda (o que foi
  // acrescentado à mão antes some). Os cookies do Auth.js entram depois.
  res.cookies.set(COOKIE_RENOVOU, "1", { httpOnly: true, sameSite: "lax", path: "/", maxAge: RENOVOU_SEG, secure: req.nextUrl.protocol === "https:" });
  for (const c of r.headers.getSetCookie()) res.headers.append("set-cookie", c);
  res.headers.set("Cache-Control", "no-store");
  return res;
}
