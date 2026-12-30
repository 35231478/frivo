/**
 * Excluir o lançamento (receita e despesa): o parcelado inteiro, a conta avulsa e a conta a pagar cancelada. A exclusão é
 * lógica: sai das listas, das buscas e dos totais; o registro, o motivo e o histórico ficam. A receita usa
 * `excluidaEm`; a despesa fica cancelada com o evento EXCLUIDA (SEM_DESPESA_EXCLUIDA tira das leituras).
 *
 * A prévia (janela) e a gravação usam a mesma leitura e a mesma regra; na gravação, com o lançamento e as parcelas
 * TRANCADOS: a baixa, o boleto ou o segundo clique que chegar no meio espera, e a exclusão vê o que ele gravou.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaCivil } from "@/lib/fuso";
import { formatarMoeda } from "@/lib/utils";
import { LABELS_STATUS_CONTA_PAGAR } from "@/lib/financeiro-status";
import { ErroConta } from "@/lib/financeiro/erro-conta";
import { nomeDoCliente } from "@/lib/financeiro/sem-cliente";
import { fornecedorDaConta } from "@/lib/financeiro/fornecedor";
import { contasConciliadas, exigirSemConciliacao } from "@/lib/financeiro/conciliacao-guarda";
import { comMesAberto, mesFechadoDasContas } from "@/lib/financeiro/mes-fechado-server";
import { msgMesFechado } from "@/lib/financeiro/mes-fechado";
import { ehRenegociacao } from "@/lib/financeiro/renegociacao-server";
import { motivoNaoExcluir } from "@/lib/financeiro/conta-receber-gestao";
import { motivosDoVale } from "@/lib/folha/vales-server";
import { excluirContaReceberSemTrava } from "@/lib/financeiro/conta-receber-server";
import { registrarEventoCP } from "@/lib/financeiro/conta-pagar-evento-server";
import { MSG_EXCLUIR_PARCELA_PAGAR } from "@/lib/financeiro/acoes-lote";
import { EVENTO_DESPESA_EXCLUIDA } from "@/lib/financeiro/despesa-excluida";
import {
  fraseDaConta, impedeContaPagar, impedeLancamentoReceber, impedeParcelaReceber, MSG_EXCLUIR_SO_CANCELADA, MSG_JA_EXCLUIDA,
  recusaDaExclusao, type ParcelaExcluir, type PreviaExcluir,
} from "@/lib/financeiro/excluir-lancamento";

type Tx = Prisma.TransactionClient;
type Db = Tx | typeof prisma;
const PRAZO_TX = { timeout: 30_000 };
const NAO_ENCONTRADA = "Registro não encontrado. Atualize a página.";
const dia = (d: Date | null) => (d ? chaveDiaCivil(d) : null);
const doMes = (mes: string | undefined) => (mes ? msgMesFechado([mes]) : null);

interface Pedido { empresaId: string; id: string; motivo: string; usuarioId: string | null }

/* ───────── Receita ───────── */

/** NFS-e e NF-e de produto ligadas à conta */
const NOTAS = { notasFiscais: { select: { status: true } }, notasProduto: { select: { status: true } } } as const;
const notasDe = (c: { notasFiscais: { status: string }[]; notasProduto: { status: string }[] }) => [...c.notasFiscais, ...c.notasProduto];

const INCLUDE_RECEBER = {
  ...NOTAS, cliente: { select: { nome: true, nomeFantasia: true } }, parcelas: { where: { excluidaEm: null }, include: NOTAS, orderBy: { parcelaNumero: "asc" } },
} satisfies Prisma.ContaReceberInclude;
type ReceberLida = Prisma.ContaReceberGetPayload<{ include: typeof INCLUDE_RECEBER }>;

