/**
 * Lacunas de Compras e Estoque: o RECEBIMENTO SEM NF do pedido de compra e a DEVOLUÇÃO AO FORNECEDOR — lado do banco.
 * A regra é a pura (lib/compras/recebimento). Tudo por empresaId e numa transação só: o recebimento, a entrada no
 * estoque de cada item (lib/estoque/servidor › movimentar, origem Compra, ref = o recebimento) e as contas a pagar. Ou
 * tudo, ou nada.
 *
 *  - Recebe só o pedido em aberto (Solicitado, Em cotação ou Parcial), com fornecedor, item ligado a produto e sem passar
 *    do que falta (pedido − recebido pelas NFs e pelos recebimentos + devolvido).
 *  - Sem o módulo Financeiro, a mercadoria entra e a conta a pagar não nasce (o mesmo da NF); sem o Estoque, o contrário.
 *  - A devolução sai pelo custo da compra (DEVOLUCAO_COMPRA, que desfaz a entrada no custo médio), respeita "Bloquear
 *    saída sem estoque" e abate o valor nas parcelas em aberto do recebimento (da última para a primeira). Devolver
 *    mais do que está em aberto é recusado: o crédito com o fornecedor vai no Financeiro.
 */
import type { Prisma } from "@prisma/client";
import { JANELA_DINHEIRO_MS, msgRepetida } from "@/lib/ao-mesmo-tempo/repetida";
import { prisma } from "@/lib/prisma";
import { movimentar, ErroEstoque } from "@/lib/estoque/servidor";
import { bloqueiaSaidaSemEstoque } from "@/lib/estoque/bloqueio";
import { temModulo } from "@/lib/modulos/servidor";
import { reservarNumeros } from "@/lib/numeracao-server";
import { contaPadraoDaEmpresa } from "@/lib/financeiro/conta-padrao";
import { PEDIDO_ABERTO_PARA_NF, statusPorCobertura, statusSemNota } from "@/lib/compras/conciliacao";
import { abaterParcelas, descontoEmReais, parcelasDoRecebimento, ratearRecebimento, type CorpoDevolucaoFornecedor, type CorpoRecebimento } from "@/lib/compras/recebimento";
import { registrarEventoPedido } from "@/lib/compras/pedido-server";
import { recebidoDoItem } from "@/lib/compras/recebimento-calc";
export { recebidoDoItem };
import { formatarMoeda } from "@/lib/utils";
import { hojeDiaCivil } from "@/lib/fuso";
import { acompanharValorNoRateioPagar } from "@/lib/financeiro/rateio-pagar-server";
import { comMesAberto, exigirMesAberto, recusaComo } from "@/lib/financeiro/mes-fechado-server";

type Tx = Prisma.TransactionClient;
export class ErroRecebimento extends Error { constructor(readonly status: number, msg: string, readonly repetida = false) { super(msg); } }

const quatro = (n: number) => Math.round(n * 10_000) / 10_000;
const qtd = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 4 });


/** Status pelo que já chegou (o mesmo da conciliação com a NF): Concluído, Parcial ou o de antes de chegar nada */
async function recalcularStatus(tx: Tx, pedidoId: string): Promise<string> {
  const p = await tx.pedidoCompraInterno.findUniqueOrThrow({
    where: { id: pedidoId },
    select: {
      status: true, eventos: { select: { tipo: true } },
      itens: { select: { quantidade: true, vinculos: { select: { quantidade: true } }, recebimentos: { select: { quantidade: true, quantidadeDevolvida: true } } } },
    },
  });
  if (p.status === "CANCELADO") return p.status;
  const novo = statusPorCobertura(p.itens.map((i) => ({ quantidade: Number(i.quantidade), recebido: recebidoDoItem(i) })), statusSemNota(p.eventos.map((e) => e.tipo)));
  if (novo !== p.status) await tx.pedidoCompraInterno.update({ where: { id: pedidoId }, data: { status: novo as never, statusEm: new Date() } });
  return novo;
}

export interface ResultadoRecebimento {
  recebimentoId: string; valorTotal: number; status: string;
  entradas: { produtoId: string; quantidade: number; custoUnitario: number; saldo: number }[];
  contas: { numero: string; valor: number; vencimento: string }[];
  avisos: string[];
}

