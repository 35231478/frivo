import { cookies } from "next/headers";

/**
 * Varredura 23/12: a empresa do último acesso ao portal NESTE aparelho, para a entrada mostrar a marca dela. Só o id da
 * empresa, num cookie que a página não lê: nada da pessoa, e nada que dê acesso.
 */
export const COOKIE_EMPRESA_PORTAL = "frivo.portal-empresa";
const DIAS = 180;
const ID = /^[a-z0-9_-]{1,40}$/i;

const opcoes = () => ({
  httpOnly: true, sameSite: "lax" as const, path: "/portal", secure: process.env.NODE_ENV === "production", maxAge: DIAS * 24 * 60 * 60,
});

/** A empresa lembrada; fora de uma requisição, ou com valor que não é um id, null */
export async function empresaLembrada(): Promise<string | null> {
  try {
    const id = (await cookies()).get(COOKIE_EMPRESA_PORTAL)?.value;
    return id && ID.test(id) ? id : null;
  } catch { return null; }
}

/** Quem entrou: a empresa fica lembrada. Falhar aqui nunca impede a entrada */
export async function lembrarEmpresaDoPortal(empresaId: unknown): Promise<void> {
  if (typeof empresaId !== "string" || !ID.test(empresaId)) return;
  try {
    (await cookies()).set(COOKIE_EMPRESA_PORTAL, empresaId, opcoes());
  } catch { /* a marca da próxima entrada é só conforto */ }
}
