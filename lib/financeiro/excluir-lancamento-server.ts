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
import { motivoNaoExcluir } from "@/lib/financeiro/conta-receber-gestao";
import { motivosDoVale } from "@/lib/folha/vales-server";
import { excluirContaReceberSemTrava } from "@/lib/financeiro/conta-receber-server";
import { registrarEventoCP } from "@/lib/financeiro/conta-pagar-evento-server";
import { MSG_EXCLUIR_PARCELA_PAGAR } from "@/lib/financeiro/acoes-lote";
import { EVENTO_DESPESA_EXCLUIDA } from "@/lib/financeiro/despesa-excluida";
import { vemDepois } from "@/lib/financeiro/conta-pagar-recorrencia";
import { encerrarNaExclusao, numerosDaRepeticao } from "@/lib/financeiro/conta-pagar-recorrencia-server";
import {
  fraseDaConta, impedeContaPagar, impedeLancamentoReceber, impedeParcelaReceber, MSG_EXCLUIR_SO_CANCELADA, MSG_JA_EXCLUIDA, MSG_NAO_REPETE,
  ocorrenciasDoAlcance, recusaDaExclusao, type AlcanceExcluir, type ParcelaExcluir, type PreviaExcluir, type RepeticaoExcluir,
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

/** A prévia de cada lançamento (nunca a parcela). A conta avulsa segue a regra do Excluir da lista (motivoNaoExcluir) */
async function previasReceber(db: Db, empresaId: string, lancamentos: readonly ReceberLida[]): Promise<PreviaExcluir[]> {
  const ids = lancamentos.map((c) => c.id), ehAvulsa = (c: ReceberLida) => c.status !== "PARCELADO";
  const abertasDe = (c: ReceberLida) => (ehAvulsa(c) ? [c] : c.parcelas).filter((x) => x.status !== "CANCELADO").map((x) => x.id);
  const conciliadas = await contasConciliadas(db, empresaId, "receber", lancamentos.flatMap((c) => (ehAvulsa(c) ? [c.id] : c.parcelas.map((p) => p.id))));
  const fechadas = await mesFechadoDasContas(empresaId, "receber", lancamentos.flatMap(abertasDe), db);
  const renegociacoes = new Set((await db.contaReceber.findMany({ where: { empresaId, renegociadaEmId: { in: ids } }, select: { renegociadaEmId: true }, distinct: ["renegociadaEmId"] })).map((x) => x.renegociadaEmId));
  return lancamentos.map((c): PreviaExcluir => {
    const avulsa = ehAvulsa(c), regra = { ...c, notas: notasDe(c), renegociacao: renegociacoes.has(c.id) };
    return {
      id: c.id, numero: c.numero, descricao: c.descricao, pessoa: nomeDoCliente(c.cliente), valor: Number(c.valor),
      // A competência é a do lançamento: o mês fechado prende todas as parcelas juntas
      impede: (avulsa ? fraseDaConta(conciliadas.has(c.id) ? impedeParcelaReceber({ status: c.status, conciliada: true }) : null) ?? motivoNaoExcluir(regra) : impedeLancamentoReceber(regra))
        ?? doMes(abertasDe(c).map((x) => fechadas.get(x)).find(Boolean)),
      parcelas: c.parcelas.map((p): ParcelaExcluir => ({
        id: p.id, numero: p.numero, rotulo: `${p.parcelaNumero}/${p.parcelaTotal}`, valor: Number(p.valor), status: p.status, vencimento: dia(p.dataVencimento),
        impede: impedeParcelaReceber({ ...p, notas: notasDe(p), conciliada: conciliadas.has(p.id) }),
      })),
    };
  });
}

/** A parcela responde pelo lançamento dela */
async function lerReceber(db: Db, empresaId: string, id: string): Promise<{ c: ReceberLida; previa: PreviaExcluir }> {
  const c = await db.contaReceber.findFirst({ where: { id, empresaId }, include: INCLUDE_RECEBER });
  if (!c) throw new ErroConta(404, NAO_ENCONTRADA);
  if (c.lancamentoId) return lerReceber(db, empresaId, c.lancamentoId);
  return { c, previa: (await previasReceber(db, empresaId, [c]))[0] };
}

export async function previaExcluirReceber(empresaId: string, id: string): Promise<PreviaExcluir> {
  const { c, previa } = await lerReceber(prisma, empresaId, id);
  return { ...previa, repeticao: c.recorrenciaId ? await repeticaoDaConta(prisma, empresaId, "receber", c.id) : null };
}

/** Exclui os lançamentos já conferidos, com as parcelas, e um evento em cada conta */
function gravarExclusaoReceber(tx: Tx, p: Omit<Pedido, "id">, lancamentos: readonly ReceberLida[]) {
  const ids = lancamentos.map((c) => c.id);
  return comMesAberto(tx, p.empresaId, { receber: { OR: [{ id: { in: ids } }, { lancamentoId: { in: ids } }] } }, async () => {
    for (const c of lancamentos) for (const conta of [...c.parcelas, c])
      await excluirContaReceberSemTrava(tx, { empresaId: p.empresaId, conta: { ...conta, motivoCancelamento: conta.motivoCancelamento ?? p.motivo }, justificativa: p.motivo, usuarioId: p.usuarioId });
  });
}

/** Exclui o lançamento e todas as parcelas dele, com um evento em cada. Devolve quantas parcelas saíram */
export function excluirLancamentoReceber(p: Pedido): Promise<{ parcelas: number }> {
  return prisma.$transaction(async (tx) => {
    // O lançamento antes das parcelas (a ordem do parcelamento)
    await tx.$queryRaw`SELECT id FROM contas_receber WHERE id = ${p.id} AND empresa_id = ${p.empresaId} FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM contas_receber WHERE lancamento_id = ${p.id} AND empresa_id = ${p.empresaId} ORDER BY id FOR UPDATE`;
    const { c, previa } = await lerReceber(tx, p.empresaId, p.id);
    const recusa = recusaDaExclusao(previa);
    if (recusa) throw new ErroConta(409, recusa);
    await gravarExclusaoReceber(tx, p, [c]);
    return { parcelas: c.parcelas.length };
  }, PRAZO_TX);
}

/* ───────── Despesa ───────── */

const SELECT_PAGAR = {
  id: true, numero: true, descricao: true, valorTotal: true, valorPago: true, status: true, motivoCancelamento: true, dataVencimento: true,
  recorrenciaId: true, recorrenciaNumero: true, refAno: true, refMes: true,
  lancamentoId: true, parcelaNumero: true, parcelaTotal: true, notaCompraId: true, pedidoCompraId: true, recebimentoCompraId: true, reembolsoTipo: true,
  fornecedorId: true, fornecedor: true, fornecedorCnpj: true, tecnicoId: true, fornecedorCadastro: { select: { id: true, nome: true, documento: true, ativo: true } },
  despesaCampo: { select: { id: true } }, folhaItem: { select: { id: true } }, notasRecebidas: { select: { id: true }, take: 1 },
  pagamentos: { where: { estornadoEm: null }, select: { id: true }, take: 1 },
  eventos: { where: { tipo: { in: [EVENTO_DESPESA_EXCLUIDA, "FOLHA"] } }, select: { tipo: true } },
  _count: { select: { despesasReembolso: true, fechamentoLinhas: true } },
} satisfies Prisma.ContaPagarSelect;
type ContaPagarLida = Prisma.ContaPagarGetPayload<{ select: typeof SELECT_PAGAR }>;

const ehParcela = (c: Pick<ContaPagarLida, "lancamentoId" | "parcelaTotal">) => !!c.lancamentoId && (c.parcelaTotal ?? 0) > 1;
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
  return ehParcela(c) ? MSG_EXCLUIR_PARCELA_PAGAR : fraseDaConta(impedeContaPagar({ status: "PENDENTE", ...origemDaPagar(c) }));
}

