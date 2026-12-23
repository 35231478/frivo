import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { cadastrosSoCliente } from "@/lib/clientes/perfis-server";

/**
 * Cadastro único, fase 2 (22/12): o seletor de Fornecedor da despesa também acha quem é só Cliente, no grupo
 * "Outros cadastros". Só nome e documento, só da empresa de quem pede e com a mesma permissão de lançar a despesa
 * (Financeiro › Fluxo de caixa). Ao salvar, a conta marca a etiqueta Fornecedor (app/api/contas-pagar, POST).
 */
export async function GET() {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  return NextResponse.json(await cadastrosSoCliente(guard.session.user.empresaId));
}
