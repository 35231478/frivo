import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { lerNaOrdem } from "@/lib/exportacao/lista-inteira";
import { ROTULO_COMPRAS_PREVISTAS, comprasDoPrevisto, consultaNaOrdemPagar, filtroListaPagar, resumoDaFolha } from "@/lib/financeiro/lista-pagar-server";
import { ROTULO_ORIGEM_PAGAR, origemPagarDaConta } from "@/lib/financeiro/lista-pagar";
import { numerosDaRepeticao } from "@/lib/financeiro/conta-pagar-recorrencia-server";
import { numeroNoConjunto } from "@/lib/financeiro/parcelas";
import { paramsDe } from "@/lib/listagem";
import { situacaoPagar } from "@/lib/financeiro-status";
import { categoriaDaConta } from "@/lib/financeiro/categoria";
import { rotuloCategorias } from "@/lib/financeiro/rateio";
import { parteDaContaPagar } from "@/lib/financeiro/rateio-parte";
import { fornecedorDaConta } from "@/lib/financeiro/fornecedor";
import { formatarData, formatarDataHora, LABELS_FORMA_PAGAMENTO } from "@/lib/utils";
import { protegerFormula } from "@/lib/exportacao/formula";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { ROTULO_FOLHA } from "@/lib/financeiro/sigilo-folha";
import { conjuntoCsv, dinheiro, documentoCsv } from "@/lib/exportacao/arquivos";
import { registrarExportacao } from "@/lib/auditoria/trilha-server";

/**
 * As colunas da planilha. As de antes ficam no mesmo lugar (quem já importa a planilha não quebra); as que a lista
 * ganhou nos P1 a P7 entram no fim (P8), como no receber.
 */
const COLUNAS_CSV_PAGAR = [
  "Número", "Fornecedor", "CPF/CNPJ", "Descrição", "Categoria", "Centro de custo", "Vencimento", "Valor", "Situação", "Pago", "Em aberto",
  "Previsão de pagamento", "Data do pagamento", "Forma de pagamento", "Conta de pagamento", "Competência", "Código de referência",
  "Parcela", "Rateio", "Origem", "Documento de origem", "Data do lançamento", "Agendado em",
] as const;

/** O que cada linha da planilha lê da conta */
const INCLUDE = {
  centroCusto: { select: { nome: true } },
  fornecedorCadastro: { select: { id: true, nome: true, documento: true, ativo: true } },
  contaBancaria: { select: { nome: true } },
  notaCompra: { select: { numero: true } },
  pedidoCompra: { select: { numero: true } },
  despesaCampo: { select: { id: true } },
  _count: { select: { despesasReembolso: true, fechamentoLinhas: true } },
  rateios: {
    orderBy: [{ ordem: "asc" }, { id: "asc" }],
    select: { categoriaId: true, valor: true, percentual: true, categoria: { select: { nome: true } }, centros: { orderBy: { id: "asc" }, select: { centroCustoId: true, valor: true, percentual: true, centroCusto: { select: { nome: true } } } } },
  },
} satisfies Prisma.ContaPagarInclude;

/**
 * FIN-32: exporta o FILTRO da tela de Contas a pagar, não só a página visível. P8: o filtro e a ORDEM são os da tela
 * (lib/financeiro/lista-pagar-server), os mesmos da Relação de contas a pagar. A mesma permissão de ver a lista.
 * GET /api/contas-pagar/exportar?mes=|de=&ate=|periodo=todos&fornecedor=&card=&…&ordem=&dir=
 */
