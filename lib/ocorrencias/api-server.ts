/**
 * A34 — a guarda das rotas de Ocorrências: sessão, Ocorrências ligadas na empresa e pelo menos um tipo que a pessoa
 * trata (RBAC "Ocorrências › Tratar <tipo>"; o administrador trata todos). Cada rota só vê e mexe nos tipos dela.
 */
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import type { Permissoes } from "@/lib/permissoes";
import { tiposQuePodeTratar } from "@/lib/ocorrencias/regras";
import { ocorrenciasLigadas } from "@/lib/ocorrencias/quem-trata-server";
import { ErroOcorrencias, type Ator } from "@/lib/ocorrencias/servidor";

export const MSG_DESLIGADAS = "As pendências técnicas estão desligadas nesta empresa (Configurações › Pendências técnicas).";
export const MSG_SEM_TIPO = "Sem permissão para tratar pendências técnicas. Fale com o administrador.";

export async function exigirOcorrencias(): Promise<{ erro: true; resposta: NextResponse } | { erro: false; ator: Ator }> {
  const session = await auth();
  if (!session?.user?.empresaId || !session.user.id) return { erro: true, resposta: NextResponse.json({ erro: "Acesso não autorizado. Entre de novo." }, { status: 401 }) };
  const tipos = tiposQuePodeTratar(session.user.permissoes as Permissoes, session.user.role);
  if (!tipos.length) return { erro: true, resposta: NextResponse.json({ erro: MSG_SEM_TIPO }, { status: 403 }) };
  if (!(await ocorrenciasLigadas(session.user.empresaId))) return { erro: true, resposta: NextResponse.json({ erro: MSG_DESLIGADAS }, { status: 403 }) };
  return { erro: false, ator: { empresaId: session.user.empresaId, usuarioId: session.user.id, tipos } };
}

/** O erro conhecido vira a resposta (com o campo, quando há); o resto sobe */
export function respostaDoErro(e: unknown): NextResponse {
  if (e instanceof ErroOcorrencias) {
    const campo = (e as ErroOcorrencias & { campo?: string }).campo;
    return NextResponse.json({ erro: e.message, ...(campo ? { campos: { [campo]: e.message } } : {}) }, { status: e.status });
  }
  throw e;
}
