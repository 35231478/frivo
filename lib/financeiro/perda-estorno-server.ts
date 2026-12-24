/**
 * Contas a Receber — marcar como perda, reverter/recuperar e estornar recebimento (servidor). A empresa vem
 * sempre de quem chama (sessão). Cada ação roda numa transação com a conta TRANCADA (dois cliques ao mesmo
 * tempo não marcam/estornam duas vezes) e deixa o rastro na linha do tempo (motivo + autor).
 */
import type { FormaPagamento, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR } from "@/lib/fuso";
import { formatarData, formatarMoeda } from "@/lib/utils";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { ErroConta, registrarRecebimentoSemTrava } from "@/lib/financeiro/parcelas-server";
import { faturaTemBoletoVivo } from "@/lib/financeiro/fatura-boleto-server";
import { exigirSemConciliacao } from "@/lib/financeiro/conciliacao-guarda";
import { saldoDaConta } from "@/lib/financeiro/parcelas";
import {
  RECUPERACAO_POSTERIOR, inicioJanelaPerdas, motivoNaoEstornar, motivoNaoMarcarPerda, motivoNaoReverterPerda, motivoTextoInvalido,
} from "@/lib/financeiro/perda-estorno";
import { nomeDoCliente, SEM_CLIENTE } from "@/lib/financeiro/sem-cliente";
import { comMesAberto, mesesFechados } from "@/lib/financeiro/mes-fechado-server";

type Tx = Prisma.TransactionClient;
type Db = Tx | typeof prisma;
const travarConta = (tx: Tx, id: string) => tx.$queryRaw`SELECT id FROM contas_receber WHERE id = ${id} FOR UPDATE`;
const reais = (v: number) => Math.round(v * 100) / 100;

async function contaDaEmpresa(tx: Tx, empresaId: string, id: string) {
  await travarConta(tx, id);
  const c = await tx.contaReceber.findFirst({ where: { id, empresaId, excluidaEm: null } });
  if (!c) throw new ErroConta(404, "Conta não encontrada. Atualize a página.");
  return c;
}

/**
 * Marca a cobrança como PERDA: o saldo (valor − recebido) sai do a receber e fica registrado como
 * perdido. O que já entrou continua recebido; a nota fiscal e a medição não mudam (a medição não fica paga).
 */
export function marcarPerda(tx: Tx, p: { empresaId: string; contaId: string; motivo?: string | null; usuarioId?: string | null }) {
  return comMesAberto(tx, p.empresaId, { receber: { id: p.contaId } }, () => marcarPerdaSemTrava(tx, p));
}

async function marcarPerdaSemTrava(tx: Tx, p: { empresaId: string; contaId: string; motivo?: string | null; usuarioId?: string | null }) {
  // Motivo é OPCIONAL (fica como rastro na linha do tempo quando informado).
  const c = await contaDaEmpresa(tx, p.empresaId, p.contaId);
  const m = motivoNaoMarcarPerda(c);
  if (m) throw new ErroConta(409, m);
  // Conciliada com o extrato do banco: não vira perda sem desfazer a conciliação (lib/financeiro/conciliacao-guarda)
  await exigirSemConciliacao(tx, { empresaId: p.empresaId, alvo: { contasReceber: [c.id] }, acao: "marcar como perda" });
  const valorPerda = saldoDaConta(c);
  const motivo = (p.motivo ?? "").trim().slice(0, 500);
  // Guardado: só vira perda se ainda está como lemos (sem boleto emitido no meio)
  const r = await tx.contaReceber.updateMany({
    where: { id: c.id, status: c.status, valorRecebido: c.valorRecebido, OR: [{ boletoStatus: null }, { boletoStatus: { not: "EMITIDO" } }] },
    data: { status: "PERDA", perdaEm: new Date(), motivoPerda: motivo, valorPerda, perdaPorId: p.usuarioId ?? null },
  });
  if (r.count !== 1) throw new ErroConta(409, "A conta mudou enquanto a tela estava aberta. Atualize a tela.");
  await tx.contaReceberEvento.create({
    data: {
      empresaId: p.empresaId, contaReceberId: c.id, tipo: "PERDA", usuarioId: p.usuarioId ?? null,
      detalhe: [`Perda de ${formatarMoeda(valorPerda)}`, Number(c.valorRecebido) > 0 ? `já recebido ${formatarMoeda(Number(c.valorRecebido))} continua recebido` : null, motivo].filter(Boolean).join(" · "),
    },
  });
  return { valorPerda };
}

