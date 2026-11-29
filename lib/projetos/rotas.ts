/**
 * PROJETOS (O-1) — o que toda rota da obra faz igual: quem está agindo (para a trilha) e a recusa no padrão
 * `{ erro, campos }` (lib/forms/erros-server).
 */
import type { Session } from "next-auth";
import { ErroProjeto, respostaErroProjeto, type QuemFez } from "@/lib/projetos/servidor";

export const quemDa = (s: Session): QuemFez => ({ usuarioId: s.user!.id!, usuarioNome: s.user!.name || "Usuário" });

/** Roda a ação; a recusa conhecida (ErroProjeto) vira a resposta de erro, no campo quando tem campo */
export async function tratar(f: () => Promise<Response>): Promise<Response> {
  try {
    return await f();
  } catch (e) {
    if (e instanceof ErroProjeto) return respostaErroProjeto(e);
    throw e;
  }
}

export const SEM_CACHE = { "Cache-Control": "private, no-store" };
