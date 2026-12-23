/**
 * O que a venda tem além do valor (Relatórios › Vendas; Conta Azul, linhas 168 a 170): a nota fiscal e a situação dela,
 * a cidade do cliente, o tipo de negociação e o desconto do documento.
 */
import { prisma } from "@/lib/prisma";
import type { Db } from "@/lib/financeiro/movimentos-server";
import type { Venda } from "@/lib/financeiro/vendas-relatorios";
import { LABEL_STATUS_NFE, type StatusNfe } from "@/lib/nfe/nota-nfe";

export interface DetalheVenda { nota: string | null; notaSituacao: string | null; cidade: string | null; negociacao: string; desconto: number }

/** A nota que vale: a emitida; sem ela, a última tentativa. A de teste (homologação) não conta */
function notaDaVenda(servico: { numero: string | null; status: string; ambiente: string; criadoEm: Date }[], produto: { numero: number; status: string; ambiente: string; criadoEm: Date }[], antiga: string | null | undefined) {
  const notas = [...servico, ...produto].filter((n) => n.ambiente === "PRODUCAO")
    .sort((a, b) => Number(b.status === "CONCLUIDO") - Number(a.status === "CONCLUIDO") || b.criadoEm.getTime() - a.criadoEm.getTime());
  const emitidas = notas.filter((n) => n.status === "CONCLUIDO" && n.numero !== null);
  if (emitidas.length) return { nota: emitidas.map((n) => String(n.numero)).join(", "), notaSituacao: LABEL_STATUS_NFE.CONCLUIDO };
  const n = notas[0];
  // A nota emitida fora do Frivo, com o número anotado na fatura
  if (antiga && (!n || n.status !== "CANCELADO")) return { nota: antiga, notaSituacao: "Informada" };
  if (!n) return { nota: null, notaSituacao: null };
  return { nota: n.numero === null ? null : String(n.numero), notaSituacao: LABEL_STATUS_NFE[n.status as StatusNfe] ?? "Falha na emissão" };
}

/** O que a venda tem além do valor: a nota, a cidade do cliente, o tipo de negociação e o desconto */
export async function detalhesDasVendas(empresaId: string, vendas: readonly Venda[], db: Db = prisma): Promise<Map<string, DetalheVenda>> {
  if (!vendas.length) return new Map();
  const NOTA = { select: { numero: true, status: true, ambiente: true, criadoEm: true } } as const;
  const contas = await db.contaReceber.findMany({
    where: { empresaId, id: { in: vendas.map((v) => v.contaId) } },
    select: {
      id: true, projetoId: true, cliente: { select: { cidade: true, estado: true } },
      notasFiscais: NOTA, notasProduto: NOTA,
      medicao: { select: { valorTotal: true, valorLiquido: true, contratoId: true, nfNumero: true, notasFiscais: NOTA, itens: { select: { orcamentoId: true, ordemServicoId: true } } } },
      orcamento: { select: { desconto: true, totalGeral: true, notasProduto: NOTA } },
      contratoId: true,
    },
  });
  const valor = new Map(vendas.map((v) => [v.contaId, v.valor]));
  return new Map(contas.map((c) => {
    const m = c.medicao, o = c.orcamento;
    const semRepetir = <T extends { criadoEm: Date; numero: unknown }>(l: T[]) => [...new Map(l.map((n) => [`${n.numero}|${n.criadoEm.getTime()}`, n])).values()];
    // O desconto do documento, na parte que esta conta cobra dele
    const [total, desconto] = m ? [Number(m.valorLiquido), Number(m.valorTotal) - Number(m.valorLiquido)] : o ? [Number(o.totalGeral), Number(o.desconto)] : [0, 0];
    const parte = total > 0 ? Math.min(1, (valor.get(c.id) ?? 0) / total) : 0;
    const negociacao = m?.contratoId || c.contratoId ? "Contrato"
      : o || m?.itens.some((i) => i.orcamentoId) ? "Orçamento"
        : m?.itens.some((i) => i.ordemServicoId) ? "Ordem de serviço" : c.projetoId ? "Obra" : "Avulsa";
    return [c.id, {
      ...notaDaVenda(semRepetir([...c.notasFiscais, ...(m?.notasFiscais ?? [])]), semRepetir([...c.notasProduto, ...(o?.notasProduto ?? [])]), m?.nfNumero),
      cidade: c.cliente?.cidade ? `${c.cliente.cidade}${c.cliente.estado ? `/${c.cliente.estado}` : ""}` : null,
      negociacao, desconto: desconto > 0 ? Math.round(desconto * (parte >= 0.995 ? 1 : parte) * 100) / 100 : 0,
    }];
  }));
}
