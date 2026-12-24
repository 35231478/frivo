/**
 * Giro, curva ABC e movimentações do estoque no servidor (as regras em relatorios-estoque.ts): o razão do estoque e os
 * produtos que controlam estoque, só da empresa. O custo médio é o de hoje (lib/estoque/custo › custosMedios).
 *  - Giro e curva ABC: sem período na URL, o ano de hoje; "Todo o período" vai do primeiro movimento até hoje.
 *  - Movimentações: sem período na URL, o mês de hoje; a tela pagina, o Exportar leva tudo (até LIMITE_EXPORTAR).
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR } from "@/lib/fuso";
import { hojeBR, lerPeriodo, periodoTela, type Periodo } from "@/lib/periodo";
import { janela, lerPaginacao, paginaValida } from "@/lib/listagem";
import { custosMedios } from "@/lib/estoque/custo";
import { origemNoExtrato } from "@/lib/estoque/regras";
import { condOrigem, reservadosDe } from "@/lib/estoque/servidor";
import { dadosDasTransferencias, ehTransferencia, paginaComTransferencias, transferenciasDoEstoque } from "@/lib/estoque/transferencias-server";
import {
  classeDaUrl, giroEAbc, nomeProduto, origemMovDaUrl, resumoMovimentacoes, tipoMovDaUrl, valorDoMovimento,
  type LinhaMovimentacao, type MovGiro, type ProdutoGiro,
} from "@/lib/estoque/relatorios-estoque";

type Sp = Record<string, string | undefined>;
/** O Exportar das movimentações leva até tantas linhas (as mais recentes) */
export const LIMITE_EXPORTAR = 20_000;

const semPeriodo = (sp: Sp) => !sp.mes && !sp.de && !sp.ate && !sp.periodo;
const condData = (p: Periodo): Prisma.MovimentacaoEstoqueWhereInput =>
  !p.gte && !p.lt ? {} : { data: { ...(p.gte && { gte: p.gte }), ...(p.lt && { lt: p.lt }) } };

export async function giroDaEmpresa(empresaId: string, sp: Sp, agora: Date = new Date()) {
  const periodo = lerPeriodo(semPeriodo(sp) ? { ...sp, periodo: "ano" } : sp, agora, { permitirTodos: true });
  const hoje = hojeBR(agora);
  const [produtos, movs] = await Promise.all([
    prisma.produto.findMany({
      where: { empresaId, controlaEstoque: true },
      select: { id: true, nome: true, codigo: true, unidade: true, categoriaProduto: { select: { nome: true } } },
    }),
    prisma.movimentacaoEstoque.findMany({
      where: { empresaId, ...(periodo.lt && { data: { lt: periodo.lt } }) },
      orderBy: [{ data: "asc" }, { criadoEm: "asc" }, { id: "asc" }],
      select: { produtoId: true, data: true, tipo: true, origem: true, quantidade: true, saldoApos: true },
    }),
  ]);
  const ate = periodo.dias?.ate ?? hoje;
  // O separado para OS é o de agora: só o período que chega até hoje soma ele ao valor em estoque
  const [custos, reservados] = await Promise.all([
    custosMedios(empresaId, produtos.map((p) => p.id)),
    ate >= hoje ? reservadosDe(empresaId, null) : new Map<string, number>(),
  ]);
  const razao: MovGiro[] = movs.map((m) => ({ produtoId: m.produtoId, dia: chaveDiaBR(m.data), tipo: m.tipo, origem: m.origem, quantidade: Number(m.quantidade), saldoApos: Number(m.saldoApos) }));
  const cadastro: ProdutoGiro[] = produtos.map((p) => ({
    id: p.id, nome: p.nome, codigo: p.codigo, unidade: p.unidade, categoria: p.categoriaProduto?.nome ?? null, custoMedio: custos.get(p.id) ?? null, reservado: reservados.get(p.id) ?? 0,
  }));
  const dias = { de: periodo.dias?.de ?? razao[0]?.dia ?? hoje, ate };
  return { periodo: periodoTela(periodo), classe: classeDaUrl(sp.classe), ...giroEAbc(cadastro, razao, dias, hoje) };
}

