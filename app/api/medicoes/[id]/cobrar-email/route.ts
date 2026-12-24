import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { cobrarContaPorEmail, primeiraContaDaFatura } from "@/lib/financeiro/cobrar-por-email-server";

type Params = { params: Promise<{ id: string }> };

/**
 * Venda avulsa salva com "Enviar a cobrança ao cliente por e-mail" (prova de 22/12, como o envio automático da venda do
 * Conta Azul): depois de a venda gerar a fatura, manda a cobrança da parcela que vence primeiro. As demais seguem a régua.
 * Mesmas regras do "Enviar cobrança por e-mail" da conta: Financeiro › Contas a receber e o e-mail da empresa ligado.
 */
export async function POST(_req: Request, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "contasReceber");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const empresaId = guard.session.user.empresaId;
  const fatura = await prisma.medicao.findFirst({ where: { id, empresaId }, select: { id: true } });
  if (!fatura) return NextResponse.json({ erro: "Fatura não encontrada. Atualize a página." }, { status: 404 });
  const contaId = await primeiraContaDaFatura(empresaId, fatura.id);
  if (!contaId) return NextResponse.json({ erro: "A fatura não tem conta em aberto para cobrar." }, { status: 400 });
  const r = await cobrarContaPorEmail(empresaId, contaId, guard.session.user.id);
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json({ ok: true, para: r.para, cc: r.cc, numero: r.numero });
}
