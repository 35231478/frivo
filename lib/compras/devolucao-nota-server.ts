/**
 * DEVOLVER AO FORNECEDOR uma nota de compra já lançada, toda ou em parte. A mercadoria sai do estoque pelo custo da nota e
 * o valor abate as parcelas em aberto dela, e o que já foi pago vira crédito a receber: o mesmo que a devolução da compra sem NF (lib/compras/recebimento-server).
 *
 *  - Não há tabela de devolução: o que voltou é a saída de Compra que aponta para a nota no razão do estoque.
 *  - Cada produto da nota é uma linha (dois itens do mesmo produto entram somados). Devolver tudo, de uma vez ou aos
 *    poucos, soma o total da nota no centavo.
 *  - O pedido de compra ligado à nota não reabre: a entrega aconteceu. Ele ganha a devolução no histórico.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { round2 as centavos } from "@/lib/arredondar";
import { bloqueiaSaidaSemEstoque } from "@/lib/estoque/bloqueio";
import { ErroEstoque, movimentar } from "@/lib/estoque/servidor";
import { temModulo } from "@/lib/modulos/servidor";
import { comMesAberto, recusaComo } from "@/lib/financeiro/mes-fechado-server";
import { valorDaDevolucao, type Acrescimos, type CorpoDevolucaoFornecedor } from "@/lib/compras/recebimento";
import { abaterDevolucaoNasContas, ErroRecebimento, type ResultadoDevolucao } from "@/lib/compras/recebimento-server";
import { registrarEventoPedido } from "@/lib/compras/pedido-server";
import { formatarMoeda } from "@/lib/utils";

type Db = Prisma.TransactionClient | typeof prisma;
const quatro = (n: number) => Math.round(n * 10_000) / 10_000;
const qtd = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 4 });

/** Um produto da nota: o que entrou, o que já voltou e o custo da nota (`id` = o produto) */
export interface ItemDaNotaADevolver { id: string; descricao: string; unidade: string; quantidade: number; devolvido: number; valorUnitario: number }
export interface DevolucaoDaNota { itens: ItemDaNotaADevolver[]; acrescimos: Acrescimos; devolvido: number }

/** O que cada nota lançada pôs no estoque e o que já voltou ao fornecedor. A nota sem entrada no estoque fica fora do mapa */
export async function devolucoesDasNotas(empresaId: string, notas: readonly { id: string; valorTotal: unknown }[], db: Db = prisma): Promise<Map<string, DevolucaoDaNota>> {
  const saida = new Map<string, DevolucaoDaNota>();
  if (!notas.length) return saida;
  const movs = await db.movimentacaoEstoque.findMany({
    where: { empresaId, origem: "COMPRA", refId: { in: notas.map((n) => n.id) } }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
    select: { refId: true, produtoId: true, quantidade: true, custoUnitario: true, produto: { select: { nome: true, unidade: true } } },
  });
  for (const n of notas) {
    const itens = new Map<string, ItemDaNotaADevolver & { valor: number }>();
    for (const m of movs) {
      if (m.refId !== n.id) continue;
      const i = itens.get(m.produtoId) ?? { id: m.produtoId, descricao: m.produto.nome, unidade: m.produto.unidade, quantidade: 0, devolvido: 0, valorUnitario: 0, valor: 0 };
      const q = Number(m.quantidade);
      if (q > 0) { i.quantidade = quatro(i.quantidade + q); i.valor += q * Number(m.custoUnitario ?? 0); } else i.devolvido = quatro(i.devolvido - q);
      itens.set(m.produtoId, i);
    }
    const linhas = [...itens.values()].filter((i) => i.quantidade > 0).map(({ valor, ...i }) => ({ ...i, valorUnitario: valor / i.quantidade }));
    if (!linhas.length) continue;
    // O custo por unidade tem 4 casas: a diferença para o total da nota vai no rateio, e devolver tudo dá o total exato
    const diferenca = centavos(Number(n.valorTotal) - linhas.reduce((s, i) => s + centavos(i.quantidade * i.valorUnitario), 0));
    const acrescimos = { frete: 0, seguro: 0, impostos: 0, outrasDespesas: Math.max(0, diferenca), desconto: Math.max(0, -diferenca) };
    saida.set(n.id, { itens: linhas, acrescimos, devolvido: valorDaDevolucao(linhas.map((i) => ({ ...i, devolvido: 0, devolver: i.devolvido })), acrescimos) });
  }
  return saida;
}

export function devolverNota(p: { empresaId: string; usuarioId: string; notaId: string; corpo: CorpoDevolucaoFornecedor }): Promise<ResultadoDevolucao> {
  return recusaComo((m) => new ErroRecebimento(409, m), () => devolverNotaSemTrava(p));
}

