/** O desconto de cada linha das faturas, do banco: só as faturas com desconto são lidas de novo (regra em desconto-itens.ts) */
import type { Prisma, PrismaClient } from "@prisma/client";
import { precosDaFatura, type PrecoDoItem } from "@/lib/financeiro/desconto-itens";
import { emLotesDeIds } from "@/lib/lotes-ids";

type Db = PrismaClient | Prisma.TransactionClient;
const ITEM_ORC = { select: { quantidade: true, valorUnitario: true, valorTotal: true } } as const;

/** Por linha (medicao_itens.id), o desconto e o líquido. A linha de fatura sem desconto não vem: o líquido é o valor dela */
export async function precosDasFaturas(db: Db, empresaId: string, medicaoIds: readonly string[]): Promise<Map<string, PrecoDoItem>> {
  const saida = new Map<string, PrecoDoItem>();
  const medicoes = await emLotesDeIds([...new Set(medicaoIds)], (lote) => db.medicao.findMany({
    where: { empresaId, id: { in: lote }, descontoValor: { gt: 0 } },
    select: {
      id: true, clienteId: true, contratoId: true, ano: true, mes: true, valorTotal: true, valorLiquido: true,
      itens: { orderBy: [{ ordem: "asc" }, { id: "asc" }], select: { id: true, tipo: true, descricao: true, quantidade: true, valorTotal: true, orcamentoId: true, ordemServicoId: true, osItemId: true } },
      contasReceber: { where: { contratoId: { not: null }, excluidaEm: null }, select: { contratoId: true } },
    },
  }));
  if (!medicoes.length) return saida;
  const orcamentoIds = [...new Set(medicoes.flatMap((m) => m.itens.flatMap((i) => (i.orcamentoId ? [i.orcamentoId] : []))))];
  const [contratos, orcamentos] = await Promise.all([
    emLotesDeIds([...new Set(medicoes.map((m) => m.clienteId))], (lote) => db.contrato.findMany({
      where: { empresaId, clienteId: { in: lote } },
      select: {
        id: true, clienteId: true, numero: true, periodicidade: true, intervaloMeses: true, nfseReferencia: true, valorMensal: true, servicoId: true, descontoTipo: true, desconto: true,
        itens: { orderBy: [{ ordem: "asc" }, { criadoEm: "asc" }], select: { servicoId: true, descricao: true, quantidade: true, valorUnitario: true } },
      },
    })),
    emLotesDeIds(orcamentoIds, (lote) => db.orcamento.findMany({
      where: { empresaId, id: { in: lote } },
      select: { id: true, descontoServicos: true, tipoDescontoServicos: true, descontoProdutos: true, tipoDescontoProdutos: true, issAliquota: true, servicos: ITEM_ORC, produtos: ITEM_ORC, despesas: ITEM_ORC },
    })),
  ]);
  const orcamento = new Map(orcamentos.map((o) => [o.id, o]));
  for (const m of medicoes) {
    const precos = precosDaFatura({
      desconto: Number(m.valorTotal) - Number(m.valorLiquido), ano: m.ano, mes: m.mes,
      linhas: m.itens.map((i) => ({ ...i, quantidade: Number(i.quantidade), valorTotal: Number(i.valorTotal) })),
      contratos: contratos.filter((c) => c.clienteId === m.clienteId),
      ligados: [...new Set([...(m.contratoId ? [m.contratoId] : []), ...m.contasReceber.map((c) => c.contratoId!)])],
      orcamentos: new Map(m.itens.flatMap((i) => (i.orcamentoId && orcamento.has(i.orcamentoId) ? [[i.orcamentoId, orcamento.get(i.orcamentoId)!] as const] : []))),
    });
    m.itens.forEach((i, k) => saida.set(i.id, precos[k]));
  }
  return saida;
}