/** O que impede excluir cada conta avulsa, em aberto ou cancelada (null = pode). A parcela só sai com o lançamento dela */
async function impedimentosPagar(db: Db, empresaId: string, contas: readonly ContaPagarLida[]): Promise<Map<string, string | null>> {
  const ids = contas.map((c) => c.id);
  const conciliadas = await contasConciliadas(db, empresaId, "pagar", ids), fechadas = await mesFechadoDasContas(empresaId, "pagar", ids, db);
  // O adiantamento já descontado na folha não sai (como no Cancelar)
  const vales = await motivosDoVale(db, empresaId, contas.filter((c) => c.status !== "CANCELADO").map((c) => c.id), { cancelar: true });
  return new Map(contas.map((c) => [c.id, excluida(c) ? MSG_JA_EXCLUIDA
    : (ehParcela(c) ? MSG_EXCLUIR_PARCELA_PAGAR : null) ?? fraseDaConta(impedePagar(c, conciliadas)) ?? vales.get(c.id) ?? doMes(fechadas.get(c.id))]));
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

export async function previaExcluirPagar(empresaId: string, id: string, inteiro: boolean): Promise<PreviaExcluir> {
  const { contas, previa } = await lerPagar(prisma, empresaId, id, inteiro);
  const repete = inteiro && !previa.parcelas.length && !!contas[0]?.recorrenciaId;
  return { ...previa, repeticao: repete ? await repeticaoDaConta(prisma, empresaId, "pagar", previa.id) : null };
}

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
  await gravarExclusaoPagar(tx, p, contas);
  return { contas: contas.length };
}

