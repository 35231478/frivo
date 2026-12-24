/**
 * Giro, curva ABC e movimentações do estoque no servidor (as regras em relatorios-estoque.ts): o razão do estoque e os
 * produtos que controlam estoque, só da empresa. O estoque vale pelo custo médio de hoje (lib/estoque/custo › custosMedios); o que
 * saiu, pelo custo médio da hora da saída (lib/estoque/custo-na-data), igual ao custo na OS, à Margem e ao CMV.
 *  - Giro e curva ABC: sem período na URL, o ano de hoje; "Todo o período" vai do primeiro movimento até hoje.
 *  - Movimentações: sem período na URL, o mês de hoje; a tela pagina, o Exportar leva tudo.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR } from "@/lib/fuso";
import { hojeBR, lerPeriodo, periodoTela, type Periodo } from "@/lib/periodo";
import { janela, lerPaginacao, paginaValida } from "@/lib/listagem";
import { codigoDoProduto } from "@/lib/produtos/codigo";
import { lerListaInteira } from "@/lib/exportacao/lista-inteira";
import { custosMedios } from "@/lib/estoque/custo";
import { custearRazao } from "@/lib/estoque/custo-na-data";
import { lancamento, ORDEM_DO_RAZAO, SELECT_LANCAMENTO } from "@/lib/estoque/custo-na-data-server";
import { origemNoExtrato } from "@/lib/estoque/regras";
import { condOrigem, reservadosDe } from "@/lib/estoque/servidor";
import { dadosDasTransferencias, ehTransferencia, paginaComTransferencias, transferenciasDoEstoque } from "@/lib/estoque/transferencias-server";
import {
  classeDaUrl, giroEAbc, nomeProduto, origemMovDaUrl, resumoMovimentacoes, tipoMovDaUrl,
  type LinhaMovimentacao, type MovGiro, type ProdutoGiro,
} from "@/lib/estoque/relatorios-estoque";

type Sp = Record<string, string | undefined>;

const semPeriodo = (sp: Sp) => !sp.mes && !sp.de && !sp.ate && !sp.periodo;
const condData = (p: Periodo): Prisma.MovimentacaoEstoqueWhereInput =>
  !p.gte && !p.lt ? {} : { data: { ...(p.gte && { gte: p.gte }), ...(p.lt && { lt: p.lt }) } };

export async function giroDaEmpresa(empresaId: string, sp: Sp, agora: Date = new Date()) {
  const periodo = lerPeriodo(semPeriodo(sp) ? { ...sp, periodo: "ano" } : sp, agora, { permitirTodos: true });
  const hoje = hojeBR(agora);
  const [produtos, movs] = await Promise.all([
    prisma.produto.findMany({
      where: { empresaId, controlaEstoque: true },
      select: { id: true, nome: true, codigo: true, sku: true, unidade: true, categoriaProduto: { select: { nome: true } } },
    }),
    prisma.movimentacaoEstoque.findMany({
      where: { empresaId, ...(periodo.lt && { data: { lt: periodo.lt } }) },
      orderBy: ORDEM_DO_RAZAO, select: SELECT_LANCAMENTO,
    }),
  ]);
  const ate = periodo.dias?.ate ?? hoje;
  // O separado para OS é o de agora: só o período que chega até hoje soma ele ao valor em estoque
  const [custos, reservados] = await Promise.all([
    custosMedios(empresaId, produtos.map((p) => p.id)),
    ate >= hoje ? reservadosDe(empresaId, null) : new Map<string, number>(),
  ]);
  const valores = custearRazao(movs.map(lancamento));
  const razao: MovGiro[] = movs.map((m) => ({ valor: valores.get(m.id)?.valor ?? null, produtoId: m.produtoId, dia: chaveDiaBR(m.data), tipo: m.tipo, origem: m.origem, quantidade: Number(m.quantidade), saldoApos: Number(m.saldoApos) }));
  const cadastro: ProdutoGiro[] = produtos.map((p) => ({
    id: p.id, nome: p.nome, codigo: codigoDoProduto(p), unidade: p.unidade, categoria: p.categoriaProduto?.nome ?? null, custoMedio: custos.get(p.id) ?? null, reservado: reservados.get(p.id) ?? 0,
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
    o.exportar && soTransferencias ? [] : prisma.movimentacaoEstoque.findMany({ where: o.exportar ? where : semTipo, select: { id: true, produtoId: true, tipo: true, quantidade: true } }),
    // A transferência não tem origem: com o filtro de origem, ela sai
    origem ? [] : transferenciasDoEstoque(empresaId, { gte: periodo.gte ?? undefined, lt: periodo.lt ?? undefined }),
  ]);
  const transferencias = tipo && !soTransferencias ? [] : doPeriodo;
  const total = totalMovs + transferencias.length;
  // O custo de cada saída depende do que entrou antes: o razão dos produtos do período, do começo até o fim dele
  const valores = o.comCusto && todas.length ? custearRazao((await prisma.movimentacaoEstoque.findMany({
    where: { empresaId, produtoId: { in: [...new Set(todas.map((m) => m.produtoId))] }, ...(periodo.lt && { data: { lt: periodo.lt } }) }, orderBy: ORDEM_DO_RAZAO, select: SELECT_LANCAMENTO,
  })).map(lancamento)) : null;
  const { pagina: pedida, porPagina } = lerPaginacao(sp);
  const pagina = o.exportar ? 1 : paginaValida(pedida, porPagina, total);
  const ler = (j: { skip: number; take: number }) => prisma.movimentacaoEstoque.findMany({
    where, orderBy: [{ data: "desc" }, { criadoEm: "desc" }, { id: "desc" }],
    ...j,
    select: {
      id: true, data: true, criadoEm: true, tipo: true, origem: true, quantidade: true, saldoApos: true, observacao: true, refId: true,
      produto: { select: { id: true, nome: true, codigo: true, sku: true, unidade: true } }, usuario: { select: { nome: true } },
    },
  });
  // No arquivo, os movimentos vêm inteiros em lotes, e as transferências entram na ordem deles
  const movs = o.exportar && totalMovs ? await lerListaInteira(ler) : null;
  const daPagina = await paginaComTransferencias({
    totalMovs, transferencias, ...(o.exportar ? { skip: 0, take: total } : janela(pagina, porPagina)), lerMovs: async (skip, take) => movs ?? ler({ skip, take }),
  });
  const movidas = daPagina.filter(ehTransferencia);
  const [{ saldo, pessoa }, produtos] = await Promise.all([
    dadosDasTransferencias(empresaId, movidas),
    movidas.length ? prisma.produto.findMany({ where: { empresaId, id: { in: [...new Set(movidas.map((t) => t.produtoId))] } }, select: { id: true, nome: true, codigo: true, sku: true, unidade: true } }) : [],
  ]);
  const produto = new Map(produtos.map((p) => [p.id, p]));
  const rotulo = (p: { nome: string; codigo: number | null; sku: string | null }) => nomeProduto({ nome: p.nome, codigo: codigoDoProduto(p) });
  const linhas: LinhaMovimentacao[] = daPagina.map((m) => {
    if (ehTransferencia(m)) {
      const p = produto.get(m.produtoId)!;
      return {
        id: m.id, data: m.data.toISOString(), produtoId: p.id, produto: rotulo(p), unidade: p.unidade, tipo: "TRANSFERENCIA", origem: null, locais: m.locais,
        quantidade: m.quantidade, saldoApos: saldo.get(m.id) ?? 0, custoUnitario: null, valor: null, observacao: m.observacao, usuario: m.criadoPorId ? pessoa.get(m.criadoPorId) ?? null : null,
      };
    }
    const q = Number(m.quantidade), custo = valores?.get(m.id);
    return {
      id: m.id, data: m.data.toISOString(), produtoId: m.produto.id, produto: rotulo(m.produto), unidade: m.produto.unidade,
      tipo: m.tipo, origem: origemNoExtrato(m), locais: null, quantidade: q, saldoApos: Number(m.saldoApos), custoUnitario: custo?.unitario ?? null, valor: custo?.valor ?? null,
      observacao: m.observacao, usuario: m.usuario?.nome ?? null,
    };
  });
  const resumo = resumoMovimentacoes([
    ...todas.map((m) => ({ tipo: m.tipo, quantidade: Number(m.quantidade), valor: valores?.get(m.id)?.valor ?? null })),
    ...(o.exportar ? transferencias : doPeriodo).map((t) => ({ tipo: "TRANSFERENCIA" as const, quantidade: t.quantidade, valor: null })),
  ]);
  return { periodo: periodoTela(periodo), tipo, origem, linhas, total, pagina, porPagina, resumo };
}
