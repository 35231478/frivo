/**
 * "Minhas vendas" no Início de quem vende (24/12): quanto a pessoa vendeu no mês e a comissão dessas vendas. Vale o dia em
 * que o cliente aprovou (Brasília); na venda lançada direto, a data da venda. Só o que é dela: nada da empresa, nem custo.
 */
import { valorDaNegociacao } from "@/lib/orcamentos/valor-da-negociacao";
import { prisma } from "@/lib/prisma";
import { inicioMesBR, partesBR } from "@/lib/fuso";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { empresaUsaComissao } from "@/lib/comissoes/servidor";
import { temModulo } from "@/lib/modulos/servidor";
import { pode, type Permissoes } from "@/lib/permissoes";

/** Quem vende: faz orçamento e não tem o financeiro (quem tem vê o mês da empresa no Painel financeiro) */
export const vendeNoInicio = (p: Permissoes | undefined, role?: string) =>
  pode(p, "orcamentos", "criar", role) && !pode(p, "financeiro", "visualizar", role);

export interface MinhasVendas {
  mes: { quantidade: number; valor: number };
  anterior: { quantidade: number; valor: number };
  /** null: a empresa não usa comissão, e a coluna não aparece */
  comissao: number | null;
  vendas: { id: string; codigo: string; nome: string; cliente: string; em: Date; valor: number; comissao: number }[];
}

export const VENDAS_NO_INICIO = 5;

export async function minhasVendas(empresaId: string, usuarioId: string, agora: Date = new Date()): Promise<MinhasVendas> {
  const [antes, inicio, fim] = [inicioMesBR(agora, -1), inicioMesBR(agora), inicioMesBR(agora, 1)];
  // `dataVenda` é dia do calendário, gravado à meia-noite UTC
  const dia = (d: Date) => { const { ano, mes } = partesBR(d); return new Date(Date.UTC(ano, mes, 1)); };
  const [linhas, usa] = await Promise.all([
    prisma.orcamento.findMany({
      where: {
        empresaId, vendedorId: usuarioId, status: { in: ["APROVADO", "CONVERTIDA"] },
        OR: [{ assinadoEm: { gte: antes, lt: fim } }, { assinadoEm: null, dataVenda: { gte: dia(antes), lt: dia(fim) } }],
      },
      select: { id: true, codigo: true, nome: true, tipo: true, totalGeral: true, valorMensal: true, assinadoEm: true, dataVenda: true, cliente: { select: { nome: true, nomeFantasia: true } } },
    }),
    temModulo(empresaId, "desempenho").then((m) => m && empresaUsaComissao(empresaId)),
  ]);
  const vendas = linhas.map((o) => ({ ...o, em: o.assinadoEm ?? o.dataVenda!, valor: valorDaNegociacao(o), doMes: o.assinadoEm ? o.assinadoEm >= inicio : o.dataVenda! >= dia(inicio) }))
    .sort((a, b) => b.em.getTime() - a.em.getTime());
  const doMes = vendas.filter((v) => v.doMes);
  const comissoes = usa && doMes.length ? await prisma.comissao.groupBy({
    by: ["orcamentoId"], where: { empresaId, usuarioId, papel: "VENDEDOR", orcamentoId: { in: doMes.map((v) => v.id) } }, _sum: { valor: true },
  }) : [];
  const de = new Map(comissoes.map((c) => [c.orcamentoId, Number(c._sum.valor ?? 0)]));
  const soma = (l: { valor: number }[]) => ({ quantidade: l.length, valor: Math.round(l.reduce((s, v) => s + v.valor * 100, 0)) / 100 });
  return {
    mes: soma(doMes), anterior: soma(vendas.filter((v) => !v.doMes)),
    comissao: usa ? Math.round([...de.values()].reduce((s, v) => s + v * 100, 0)) / 100 : null,
    vendas: doMes.slice(0, VENDAS_NO_INICIO).map((v) => ({ id: v.id, codigo: v.codigo, nome: v.nome, cliente: nomeExibido(v.cliente), em: v.em, valor: v.valor, comissao: de.get(v.id) ?? 0 })),
  };
}