export async function GET(req: NextRequest) {
  // A mesma guarda da lista (GET /api/contas-pagar): a permissão do usuário E o módulo Financeiro ligado na empresa
  const guard = await exigirPermissao("financeiro", "visualizar");
  if (guard.erro) return guard.resposta;
  const session = guard.session;
  const empresaId = session.user!.empresaId;

  const sp = paramsDe(new URL(req.url).searchParams) as Record<string, string | undefined>;
  const agora = new Date();
  // O mesmo filtro (período pelo vencimento, card, busca, Conta, Mais filtros) e a mesma ordem da tela
  const f = await filtroListaPagar(empresaId, sp, agora, semFolhaPara(session.user!));
  const consulta = await consultaNaOrdemPagar(f, { skip: 0, take: Infinity }, agora);

  const [contas, categorias] = await Promise.all([
    lerNaOrdem(
      consulta.ids,
      (janela) => prisma.contaPagar.findMany({ where: f.where, orderBy: consulta.orderBy, ...janela, include: INCLUDE }),
      (ids) => prisma.contaPagar.findMany({ where: { empresaId, id: { in: ids } }, include: INCLUDE }),
    ),
    prisma.categoriaFinanceira.findMany({ where: { empresaId }, select: { id: true, nome: true, cor: true, ativo: true } }),
  ]);
  // O "5/12" da repetição e as contas de veículo (o documento do veículo guarda o id da conta, sem FK)
  const [repeticao, docsVeiculo] = await Promise.all([
    numerosDaRepeticao(empresaId, contas),
    contas.length ? prisma.veiculoDocumento.findMany({ where: { veiculo: { empresaId }, contaPagarId: { not: null } }, select: { contaPagarId: true } }) : [],
  ]);
  const deVeiculo = new Set(docsVeiculo.map((d) => d.contaPagarId));

  const linhas: string[][] = [[...COLUNAS_CSV_PAGAR]];
  const reais = (v: unknown) => dinheiro(v ?? 0);
  const data = (d: Date | null) => (d ? formatarData(d) : "");
  const pct = (v: unknown) => `${Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
  for (const c of contas) {
    const fo = fornecedorDaConta(c);
    const temRateio = c.rateios.length >= 2;
    // Com filtro de categoria ou centro, a parte filtrada da conta, como na tela (a coluna Rateio leva os valores cheios)
    const v = parteDaContaPagar(c, c.rateios, f.parte) ?? c;
    const centros = temRateio
      ? [...new Set(c.rateios.flatMap((r) => r.centros.map((x) => x.centroCusto.nome)))].join(", ")
      : c.centroCusto?.nome ?? "";
    const origem = origemPagarDaConta({
      ...c, deVeiculo: deVeiculo.has(c.id), deComissao: c._count.fechamentoLinhas > 0,
      deDespesaCampo: !!c.despesaCampo || c._count.despesasReembolso > 0 || !!c.reembolsoTipo,
    });
    const documento = c.notaCompra ? `Nota de compra ${c.notaCompra.numero}` : c.pedidoCompra ? `Pedido de compra ${c.pedidoCompra.numero}` : "";
    const rep = repeticao.get(c.id);
    linhas.push([
      c.numero,
      fo.nome,
      documentoCsv(fo.documento),
      c.descricao,
      temRateio ? rotuloCategorias(c.rateios.length) : categoriaDaConta({ categoriaId: c.categoriaId, categoria: null }, categorias)?.nome ?? "",
      centros,
      data(c.dataVencimento),
      reais(v.valorTotal),
      situacaoPagar(c.status, c.dataVencimento, c.agendadoEm).label,
      reais(v.valorPago),
      c.status === "CANCELADO" ? dinheiro(0) : reais(v.saldoRestante),
      // P8: as colunas que a lista ganhou (P1 a P7)
      data(c.previsaoPagamento),
      data(c.dataPagamento),
      c.formaPagamento ? LABELS_FORMA_PAGAMENTO[c.formaPagamento] ?? c.formaPagamento : "",
      c.contaBancaria?.nome ?? "",
      data(c.dataCompetencia),
      c.codigoReferencia ?? "",
      // A parcela ("2/3") ou a ocorrência da repetição ("5/12")
      conjuntoCsv(numeroNoConjunto({ parcelaNumero: c.parcelaNumero, parcelaTotal: c.parcelaTotal, recorrenciaNumero: rep?.numero ?? null, recorrenciaTotal: rep?.total ?? null })),
      // Rateio: cada categoria com o valor e o percentual ("Peças: 600,00 (60%); Frete: 400,00 (40%)")
      temRateio ? c.rateios.map((r) => `${r.categoria.nome}: ${reais(r.valor)} (${pct(r.percentual)})`).join("; ") : "",
      ROTULO_ORIGEM_PAGAR[origem],
      documento,
      formatarData(c.criadoEm),
      // Agendado (P7): só enquanto a conta não foi paga nem cancelada, como o selo da lista
      c.agendadoEm && c.status !== "PAGO_TOTAL" && c.status !== "CANCELADO" ? formatarDataHora(c.agendadoEm) : "",
    ]);
  }
  // Sem a permissão Folha: a folha do filtro numa linha só, para a soma da planilha bater com a da tela
  const folha = await resumoDaFolha(f);
  if (folha) linhas.push(COLUNAS_CSV_PAGAR.map((c) => (
    c === "Descrição" ? ROTULO_FOLHA : c === "Valor" ? reais(folha.total) : c === "Pago" ? reais(folha.pago) : c === "Em aberto" ? reais(folha.aberto) : "")));
  // Aberta pelo Previsto do Fluxo de caixa: os pedidos de compra que entram nele, também numa linha só
  const compras = await comprasDoPrevisto(empresaId, sp);
  if (compras) linhas.push(COLUNAS_CSV_PAGAR.map((c) => (c === "Descrição" ? ROTULO_COMPRAS_PREVISTAS : c === "Valor" || c === "Em aberto" ? reais(compras.total) : "")));
  // Texto que começa com = + - @ sai com apóstrofo (contra fórmula; números não) — lib/exportacao/formula
  const csv = linhas.map((l) => l.map((x) => `"${String(protegerFormula(x)).replace(/"/g, '""')}"`).join(";")).join("\n");
  await registrarExportacao(session.user!, "Contas a pagar", { linhas: contas.length, formato: "csv" });
  return new NextResponse("﻿" + csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="contas-a-pagar.csv"',
    },
  });
}
