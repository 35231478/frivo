import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { buscarNoTopo } from "@/lib/busca/global-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import type { Permissoes } from "@/lib/permissoes";
import type { RespostaBusca } from "@/lib/busca/global";

/**
 * GET /api/busca?q=sant → { grupos: [{ id, titulo, itens: [{ id, rotulo, detalhe, href }] }] }
 * A busca do topo (auditoria 05/12, D1): clientes, OS, equipamentos e orçamentos da empresa da sessão. Cada grupo
 * só vem para quem pode visualizar o módulo, com o módulo ligado, e com o escopo "Ver só os próprios" da lista.
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  const u = session?.user;
  if (!u) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const bloqueio = bloqueioPainelTecnico(session); // SEG-03: a busca do topo é do painel (achava as OS de todos)
  if (bloqueio) return bloqueio;
  const quem = { id: u.id, empresaId: u.empresaId, permissoes: u.permissoes as Permissoes, role: u.role, somenteLeitura: u.somenteLeitura };
  const resposta: RespostaBusca = { grupos: await buscarNoTopo(quem, req.nextUrl.searchParams.get("q") ?? "") };
  return NextResponse.json(resposta);
}