/** A parcela responde pelo lançamento dela; a conta avulsa segue a regra do Excluir da lista (motivoNaoExcluir) */
async function lerReceber(db: Db, empresaId: string, id: string): Promise<{ c: ReceberLida; previa: PreviaExcluir }> {
  const c = await db.contaReceber.findFirst({ where: { id, empresaId }, include: INCLUDE_RECEBER });
  if (!c) throw new ErroConta(404, NAO_ENCONTRADA);
  if (c.lancamentoId) return lerReceber(db, empresaId, c.lancamentoId);
  const avulsa = c.status !== "PARCELADO", regra = { ...c, notas: notasDe(c), renegociacao: await ehRenegociacao(db, c) };
  const abertas = avulsa ? [c].filter((x) => x.status !== "CANCELADO") : c.parcelas.filter((p) => p.status !== "CANCELADO");
  const conciliadas = await contasConciliadas(db, empresaId, "receber", c.parcelas.map((p) => p.id));
  const fechadas = await mesFechadoDasContas(empresaId, "receber", abertas.map((p) => p.id), db);
  const previa: PreviaExcluir = {
    id: c.id, numero: c.numero, descricao: c.descricao, pessoa: nomeDoCliente(c.cliente), valor: Number(c.valor),
    // A competência é a do lançamento: o mês fechado prende todas as parcelas juntas
    impede: (avulsa ? motivoNaoExcluir(regra) : impedeLancamentoReceber(regra)) ?? doMes([...fechadas.values()][0]),
    parcelas: c.parcelas.map((p): ParcelaExcluir => ({
      id: p.id, numero: p.numero, rotulo: `${p.parcelaNumero}/${p.parcelaTotal}`, valor: Number(p.valor), status: p.status, vencimento: dia(p.dataVencimento),
      impede: impedeParcelaReceber({ ...p, notas: notasDe(p), conciliada: conciliadas.has(p.id) }),
    })),
  };
  return { c, previa };
}

export const previaExcluirReceber = async (empresaId: string, id: string): Promise<PreviaExcluir> => (await lerReceber(prisma, empresaId, id)).previa;

/** Exclui o lançamento e todas as parcelas dele, com um evento em cada. Devolve quantas parcelas saíram */
export function excluirLancamentoReceber(p: Pedido): Promise<{ parcelas: number }> {
  return prisma.$transaction(async (tx) => {
    // O lançamento antes das parcelas (a ordem do parcelamento)
    await tx.$queryRaw`SELECT id FROM contas_receber WHERE id = ${p.id} AND empresa_id = ${p.empresaId} FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM contas_receber WHERE lancamento_id = ${p.id} AND empresa_id = ${p.empresaId} ORDER BY id FOR UPDATE`;
    const { c, previa } = await lerReceber(tx, p.empresaId, p.id);
    const recusa = recusaDaExclusao(previa);
    if (recusa) throw new ErroConta(409, recusa);
    return comMesAberto(tx, p.empresaId, { receber: { OR: [{ id: c.id }, { lancamentoId: c.id }] } }, async () => {
      for (const conta of [...c.parcelas, c])
        await excluirContaReceberSemTrava(tx, { empresaId: p.empresaId, conta: { ...conta, motivoCancelamento: conta.motivoCancelamento ?? p.motivo }, justificativa: p.motivo, usuarioId: p.usuarioId });
      return { parcelas: c.parcelas.length };
    });
  }, PRAZO_TX);
}

/* ───────── Despesa ───────── */

const SELECT_PAGAR = {
  id: true, numero: true, descricao: true, valorTotal: true, valorPago: true, status: true, motivoCancelamento: true, dataVencimento: true,
  lancamentoId: true, parcelaNumero: true, parcelaTotal: true, notaCompraId: true, pedidoCompraId: true, recebimentoCompraId: true, reembolsoTipo: true,
  fornecedorId: true, fornecedor: true, fornecedorCnpj: true, tecnicoId: true, fornecedorCadastro: { select: { id: true, nome: true, documento: true, ativo: true } },
  despesaCampo: { select: { id: true } }, folhaItem: { select: { id: true } }, notasRecebidas: { select: { id: true }, take: 1 },
  pagamentos: { where: { estornadoEm: null }, select: { id: true }, take: 1 },
  eventos: { where: { tipo: { in: [EVENTO_DESPESA_EXCLUIDA, "FOLHA"] } }, select: { tipo: true } },
  _count: { select: { despesasReembolso: true, fechamentoLinhas: true } },
} satisfies Prisma.ContaPagarSelect;
type ContaPagarLida = Prisma.ContaPagarGetPayload<{ select: typeof SELECT_PAGAR }>;