export interface ReversaoPerda {
  empresaId: string; contaId: string; usuarioId?: string | null;
  /** REABRIR: volta a receber. RECUPERAR: o cliente pagou — volta e registra o recebimento */
  modo: "REABRIR" | "RECUPERAR";
  motivo?: string | null;
  recebimento?: { valor?: number; data: Date; formaPagamento?: FormaPagamento | null; contaBancariaId?: string | null } | null;
}

/**
 * Reverter perda: a cobrança volta a receber (o vencido volta a ser vencido); recuperar = + recebimento.
 * D-13 (aprovada pelo Edione): recuperar MENOS que o perdido registra o recebimento e o resto continua como perda (a
 * conta não volta a "em aberto"); a DRE passa a mostrar só o resto na linha de perdas.
 * Perda de um mês fechado: o cliente pagou depois do fechamento. A perda continua no mês dela (perdaEm fica) e a
 * recuperação entra no mês do recebimento (origem RECUPERACAO_POSTERIOR). Voltar a cobrar segue pedindo o mês aberto.
 */
export function reverterPerda(tx: Tx, p: ReversaoPerda) {
  return comMesAberto(tx, p.empresaId, { receber: { id: p.contaId } }, () => reverterPerdaSemTrava(tx, p));
}

async function reverterPerdaSemTrava(tx: Tx, p: ReversaoPerda) {
  const c = await contaDaEmpresa(tx, p.empresaId, p.contaId);
  const m = motivoNaoReverterPerda(c);
  if (m) throw new ErroConta(409, m);
  if (p.modo === "RECUPERAR" && !p.recebimento?.data) throw new ErroConta(400, "Informe a data do recebimento.");
  const valorPerda = Number(c.valorPerda ?? 0);
  const pago = p.modo === "RECUPERAR" && p.recebimento?.valor != null ? reais(p.recebimento.valor) : null;
  if (pago != null && !(pago > 0)) throw new ErroConta(400, "Informe o valor recebido.");
  const posterior = p.modo === "RECUPERAR" && !!c.perdaEm && (await mesesFechados(p.empresaId, tx)).has(chaveDiaBR(c.perdaEm).slice(0, 7));
  if (posterior && p.recebimento!.data.toISOString().slice(0, 10) < chaveDiaBR(c.perdaEm!)) {
    throw new ErroConta(400, `A perda foi marcada em ${formatarData(chaveDiaBR(c.perdaEm!))}: a data do recebimento não pode ser anterior.`);
  }
  if (pago != null && pago < reais(valorPerda)) return recuperarParte(tx, c, p, valorPerda, pago, posterior);
  const r = await tx.contaReceber.updateMany({
    where: { id: c.id, status: "PERDA" },
    // A_RECEBER: a regra única de vencidos (marcarContasReceberVencidas) faz voltar a ATRASADO se já venceu
    // Recuperada depois do fechamento: a perda aconteceu, e a data e o motivo dela ficam
    data: posterior ? { status: "A_RECEBER", valorPerda: 0 } : { status: "A_RECEBER", perdaEm: null, motivoPerda: null, valorPerda: null, perdaPorId: null },
  });
  if (r.count !== 1) throw new ErroConta(409, "A conta mudou enquanto a tela estava aberta. Atualize a tela.");
  // A perda deixou de existir: a parte recuperada antes, em outro mês, vira recebimento comum da conta
  if (!posterior) await tx.contaReceberRecebimento.updateMany({ where: { contaReceberId: c.id, origem: RECUPERACAO_POSTERIOR }, data: { origem: "RECUPERACAO" } });
  await tx.contaReceberEvento.create({
    data: {
      empresaId: p.empresaId, contaReceberId: c.id, tipo: "PERDA_REVERTIDA", usuarioId: p.usuarioId ?? null,
      detalhe: [
        posterior ? `Perda de ${formatarMoeda(valorPerda)} recuperada` : `Volta a receber ${formatarMoeda(valorPerda)}`,
        posterior ? textoPosterior(c.perdaEm!) : p.modo === "RECUPERAR" ? "cliente pagou (recuperação)" : null,
        (p.motivo ?? "").trim() || null,
      ].filter(Boolean).join(" · "),
    },
  });
  if (p.modo === "RECUPERAR") {
    const rec = await registrarRecebimentoSemTrava(tx, {
      empresaId: p.empresaId, contaId: c.id, valor: p.recebimento!.valor, data: p.recebimento!.data,
      formaPagamento: p.recebimento!.formaPagamento ?? null, contaBancariaId: p.recebimento!.contaBancariaId ?? null,
      origem: posterior ? RECUPERACAO_POSTERIOR : "RECUPERACAO", observacao: (p.motivo ?? "").trim() || null, usuarioId: p.usuarioId ?? null,
    });
    return { valorPerda, recebimento: rec };
  }
  return { valorPerda, recebimento: null };
}

