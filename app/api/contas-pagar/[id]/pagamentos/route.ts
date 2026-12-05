import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { prisma } from "@/lib/prisma";
import { pagamentoContaPagarSchema } from "@/lib/validations";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ErroConta } from "@/lib/financeiro/parcelas-server";
import { registrarPagamentoPagar } from "@/lib/financeiro/pagamento-pagar-server";

type Params = { params: Promise<{ id: string }> };

/** Histórico de pagamentos da conta: os estornados vêm junto (com quem estornou, quando e o motivo) */
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;

  const conta = await prisma.contaPagar.findFirst({ where: { id, empresaId: guard.session.user.empresaId } });
  if (!conta) return NextResponse.json({ erro: "Não encontrada" }, { status: 404 });

  const pagamentos = await prisma.pagamentoContaPagar.findMany({
    where: { contaPagarId: id }, orderBy: { dataPagamento: "desc" },
    include: { estornadoPor: { select: { nome: true } } },
  });
  return NextResponse.json(pagamentos.map((p) => ({
    ...p, valor: Number(p.valor), jurosMulta: p.jurosMulta == null ? null : Number(p.jurosMulta), estornadoPor: p.estornadoPor?.nome ?? null,
  })));
}

/**
 * Registrar pagamento. Até o saldo: parcial ou quitação. Acima do saldo (D11): a diferença entra como juros ou multa,
 * soma ao total e quita a conta, desde que venha confirmada em `jurosMulta`. Financeiro › Fluxo de caixa.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const empresaId = guard.session.user.empresaId;

  const conta = await prisma.contaPagar.findFirst({ where: { id, empresaId }, select: { status: true } });
  if (!conta) return NextResponse.json({ erro: "Não encontrada" }, { status: 404 });
  if (conta.status === "CANCELADO") return NextResponse.json({ erro: "Conta cancelada" }, { status: 400 });

  const parsed = pagamentoContaPagarSchema.safeParse(await req.json());
  if (!parsed.success) return erroDeValidacao(parsed.error);
  const d = parsed.data;

  try {
    const r = await prisma.$transaction((tx) => registrarPagamentoPagar(tx, {
      empresaId, contaId: id, pagamento: { ...d, dataPagamento: new Date(d.dataPagamento) },
    }), { timeout: 20_000 });
    return NextResponse.json(r.conta, { status: 201 });
  } catch (e) {
    if (e instanceof ErroConta) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