const excluida = (c: ContaPagarLida) => c.status === "CANCELADO" && c.eventos.some((e) => e.tipo === EVENTO_DESPESA_EXCLUIDA);
/** De onde a conta veio: a compra, a nota recebida, a despesa de campo, a folha e o desempenho se ajustam lá */
const origemDaPagar = (c: ContaPagarLida) => ({
  deCompra: !!(c.notaCompraId || c.pedidoCompraId || c.recebimentoCompraId), deNotaRecebida: c.notasRecebidas.length > 0,
  deDespesaCampo: !!c.reembolsoTipo || !!c.despesaCampo || c._count.despesasReembolso > 0,
  daFolha: !!c.folhaItem || c.eventos.some((e) => e.tipo === "FOLHA"), doDesempenho: c._count.fechamentoLinhas > 0,
});
const impedePagar = (c: ContaPagarLida, conciliadas: ReadonlySet<string>) => impedeContaPagar({
  status: c.status, valorPago: c.pagamentos.length ? Math.max(Number(c.valorPago), 0.01) : c.valorPago, conciliada: conciliadas.has(c.id), ...origemDaPagar(c),
});

/**
 * O que impediria excluir a conta já sem as baixas dela (o Desfazer e excluir da conciliação estorna antes): a parcela, a
 * compra, a nota recebida, a despesa de campo, a folha ou o desempenho. null = nada.
 */
export async function impedeExcluirPagarSemBaixas(db: Db, empresaId: string, id: string): Promise<string | null> {
  const c = await db.contaPagar.findFirst({ where: { id, empresaId }, select: SELECT_PAGAR });
  if (!c) return NAO_ENCONTRADA;
  return c.lancamentoId && (c.parcelaTotal ?? 0) > 1 ? MSG_EXCLUIR_PARCELA_PAGAR : fraseDaConta(impedeContaPagar({ status: "PENDENTE", ...origemDaPagar(c) }));
}