const textoPosterior = (perdaEm: Date) => `a perda continua em ${chaveDiaBR(perdaEm).slice(0, 7).split("-").reverse().join("/")} (mês fechado) e a recuperação entra no mês do recebimento`;

/** D-13: o cliente pagou parte da perda. Registra o recebimento (origem RECUPERACAO) e a conta fica em perda pelo resto. */
async function recuperarParte(tx: Tx, c: Awaited<ReturnType<typeof contaDaEmpresa>>, p: ReversaoPerda, valorPerda: number, pago: number, posterior: boolean) {
  const resto = reais(valorPerda - pago);
  const r = await tx.contaReceber.updateMany({
    where: { id: c.id, status: "PERDA", valorPerda: c.valorPerda },
    data: { valorPerda: resto, valorRecebido: reais(Number(c.valorRecebido) + pago) },
  });
  if (r.count !== 1) throw new ErroConta(409, "A conta mudou enquanto a tela estava aberta. Atualize a tela.");
  const rec = p.recebimento!;
  const recebimento = await tx.contaReceberRecebimento.create({
    data: {
      empresaId: p.empresaId, contaReceberId: c.id, valor: pago, data: rec.data, formaPagamento: rec.formaPagamento ?? null,
      contaBancariaId: rec.contaBancariaId ?? c.contaBancariaId ?? null, origem: posterior ? RECUPERACAO_POSTERIOR : "RECUPERACAO",
      observacao: (p.motivo ?? "").trim() || null, usuarioId: p.usuarioId ?? null,
    },
    include: { contaBancaria: { select: { nome: true } } },
  });
  await tx.contaReceberEvento.create({
    data: {
      empresaId: p.empresaId, contaReceberId: c.id, tipo: "RECEBIMENTO_PARCIAL", usuarioId: p.usuarioId ?? null,
      detalhe: [
        `Recuperação de perda: recebidos ${formatarMoeda(pago)} em ${formatarData(rec.data)}`,
        `${formatarMoeda(resto)} continuam como perda`,
        posterior ? textoPosterior(c.perdaEm!) : null,
        (p.motivo ?? "").trim() || null,
      ].filter(Boolean).join(" · "),
    },
  });
  return { valorPerda, recebimento, continuaPerda: resto };
}

/** A medição de onde a cobrança veio (direto ou pelo lançamento da parcela) */
async function medicaoDaCobranca(tx: Tx, c: { medicaoId: string | null; lancamentoId: string | null }) {
  if (c.medicaoId) return c.medicaoId;
  if (!c.lancamentoId) return null;
  const l = await tx.contaReceber.findUnique({ where: { id: c.lancamentoId }, select: { medicaoId: true } });
  return l?.medicaoId ?? null;
}

