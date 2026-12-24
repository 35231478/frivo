import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { detalheContaPagar } from "@/lib/financeiro/conta-pagar-detalhe-server";
import type { Permissoes } from "@/lib/permissoes";
import { recusaFolha } from "@/lib/financeiro/sigilo-folha-server";
import { mesFechadoDasContas } from "@/lib/financeiro/mes-fechado-server";

type Params = { params: Promise<{ id: string }> };

/**
 * "Detalhes da despesa" (PR C): tudo o que o painel do Contas a pagar mostra, numa leitura só. Leitura: a mesma
 * permissão da lista (Financeiro › visualizar). Os dados de pagamento do reembolso vêm mascarados para quem não pode
 * vê-los (a mesma regra da página antiga).
 */
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const folha = await recusaFolha(guard.session.user!, id);
  if (folha) return folha;
  const u = guard.session.user;
  const d = await detalheContaPagar(u.empresaId, id, { id: u.id, permissoes: u.permissoes as Permissoes, role: u.role });
  if (!d) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json({ ...d, mesFechado: (await mesFechadoDasContas(u.empresaId, "pagar", [id])).get(id) ?? null });
}