export function receberPedido(p: { empresaId: string; usuarioId: string; pedidoId: string; corpo: CorpoRecebimento; confirmarRepetida?: boolean }): Promise<ResultadoRecebimento> {
  return recusaComo((m) => new ErroRecebimento(409, m), () => receberPedidoSemTrava(p));
}

async function receberPedidoSemTrava(p: { empresaId: string; usuarioId: string; pedidoId: string; corpo: CorpoRecebimento; confirmarRepetida?: boolean }): Promise<ResultadoRecebimento> {
  const { empresaId, usuarioId, pedidoId, corpo } = p;
  const [temFinanceiro, temEstoque] = await Promise.all([temModulo(empresaId, "financeiro"), temModulo(empresaId, "estoque")]);
  return prisma.$transaction(async (tx) => {
    // Trava o pedido (dois recebimentos ao mesmo tempo entram em fila e o segundo vê o que o primeiro recebeu)
    await tx.$executeRaw`SELECT id FROM pedidos_compra_interno WHERE id = ${pedidoId} AND empresa_id = ${empresaId} FOR UPDATE`;
    const pedido = await tx.pedidoCompraInterno.findFirst({
      where: { id: pedidoId, empresaId },
      select: {
        id: true, numero: true, status: true,
        fornecedor: { select: { id: true, nome: true, documento: true, categoriaPadraoId: true, centroCustoPadraoId: true } },
        itens: {
          select: {
            id: true, descricao: true, quantidade: true, unidade: true, produtoId: true, produto: { select: { nome: true, unidade: true } },
            vinculos: { select: { quantidade: true } }, recebimentos: { select: { quantidade: true, quantidadeDevolvida: true } },
          },
        },
      },
    });
    if (!pedido) throw new ErroRecebimento(404, "Pedido não encontrado.");
    if (!(PEDIDO_ABERTO_PARA_NF as readonly string[]).includes(pedido.status)) throw new ErroRecebimento(409, `O pedido ${pedido.numero} não está em aberto: não recebe mais.`);
    if (!pedido.fornecedor) throw new ErroRecebimento(400, "Escolha o fornecedor do pedido (Editar) antes de receber.");
    const doPedido = new Map(pedido.itens.map((i) => [i.id, i]));
    const pedidos = corpo.itens.filter((i) => i.quantidade > 0);
    if (!pedidos.length) throw new ErroRecebimento(400, "Informe a quantidade recebida de ao menos um item.");
    if (new Set(pedidos.map((i) => i.pedidoItemId)).size !== pedidos.length) throw new ErroRecebimento(400, "Item repetido no recebimento.");
    for (const i of pedidos) {
      const it = doPedido.get(i.pedidoItemId);
      if (!it) throw new ErroRecebimento(400, "Item não pertence a este pedido.");
      if (!it.produtoId) throw new ErroRecebimento(400, `${it.descricao}: escolha o produto do item (Editar) para dar entrada no estoque.`);
      const falta = quatro(Number(it.quantidade) - recebidoDoItem(it));
      if (i.quantidade > falta + 1e-6) throw new ErroRecebimento(400, `${it.descricao}: falta receber ${qtd(Math.max(0, falta))} ${it.unidade}; informado ${qtd(i.quantidade)}.`);
    }

    if (!p.confirmarRepetida) {
      const ultimo = await tx.pedidoCompraRecebimento.findFirst({
        where: { empresaId, pedidoId, criadoEm: { gte: new Date(Date.now() - JANELA_DINHEIRO_MS) } }, orderBy: { criadoEm: "desc" },
        select: { criadoEm: true, usuarioId: true, itens: { select: { pedidoItemId: true, quantidade: true, quantidadeDevolvida: true } } },
      });
      const chegou = new Map(ultimo?.itens.filter((i) => !Number(i.quantidadeDevolvida)).map((i) => [i.pedidoItemId, quatro(Number(i.quantidade))]));
      if (ultimo && chegou.size === pedidos.length && pedidos.every((i) => chegou.get(i.pedidoItemId) === quatro(i.quantidade))) {
        const quem = ultimo.usuarioId ? await tx.usuario.findUnique({ where: { id: ultimo.usuarioId }, select: { nome: true } }) : null;
        throw new ErroRecebimento(409, msgRepetida(`Recebimento igual do pedido ${pedido.numero}`, quem?.nome, ultimo.criadoEm), true);
      }
    }

    const valorProdutosBruto = pedidos.reduce((s, i) => s + i.quantidade * i.valorUnitario, 0);
    const desconto = descontoEmReais(valorProdutosBruto, { valor: corpo.desconto, percentual: corpo.descontoPercentual });
    const rateio = ratearRecebimento(pedidos.map((i) => ({ quantidade: i.quantidade, valorUnitario: i.valorUnitario })), {
      frete: corpo.frete ?? 0, seguro: corpo.seguro ?? 0, impostos: corpo.impostos ?? 0, outrasDespesas: corpo.outrasDespesas ?? 0, desconto,
    });
    if (rateio.valorTotal < 0) throw new ErroRecebimento(400, "O desconto passou do valor da compra.");

    const rec = await tx.pedidoCompraRecebimento.create({
      data: {
        empresaId, pedidoId, valorProdutos: rateio.valorProdutos, frete: corpo.frete ?? 0, seguro: corpo.seguro ?? 0, impostos: corpo.impostos ?? 0,
        outrasDespesas: corpo.outrasDespesas ?? 0, desconto, valorTotal: rateio.valorTotal, parcelas: temFinanceiro && rateio.valorTotal > 0 ? corpo.parcelas : 0,
        observacao: corpo.observacao || null, usuarioId,
        itens: {
          create: pedidos.map((i, k) => ({
            pedidoItemId: i.pedidoItemId, produtoId: doPedido.get(i.pedidoItemId)!.produtoId, quantidade: i.quantidade, valorUnitario: i.valorUnitario,
            custoUnitario: rateio.itens[k].custoUnitario,
          })),
        },
      },
      select: { id: true },
    });

    // 1) Entrada no estoque (a unidade do item do pedido é a do produto), pelo custo com o rateio
    const avisos: string[] = [];
    if (!temEstoque) avisos.push("Módulo Estoque desligado: a compra virou conta a pagar, sem entrada no estoque.");
    if (!temFinanceiro) avisos.push("Módulo Financeiro desligado: a mercadoria entrou no estoque, sem conta a pagar.");
    const entradas: ResultadoRecebimento["entradas"] = [];
    for (const [k, i] of pedidos.entries()) {
      const it = doPedido.get(i.pedidoItemId)!;
      const r = rateio.itens[k];
      const mov = await movimentar({
        empresaId, produtoId: it.produtoId!, operacao: "ENTRADA", valor: i.quantidade, usuarioId, custoUnitario: r.custoUnitario,
        origem: "COMPRA", refId: rec.id, observacao: `Compra ${pedido.numero} sem NF · ${pedido.fornecedor.nome}`,
      }, tx);
      entradas.push({ produtoId: it.produtoId!, quantidade: i.quantidade, custoUnitario: r.custoUnitario, saldo: mov.saldo });
    }

    // 2) Contas a pagar: uma por parcela, com a classificação aprendida do fornecedor
    const contas: ResultadoRecebimento["contas"] = [];
    if (temFinanceiro && rateio.valorTotal > 0) {
      const parcelas = parcelasDoRecebimento(rateio.valorTotal, corpo.parcelas, corpo.primeiroVencimento, corpo.intervalo);
      await exigirMesAberto(tx, empresaId, parcelas.map((x) => x.vencimento));
      const numeros = await reservarNumeros(tx, empresaId, "conta_pagar", parcelas.length);
      const contaBancariaId = await contaPadraoDaEmpresa(empresaId, tx);
      for (const [k, pa] of parcelas.entries()) {
        const c = await tx.contaPagar.create({
          data: {
            empresaId, numero: numeros[k], fornecedorId: pedido.fornecedor.id, fornecedor: pedido.fornecedor.nome, fornecedorCnpj: pedido.fornecedor.documento,
            descricao: `Compra ${pedido.numero}`, ...(parcelas.length > 1 && { parcelaNumero: k + 1, parcelaTotal: parcelas.length }),
            valorTotal: pa.valor, valorPago: 0, saldoRestante: pa.valor, status: "PENDENTE", dataVencimento: new Date(`${pa.vencimento}T12:00:00.000Z`),
            // Competência: o dia da compra recebida (como no Conta Azul), não o vencimento de cada parcela
            dataCompetencia: hojeDiaCivil(),
            // Sem pedidoCompraId: a NF do resto do pedido recusa vincular pedido com "conta lançada à mão" (lib/compras/notas).
            // O elo com o pedido é o recebimento (recebimentoCompraId → pedido).
            recebimentoCompraId: rec.id, contaBancariaId,
            categoriaId: pedido.fornecedor.categoriaPadraoId, centroCustoId: pedido.fornecedor.centroCustoPadraoId,
            observacao: `${parcelas.length > 1 ? `Parcela ${k + 1}/${parcelas.length}` : "Parcela única"} da compra ${pedido.numero} (recebida sem NF)`,
          },
          select: { numero: true },
        });
        contas.push({ numero: c.numero, valor: pa.valor, vencimento: pa.vencimento });
      }
    }

    // 3) Situação do pedido e histórico
    const status = await recalcularStatus(tx, pedido.id);
    const itensTexto = pedidos.map((i) => `${doPedido.get(i.pedidoItemId)!.descricao}: ${qtd(i.quantidade)} ${doPedido.get(i.pedidoItemId)!.unidade}`).join("; ");
    await registrarEventoPedido({
      empresaId, pedidoId, tipo: "RECEBIDO_SEM_NF", usuarioId,
      detalhe: `${itensTexto} · total ${formatarMoeda(rateio.valorTotal)}${contas.length ? ` em ${contas.length} ${contas.length === 1 ? "parcela" : "parcelas"}` : ""}`.slice(0, 1000),
    }, tx);
    return { recebimentoId: rec.id, valorTotal: rateio.valorTotal, status, entradas, contas, avisos };
  }, { timeout: 30_000 });
}

