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
import type { FormaPagamento, Prisma } from "@prisma/client";
import { JANELA_DINHEIRO_MS, msgRepetida } from "@/lib/ao-mesmo-tempo/repetida";
import { prisma } from "@/lib/prisma";
import { movimentar, ErroEstoque } from "@/lib/estoque/servidor";
import { bloqueiaSaidaSemEstoque } from "@/lib/estoque/bloqueio";
import { temModulo } from "@/lib/modulos/servidor";
import { reservarNumeros } from "@/lib/numeracao-server";
import { contaPadraoDaEmpresa } from "@/lib/financeiro/conta-padrao";
import { PEDIDO_ABERTO_PARA_NF, statusPorCobertura, statusSemNota } from "@/lib/compras/conciliacao";
import { abaterParcelas, descontoEmReais, parcelasDoRecebimento, ratearRecebimento, valorDaDevolucao, type CorpoDevolucaoFornecedor, type CorpoRecebimento } from "@/lib/compras/recebimento";
import { registrarEventoPedido } from "@/lib/compras/pedido-server";
import { motivoParcelas } from "@/lib/compras/movimento";
import { RECEBIMENTO_DESFEITO } from "@/lib/compras/pedido";
import { chaveDiaBR, diaCivilDeChave, hojeDiaCivil, instanteBR, meioDiaBR } from "@/lib/fuso";
import { categoriaParaGravar, respostaRefEmpresa, validarRefEmpresa } from "@/lib/ref-empresa";
import { aplicarMedidas, mudarQuantidade, precoExato } from "@/lib/compras/item-medida-server";
import { recebidoDoItem } from "@/lib/compras/recebimento-calc";
import { mesmaUnidade } from "@/lib/compras/unidade-do-item";
export { recebidoDoItem };
import { formatarMoeda } from "@/lib/utils";
import { CANCELAVEL } from "@/lib/cadastros/regras-arquivar";
import { acompanharValorNoRateioPagar } from "@/lib/financeiro/rateio-pagar-server";
import { comMesAberto, exigirMesAberto, recusaComo } from "@/lib/financeiro/mes-fechado-server";
import { totalDaConta } from "@/lib/arredondar";
import { proximoNumeroContaReceber } from "@/lib/financeiro-server";
import { registrarEventoCR } from "@/lib/financeiro/conta-receber-server";

type Tx = Prisma.TransactionClient;
export class ErroRecebimento extends Error { constructor(readonly status: number, msg: string, readonly repetida = false) { super(msg); } }

const quatro = (n: number) => Math.round(n * 10_000) / 10_000;
const qtd = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 4 });


/** Status pelo que já chegou (o mesmo da conciliação com a NF): Concluído, Parcial ou o de antes de chegar nada */
async function recalcularStatus(tx: Tx, pedidoId: string): Promise<string> {
  const p = await tx.pedidoCompraInterno.findUniqueOrThrow({
    where: { id: pedidoId },
    select: {
      status: true, movimento: true, eventos: { select: { tipo: true } },
      itens: { select: { id: true, quantidade: true, vinculos: { select: { quantidade: true } }, recebimentos: { select: { quantidade: true, quantidadeDevolvida: true } } } },
    },
  });
  await aplicarMedidas(tx, p.itens);
  if (p.status === "CANCELADO") return p.status;
  const novo = statusPorCobertura(p.itens.map((i) => ({ quantidade: Number(i.quantidade), recebido: recebidoDoItem(i) })), statusSemNota(p.eventos.map((e) => e.tipo), p.movimento));
  if (novo !== p.status) await tx.pedidoCompraInterno.update({ where: { id: pedidoId }, data: { status: novo as never, statusEm: new Date() } });
  return novo;
}

export interface ResultadoRecebimento {
  recebimentoId: string; valorTotal: number; status: string;
  entradas: { produtoId: string; quantidade: number; custoUnitario: number; saldo: number }[];
  contas: { numero: string; valor: number; vencimento: string }[];
  avisos: string[];
}