export async function movimentacoesDaEmpresa(empresaId: string, sp: Sp, o: { comCusto: boolean; exportar?: boolean }, agora: Date = new Date()) {
  const periodo = lerPeriodo(semPeriodo(sp) ? { ...sp, periodo: "mes" } : sp, agora, { permitirTodos: true });
  const tipo = tipoMovDaUrl(sp.tipo), origem = origemMovDaUrl(sp.origem);
  // Os cartões do resumo são o filtro do tipo: na tela eles continuam contando todos os tipos. No arquivo, só o que foi escolhido
  const semTipo: Prisma.MovimentacaoEstoqueWhereInput = { empresaId, ...condData(periodo), ...(origem && condOrigem(origem)) };
  const where: Prisma.MovimentacaoEstoqueWhereInput = { ...semTipo, ...(tipo && tipo !== "TRANSFERENCIA" && { tipo }) };
  const soTransferencias = tipo === "TRANSFERENCIA";
  const [totalMovs, todas, doPeriodo] = await Promise.all([
    soTransferencias ? 0 : prisma.movimentacaoEstoque.count({ where }),
    o.exportar && soTransferencias ? [] : prisma.movimentacaoEstoque.findMany({ where: o.exportar ? where : semTipo, select: { tipo: true, quantidade: true, custoUnitario: true } }),
    // A transferência não tem origem: com o filtro de origem, ela sai
    origem ? [] : transferenciasDoEstoque(empresaId, { gte: periodo.gte ?? undefined, lt: periodo.lt ?? undefined }),
  ]);
  const transferencias = tipo && !soTransferencias ? [] : doPeriodo;
  const total = totalMovs + transferencias.length;
  const { pagina: pedida, porPagina } = lerPaginacao(sp);
  const pagina = o.exportar ? 1 : paginaValida(pedida, porPagina, total);
  const daPagina = await paginaComTransferencias({ totalMovs, transferencias, ...(o.exportar ? { skip: 0, take: LIMITE_EXPORTAR } : janela(pagina, porPagina)), lerMovs: (skip, take) => prisma.movimentacaoEstoque.findMany({
    where, orderBy: [{ data: "desc" }, { criadoEm: "desc" }, { id: "desc" }], skip, take,
    select: {
      id: true, data: true, criadoEm: true, tipo: true, origem: true, quantidade: true, saldoApos: true, custoUnitario: true, observacao: true, refId: true,
      produto: { select: { id: true, nome: true, codigo: true, unidade: true } }, usuario: { select: { nome: true } },
    },
  }) });
  const movidas = daPagina.filter(ehTransferencia);
  const [{ saldo, pessoa }, produtos] = await Promise.all([
    dadosDasTransferencias(empresaId, movidas),
    movidas.length ? prisma.produto.findMany({ where: { empresaId, id: { in: [...new Set(movidas.map((t) => t.produtoId))] } }, select: { id: true, nome: true, codigo: true, unidade: true } }) : [],
  ]);
  const produto = new Map(produtos.map((p) => [p.id, p]));
  const linhas: LinhaMovimentacao[] = daPagina.map((m) => {
    if (ehTransferencia(m)) {
      const p = produto.get(m.produtoId)!;
      return {
        id: m.id, data: m.data.toISOString(), produtoId: p.id, produto: nomeProduto(p), unidade: p.unidade, tipo: "TRANSFERENCIA", origem: null, locais: m.locais,
        quantidade: m.quantidade, saldoApos: saldo.get(m.id) ?? 0, custoUnitario: null, valor: null, observacao: m.observacao, usuario: m.criadoPorId ? pessoa.get(m.criadoPorId) ?? null : null,
      };
    }
    const q = Number(m.quantidade), custo = o.comCusto && m.custoUnitario != null ? Number(m.custoUnitario) : null;
    return {
      id: m.id, data: m.data.toISOString(), produtoId: m.produto.id, produto: nomeProduto(m.produto), unidade: m.produto.unidade,
      tipo: m.tipo, origem: origemNoExtrato(m), locais: null, quantidade: q, saldoApos: Number(m.saldoApos), custoUnitario: custo, valor: valorDoMovimento(q, custo),
      observacao: m.observacao, usuario: m.usuario?.nome ?? null,
    };
  });
  const resumo = resumoMovimentacoes([
    ...todas.map((m) => ({ tipo: m.tipo, quantidade: Number(m.quantidade), custoUnitario: o.comCusto && m.custoUnitario != null ? Number(m.custoUnitario) : null })),
    ...(o.exportar ? transferencias : doPeriodo).map((t) => ({ tipo: "TRANSFERENCIA" as const, quantidade: t.quantidade, custoUnitario: null })),
  ]);
  return { periodo: periodoTela(periodo), tipo, origem, linhas, total, pagina, porPagina, resumo, truncado: !!o.exportar && total > LIMITE_EXPORTAR };
}
