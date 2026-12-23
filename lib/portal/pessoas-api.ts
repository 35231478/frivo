/**
 * Pessoas no portal (#607, item c): a porta das rotas /api/portal/pessoas. Sessão com a senha própria, o módulo
 * Portal ligado e quem pode gerir as pessoas (o Administrador do cliente, com a autogestão ligada pela empresa).
 */
import { NextResponse } from "next/server";
import { getPortalSession, type PortalSession } from "@/lib/auth-portal";
import { MSG_TROCA_PENDENTE_PORTAL } from "@/lib/portal/senha-provisoria";
import { exigirPortalNaApi } from "@/lib/portal/modulos-server";
import { podeGerirPessoas, type Falha } from "@/lib/portal/pessoas-server";

export const MSG_SEM_PESSOAS = "Só o Administrador do cliente gerencia as pessoas do portal, quando a empresa libera.";

export async function portaDasPessoas(): Promise<{ user: PortalSession["user"] } | { resposta: Response }> {
  const sessao = await getPortalSession({ comTroca: true });
  if (!sessao?.user) return { resposta: NextResponse.json({ erro: "Acesso não autorizado. Entre de novo." }, { status: 401 }) };
  if (sessao.user.trocarSenha) return { resposta: NextResponse.json({ erro: MSG_TROCA_PENDENTE_PORTAL }, { status: 403 }) };
  const semModulo = await exigirPortalNaApi(sessao.user.empresaId);
  if (semModulo) return { resposta: semModulo };
  if (!(await podeGerirPessoas(sessao.user))) return { resposta: NextResponse.json({ erro: MSG_SEM_PESSOAS }, { status: 403 }) };
  return { user: sessao.user };
}

export const respostaDaFalha = (f: Falha) =>
  NextResponse.json({ erro: f.erro, ...(f.campo ? { campo: f.campo } : {}), ...(f.limite ? { limite: f.limite } : {}) }, { status: f.status });
