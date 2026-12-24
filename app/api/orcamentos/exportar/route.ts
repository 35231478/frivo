import { ignorarAcento } from "@/lib/busca-sem-acento";
import { valorDaNegociacao } from "@/lib/orcamentos/valor-da-negociacao";
import { NextRequest } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { chaveHojeBR } from "@/lib/fuso";
import { formatarData } from "@/lib/utils";
import { lerListaInteira } from "@/lib/exportacao/lista-inteira";
import { valorDesconto } from "@/lib/orcamentos/calculo";
import { protegerFormula } from "@/lib/exportacao/formula";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { comEscopo, filtroOrcamentos } from "@/lib/escopo/proprios";
import { whereListaOrcamentos } from "@/lib/listas/filtros";
import { condListaAFaturar } from "@/lib/financeiro/a-faturar";
import { lerPeriodo } from "@/lib/periodo";
import { FILTRO_VENCENDO, LABELS_ETAPA, etapaCiclo } from "@/lib/orcamentos/ciclo";
import { diasOrcamentoVencendo } from "@/lib/orcamentos/ciclo-server";
import { lerOrdem, ordemPrisma } from "@/lib/listagem";
import { ORDEM_ORCAMENTOS, ORDEM_PADRAO_ORCAMENTOS } from "@/lib/listas/ordenacao";
import type { Prisma } from "@prisma/client";
import { registrarExportacao } from "@/lib/auditoria/trilha-server";
import { corpoDoTexto } from "@/lib/pdf/fluxo";

/** O arquivo do ano inteiro de uma empresa grande passa dos segundos do padrão da hospedagem */
export const maxDuration = 60;

function csvCampo(v: string | number | null | undefined): string {
  return `"${String(protegerFormula(String(v ?? ""))).replace(/"/g, '""')}"`;
}
/** 1234.5 → "1234,50" (o Excel em português lê como número) */
const numero = (v: unknown) => Number(v ?? 0).toFixed(2).replace(".", ",");

/**
 * O "Exportar Excel" da lista de Orçamentos (Field, op04): a planilha (CSV com ";" e BOM, abre no Excel) com as
 * linhas da tela: o mesmo período, os mesmos chips, a mesma busca e a mesma ordem, inteiras. O "Ver só os
 * próprios" vale aqui também.
 */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("orcamentos", "visualizar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const semModulo = await exigirModuloNaApi(u.empresaId, "orcamentos");
  if (semModulo) return semModulo;
  const sp = Object.fromEntries(req.nextUrl.searchParams) as Record<string, string | undefined>;
  const agora = new Date();
  const periodo = lerPeriodo(sp, agora, { permitirTodos: true });
  const diasVencendo = sp.validade === FILTRO_VENCENDO ? await diasOrcamentoVencendo(u.empresaId) : undefined;
  const lista = comEscopo(await ignorarAcento("Orcamento", u.empresaId, whereListaOrcamentos(u.empresaId, sp, periodo, agora, diasVencendo)), filtroOrcamentos(u));
  // ?faturar=1: o mesmo recorte da lista (o "A faturar" do Painel financeiro)
  const aFaturar = await condListaAFaturar(u.empresaId, sp, agora);
  const where = aFaturar ? { AND: [lista, aFaturar] } : lista;
  const orderBy = ordemPrisma(lerOrdem(sp, ORDEM_ORCAMENTOS), ORDEM_ORCAMENTOS, ORDEM_PADRAO_ORCAMENTOS) as Prisma.OrcamentoOrderByWithRelationInput[];
  const linhas = await lerListaInteira((janela) => prisma.orcamento.findMany({
    where, orderBy, ...janela,
    // só as colunas que a planilha usa: o orçamento inteiro tem textos longos (velocidade, 24/12)
    select: {
      codigo: true, tipo: true, valorMensal: true, dataOrcamento: true, criadoEm: true, dataVenda: true, nome: true, status: true, validadeEm: true, visualizadoEm: true,
      totalServicos: true, totalProdutos: true, totalDespesas: true, desconto: true, tipoDesconto: true, valorIss: true, totalGeral: true,
      cliente: { select: { nome: true, nomeFantasia: true } },
      criadoPor: { select: { nome: true } },
      vendedor: { select: { nome: true } },
      osGerada: { select: { numero: true } },
    },
  }));

  const cabecalho = ["Número", "Data", "Negociação", "Cliente", "Nome", "Situação", "Moeda", "Serviços", "Produtos", "Despesas", "Desconto", "ISS", "Total", "Validade", "Criado em", "Criado por", "Vendedor", "OS gerada"];
  const corpo = linhas.map((o) => [
    o.codigo,
    formatarData(o.dataOrcamento ?? o.criadoEm),
    o.dataVenda ? "Venda" : "Orçamento",
    nomeExibido(o.cliente),
    o.nome,
    LABELS_ETAPA[etapaCiclo(o, agora)],
    "Real (R$)",
    numero(o.totalServicos),
    numero(o.totalProdutos),
    numero(o.totalDespesas),
    // sempre em R$: o orçamento antigo guarda o desconto em %
    numero(valorDesconto(Number(o.totalServicos) + Number(o.totalProdutos), o.desconto, o.tipoDesconto)),
    numero(o.valorIss),
    numero(valorDaNegociacao(o)),
    o.validadeEm ? formatarData(o.validadeEm) : "—",
    formatarData(o.criadoEm),
    o.criadoPor.nome,
    o.vendedor?.nome ?? "—",
    o.osGerada?.numero ?? "—",
  ].map(csvCampo).join(";"));

  const csv = "﻿" + [cabecalho.map(csvCampo).join(";"), ...corpo].join("\r\n");
  await registrarExportacao(u, "Orçamentos", { linhas: linhas.length, formato: "csv" });
  return new Response(corpoDoTexto(csv), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="orcamentos-${chaveHojeBR()}.csv"`,
    },
  });
}
