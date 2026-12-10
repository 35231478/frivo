import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { whereListaPagar } from "@/lib/listas/filtros";
import { extrasDoFiltroPagar } from "@/lib/financeiro/lista-pagar-server";
import { lerPeriodo } from "@/lib/periodo";
import { paramsDe } from "@/lib/listagem";
import { situacaoPagar } from "@/lib/financeiro-status";
import { categoriaDaConta } from "@/lib/financeiro/categoria";
import { fornecedorDaConta } from "@/lib/financeiro/fornecedor";
import { formatarData } from "@/lib/utils";
import { protegerFormula } from "@/lib/exportacao/formula";

/** Teto do CSV: o mesmo de Contas a receber. */
const MAX_LINHAS = 20000;

/**
 * FIN-32: exporta o FILTRO da tela de Contas a pagar (mesmo where da lista, com o período), não só a
 * página visível. A mesma permissão de ver a lista. GET /api/contas-pagar/exportar?mes=|de=&ate=|periodo=todos&…
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  if (!pode(session.user!.permissoes, "financeiro", "visualizar", session.user!.role))
    return NextResponse.json({ erro: "Sem permissão" }, { status: 403 });
  const empresaId = session.user!.empresaId;

  const sp = paramsDe(new URL(req.url).searchParams) as Record<string, string | undefined>;
  const agora = new Date();
  // P6: a origem "Despesa de veículo" busca antes os ids das contas (o documento do veículo não tem FK na conta)
  const where = whereListaPagar(empresaId, sp, lerPeriodo(sp, agora, { permitirTodos: true }), agora, await extrasDoFiltroPagar(empresaId, sp)) as object;

  const [contas, categorias] = await Promise.all([
    prisma.contaPagar.findMany({
      where,
      include: {
        centroCusto: { select: { nome: true } },
        fornecedorCadastro: { select: { id: true, nome: true, documento: true, ativo: true } },
      },
      orderBy: [{ dataVencimento: "asc" }, { criadoEm: "desc" }, { id: "asc" }],
      take: MAX_LINHAS,
    }),
    prisma.categoriaFinanceira.findMany({ where: { empresaId }, select: { id: true, nome: true, cor: true, ativo: true } }),
  ]);

  const linhas = [["Número", "Fornecedor", "CNPJ/CPF", "Descrição", "Categoria", "Centro de custo", "Vencimento", "Valor", "Situação", "Pago", "Em aberto"]];
  const reais = (v: unknown) => String(Number(v ?? 0)).replace(".", ",");
  for (const c of contas) {
    const f = fornecedorDaConta(c);
    linhas.push([
      c.numero,
      f.nome,
      f.documento ?? "",
      c.descricao,
      categoriaDaConta({ categoriaId: c.categoriaId, categoria: null }, categorias)?.nome ?? "",
      c.centroCusto?.nome ?? "",
      c.dataVencimento ? formatarData(c.dataVencimento) : "",
      reais(c.valorTotal),
      situacaoPagar(c.status, c.dataVencimento, c.agendadoEm).label,
      reais(c.valorPago),
      c.status === "CANCELADO" ? "0" : reais(c.saldoRestante),
    ]);
  }
  // Texto que começa com = + - @ sai com apóstrofo (contra fórmula; números não) — lib/exportacao/formula
  const csv = linhas.map((l) => l.map((x) => `"${String(protegerFormula(x)).replace(/"/g, '""')}"`).join(";")).join("\n");
  return new NextResponse("﻿" + csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="contas-a-pagar.csv"',
    },
  });
}
