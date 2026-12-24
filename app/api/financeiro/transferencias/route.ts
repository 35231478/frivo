import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { transferenciaSchema } from "@/lib/financeiro/transferencias";
import { criarTransferencia } from "@/lib/financeiro/transferencias-server";
import { prisma } from "@/lib/prisma";
import { saldosDaEmpresa } from "@/lib/financeiro/movimentos-server";

/**
 * POST — nova transferência entre contas da empresa (docs/fluxo-extrato/proposta.md, Parte 3). A permissão do
 * extrato e do fluxo (Financeiro › Fluxo de caixa). Corpo: contaOrigemId, contaDestinoId, descricao, data, valor.
 */
export async function POST(req: NextRequest) {
  const g = await exigirPermissao("financeiro", "fluxoCaixa");
  if (g.erro) return g.resposta;
  const corpo = await req.json().catch(() => ({}));
  const parsed = transferenciaSchema.safeParse(corpo);
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const u = g.session.user!;
  const r = await criarTransferencia(u.empresaId, u.id ?? null, parsed.data, undefined, undefined, { conferirRepetida: corpo?.confirmarRepetida !== true });
  if (!r.ok) return NextResponse.json({ erro: r.erro, campos: r.campos, ...(r.repetida && { repetida: true }) }, { status: r.status });
  return NextResponse.json({ id: r.id }, { status: 201 });
}

/**
 * GET — as contas da empresa com o saldo de hoje, para a gaveta de nova transferência aberta fora do extrato (D-15:
 * transferir o saldo antes de inativar a conta). A mesma lista que o extrato e o fluxo montam no servidor.
 */
export async function GET() {
  const g = await exigirPermissao("financeiro", "fluxoCaixa");
  if (g.erro) return g.resposta;
  const empresaId = g.session.user!.empresaId;
  const [contas, saldos] = await Promise.all([
    prisma.contaBancaria.findMany({ where: { empresaId }, select: { id: true, nome: true, ativo: true }, orderBy: [{ padrao: "desc" }, { nome: "asc" }] }),
    saldosDaEmpresa(empresaId),
  ]);
  return NextResponse.json({ contas: contas.map((c) => ({ ...c, saldo: saldos.porConta.get(c.id) ?? 0 })) });
}
