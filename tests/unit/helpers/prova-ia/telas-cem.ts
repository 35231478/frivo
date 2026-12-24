/**
 * O número da TELA, a partir do link: cada caminho com a função que a página usa e os parâmetros da URL. É o que as cem
 * perguntas comparam com a resposta (a quantidade e o total em reais). Lista ou relatório novo com número: entra aqui.
 */
import { prisma } from "@/lib/prisma";
import type { ContextoIA } from "@/lib/ia/base";
import { filtroListaReceber, somaDoFiltroReceber } from "@/lib/financeiro/lista-receber-server";
import { filtroListaPagar, somaDoFiltroPagar } from "@/lib/financeiro/lista-pagar-server";
import { contasFinanceirasDaEmpresa } from "@/lib/financeiro/contas-financeiras-server";
import { baixasDaEmpresa, ladosDasBaixas } from "@/lib/financeiro/baixas-server";
import { analiseCategoriasDaEmpresa } from "@/lib/financeiro/analise-categorias-server";
import { relatorioDreDaEmpresa } from "@/lib/financeiro/dre-relatorio-server";
import { margemDaEmpresa } from "@/lib/financeiro/margem-server";
import { itensVendidosDaEmpresa, vendasClientesDaEmpresa, vendasVendedoresDaEmpresa } from "@/lib/financeiro/vendas-relatorios-server";
import { situacaoOrcamentosDaEmpresa } from "@/lib/financeiro/situacao-orcamentos-server";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { carregarCentral } from "@/lib/nfse/central-server";
import { carregarCompras } from "@/lib/compras/lista-server";
import { listarEstoque } from "@/lib/estoque/servidor";
import { carregarListaOs } from "@/lib/os/lista-server";
import { spDaListaContratos, whereContratos, whereListaOrcamentos } from "@/lib/listas/filtros";
import { comEscopo, filtroOrcamentos } from "@/lib/escopo/proprios";
import { lerPeriodo } from "@/lib/periodo";

type Tela = (sp: Record<string, string>, ctx: ContextoIA, agora: Date) => Promise<{ quantidade: number; total?: number }>;
const quem = (c: ContextoIA) => ({ id: c.usuarioId, role: c.role, permissoes: c.permissoes });

const dre = (base: "competencia" | "caixa"): Tela => async (sp, c, agora) => {
  const d = await relatorioDreDaEmpresa(c.empresaId, base, sp, { semFolha: semFolhaPara(c) }, agora);
  const linhas = d.linhas.filter((l) => l.tipo === "resultado");
  return { quantidade: linhas.length, total: linhas.at(-1)?.valores.at(-1) };
};

export const NA_TELA: Record<string, Tela> = {
  "/ordens": async (sp, c, agora) => ({ quantidade: (await carregarListaOs(c.empresaId, sp, agora, quem(c) as never)).total }),
  "/orcamentos": async (sp, c, agora) => {
    const where = comEscopo(whereListaOrcamentos(c.empresaId, sp, lerPeriodo(sp, agora, { permitirTodos: true }), agora), filtroOrcamentos(quem(c) as never));
    const s = await prisma.orcamento.aggregate({ where, _count: true, _sum: { totalGeral: true } });
    return { quantidade: s._count, total: Number(s._sum.totalGeral ?? 0) };
  },
  "/contratos": async (sp, c, agora) => ({ quantidade: await prisma.contrato.count({ where: whereContratos(c.empresaId, spDaListaContratos(sp), agora) }) }),
  "/estoque": async (sp, c) => ({ quantidade: (await listarEstoque(c.empresaId, sp)).total }),
  "/compras/pedidos": async (sp, c, agora) => ({ quantidade: (await carregarCompras({ ...quem(c), empresaId: c.empresaId } as never, sp, agora)).total }),
  "/financeiro/contas-receber": async (sp, c, agora) => {
    const f = await filtroListaReceber(c.empresaId, sp, agora);
    return { quantidade: await prisma.contaReceber.count({ where: f.where }), total: (await somaDoFiltroReceber(f)).aberto };
  },
  "/financeiro/contas-pagar": async (sp, c, agora) => {
    const f = await filtroListaPagar(c.empresaId, sp, agora, semFolhaPara(c));
    return { quantidade: await prisma.contaPagar.count({ where: f.where }), total: (await somaDoFiltroPagar(f)).aberto };
  },
  "/financeiro/contas-financeiras": async (_sp, c, agora) => {
    const d = await contasFinanceirasDaEmpresa(c.empresaId, agora);
    return { quantidade: d.contas.filter((x) => x.ativo).length, total: d.total };
  },
  "/financeiro/relatorios/baixas": async (sp, c, agora) => {
    const r = await baixasDaEmpresa(c.empresaId, sp, ladosDasBaixas(quem(c) as never), agora, prisma, semFolhaPara(c));
    return { quantidade: r.total.quantidade, total: r.total.liquido };
  },
  "/financeiro/fluxo-caixa/categorias": async (sp, c, agora) => {
    const a = await analiseCategoriasDaEmpresa(c.empresaId, sp, agora, prisma, semFolhaPara(c));
    return { quantidade: a.despesas.length, total: a.totalDespesas };
  },
  "/financeiro/relatorios/dre": dre("competencia"),
  "/financeiro/relatorios/visao-de-caixa": dre("caixa"),
  "/financeiro/relatorios/margem": async (sp, c, agora) => {
    const m = await margemDaEmpresa(c.empresaId, sp, agora);
    return { quantidade: m.linhas.length, total: m.total.lucro };
  },
  "/financeiro/relatorios/vendas-clientes": async (sp, c, agora) => {
    const r = await vendasClientesDaEmpresa(c.empresaId, sp, agora);
    return r.maiores ? { quantidade: r.maiores.total.vendas, total: r.maiores.total.valor } : { quantidade: r.semComprar!.linhas.length };
  },
  "/financeiro/relatorios/vendas-vendedores": async (sp, c, agora) => {
    const r = await vendasVendedoresDaEmpresa(c.empresaId, sp, agora);
    return { quantidade: r.total.vendas, total: r.total.valor };
  },
  "/financeiro/relatorios/vendas-itens": async (sp, c, agora) => {
    const r = await itensVendidosDaEmpresa(c.empresaId, sp, agora);
    return { quantidade: r.linhas.length, total: r.total.valor };
  },
  "/financeiro/relatorios/situacao-orcamentos": async (sp, c, agora) => {
    const r = await situacaoOrcamentosDaEmpresa(c.empresaId, quem(c) as never, sp, agora);
    const e = sp.etapa ? r.etapas.find((x) => x.etapa === sp.etapa) : null;
    return sp.etapa ? { quantidade: e?.quantidade ?? 0, total: e?.valor ?? 0 } : { quantidade: r.total.quantidade, total: r.total.valor };
  },
  "/financeiro/notas-fiscais": async (sp, c, agora) => {
    const r = await carregarCentral(c.empresaId, sp, agora, { marcarVistos: false });
    const x = r.resumo[(sp.situacao ?? "total") as keyof typeof r.resumo];
    return { quantidade: x.q, total: x.v };
  },
};