/**
 * Estorna um recebimento (baixa errada): ele fica no histórico, riscado, com motivo e autor, e sai de todas
 * as somas; o saldo volta a ficar em aberto (a conta recebida volta a "a receber"/"vencida"). Sem
 * `recebimentoId`, estorna a BAIXA ANTIGA (de antes do histórico de recebimentos), gravando-a já estornada.
 * A medição de origem que estava PAGA volta ao passo anterior (NF emitida / boleto gerado / liberada).
 * `lote`: o "Definir como em aberto" das ações em lote (PR 7) passa por aqui, conta a conta; a linha do tempo diz que
 * veio do lote.
 * Recebimento conciliado com o extrato do banco: recusa (409, `codigo: "CONCILIADO"`); com `desfazerConciliacao`, desfaz
 * a conciliação da linha do banco na mesma transação (ela volta para as pendentes) e estorna.
 */
export function estornarRecebimento(tx: Tx, p: { empresaId: string; contaId: string; recebimentoId?: string | null; motivo: string; usuarioId?: string | null; lote?: boolean; desfazerConciliacao?: boolean; ofereceDesfazer?: boolean }) {
  return comMesAberto(tx, p.empresaId, { receber: { id: p.contaId } }, () => estornarRecebimentoSemTrava(tx, p));
}

