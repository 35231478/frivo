/**
 * RELATÓRIOS DO OPERACIONAL › ORÇAMENTOS: quanto foi aprovado e recusado no período, em reais, e as listas.
 *
 * Os valores são os gravados no orçamento (lib/orcamentos/calculo): serviços + produtos + despesas = total. Aprovado é o
 * aprovado e o convertido em OS ou contrato, como na Situação dos orçamentos. O dia é o da resposta do cliente (ou da
 * aprovação pela equipe); na venda direta, a data da venda, a mesma da lista de vendas e das contas a receber, e não o dia
 * em que foi digitada. O antigo, sem essa data, fica no dia em que foi criado.
 *
 * Só para quem vê orçamentos (./acesso). "Ver só os próprios" e o técnico: só os orçamentos de que a pessoa é vendedora.
 */
import type { Prisma, StatusOrcamento } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR, hojeDiaCivil, inicioDiaBR } from "@/lib/fuso";
import { lerListaInteira } from "@/lib/exportacao/lista-inteira";
import { filtroOrcamentos } from "@/lib/escopo/proprios";
import type { ListaOrcamento, RecorteLista, SituacaoOrcamento } from "./abas";
import { faixaCortada, type Faixa } from "./atividades";
import { faixaDoPeriodo, type ContextoRelatorio } from "./contexto";
import { seriesDoPeriodo, type SerieGrafico } from "./grafico";

export interface ValoresOrcamento { total: number; produtos: number; servicos: number; despesas: number }
export interface PainelOrcamentos {
  aprovados: { quantos: number; valor: number }; recusados: { quantos: number; valor: number };
  produtos: { quantos: number; valor: number }; servicos: { quantos: number; valor: number };
  /** Em reais */
  serieAprovados: SerieGrafico; serieRecusados: SerieGrafico;
}

const cent = (v: Prisma.Decimal) => Math.round(Number(v) * 100);
const somar = (l: readonly OrcamentoLido[], campo: keyof ValoresOrcamento) => l.reduce((s, o) => s + o[campo], 0) / 100;

/** Os valores em centavos, para a soma fechar */
interface OrcamentoLido extends ValoresOrcamento { id: string; em: Date }

const respondidoEm = (campo: "assinadoEm" | "recusadoEm", faixa: Faixa): Prisma.OrcamentoWhereInput => {
  if (!faixa) return {};
  const resposta: Prisma.OrcamentoWhereInput = { OR: [{ [campo]: faixa }, { [campo]: null, criadoEm: faixa }] };
  if (campo === "recusadoEm") return resposta;
  // A data da venda é um dia do calendário (sem hora): a faixa vira dias
  const dias = { ...(faixa.gte && { gte: hojeDiaCivil(faixa.gte) }), ...(faixa.lt && { lt: hojeDiaCivil(faixa.lt) }) };
  return { OR: [{ dataVenda: dias }, { dataVenda: null, ...resposta }] };
};
/** O dia do orçamento aprovado: o da venda (à meia-noite de Brasília) ou o da resposta */
const vendidoEm = (o: { dataVenda: Date | null; assinadoEm: Date | null }) => (o.dataVenda ? inicioDiaBR(o.dataVenda.getUTCFullYear(), o.dataVenda.getUTCMonth(), o.dataVenda.getUTCDate()) : o.assinadoEm);

const STATUS_DE = { aprovado: "APROVADO", convertido: "CONVERTIDA", recusado: "REPROVADO" } as const satisfies Record<SituacaoOrcamento, StatusOrcamento>;

