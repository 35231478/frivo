import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { soEscritorio } from "@/lib/execucao/despesas";
import { reabrirDespesaRecusada } from "@/lib/execucao/desfazer-despesa-server";

/** POST: a despesa recusada por engano volta para "A aprovar" (CE-20). A recusa e o motivo ficam na trilha. */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const fora = soEscritorio(guard.session);
  if (fora) return fora;
  const { id } = await params;
  const r = await reabrirDespesaRecusada(guard.session.user.empresaId, id, guard.session.user.id);
  return r.ok ? NextResponse.json(r.dados) : NextResponse.json({ erro: r.erro }, { status: r.status });
}