async function estornarRecebimentoSemTrava(tx: Tx, p: { empresaId: string; contaId: string; recebimentoId?: string | null; motivo: string; usuarioId?: string | null; lote?: boolean; desfazerConciliacao?: boolean; ofereceDesfazer?: boolean }) {
  const invalido = motivoTextoInvalido(p.motivo, "o motivo do estorno");
  if (invalido) throw new ErroConta(400, invalido);
  const motivo = p.motivo.trim().slice(0, 500);
  const c = await contaDaEmpresa(tx, p.empresaId, p.contaId);
  const agora = new Date();
  let valor: number;
  let dataRecebida: Date;
  // A recuperação de uma perda de mês fechado: estornada, o valor volta a constar como perda, e não a receber
  let voltaPerda = false;

  if (p.recebimentoId) {
    const r = await tx.contaReceberRecebimento.findFirst({ where: { id: p.recebimentoId, contaReceberId: c.id, empresaId: p.empresaId } });
    if (!r) throw new ErroConta(404, "Recebimento não encontrado. Atualize a página.");
    const m = motivoNaoEstornar(c, r);
    if (m) throw new ErroConta(409, m);
    voltaPerda = r.origem === RECUPERACAO_POSTERIOR;
    if (!voltaPerda && c.status === "RECEBIDO" && c.perdaEm) throw new ErroConta(409, "Perda recuperada: estorne antes o recebimento da recuperação.");
    await exigirSemConciliacao(tx, {
      empresaId: p.empresaId, usuarioId: p.usuarioId, alvo: { recebimentos: [r.id] }, acao: "estornar",
      desfazer: p.desfazerConciliacao, oferecerDesfazer: p.ofereceDesfazer,
    }, agora);
    // Trava contra estorno duplo (dois cliques, duas abas): só um pedido marca
    const ok = await tx.contaReceberRecebimento.updateMany({
      where: { id: r.id, estornadoEm: null },
      data: { estornadoEm: agora, motivoEstorno: motivo, estornadoPorId: p.usuarioId ?? null },
    });
    if (ok.count !== 1) throw new ErroConta(409, "Este recebimento já foi estornado. Atualize a página.");
    valor = Number(r.valor);
    dataRecebida = r.data;
  } else {
    const m = motivoNaoEstornar(c, null);
    if (m) throw new ErroConta(409, m);
    valor = Number(c.valor);
    dataRecebida = c.dataRecebimento ?? c.atualizadoEm;
    // A baixa antiga passa a existir no histórico — já estornada (não entra em soma nenhuma)
    await tx.contaReceberRecebimento.create({
      data: {
        empresaId: p.empresaId, contaReceberId: c.id, valor, data: dataRecebida, formaPagamento: c.formaPagamento,
        contaBancariaId: c.contaBancariaId, origem: "LEGADO", observacao: "Baixa antiga (antes do histórico de recebimentos)",
        estornadoEm: agora, motivoEstorno: motivo, estornadoPorId: p.usuarioId ?? null,
      },
    });
  }

  const recebidoDepois = p.recebimentoId ? reais(Math.max(0, Number(c.valorRecebido) - valor)) : 0;
  const reabre = c.status === "RECEBIDO";
  const status = voltaPerda ? "PERDA" as const : reabre ? "A_RECEBER" as const : c.status;
  await tx.contaReceber.update({
    where: { id: c.id },
    data: { valorRecebido: recebidoDepois, status, ...(reabre && { dataRecebimento: null }), ...(voltaPerda && { valorPerda: reais(Number(c.valorPerda ?? 0) + valor) }) },
  });
  const saldo = saldoDaConta({ valor: c.valor, valorRecebido: recebidoDepois, status });

  // Medição paga por esta cobrança: volta ao passo anterior (a cobrança tem saldo de novo)
  let medicaoReaberta = false;
  const medicaoId = await medicaoDaCobranca(tx, c);
  if (medicaoId) {
    const med = await tx.medicao.findUnique({ where: { id: medicaoId }, select: { status: true, nfNumero: true, boletoUrl: true, avulsa: true } });
    if (med?.status === "PAGO") {
      const anterior = (await faturaTemBoletoVivo(tx, { id: medicaoId, boletoUrl: med.boletoUrl })) ? "BOLETO_GERADO" : med.nfNumero ? "NF_EMITIDA" : med.avulsa ? "PC_RECEBIDO" : "APROVADA";
      await tx.medicao.update({ where: { id: medicaoId }, data: { status: anterior, dataPagamento: null } });
      medicaoReaberta = true;
    }
  }

  // O-4 (PR C): a medição da obra recebida por esta cobrança volta a FATURADA
  const projetoMedicaoId = c.projetoMedicaoId ?? (c.lancamentoId ? (await tx.contaReceber.findUnique({ where: { id: c.lancamentoId }, select: { projetoMedicaoId: true } }))?.projetoMedicaoId ?? null : null);
  if (projetoMedicaoId) {
    const n = await tx.projetoMedicao.updateMany({ where: { id: projetoMedicaoId, situacao: "RECEBIDA" }, data: { situacao: "FATURADA" } });
    if (n.count) {
      const m = await tx.projetoMedicao.findUnique({ where: { id: projetoMedicaoId }, select: { empresaId: true, projetoId: true, numero: true } });
      const quem = p.usuarioId ? (await tx.usuario.findUnique({ where: { id: p.usuarioId }, select: { nome: true } }))?.nome ?? "Financeiro" : "Financeiro";
      const detalhes = `Estorno de ${formatarMoeda(valor)} na conta ${c.numero}: volta a faturada. Motivo: ${motivo}`;
      await tx.projetoMedicaoEvento.create({ data: { empresaId: m!.empresaId, medicaoId: projetoMedicaoId, usuarioId: p.usuarioId ?? null, usuarioNome: quem, acao: "Estorno", detalhes } });
      await tx.projetoHistorico.create({ data: { empresaId: m!.empresaId, projetoId: m!.projetoId, usuarioId: p.usuarioId ?? null, usuarioNome: quem, acao: "MEDICAO", detalhes: `Medição ${m!.numero}: ${detalhes}` } });
      medicaoReaberta = true;
    }
  }

  await tx.contaReceberEvento.create({
    data: {
      empresaId: p.empresaId, contaReceberId: c.id, tipo: "ESTORNADA", usuarioId: p.usuarioId ?? null,
      detalhe: [
        `Estorno de ${formatarMoeda(valor)} (recebido em ${formatarData(dataRecebida)})`,
        voltaPerda ? `${formatarMoeda(valor)} voltam a constar como perda` : `volta a faltar ${formatarMoeda(saldo)}`,
        medicaoReaberta ? "a fatura/medição deixou de estar paga" : null,
        motivo,
      ].filter(Boolean).join(" · ") + (p.lote ? " (ação em lote)" : ""),
    },
  });
  return { valor, saldo, medicaoReaberta };
}

