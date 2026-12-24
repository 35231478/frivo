import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { dadosDoEditarPagar } from "@/lib/financeiro/conta-pagar-editar-server";
import type { Permissoes } from "@/lib/permissoes";
import { recusaFolha } from "@/lib/financeiro/sigilo-folha-server";

type Params = { params: Promise<{ id: string }> };

/**
 * "Editar lançamento" empilhado no detalhe da despesa (PR E): os dados do formulário, os MESMOS da página
 * /financeiro/contas-pagar/[id]/editar. Editar é mexer em dinheiro: Financeiro › fluxo de caixa (a permissão do PUT).
 * 404 = não é da empresa; 409 = paga ou cancelada (com o motivo).
 */
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const folha = await recusaFolha(guard.session.user!, id);
  if (folha) return folha;
  const u = guard.session.user;
  const r = await dadosDoEditarPagar(u.empresaId, id, { permissoes: u.permissoes as Permissoes, role: u.role });
  if ("erro" in r) {
    return r.erro === "nao-encontrada"
      ? NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 })
      : NextResponse.json({ erro: r.motivo }, { status: 409 });
  }
  return NextResponse.json(r);
}
