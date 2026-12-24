import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { arquivadosDaConta } from "@/lib/financeiro/conciliacao-server";

const DIA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * GET — Lançamentos arquivados de uma conta no período (docs/fluxo-extrato/proposta.md, Parte 7):
 * ?conta=&de=AAAA-MM-DD&ate=AAAA-MM-DD&q=. Só da empresa; Financeiro › Fluxo de caixa.
 */
export async function GET(req: NextRequest) {
  const g = await exigirPermissao("financeiro", "fluxoCaixa");
  if (g.erro) return g.resposta;
  const sp = req.nextUrl.searchParams;
  const conta = sp.get("conta") ?? "", de = sp.get("de") ?? "", ate = sp.get("ate") ?? "";
  if (!DIA.test(de) || !DIA.test(ate)) return NextResponse.json({ erro: "Período inválido. Confira o campo." }, { status: 400 });
  const empresaId = g.session.user!.empresaId;
  const existe = await prisma.contaBancaria.count({ where: { id: conta, empresaId } });
  if (!existe) return NextResponse.json({ erro: "Conta não encontrada. Atualize a página." }, { status: 404 });
  return NextResponse.json(await arquivadosDaConta(empresaId, conta, { de, ate }, sp.get("q") ?? ""));
}
