import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { CADASTROS } from "@/lib/cadastros/registro";
import { exigirCadastro } from "@/lib/cadastros/rotas";
import { motivoNaoExcluirConta } from "@/lib/financeiro/contas-bancarias-server";

/**
 * Excluir de verdade uma conta bancária cadastrada por engano. Só sem movimento (nenhuma cobrança nem recebimento
 * usa a conta) e sem boleto ligado; com movimento, a conta é inativada (DELETE da rota genérica de cadastros).
 * Mesma permissão de inativar. Só a conta da empresa de quem chama.
 */
export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await exigirCadastro(CADASTROS["contas-bancarias"], "inativar");
  if ("resposta" in g) return g.resposta;
  const empresaId = g.sessao.user.empresaId;
  const { id } = await ctx.params;

  const conta = await prisma.contaBancaria.findFirst({ where: { id, empresaId }, select: { id: true } });
  if (!conta) return NextResponse.json({ erro: "Conta bancária não encontrada. Atualize a página." }, { status: 404 });
  const motivo = await motivoNaoExcluirConta(empresaId, id);
  if (motivo) return NextResponse.json({ erro: motivo }, { status: 409 });

  await prisma.contaBancaria.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