/** Exclui as contas já conferidas, com um evento em cada */
function gravarExclusaoPagar(tx: Tx, p: Omit<Pedido, "id">, contas: readonly ContaPagarLida[]) {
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
  });
}

/* ───────── O lançamento que se repete ───────── */

type Lado = "receber" | "pagar";
interface Repeticao extends RepeticaoExcluir {
  regraId: string;
  /** A rotina ainda cria ocorrências (regra antiga, por meses): pergunta mesmo com uma só na lista */
  gera: boolean;
  /** Exclui estas ocorrências, já conferidas */
  excluir: (tx: Tx, p: Omit<Pedido, "id">, ids: ReadonlySet<string>) => Promise<void>;
}

/** As ocorrências da regra da conta, com o que impede cada uma (as já excluídas não aparecem). null = a conta não se repete */
async function lerRepeticao(db: Db, empresaId: string, lado: Lado, id: string): Promise<Repeticao | null> {
  if (lado === "receber") {
    const alvo = await db.contaReceber.findFirst({ where: { id, empresaId }, select: { recorrenciaId: true, recorrenciaNumero: true, recorrencia: { select: { ocorrencias: true } } } });
    if (!alvo?.recorrenciaId) return null;
    const contas = await db.contaReceber.findMany({ where: { empresaId, recorrenciaId: alvo.recorrenciaId, excluidaEm: null }, include: INCLUDE_RECEBER, orderBy: { recorrenciaNumero: "asc" } });
    const previas = await previasReceber(db, empresaId, contas);
    return {
      regraId: alvo.recorrenciaId, encerra: false, gera: false,
      ocorrencias: contas.map((c, i) => ({
        id: c.id, numero: c.numero, rotulo: `${c.recorrenciaNumero}/${alvo.recorrencia?.ocorrencias}`, valor: Number(c.valor), status: c.status, vencimento: dia(c.dataVencimento),
        posicao: c.id === id ? "esta" : (c.recorrenciaNumero ?? 0) > (alvo.recorrenciaNumero ?? 0) ? "depois" : "antes", impede: recusaDaExclusao(previas[i]),
      })),
      excluir: (tx, p, ids) => gravarExclusaoReceber(tx, p, contas.filter((c) => ids.has(c.id))),
    };
  }
  const alvo = await db.contaPagar.findFirst({ where: { id, empresaId }, select: { ...SELECT_PAGAR, recorrencia: { select: { situacao: true, frequencia: true } } } });
  if (!alvo?.recorrenciaId) return null;
  const todas = await db.contaPagar.findMany({ where: { empresaId, recorrenciaId: alvo.recorrenciaId }, select: SELECT_PAGAR, orderBy: [{ refAno: "asc" }, { refMes: "asc" }, { recorrenciaNumero: "asc" }] });
  const contas = todas.filter((c) => !excluida(c)), numeros = await numerosDaRepeticao(empresaId, contas, db);
  const impede = await impedimentosPagar(db, empresaId, contas);
  const ordem = (c: ContaPagarLida) => ({ id: c.id, refAno: c.refAno, refMes: c.refMes, recorrenciaNumero: c.recorrenciaNumero, status: c.status });
  return {
    regraId: alvo.recorrenciaId, encerra: alvo.recorrencia?.situacao !== "ENCERRADA", gera: alvo.recorrencia?.situacao !== "ENCERRADA" && !alvo.recorrencia?.frequencia,
    ocorrencias: contas.map((c) => {
      const n = numeros.get(c.id);
      return {
        id: c.id, numero: c.numero, rotulo: n ? (n.total ? `${n.numero}/${n.total}` : `${n.numero}`) : "—", valor: Number(c.valorTotal), status: c.status, vencimento: dia(c.dataVencimento),
        posicao: c.id === id ? "esta" : vemDepois(ordem(c), ordem(alvo)) ? "depois" : "antes", impede: impede.get(c.id) ?? null,
      };
    }),
    excluir: (tx, p, ids) => gravarExclusaoPagar(tx, p, contas.filter((c) => ids.has(c.id))),
  };
}