async function lerOrcamentos(ctx: ContextoRelatorio, lista: ListaOrcamento, em: string | null): Promise<OrcamentoLido[]> {
  const { clienteId, periodo } = ctx.filtros;
  // As despesas aparecem na aba Despesas, que não tem os filtros Vendedor, Localização e Situação
  const { vendedorId, unidadeId, situacao } = lista === "orc-despesas" ? { vendedorId: null, unidadeId: null, situacao: null } : ctx.filtros;
  const faixa = faixaCortada(em, faixaDoPeriodo(periodo));
  const recusados = lista === "orc-recusados";
  const lidos = await lerListaInteira((j) => prisma.orcamento.findMany({
    where: {
      AND: [
        { empresaId: ctx.empresaId, ...(clienteId && { clienteId }), ...(vendedorId && { vendedorId }), ...(unidadeId && { unidadeId }) },
        filtroOrcamentos(ctx.quem), ctx.soTecnicoId ? { vendedorId: ctx.quem.id ?? "" } : {},
        recusados ? { status: "REPROVADO" } : { status: { in: ["APROVADO", "CONVERTIDA"] } },
        situacao ? { status: STATUS_DE[situacao] } : {},
        respondidoEm(recusados ? "recusadoEm" : "assinadoEm", faixa),
        lista === "orc-produtos" ? { totalProdutos: { gt: 0 } } : lista === "orc-servicos" ? { totalServicos: { gt: 0 } } : lista === "orc-despesas" ? { totalDespesas: { gt: 0 } } : {},
      ],
    },
    orderBy: { id: "asc" }, select: { id: true, dataVenda: true, assinadoEm: true, recusadoEm: true, criadoEm: true, totalGeral: true, totalProdutos: true, totalServicos: true, totalDespesas: true }, ...j,
  }));
  return lidos.map((o) => ({
    id: o.id, em: (recusados ? o.recusadoEm : vendidoEm(o)) ?? o.criadoEm, total: cent(o.totalGeral), produtos: cent(o.totalProdutos), servicos: cent(o.totalServicos), despesas: cent(o.totalDespesas),
  })).sort((a, b) => b.em.getTime() - a.em.getTime() || a.id.localeCompare(b.id));
}

export async function painelOrcamentos(ctx: ContextoRelatorio): Promise<PainelOrcamentos> {
  const [aprovados, recusados] = await Promise.all([lerOrcamentos(ctx, "orc-aprovados", null), lerOrcamentos(ctx, "orc-recusados", null)]);
  const produtos = aprovados.filter((o) => o.produtos > 0), servicos = aprovados.filter((o) => o.servicos > 0);
  const [serieAprovados, serieRecusados] = seriesDoPeriodo(ctx.filtros.periodo.dias, [aprovados, recusados].map((l) => ({
    dias: l.map((o) => chaveDiaBR(o.em)), valorDe: (is: number[]) => is.reduce((s, i) => s + l[i].total, 0) / 100,
  })));
  return {
    aprovados: { quantos: aprovados.length, valor: somar(aprovados, "total") }, recusados: { quantos: recusados.length, valor: somar(recusados, "total") },
    produtos: { quantos: produtos.length, valor: somar(produtos, "produtos") }, servicos: { quantos: servicos.length, valor: somar(servicos, "servicos") },
    serieAprovados, serieRecusados,
  };
}

/** Aba Despesas: as despesas que estão nos orçamentos aprovados no período */
export async function despesasDosOrcamentos(ctx: ContextoRelatorio): Promise<{ quantos: number; valor: number }> {
  const l = await lerOrcamentos(ctx, "orc-despesas", null);
  return { quantos: l.length, valor: somar(l, "despesas") };
}

/* ───────── a lista ───────── */

export interface LinhaOrcamentoRelatorio extends ValoresOrcamento { id: string; codigo: string; nome: string; cliente: string; vendedor: string | null; status: string; em: string }

export async function listaDeOrcamentos(ctx: ContextoRelatorio, r: RecorteLista): Promise<{ todos: OrcamentoLido[]; valores: ValoresOrcamento; detalhar: (l: OrcamentoLido[]) => Promise<LinhaOrcamentoRelatorio[]> }> {
  const todos = await lerOrcamentos(ctx, r.lista as ListaOrcamento, r.em);
  return {
    todos, valores: { total: somar(todos, "total"), produtos: somar(todos, "produtos"), servicos: somar(todos, "servicos"), despesas: somar(todos, "despesas") },
    detalhar: async (l) => {
      const de = new Map<string, { codigo: string; nome: string; status: string; cliente: { nome: string; nomeFantasia: string | null }; vendedor: { nome: string } | null }>();
      for (let i = 0; i < l.length; i += 5000) {
        for (const o of await prisma.orcamento.findMany({
          where: { empresaId: ctx.empresaId, id: { in: l.slice(i, i + 5000).map((x) => x.id) } },
          select: { id: true, codigo: true, nome: true, status: true, cliente: { select: { nome: true, nomeFantasia: true } }, vendedor: { select: { nome: true } } },
        })) de.set(o.id, o);
      }
      return l.flatMap((x) => {
        const o = de.get(x.id);
        return o ? [{
          id: x.id, codigo: o.codigo, nome: o.nome, status: o.status, cliente: o.cliente.nomeFantasia || o.cliente.nome, vendedor: o.vendedor?.nome ?? null,
          em: x.em.toISOString(), total: x.total / 100, produtos: x.produtos / 100, servicos: x.servicos / 100, despesas: x.despesas / 100,
        }] : [];
      });
    },
  };
}