export interface ResultadoDevolucao { valorDevolvido: number; status: string; abatimentos: { numero: string; valor: number }[] }

export function devolverAoFornecedor(p: { empresaId: string; usuarioId: string; pedidoId: string; recebimentoId: string; corpo: CorpoDevolucaoFornecedor }): Promise<ResultadoDevolucao> {
  return recusaComo((m) => new ErroRecebimento(409, m), () => devolverAoFornecedorSemTrava(p));
}

async function devolverAoFornecedorSemTrava(p: { empresaId: string; usuarioId: string; pedidoId: string; recebimentoId: string; corpo: CorpoDevolucaoFornecedor }): Promise<ResultadoDevolucao> {
  const { empresaId, usuarioId, pedidoId, recebimentoId, corpo } = p;
  const temFinanceiro = await temModulo(empresaId, "financeiro");
  return prisma.$transaction((tx) => comMesAberto(tx, empresaId, { pagar: { recebimentoCompraId: recebimentoId } }, async () => {
    await tx.$executeRaw`SELECT id FROM pedidos_compra_recebimentos WHERE id = ${recebimentoId} AND empresa_id = ${empresaId} FOR UPDATE`;
    const rec = await tx.pedidoCompraRecebimento.findFirst({
      where: { id: recebimentoId, empresaId, pedidoId },
      select: {
        id: true, pedido: { select: { numero: true, status: true, fornecedor: { select: { nome: true } } } },
        itens: { select: { id: true, produtoId: true, quantidade: true, quantidadeDevolvida: true, custoUnitario: true, pedidoItem: { select: { descricao: true, unidade: true } } } },
      },
    });
    if (!rec) throw new ErroRecebimento(404, "Recebimento não encontrado.");
    if (rec.pedido.status === "CANCELADO") throw new ErroRecebimento(409, "Pedido cancelado: não recebe devolução.");
    const doRec = new Map(rec.itens.map((i) => [i.id, i]));
    const pedidos = corpo.itens.filter((i) => i.quantidade > 0);
    if (!pedidos.length) throw new ErroRecebimento(400, "Informe a quantidade devolvida de ao menos um item.");
    let valorDevolvido = 0;
    const bloquear = await bloqueiaSaidaSemEstoque(empresaId, tx);
    for (const d of pedidos) {
      const it = doRec.get(d.itemId);
      if (!it) throw new ErroRecebimento(400, "Item não pertence a este recebimento.");
      const pode = quatro(Number(it.quantidade) - Number(it.quantidadeDevolvida));
      if (d.quantidade > pode + 1e-6) throw new ErroRecebimento(400, `${it.pedidoItem.descricao}: dá para devolver até ${qtd(pode)} ${it.pedidoItem.unidade}.`);
      const custo = Number(it.custoUnitario), qProduto = quatro(d.quantidade);
      valorDevolvido += qProduto * custo;
      if (it.produtoId) {
        await movimentar({
          empresaId, produtoId: it.produtoId, operacao: "DEVOLUCAO_COMPRA", valor: qProduto, usuarioId, custoUnitario: custo, refId: rec.id, bloquearNegativo: bloquear,
          observacao: `Devolução ao fornecedor — compra ${rec.pedido.numero} · ${rec.pedido.fornecedor?.nome ?? ""} · ${corpo.motivo}`.slice(0, 500),
        }, tx).catch((e) => { throw e instanceof ErroEstoque ? new ErroRecebimento(400, `${it.pedidoItem.descricao}: ${e.message}`) : e; });
      }
      await tx.pedidoCompraRecebimentoItem.update({ where: { id: it.id }, data: { quantidadeDevolvida: { increment: d.quantidade } } });
    }
    valorDevolvido = Math.round(valorDevolvido * 100) / 100;

    // Abate o valor nas parcelas em aberto deste recebimento (da última para a primeira)
    const abatimentos: ResultadoDevolucao["abatimentos"] = [];
    if (temFinanceiro && valorDevolvido > 0) {
      const abertas = await tx.contaPagar.findMany({
        where: { empresaId, recebimentoCompraId: rec.id, status: { in: ["PENDENTE", "VENCIDO", "PAGO_PARCIAL"] } },
        orderBy: [{ dataVencimento: "asc" }, { numero: "asc" }], select: { id: true, numero: true, valorTotal: true, saldoRestante: true, valorPago: true },
      });
      const { abatimentos: plano, falta } = abaterParcelas(abertas.map((c) => ({ id: c.id, saldoRestante: Number(c.saldoRestante) })), valorDevolvido);
      if (falta > 0) throw new ErroRecebimento(409, `As parcelas em aberto desta compra somam menos que o devolvido (${formatarMoeda(valorDevolvido)}). Lance o crédito com o fornecedor no Financeiro.`);
      for (const a of plano) {
        const c = abertas.find((x) => x.id === a.id)!;
        const saldo = Math.round((Number(c.saldoRestante) - a.valor) * 100) / 100;
        const total = Math.round((Number(c.valorTotal) - a.valor) * 100) / 100;
        await tx.contaPagar.update({
          where: { id: c.id },
          // Zerada: a parcela inteira foi devolvida (cancelada, sem pagamento); com pagamento, ela fica paga pelo que sobrou
          data: { valorTotal: total, saldoRestante: saldo, ...(saldo <= 0 && { status: Number(c.valorPago) > 0 ? "PAGO_TOTAL" : "CANCELADO" }) },
        });
        // Rateio (P3): a parcela que alguém rateou acompanha o valor novo, na proporção
        if (total > 0) await acompanharValorNoRateioPagar(tx, { empresaId, contaId: c.id, novoTotal: total });
        await tx.contaPagarEvento.create({
          data: { empresaId, contaPagarId: c.id, tipo: "EDITADA", usuarioId, detalhe: `Devolução ao fornecedor: menos ${formatarMoeda(a.valor)} (${corpo.motivo})`.slice(0, 1000) },
        });
        abatimentos.push({ numero: c.numero, valor: a.valor });
      }
    }
    const status = await recalcularStatus(tx, pedidoId);
    await registrarEventoPedido({
      empresaId, pedidoId, tipo: "DEVOLVIDO_FORNECEDOR", usuarioId,
      detalhe: `${pedidos.map((d) => `${doRec.get(d.itemId)!.pedidoItem.descricao}: ${qtd(d.quantidade)} ${doRec.get(d.itemId)!.pedidoItem.unidade}`).join("; ")} · ${formatarMoeda(valorDevolvido)} · ${corpo.motivo}`.slice(0, 1000),
    }, tx);
    return { valorDevolvido, status, abatimentos };
  }), { timeout: 30_000 });
}