/** `inteiro`: o lançamento da conta (todas as parcelas; a avulsa é ela mesma); senão, só a conta, que precisa estar cancelada */
async function lerPagar(db: Db, empresaId: string, id: string, inteiro: boolean) {
  const c = await db.contaPagar.findFirst({ where: { id, empresaId }, select: SELECT_PAGAR });
  if (!c) throw new ErroConta(404, NAO_ENCONTRADA);
  const base = { numero: c.numero, descricao: c.descricao, pessoa: fornecedorDaConta(c).nome };
  // As parcelas apontam para a 1ª, que é o lançamento (inclusive ela)
  const todas = inteiro && c.lancamentoId ? await db.contaPagar.findMany({ where: { empresaId, lancamentoId: c.lancamentoId }, select: SELECT_PAGAR, orderBy: { parcelaNumero: "asc" } }) : [];
  // O adiantamento já descontado na folha não sai (como no Cancelar)
  const doVale = async (abertas: string[]) => motivosDoVale(db, empresaId, abertas, { cancelar: true });
  if (todas.length < 2) {
    const conciliadas = await contasConciliadas(db, empresaId, "pagar", [c.id]);
    const mes = (await mesFechadoDasContas(empresaId, "pagar", [c.id], db)).get(c.id);
    const impede = excluida(c) ? MSG_JA_EXCLUIDA : fraseDaConta(impedePagar(c, conciliadas)) ?? (c.status === "CANCELADO" ? null : !inteiro ? MSG_EXCLUIR_SO_CANCELADA : (await doVale([c.id])).get(c.id)) ?? doMes(mes);
    return { contas: [c], previa: { ...base, id: c.id, valor: Number(c.valorTotal), parcelas: [], impede } satisfies PreviaExcluir };
  }
  const contas = todas.filter((x) => !excluida(x));
  const abertas = contas.filter((x) => x.status !== "CANCELADO").map((x) => x.id);
  const conciliadas = await contasConciliadas(db, empresaId, "pagar", contas.map((x) => x.id));
  const fechadas = await mesFechadoDasContas(empresaId, "pagar", abertas, db), vales = await doVale(abertas);
  const previa: PreviaExcluir = {
    ...base, id: c.lancamentoId ?? c.id, numero: todas.find((x) => x.id === c.lancamentoId)?.numero ?? c.numero,
    valor: contas.reduce((s, x) => s + Math.round(Number(x.valorTotal) * 100), 0) / 100,
    impede: !contas.length ? MSG_JA_EXCLUIDA : doMes([...fechadas.values()][0]),
    parcelas: contas.map((x): ParcelaExcluir => ({
      id: x.id, numero: x.numero, rotulo: `${x.parcelaNumero}/${x.parcelaTotal}`, valor: Number(x.valorTotal), status: x.status, vencimento: dia(x.dataVencimento), impede: impedePagar(x, conciliadas) ?? vales.get(x.id) ?? null,
    })),
  };
  return { contas, previa };
}

export const previaExcluirPagar = async (empresaId: string, id: string, inteiro: boolean): Promise<PreviaExcluir> => (await lerPagar(prisma, empresaId, id, inteiro)).previa;

/** Exclui a conta a pagar cancelada ou, com `inteiro`, o lançamento dela (em aberto ou cancelado). Devolve quantas contas saíram */
export const excluirContaPagar = (p: Pedido & { inteiro: boolean }) => prisma.$transaction((tx) => excluirContaPagarNaTx(tx, p), PRAZO_TX);

/** A mesma exclusão dentro da transação de quem chama (o lote e o Desfazer e excluir da conciliação) */
export async function excluirContaPagarNaTx(tx: Tx, p: Pedido & { inteiro: boolean }): Promise<{ contas: number }> {
  await tx.$queryRaw`
    SELECT id FROM contas_pagar WHERE empresa_id = ${p.empresaId} AND (id = ${p.id} OR (${p.inteiro}::boolean AND lancamento_id = (SELECT lancamento_id FROM contas_pagar WHERE id = ${p.id} AND empresa_id = ${p.empresaId})))
    ORDER BY id FOR UPDATE`;
  const { contas, previa } = await lerPagar(tx, p.empresaId, p.id, p.inteiro);
  const recusa = recusaDaExclusao(previa);
  if (recusa) throw new ErroConta(409, recusa);
  const ids = contas.map((c) => c.id);
  return comMesAberto(tx, p.empresaId, { pagar: { id: { in: ids } } }, async () => {
    await exigirSemConciliacao(tx, { empresaId: p.empresaId, alvo: { contasPagar: ids }, acao: "excluir" });
    for (const c of contas) {
      if (c.status !== "CANCELADO") await tx.contaPagar.update({ where: { id: c.id }, data: { status: "CANCELADO", motivoCancelamento: p.motivo } });
      await registrarEventoCP({
        empresaId: p.empresaId, contaPagarId: c.id, tipo: EVENTO_DESPESA_EXCLUIDA, usuarioId: p.usuarioId,
        detalhe: `${c.numero} — ${formatarMoeda(Number(c.valorTotal))} (situação anterior: ${LABELS_STATUS_CONTA_PAGAR[c.status] ?? c.status}) · ${p.motivo}`,
      }, tx);
    }
    return { contas: ids.length };
  });
}