/**
 * A repetição para a janela, ou null quando não há o que perguntar (a única que sobrou, de regra que não gera mais).
 * `livre`: a escolhida sai (o Desfazer e excluir da conciliação estorna a baixa dela antes).
 */
export async function repeticaoDaConta(db: Db, empresaId: string, lado: Lado, id: string, o: { livre?: boolean } = {}): Promise<RepeticaoExcluir | null> {
  const r = await lerRepeticao(db, empresaId, lado, id);
  if (!r || (r.ocorrencias.length < 2 && !r.gera)) return null;
  return { encerra: r.encerra, ocorrencias: r.ocorrencias.map((x) => (o.livre && x.posicao === "esta" ? { ...x, impede: null } : x)) };
}

export interface PedidoComAlcance extends Pedido { lado: Lado; alcance: Exclude<AlcanceExcluir, "esta"> }
export interface ExclusaoComAlcance { excluidas: number; ficaram: { numero: string; motivo: string }[] }

/** Exclui esta e as próximas, ou todas as ocorrências. A que impede fica, com o motivo; a despesa também encerra a regra */
export const excluirComAlcance = (p: PedidoComAlcance) => prisma.$transaction((tx) => excluirComAlcanceNaTx(tx, p), { timeout: 60_000, maxWait: 10_000 });

export async function excluirComAlcanceNaTx(tx: Tx, p: PedidoComAlcance): Promise<ExclusaoComAlcance> {
  // A regra e depois as ocorrências (e as parcelas delas), sempre nesta ordem: o segundo clique e a baixa esperam
  if (p.lado === "receber") {
    await tx.$queryRaw`SELECT id FROM contas_receber_recorrencias WHERE empresa_id = ${p.empresaId} AND id = (SELECT recorrencia_id FROM contas_receber WHERE id = ${p.id} AND empresa_id = ${p.empresaId}) FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM contas_receber WHERE empresa_id = ${p.empresaId} AND recorrencia_id = (SELECT recorrencia_id FROM contas_receber WHERE id = ${p.id} AND empresa_id = ${p.empresaId}) ORDER BY id FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM contas_receber WHERE empresa_id = ${p.empresaId} AND lancamento_id IN (SELECT id FROM contas_receber WHERE recorrencia_id = (SELECT recorrencia_id FROM contas_receber WHERE id = ${p.id} AND empresa_id = ${p.empresaId})) ORDER BY id FOR UPDATE`;
  } else {
    await tx.$queryRaw`SELECT id FROM contas_pagar_recorrencias WHERE empresa_id = ${p.empresaId} AND id = (SELECT recorrencia_id FROM contas_pagar WHERE id = ${p.id} AND empresa_id = ${p.empresaId}) FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM contas_pagar WHERE empresa_id = ${p.empresaId} AND recorrencia_id = (SELECT recorrencia_id FROM contas_pagar WHERE id = ${p.id} AND empresa_id = ${p.empresaId}) ORDER BY id FOR UPDATE`;
  }
  const r = await lerRepeticao(tx, p.empresaId, p.lado, p.id);
  if (!r) throw new ErroConta(409, MSG_NAO_REPETE);
  const alvo = r.ocorrencias.find((x) => x.posicao === "esta");
  if (!alvo) throw new ErroConta(409, MSG_JA_EXCLUIDA);
  // A escolhida que não pode sair recusa tudo, como no Cancelar: a pessoa parte de uma que pode
  if (alvo.impede) throw new ErroConta(409, alvo.impede);
  const pegas = ocorrenciasDoAlcance(r.ocorrencias, p.alcance), saem = pegas.filter((x) => !x.impede);
  await r.excluir(tx, p, new Set(saem.map((x) => x.id)));
  if (p.lado === "pagar") await encerrarNaExclusao(tx, { empresaId: p.empresaId, id: r.regraId, motivo: p.motivo, usuarioId: p.usuarioId, excluidas: saem.length });
  return { excluidas: saem.length, ficaram: pegas.filter((x) => x.impede).map((x) => ({ numero: x.numero, motivo: x.impede! })) };
}