/** O instante do recebimento: a data e a hora escolhidas (Brasília), nunca depois de agora. Hoje sem hora = agora */
export function instanteDoRecebimento(data: string | undefined, hora: string | undefined, agora = new Date()): Date {
  if (!data) return agora;
  const hoje = chaveDiaBR(agora);
  if (data > hoje) throw new ErroRecebimento(400, "A data de recebimento não pode ser depois de hoje. Informe hoje ou um dia anterior.");
  if (!hora) return data === hoje ? agora : meioDiaBR(data);
  const [a, m, d] = data.split("-").map(Number), [h, min] = hora.split(":").map(Number);
  const t = instanteBR(a, m - 1, d, h, min);
  return t > agora ? agora : t;
}

/** Os cadastros que a tela mandou são da empresa e estão ativos (o que já estava no pedido pode ficar) */
async function conferirRefs(empresaId: string, pedidoId: string, c: CorpoRecebimento) {
  const atual = await prisma.pedidoCompraInterno.findFirst({ where: { id: pedidoId, empresaId }, select: { categoriaId: true, centroCustoId: true, contaBancariaId: true } });
  try {
    if (c.categoriaId) await categoriaParaGravar(c.categoriaId, empresaId, atual?.categoriaId, "DESPESA");
    await validarRefEmpresa("centroCusto", c.centroCustoId, empresaId, "Centro de custo", { novoAtivo: true, manter: [atual?.centroCustoId] });
    await validarRefEmpresa("contaBancaria", c.contaBancariaId, empresaId, "Conta", { novoAtivo: true, manter: [atual?.contaBancariaId] });
  } catch (e) {
    const r = respostaRefEmpresa(e);
    if (r) throw new ErroRecebimento(400, ((await r.json().catch(() => ({}))) as { erro?: string }).erro ?? "Opção inválida. Escolha outra.");
    throw e;
  }
}

export const modulosDaCompra = async (empresaId: string) => {
  const [financeiro, estoque] = await Promise.all([temModulo(empresaId, "financeiro"), temModulo(empresaId, "estoque")]);
  return { financeiro, estoque };
};
type Modulos = Awaited<ReturnType<typeof modulosDaCompra>>;

export async function receberPedido(p: { empresaId: string; usuarioId: string; pedidoId: string; corpo: CorpoRecebimento; confirmarRepetida?: boolean }): Promise<ResultadoRecebimento> {
  const modulos = await modulosDaCompra(p.empresaId);
  await conferirRefs(p.empresaId, p.pedidoId, p.corpo);
  return recusaComo((m) => new ErroRecebimento(409, m), () => prisma.$transaction((tx) => receberNaTransacao(tx, { ...p, modulos }), { timeout: 30_000 }));
}

