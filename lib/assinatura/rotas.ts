import { NextResponse } from "next/server";
import type { Session } from "next-auth";
import { auth } from "@/lib/auth";
import { ErroAssinatura } from "@/lib/assinatura/servidor";

export const SEM_CACHE = { "Cache-Control": "no-store" } as const;

export const MSG_SO_ADMIN_ASSINATURA = "A assinatura é do administrador da empresa.";

/** Só o administrador da empresa vê e mexe na assinatura (como Exportar dados). */
export const ehAdminDaEmpresa = (role: unknown) => role === "ADMIN" || role === "SUPER_ADMIN";

export async function guardaDaAssinatura(): Promise<{ erro: NextResponse; session?: undefined } | { erro?: undefined; session: Session & { user: { empresaId: string } } }> {
  const session = await auth();
  if (!session?.user?.empresaId) return { erro: NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401, headers: SEM_CACHE }) };
  if (!ehAdminDaEmpresa(session.user.role)) return { erro: NextResponse.json({ erro: MSG_SO_ADMIN_ASSINATURA }, { status: 403, headers: SEM_CACHE }) };
  return { session: session as Session & { user: { empresaId: string } } };
}

export async function responderAssinatura<T>(fn: () => Promise<T>): Promise<NextResponse> {
  try {
    return NextResponse.json(await fn(), { headers: SEM_CACHE });
  } catch (e) {
    if (e instanceof ErroAssinatura) return NextResponse.json({ erro: e.message, ...(e.campo ? { campos: { [e.campo]: e.message } } : {}) }, { status: e.status, headers: SEM_CACHE });
    console.error("[assinatura]", e instanceof Error ? e.message : e);
    return NextResponse.json({ erro: "Não foi possível concluir agora. Tente de novo." }, { status: 500, headers: SEM_CACHE });
  }
}