async function devolverNotaSemTrava({ empresaId, usuarioId, notaId, corpo }: { empresaId: string; usuarioId: string; notaId: string; corpo: CorpoDevolucaoFornecedor }): Promise<ResultadoDevolucao> {
  const temFinanceiro = await temModulo(empresaId, "financeiro");
  return prisma.$transaction((tx) => comMesAberto(tx, empresaId, { pagar: { notaCompraId: notaId } }, async () => {
    // Trava a nota: duas devoluções ao mesmo tempo entram em fila, e a segunda vê o que a primeira tirou
    await tx.$executeRaw`SELECT id FROM notas_compra WHERE id = ${notaId} AND empresa_id = ${empresaId} FOR UPDATE`;
    const nota = await tx.notaCompra.findFirst({
      where: { id: notaId, empresaId },
      select: { id: true, numero: true, serie: true, status: true, lancadaPelaCompra: true, valorTotal: true, fornecedor: { select: { nome: true } }, vinculosPedido: { select: { pedidoId: true }, distinct: ["pedidoId"] } },
    });
    if (!nota) throw new ErroRecebimento(404, "Nota não encontrada. Atualize a página.");
    if (nota.status !== "LANCADA") throw new ErroRecebimento(409, "Nota ainda não lançada: não há o que devolver.");
    if (nota.lancadaPelaCompra) throw new ErroRecebimento(409, "A mercadoria desta nota entrou pela compra. Use Devolver na compra.");
    const dev = (await devolucoesDasNotas(empresaId, [nota], tx)).get(nota.id);
    if (!dev) throw new ErroRecebimento(409, "Esta nota não deu entrada no estoque: não há o que devolver.");
    const pedidos = corpo.itens.filter((i) => i.quantidade > 0);
    if (!pedidos.length) throw new ErroRecebimento(400, "Informe a quantidade devolvida de ao menos um item.");
    const voltam = new Map(pedidos.map((d) => [d.itemId, quatro(d.quantidade)]));
    if (voltam.size !== pedidos.length) throw new ErroRecebimento(400, "Item repetido na devolução.");
    const linhas = pedidos.map((d) => {
      const i = dev.itens.find((x) => x.id === d.itemId);
      if (!i) throw new ErroRecebimento(400, "Item não pertence a esta nota.");
      const pode = quatro(i.quantidade - i.devolvido), q = quatro(d.quantidade);
      if (q > pode + 1e-6) throw new ErroRecebimento(400, `${i.descricao}: dá para devolver até ${qtd(pode)} ${i.unidade}.`);
      return { ...i, q };
    });
    const valorDevolvido = valorDaDevolucao(dev.itens.map((i) => ({ ...i, devolver: voltam.get(i.id) ?? 0 })), dev.acrescimos);
    const bloquear = await bloqueiaSaidaSemEstoque(empresaId, tx);
    for (const i of linhas) {
      await movimentar({
        empresaId, produtoId: i.id, operacao: "DEVOLUCAO_COMPRA", valor: i.q, usuarioId, custoUnitario: quatro(i.valorUnitario), refId: nota.id, bloquearNegativo: bloquear,
        observacao: `Devolução ao fornecedor — NF ${nota.numero}/${nota.serie} · ${nota.fornecedor.nome} · ${corpo.motivo}`.slice(0, 500),
      }, tx).catch((e) => { throw e instanceof ErroEstoque ? new ErroRecebimento(400, `${i.descricao}: ${e.message}`) : e; });
    }
    const acerto = temFinanceiro
      ? await abaterDevolucaoNasContas(tx, { empresaId, usuarioId, contas: { notaCompraId: nota.id }, valor: valorDevolvido, motivo: corpo.motivo, compra: `NF ${nota.numero}/${nota.serie}`, fornecedor: nota.fornecedor.nome })
      : { abatimentos: [], credito: null };
    for (const { pedidoId } of nota.vinculosPedido) {
      await registrarEventoPedido({
        empresaId, pedidoId, tipo: "DEVOLVIDO_FORNECEDOR", usuarioId,
        detalhe: `NF ${nota.numero}/${nota.serie}: ${linhas.map((i) => `${i.descricao}: ${qtd(i.q)} ${i.unidade}`).join("; ")} · ${formatarMoeda(valorDevolvido)} · ${corpo.motivo}`.slice(0, 1000),
      }, tx);
    }
    return { valorDevolvido, status: nota.status, ...acerto };
  }), { timeout: 30_000 });
}