/** O recebimento dentro da transação de quem chama (salvar como Compra grava o pedido e recebe de uma vez: ou tudo, ou nada) */
export async function receberNaTransacao(tx: Tx, p: { empresaId: string; usuarioId: string; pedidoId: string; corpo: CorpoRecebimento; modulos: Modulos; confirmarRepetida?: boolean }): Promise<ResultadoRecebimento> {
    const { empresaId, usuarioId, pedidoId, corpo, modulos } = p;
    // Trava o pedido (dois recebimentos ao mesmo tempo entram em fila e o segundo vê o que o primeiro recebeu)
    await tx.$executeRaw`SELECT id FROM pedidos_compra_interno WHERE id = ${pedidoId} AND empresa_id = ${empresaId} FOR UPDATE`;
    const pedido = await tx.pedidoCompraInterno.findFirst({
      where: { id: pedidoId, empresaId },
      select: {
        id: true, numero: true, status: true, tipoCompra: true, dataCompra: true, codigoReferencia: true, categoriaId: true, centroCustoId: true,
        contaBancariaId: true, formaPagamento: true, gerarFinanceiro: true,
        fornecedor: { select: { id: true, nome: true, documento: true, categoriaPadraoId: true, centroCustoPadraoId: true } },
        itens: {
          select: {
            id: true, descricao: true, quantidade: true, unidade: true, produtoId: true, produto: { select: { nome: true, unidade: true } },
            vinculos: { select: { quantidade: true } }, recebimentos: { select: { quantidade: true, quantidadeDevolvida: true } },
          },
        },
      },
    });
    const servico = pedido?.tipoCompra === "SERVICO";
    const temFinanceiro = modulos.financeiro && (corpo.gerarFinanceiro ?? pedido?.gerarFinanceiro ?? true);
    const quando = instanteDoRecebimento(corpo.data, corpo.hora);
    if (!pedido) throw new ErroRecebimento(404, "Pedido não encontrado. Atualize a página.");
    if (!(PEDIDO_ABERTO_PARA_NF as readonly string[]).includes(pedido.status)) throw new ErroRecebimento(409, `O pedido ${pedido.numero} não está em aberto: não recebe mais.`);
    if (!pedido.fornecedor) throw new ErroRecebimento(400, "Escolha o fornecedor do pedido (Editar) antes de receber.");
    await aplicarMedidas(tx, pedido.itens);
    const doPedido = new Map(pedido.itens.map((i) => [i.id, i]));
    const pedidos = corpo.itens.filter((i) => i.quantidade > 0);
    if (!pedidos.length) throw new ErroRecebimento(400, "Informe a quantidade recebida de ao menos um item.");
    if (new Set(pedidos.map((i) => i.pedidoItemId)).size !== pedidos.length) throw new ErroRecebimento(400, "Item repetido no recebimento.");
    const veioAMais = new Map<string, { recebido: number; pedida: number }>();
    for (const i of pedidos) {
      const it = doPedido.get(i.pedidoItemId);
      if (!it) throw new ErroRecebimento(400, "Item não pertence a este pedido.");
      if (!it.produtoId && !servico) throw new ErroRecebimento(400, `${it.descricao}: escolha o produto do item (Editar) para dar entrada no estoque.`);
      // Rolo num produto em metro: sem NF não há fator, e 1 rolo entraria como 1 m. Com parte já recebida a unidade não muda mais: segue
      if (!servico && it.produto && recebidoDoItem(it) <= 0 && !mesmaUnidade(it.unidade, it.produto.unidade))
        throw new ErroRecebimento(400, `${it.descricao}: pedido em ${it.unidade} e estoque em ${it.produto.unidade}. Informe a conversão no item do pedido, ou receba pela NF, que converte a unidade.`);
      const falta = quatro(Number(it.quantidade) - recebidoDoItem(it));
      // Veio a mais: entra o que chegou e o pedido sobe junto, desde que a tela tenha mostrado essa sobra a quem recebeu.
      // Sem isso (outra pessoa recebeu no meio tempo) continua recusado
      if (i.quantidade > falta + 1e-6 && falta > 0 && quatro(i.quantidade - falta) <= (i.aMais ?? 0) + 1e-6) veioAMais.set(it.id, { recebido: quatro(recebidoDoItem(it) + i.quantidade), pedida: Number(it.quantidade) });
      else if (i.quantidade > falta + 1e-6) throw new ErroRecebimento(400, `${it.descricao}: falta receber ${qtd(Math.max(0, falta))} ${it.unidade}; informado ${qtd(i.quantidade)}.`);
    }

    // O mesmo recebimento chegando de novo (clique duplo, duas pessoas): diz quem registrou, e a tela pergunta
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

    const valorProdutosBruto = pedidos.reduce((s, i) => s + totalDaConta(i.quantidade, i.valorUnitario), 0);
    const desconto = descontoEmReais(valorProdutosBruto, { valor: corpo.desconto, percentual: corpo.descontoPercentual });
    const rateio = ratearRecebimento(pedidos.map((i) => ({ quantidade: i.quantidade, valorUnitario: i.valorUnitario })), {
      frete: corpo.frete ?? 0, seguro: corpo.seguro ?? 0, impostos: corpo.impostos ?? 0, outrasDespesas: corpo.outrasDespesas ?? 0, desconto,
    });
    if (rateio.valorTotal < 0) throw new ErroRecebimento(400, "O desconto passou do valor da compra.");
    const geraContas = temFinanceiro && rateio.valorTotal > 0;
    const plano = !geraContas ? [] : corpo.planoParcelas ?? parcelasDoRecebimento(rateio.valorTotal, corpo.parcelas, corpo.primeiroVencimento ?? "", corpo.intervalo);
    const condicao = geraContas ? motivoParcelas(rateio.valorTotal, plano) : null;
    if (condicao) throw new ErroRecebimento(400, condicao);

    // O serviço cuja nota (NFS-e) já gerou a conta: receber com financeiro criaria a segunda. A tela pergunta; sem conta, desmarca o financeiro
    if (servico && geraContas && !p.confirmarRepetida) {
      const { contaDaNotaDoFornecedor } = await import("@/lib/notas-recebidas/lancar-server");
      const nota = await contaDaNotaDoFornecedor(tx, empresaId, pedido.fornecedor.id, quando);
      if (nota?.contaPagar) throw new ErroRecebimento(409, `A NFS-e ${nota.numero} deste fornecedor já gerou a conta ${nota.contaPagar.numero}, de ${formatarMoeda(Number(nota.contaPagar.valorTotal))}. Para não criar outra, desligar Gerar financeiro.`, true);
    }

    const rec = await tx.pedidoCompraRecebimento.create({
      data: {
        empresaId, pedidoId, valorProdutos: rateio.valorProdutos, frete: corpo.frete ?? 0, seguro: corpo.seguro ?? 0, impostos: corpo.impostos ?? 0,
        outrasDespesas: corpo.outrasDespesas ?? 0, desconto, valorTotal: rateio.valorTotal, parcelas: plano.length, data: quando,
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

    for (const [id, q] of veioAMais) await mudarQuantidade(tx, empresaId, id, q.recebido);

    // 1) Entrada no estoque (a unidade do item do pedido é a do produto), pelo custo com o rateio
    const avisos: string[] = [];
    if (!modulos.estoque && !servico) avisos.push("Módulo Estoque desligado: a compra virou conta a pagar, sem entrada no estoque.");
    if (!modulos.financeiro) avisos.push("Módulo Financeiro desligado: a mercadoria entrou no estoque, sem conta a pagar.");
    const entradas: ResultadoRecebimento["entradas"] = [];
    for (const [k, i] of pedidos.entries()) {
      const it = doPedido.get(i.pedidoItemId)!;
      const r = rateio.itens[k];
      if (servico || !it.produtoId) continue; // serviço não entra no estoque
      const mov = await movimentar({
        empresaId, produtoId: it.produtoId, operacao: "ENTRADA", valor: i.quantidade, usuarioId, custoUnitario: r.custoUnitario, data: quando,
        origem: "COMPRA", refId: rec.id, observacao: `Compra ${pedido.numero} sem NF · ${pedido.fornecedor.nome}`,
      }, tx);
      entradas.push({ produtoId: it.produtoId, quantidade: i.quantidade, custoUnitario: r.custoUnitario, saldo: mov.saldo });
    }

    // 2) Contas a pagar: uma por parcela, com a classificação escolhida na compra ou, sem ela, a aprendida do fornecedor
    const contas: ResultadoRecebimento["contas"] = [];
    if (geraContas) {
      const parcelas = plano;
      // A competência é a data da compra; sem ela, o dia em que chegou. É por ela que o mês fechado recusa
      const dataCompetencia = pedido.dataCompra ?? diaCivilDeChave(chaveDiaBR(quando));
      await exigirMesAberto(tx, empresaId, [dataCompetencia]);
      const numeros = await reservarNumeros(tx, empresaId, "conta_pagar", parcelas.length);
      const contaBancariaId = corpo.contaBancariaId ?? pedido.contaBancariaId ?? (await contaPadraoDaEmpresa(empresaId, tx));
      const escolhido = <T,>(mandado: T | null | undefined, doPedido: T | null, padrao: T | null = null) => (mandado === undefined ? doPedido ?? padrao : mandado);
      for (const [k, pa] of parcelas.entries()) {
        const c = await tx.contaPagar.create({
          data: {
            empresaId, numero: numeros[k], fornecedorId: pedido.fornecedor.id, fornecedor: pedido.fornecedor.nome, fornecedorCnpj: pedido.fornecedor.documento,
            descricao: `Compra ${pedido.numero}`, ...(parcelas.length > 1 && { parcelaNumero: k + 1, parcelaTotal: parcelas.length }),
            valorTotal: pa.valor, valorPago: 0, saldoRestante: pa.valor, status: "PENDENTE", dataVencimento: new Date(`${pa.vencimento}T12:00:00.000Z`),
            // Sem pedidoCompraId: a NF do resto do pedido recusa vincular pedido com "conta lançada à mão" (lib/compras/notas).
            // O elo com o pedido é o recebimento (recebimentoCompraId → pedido).
            recebimentoCompraId: rec.id, contaBancariaId,
            categoriaId: escolhido(corpo.categoriaId, pedido.categoriaId, pedido.fornecedor.categoriaPadraoId),
            centroCustoId: escolhido(corpo.centroCustoId, pedido.centroCustoId, pedido.fornecedor.centroCustoPadraoId),
            formaPagamento: escolhido(corpo.formaPagamento as FormaPagamento | null | undefined, pedido.formaPagamento),
            dataCompetencia, codigoReferencia: pedido.codigoReferencia, criadoPorId: usuarioId,
            observacao: `${parcelas.length > 1 ? `Parcela ${k + 1}/${parcelas.length}` : "Parcela única"} da compra ${pedido.numero} (recebida sem NF)`,
          },
          select: { numero: true },
        });
        contas.push({ numero: c.numero, valor: pa.valor, vencimento: pa.vencimento });
      }
    }

    // A classificação escolhida ao receber fica no pedido que não tinha: o resto dele chega já com ela
    const classificacao = {
      ...(!pedido.categoriaId && corpo.categoriaId && { categoriaId: corpo.categoriaId }),
      ...(!pedido.centroCustoId && corpo.centroCustoId && { centroCustoId: corpo.centroCustoId }),
    };
    if (geraContas && Object.keys(classificacao).length) await tx.pedidoCompraInterno.update({ where: { id: pedidoId }, data: classificacao });

    // 3) Situação do pedido e histórico
    const status = await recalcularStatus(tx, pedido.id);
    const itensTexto = pedidos.map((i) => `${doPedido.get(i.pedidoItemId)!.descricao}: ${qtd(i.quantidade)} ${doPedido.get(i.pedidoItemId)!.unidade}`
      + (veioAMais.has(i.pedidoItemId) ? ` (veio a mais: o pedido passou de ${qtd(veioAMais.get(i.pedidoItemId)!.pedida)} para ${qtd(veioAMais.get(i.pedidoItemId)!.recebido)})` : "")).join("; ");
    await registrarEventoPedido({
      empresaId, pedidoId, tipo: "RECEBIDO_SEM_NF", usuarioId,
      detalhe: `${itensTexto} · total ${formatarMoeda(rateio.valorTotal)}${contas.length ? ` em ${contas.length} ${contas.length === 1 ? "parcela" : "parcelas"}` : ""}`.slice(0, 1000),
    }, tx);
    return { recebimentoId: rec.id, valorTotal: rateio.valorTotal, status, entradas, contas, avisos };
}

/** Os recebimentos que ainda valem (com algo não devolvido) */
export const recebimentosValendo = <R extends { itens: { quantidade: unknown; quantidadeDevolvida: unknown }[] }>(rs: readonly R[]) =>
  rs.filter((r) => r.itens.some((i) => Number(i.quantidade) - Number(i.quantidadeDevolvida) > 1e-6));

/**
 * DESFAZ o recebimento sem NF (editar a compra já lançada, ou voltar a Pedido): a mercadoria sai do estoque na mesma data
 * em que entrou e as contas a pagar dele são canceladas. Com alguma parcela paga, ou com parte já devolvida, recusa.
 * `refaz`: a compra entra de novo logo em seguida; o "Bloquear saída sem estoque" não vale para esse vaivém.
 */
export async function desfazerRecebimentos(tx: Tx, p: { empresaId: string; usuarioId: string; pedidoId: string; motivo: string; refaz: boolean }): Promise<void> {
  const { empresaId, usuarioId, pedidoId, motivo, refaz } = p;
  const recs = recebimentosValendo(await tx.pedidoCompraRecebimento.findMany({
    where: { empresaId, pedidoId }, orderBy: { criadoEm: "asc" },
    select: {
      id: true, data: true, pedido: { select: { numero: true, fornecedor: { select: { nome: true } } } },
      itens: { select: { id: true, produtoId: true, quantidade: true, quantidadeDevolvida: true, custoUnitario: true, pedidoItem: { select: { descricao: true } } } },
      contasPagar: { select: { id: true, numero: true, status: true, valorPago: true } },
    },
  }));
  if (!recs.length) return;
  const bloquear = !refaz && (await bloqueiaSaidaSemEstoque(empresaId, tx));
  for (const rec of recs) {
    if (rec.itens.some((i) => Number(i.quantidadeDevolvida) > 0)) throw new ErroRecebimento(409, "Parte desta compra já foi devolvida ao fornecedor: ela não pode mais ser alterada.");
    const paga = rec.contasPagar.find((c) => Number(c.valorPago) > 0);
    if (paga) throw new ErroRecebimento(409, `A conta ${paga.numero} desta compra tem pagamento. Estorne o pagamento antes de alterar a compra.`);
    // Mercadoria que não entrou no razão (módulo Estoque desligado na época, ou serviço) não sai dele
    const entrou = new Map((await tx.movimentacaoEstoque.findMany({ where: { empresaId, origem: "COMPRA", refId: rec.id, quantidade: { gt: 0 } }, orderBy: { data: "asc" }, select: { produtoId: true, data: true } })).map((m) => [m.produtoId, m.data]));
    for (const i of rec.itens) {
      if (i.produtoId && entrou.has(i.produtoId)) {
        await movimentar({
          empresaId, produtoId: i.produtoId, operacao: "DEVOLUCAO_COMPRA", valor: Number(i.quantidade), usuarioId, custoUnitario: Number(i.custoUnitario), refId: rec.id,
          bloquearNegativo: bloquear, data: entrou.get(i.produtoId), observacao: `Compra ${rec.pedido.numero} ${refaz ? "alterada" : "desfeita"} · ${rec.pedido.fornecedor?.nome ?? ""}`.slice(0, 500),
        }, tx).catch((e) => { throw e instanceof ErroEstoque ? new ErroRecebimento(400, `${i.pedidoItem.descricao}: ${e.message}`) : e; });
      }
      await tx.pedidoCompraRecebimentoItem.update({ where: { id: i.id }, data: { quantidadeDevolvida: i.quantidade } });
    }
    await tx.pedidoCompraRecebimento.update({ where: { id: rec.id }, data: { observacao: RECEBIMENTO_DESFEITO } });
    // Conta de mês fechado não sai: a recusa desfaz tudo
    await comMesAberto(tx, empresaId, { pagar: { recebimentoCompraId: rec.id } }, async () => {
      for (const c of rec.contasPagar.filter((x) => x.status !== "CANCELADO")) {
        // Um pagamento entrou no meio: nada muda
        const { count } = await tx.contaPagar.updateMany({ where: { id: c.id, empresaId, ...CANCELAVEL }, data: { status: "CANCELADO", motivoCancelamento: motivo.slice(0, 500) } });
        if (!count) throw new ErroRecebimento(409, `A conta ${c.numero} desta compra tem pagamento. Estorne o pagamento antes de alterar a compra.`);
        await tx.contaPagarEvento.create({ data: { empresaId, contaPagarId: c.id, tipo: "CANCELADA", usuarioId, detalhe: motivo.slice(0, 1000) } });
      }
    });
  }
  await registrarEventoPedido({ empresaId, pedidoId, tipo: "RECEBIMENTO_DESFEITO", usuarioId, detalhe: motivo }, tx);
}

export interface ResultadoDevolucao { valorDevolvido: number; status: string; abatimentos: { numero: string; valor: number }[]; credito: { id: string; numero: string; valor: number } | null }
export type AcertoDaDevolucao = Pick<ResultadoDevolucao, "abatimentos" | "credito">;

/**
 * Abate o valor devolvido nas parcelas em aberto da compra, da última para a primeira. O que passa do aberto já foi pago:
 * vira crédito a receber do fornecedor. A compra lançada sem gerar conta a pagar não tem o que abater, nem a que teve a
 * conta cancelada (28ª volta: a devolução era recusada para sempre).
 */
export async function abaterDevolucaoNasContas(tx: Tx, p: { empresaId: string; usuarioId: string; contas: Prisma.ContaPagarWhereInput; valor: number; motivo: string; compra: string; fornecedor: string | null }): Promise<AcertoDaDevolucao> {
  const { empresaId, usuarioId, valor, motivo } = p;
  if (!(valor > 0)) return { abatimentos: [], credito: null };
  const contas = await tx.contaPagar.findMany({
    where: { AND: [p.contas, { empresaId, status: { not: "CANCELADO" } }] },
    orderBy: [{ dataVencimento: "asc" }, { numero: "asc" }], select: { id: true, numero: true, status: true, valorTotal: true, saldoRestante: true, valorPago: true, centroCustoId: true },
  });
  if (!contas.length) return { abatimentos: [], credito: null };
  const abertas = contas.filter((c) => (["PENDENTE", "VENCIDO", "PAGO_PARCIAL"] as string[]).includes(c.status));
  const { abatimentos: plano, falta } = abaterParcelas(abertas.map((c) => ({ id: c.id, saldoRestante: Number(c.saldoRestante) })), valor);
  const pagas = contas.filter((c) => Number(c.valorPago) > 0);
  const pago = Math.round(pagas.reduce((t, c) => t + Number(c.valorPago), 0) * 100) / 100;
  if (falta > pago) throw new ErroRecebimento(409, `As parcelas desta compra somam menos que o devolvido (${formatarMoeda(valor)}). Confira as contas a pagar.`);
  const abatimentos: ResultadoDevolucao["abatimentos"] = [];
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
      data: { empresaId, contaPagarId: c.id, tipo: "EDITADA", usuarioId, detalhe: `Devolução ao fornecedor: menos ${formatarMoeda(a.valor)} (${motivo})`.slice(0, 1000) },
    });
    abatimentos.push({ numero: c.numero, valor: a.valor });
  }
  if (!(falta > 0)) return { abatimentos, credito: null };

  // O que já foi pago não muda: a receita nasce em aberto hoje, sem cliente, com o fornecedor na descrição
  const hoje = hojeDiaCivil();
  await exigirMesAberto(tx, empresaId, [hoje]);
  const categoria = await tx.categoriaFinanceira.findFirst({
    where: { empresaId, nome: "Devoluções de Valores", tipo: "RECEITA", ativo: true, grupo: false }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }], select: { id: true, nome: true },
  });
  const conta = await tx.contaReceber.create({
    data: {
      empresaId, numero: await proximoNumeroContaReceber(empresaId, tx), valor: falta, status: "A_RECEBER", dataVencimento: hoje, dataCompetencia: hoje,
      descricao: ["Crédito de devolução", p.compra, p.fornecedor].filter(Boolean).join(" · ").slice(0, 300),
      categoriaId: categoria?.id ?? null, categoria: categoria?.nome ?? null, centroCustoId: pagas[0]?.centroCustoId ?? null,
    },
    select: { id: true, numero: true },
  });
  const pagasDoCredito = pagas.map((c) => c.numero).join(", ");
  await registrarEventoCR({ empresaId, contaReceberId: conta.id, tipo: "CRIADA", usuarioId, detalhe: `Devolução ao fornecedor: ${p.compra}, paga em ${pagasDoCredito} (${motivo})`.slice(0, 1000) }, tx);
  for (const c of pagas) {
    await tx.contaPagarEvento.create({
      data: { empresaId, contaPagarId: c.id, tipo: "EDITADA", usuarioId, detalhe: `Devolução ao fornecedor: crédito de ${formatarMoeda(falta)} em ${conta.numero} (${motivo})`.slice(0, 1000) },
    });
  }
  return { abatimentos, credito: { ...conta, valor: falta } };
}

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
        id: true, frete: true, seguro: true, impostos: true, outrasDespesas: true, desconto: true,
        pedido: { select: { numero: true, status: true, fornecedor: { select: { nome: true } } } },
        itens: { select: { id: true, produtoId: true, quantidade: true, quantidadeDevolvida: true, valorUnitario: true, custoUnitario: true, pedidoItem: { select: { id: true, quantidade: true, valorEstimado: true, descricao: true, unidade: true } } } },
      },
    });
    if (!rec) throw new ErroRecebimento(404, "Recebimento não encontrado. Atualize a página.");
    if (rec.pedido.status === "CANCELADO") throw new ErroRecebimento(409, "Pedido cancelado: não recebe devolução.");
    const doRec = new Map(rec.itens.map((i) => [i.id, i]));
    const pedidos = corpo.itens.filter((i) => i.quantidade > 0);
    if (!pedidos.length) throw new ErroRecebimento(400, "Informe a quantidade devolvida de ao menos um item.");
    const voltam = new Map(pedidos.map((d) => [d.itemId, quatro(d.quantidade)]));
    if (voltam.size !== pedidos.length) throw new ErroRecebimento(400, "Item repetido na devolução.");
    await aplicarMedidas(tx, rec.itens.map((i) => i.pedidoItem));
    const valorDevolvido = valorDaDevolucao(rec.itens.map((i) => ({
      id: i.id, quantidade: Number(i.quantidade), valorUnitario: precoExato(i.valorUnitario, i.pedidoItem), devolvido: Number(i.quantidadeDevolvida), devolver: voltam.get(i.id) ?? 0,
    })), { frete: Number(rec.frete), seguro: Number(rec.seguro), impostos: Number(rec.impostos), outrasDespesas: Number(rec.outrasDespesas), desconto: Number(rec.desconto) });
    const bloquear = await bloqueiaSaidaSemEstoque(empresaId, tx);
    // O que não entrou no razão (serviço, ou módulo Estoque desligado na época) não sai dele: a devolução só abate a conta
    const entrou = new Set((await tx.movimentacaoEstoque.findMany({ where: { empresaId, origem: "COMPRA", refId: rec.id, quantidade: { gt: 0 } }, select: { produtoId: true } })).map((m) => m.produtoId));
    for (const d of pedidos) {
      const it = doRec.get(d.itemId);
      if (!it) throw new ErroRecebimento(400, "Item não pertence a este recebimento.");
      const pode = quatro(Number(it.quantidade) - Number(it.quantidadeDevolvida));
      if (d.quantidade > pode + 1e-6) throw new ErroRecebimento(400, `${it.pedidoItem.descricao}: dá para devolver até ${qtd(pode)} ${it.pedidoItem.unidade}.`);
      const custo = Number(it.custoUnitario), qProduto = quatro(d.quantidade);
      if (it.produtoId && entrou.has(it.produtoId)) {
        await movimentar({
          empresaId, produtoId: it.produtoId, operacao: "DEVOLUCAO_COMPRA", valor: qProduto, usuarioId, custoUnitario: custo, refId: rec.id, bloquearNegativo: bloquear,
          observacao: `Devolução ao fornecedor — compra ${rec.pedido.numero} · ${rec.pedido.fornecedor?.nome ?? ""} · ${corpo.motivo}`.slice(0, 500),
        }, tx).catch((e) => { throw e instanceof ErroEstoque ? new ErroRecebimento(400, `${it.pedidoItem.descricao}: ${e.message}`) : e; });
      }
      await tx.pedidoCompraRecebimentoItem.update({ where: { id: it.id }, data: { quantidadeDevolvida: { increment: d.quantidade } } });
    }
    const acerto = temFinanceiro
      ? await abaterDevolucaoNasContas(tx, { empresaId, usuarioId, contas: { recebimentoCompraId: rec.id }, valor: valorDevolvido, motivo: corpo.motivo, compra: `compra ${rec.pedido.numero}`, fornecedor: rec.pedido.fornecedor?.nome ?? null })
      : { abatimentos: [], credito: null };
    const status = await recalcularStatus(tx, pedidoId);
    await registrarEventoPedido({
      empresaId, pedidoId, tipo: "DEVOLVIDO_FORNECEDOR", usuarioId,
      detalhe: `${pedidos.map((d) => `${doRec.get(d.itemId)!.pedidoItem.descricao}: ${qtd(d.quantidade)} ${doRec.get(d.itemId)!.pedidoItem.unidade}`).join("; ")} · ${formatarMoeda(valorDevolvido)} · ${corpo.motivo}`.slice(0, 1000),
    }, tx);
    return { valorDevolvido, status, ...acerto };
  }), { timeout: 30_000 });
}