/** Perdas do cliente nos últimos 12 meses (alerta informativo no cadastro e antes de atender) */
export async function perdasRecentesDoCliente(clienteId: string, empresaId: string, agora = new Date(), db: Db = prisma) {
  const agg = await db.contaReceber.aggregate({
    where: { empresaId, clienteId, status: "PERDA", excluidaEm: null, perdaEm: { gte: inicioJanelaPerdas(agora) } },
    _sum: { valorPerda: true }, _count: true, _max: { perdaEm: true },
  });
  return { qtd: agg._count, valor: reais(Number(agg._sum.valorPerda ?? 0)), ultimaEm: agg._max.perdaEm };
}

/** Perdas marcadas no período (fluxo de caixa "Perdas do mês" e relatório), pela data da marcação */
export async function perdasNoPeriodo(empresaId: string, faixa: { gte: Date; lt?: Date; lte?: Date }, db: Db = prisma) {
  const agg = await db.contaReceber.aggregate({
    where: { empresaId, status: "PERDA", excluidaEm: null, perdaEm: faixa },
    _sum: { valorPerda: true }, _count: true,
  });
  return { valor: reais(Number(agg._sum.valorPerda ?? 0)), qtd: agg._count };
}

/**
 * Relatório "Perdas por período e cliente": as cobranças em perda marcadas no período (pela data da
 * marcação), agrupadas por cliente, e a lista (mais recentes primeiro, até 500).
 */
export async function relatorioPerdas(empresaId: string, faixa: { gte?: Date | null; lt?: Date | null }, db: Db = prisma) {
  const perdaEm = { ...(faixa.gte && { gte: faixa.gte }), ...(faixa.lt && { lt: faixa.lt }) };
  const where: Prisma.ContaReceberWhereInput = { empresaId, status: "PERDA", excluidaEm: null, ...(faixa.gte || faixa.lt ? { perdaEm } : {}) };
  const [linhas, porCliente, total] = await Promise.all([
    db.contaReceber.findMany({
      where, orderBy: [{ perdaEm: "desc" }, { numero: "asc" }], take: 500,
      select: {
        id: true, numero: true, descricao: true, valor: true, valorRecebido: true, valorPerda: true, perdaEm: true, motivoPerda: true, dataVencimento: true,
        clienteId: true, cliente: { select: { nome: true, nomeFantasia: true } }, perdaPor: { select: { nome: true } },
      },
    }),
    db.contaReceber.groupBy({ by: ["clienteId"], where, _sum: { valorPerda: true }, _count: { _all: true }, orderBy: { _sum: { valorPerda: "desc" } } }),
    db.contaReceber.aggregate({ where, _sum: { valorPerda: true }, _count: true }),
  ]);
  const nomes = new Map((await db.cliente.findMany({ where: { id: { in: porCliente.flatMap((g) => (g.clienteId ? [g.clienteId] : [])) }, empresaId }, select: { id: true, nome: true, nomeFantasia: true } }))
    .map((c) => [c.id, nomeExibido(c)]));
  return {
    total: { valor: reais(Number(total._sum.valorPerda ?? 0)), qtd: total._count, clientes: porCliente.length },
    clientes: porCliente.map((g) => ({ clienteId: g.clienteId ?? "", nome: nomes.get(g.clienteId ?? "") ?? SEM_CLIENTE, qtd: g._count._all, valor: reais(Number(g._sum.valorPerda ?? 0)) })),
    linhas: linhas.map((l) => ({
      id: l.id, numero: l.numero, descricao: l.descricao, cliente: nomeDoCliente(l.cliente), clienteId: l.clienteId ?? "",
      valor: Number(l.valor), recebido: Number(l.valorRecebido), valorPerda: Number(l.valorPerda ?? 0),
      perdaEm: l.perdaEm, motivo: l.motivoPerda, vencimento: l.dataVencimento, por: l.perdaPor?.nome ?? null,
    })),
  };
}
