/**
 * Contas a Receber — renegociar e desfazer (servidor). A empresa vem sempre de quem chama (sessão). Tudo
 * numa transação com as contas TRANCADAS (em ordem fixa: duas renegociações ao mesmo tempo não se
 * travam nem renegociam a mesma cobrança duas vezes). O rastro fica nos dois sentidos: a original aponta
 * para a renegociação (renegociada_em_id) e as duas linhas do tempo contam o que aconteceu.
 */
import type { FormaPagamento, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaCivil, chaveHojeBR, diaCivilDeChave, hojeDiaCivil } from "@/lib/fuso";
import { formatarData, formatarMoeda } from "@/lib/utils";
import { proximoNumeroContaReceber } from "@/lib/financeiro-server";
import { ErroConta, parcelarConta, travarConta } from "@/lib/financeiro/parcelas-server";
import { exigirSemConciliacao } from "@/lib/financeiro/conciliacao-guarda";
import { saldoDaConta } from "@/lib/financeiro/parcelas";
import {
  composicaoDoRecebido, descontoDaConta, descricaoRenegociacao, MAX_PARCELAS_RENEGOCIACAO, motivoDescontoInvalido, motivoEncargosInvalidos,
  motivoNaoDesfazer, motivoNaoRenegociar, motivoParcelasInvalidas, motivoPlanoRenegociacao, motivoSelecaoInvalida, motivoTextoDesfazer,
  rateioDaRenegociacao, rotuloLembrete, somarEncargos, totalRenegociacao, valorDaParcela, venceDepoisDeHoje, type DescontoAntecipado, type ParcelaRenegociada,
} from "@/lib/financeiro/renegociacao";
import { camposDoPrincipal, gravarRateio, lerRateio } from "@/lib/financeiro/rateio-receber-server";
import { avisoCompetenciaMantida, mesPorExtenso, type CompetenciaDaRenegociacao } from "@/lib/financeiro/renegociacao-competencia";
import { diasDaCompetencia } from "@/lib/financeiro/renegociacao-competencia-server";
import { comMesAberto, mesesFechados } from "@/lib/financeiro/mes-fechado-server";

type Tx = Prisma.TransactionClient;
type Db = Tx | typeof prisma;

/** A cobrança faz parte de uma renegociação (ela mesma à vista, ou parcela do lançamento dela)? */
export async function ehRenegociacao(db: Db, c: { id: string; lancamentoId: string | null }) {
  return (await db.contaReceber.count({ where: { renegociadaEmId: c.lancamentoId ?? c.id } })) > 0;
}

/** Quantas cobranças cabem numa renegociação */
export const MAX_RENEGOCIAR = 50;

export interface PedidoRenegociar {
  empresaId: string;
  contaIds: string[];
  juros?: number | null; multa?: number | null; desconto?: number | null;
  /** 1 vencimento (à vista) ou as parcelas (a soma dos valores é o total novo; cada uma com o que é só dela) */
  plano: (Omit<ParcelaRenegociada, "formaPagamento"> & { formaPagamento?: FormaPagamento | null })[];
  /** Desconto para quem paga até o vencimento: um por cobrança nova */
  descontoAntecipado?: DescontoAntecipado | null;
  /** Lembrete por e-mail, dias antes do vencimento de cada cobrança nova (0 = no dia) */
  lembreteDiasAntes?: number | null;
  /** O boleto emitido das originais: a tela cancela antes de gravar. Só vale no ensaio (ensaiarRenegociacao) */
  comBoletoEmitido?: boolean;
  formaPagamento?: FormaPagamento | null;
  contaBancariaId?: string | null;
  observacao?: string | null;
  usuarioId?: string | null;
}

const dia = (v: string) => new Date(`${v}T00:00:00.000Z`);

/**
 * Renegocia: nasce a conta nova (o saldo de cada + juros + multa − desconto), à vista ou já parcelada; as
 * originais ficam RENEGOCIADO apontando para ela. O que já foi recebido nas originais fica onde está. O saldo passa a
 * contar na competência de hoje, menos o da cobrança de um mês já fechado (renegociacao-competencia.ts).
 */
export function renegociar(tx: Tx, p: PedidoRenegociar) {
  return comMesAberto(tx, p.empresaId, { receber: { OR: [{ id: { in: p.contaIds } }, { renegociadas: { some: { id: { in: p.contaIds } } } }] } }, () => renegociarSemTrava(tx, p));
}

async function renegociarSemTrava(tx: Tx, p: PedidoRenegociar) {
  const ids = [...new Set(p.contaIds)].sort();
  if (!ids.length) throw new ErroConta(400, "Escolha pelo menos uma conta.");
  if (ids.length > MAX_RENEGOCIAR) throw new ErroConta(400, `No máximo ${MAX_RENEGOCIAR} contas por renegociação.`);
  for (const id of ids) await travarConta(tx, id);
  const contas = await tx.contaReceber.findMany({ where: { id: { in: ids }, empresaId: p.empresaId }, orderBy: [{ numero: "asc" }] });
  if (contas.length !== ids.length) throw new ErroConta(404, "Conta não encontrada. Atualize a página.");
  const sel = motivoSelecaoInvalida(contas, { cancelaBoleto: p.comBoletoEmitido });
  if (sel) throw new ErroConta(409, sel);
  // Conta com baixa conciliada com o extrato do banco não se renegocia sem desfazer (lib/financeiro/conciliacao-guarda)
  await exigirSemConciliacao(tx, { empresaId: p.empresaId, alvo: { contasReceber: ids }, acao: "renegociar" });

  const enc = { juros: p.juros ?? 0, multa: p.multa ?? 0, desconto: p.desconto ?? 0 };
  const saldos = contas.map((c) => saldoDaConta(c));
  const { saldo, total } = totalRenegociacao(saldos, enc);
  const invEnc = motivoEncargosInvalidos(saldo, enc);
  if (invEnc) throw new ErroConta(400, invEnc);
  const invPlano = motivoPlanoRenegociacao(total, p.plano) ?? motivoParcelasInvalidas(p.plano);
  if (invPlano) throw new ErroConta(400, invPlano);
  // Os encargos do total + os de cada parcela: a conta nova vale o que o cliente paga, e o relatório lê os dela
  const doTotal = somarEncargos(enc, p.plano);
  const hoje = chaveHojeBR();
  // Quem vence hoje não tem "pagar antes" nem lembrete (como no Conta Azul)
  const adiante = p.plano.filter((x) => venceDepoisDeHoje(x.vencimento, hoje)).map(valorDaParcela);
  const invDesc = motivoDescontoInvalido(p.descontoAntecipado, adiante);
  if (invDesc) throw new ErroConta(400, invDesc);
  const combinado = (x: ParcelaRenegociada) => (venceDepoisDeHoje(x.vencimento, hoje)
    ? { descontoAntecipado: descontoDaConta(p.descontoAntecipado, valorDaParcela(x)) || null, lembreteDiasAntes: p.lembreteDiasAntes ?? null }
    : { descontoAntecipado: null, lembreteDiasAntes: null });

  // O que é igual em todas vai para a conta nova (categoria, centro, conta bancária, forma)
  const base = contas[0];
  const comum = <K extends "categoriaId" | "categoria" | "centroCustoId" | "contaBancariaId" | "formaPagamento" | "banco" | "clienteCnpj">(k: K) =>
    contas.every((c) => c[k] === base[k]) ? base[k] : null;
  // Contas com rateio, ou de categorias diferentes: a nova leva a divisão, e o dinheiro entra em cada categoria
  const classificadas = [];
  for (const [k, c] of contas.entries()) classificadas.push({ saldo: saldos[k], categoriaId: c.categoriaId, centroCustoId: c.centroCustoId, rateio: await lerRateio(tx, c.id) });
  const rateio = rateioDaRenegociacao(classificadas, doTotal.aReceber, p.plano.map(valorDaParcela));
  const numero = await proximoNumeroContaReceber(p.empresaId, tx);
  // A competência: hoje; a cobrança de um mês já fechado fica onde estava (o mês fechado não muda)
  const hojeDia = hojeDiaCivil();
  const fechados = await mesesFechados(p.empresaId, tx);
  const mantidas: CompetenciaDaRenegociacao["mantidas"] = [];
  const diasOriginais = new Set<string>();
  const diasDe = await diasDaCompetencia(tx, p.empresaId, contas);
  for (const c of contas) {
    const dias = diasDe.get(c.id) ?? [];
    dias.forEach((d) => diasOriginais.add(d));
    const mes = dias.map((d) => d.slice(0, 7)).find((m) => fechados.has(m));
    if (mes) mantidas.push({ id: c.id, numero: c.numero, mes });
  }
  const mesFechadoDe = new Map(mantidas.map((m) => [m.id, m.mes]));
  const competenciaDaNova = !mantidas.length ? hojeDia
    : mantidas.length === contas.length && diasOriginais.size === 1 ? diaCivilDeChave([...diasOriginais][0]) : null;
  const nova = await tx.contaReceber.create({
    data: {
      empresaId: p.empresaId, clienteId: base.clienteId, clienteCnpj: comum("clienteCnpj"),
      numero, descricao: (p.plano.length === 1 && p.plano[0].descricao?.trim()) || descricaoRenegociacao(contas.map((c) => c.numero)),
      valor: doTotal.aReceber, status: "A_RECEBER", dataVencimento: dia(p.plano[0].vencimento), dataCompetencia: competenciaDaNova,
      formaPagamento: p.formaPagamento ?? comum("formaPagamento"),
      contaBancariaId: p.contaBancariaId !== undefined ? p.contaBancariaId : comum("contaBancariaId"),
      banco: p.contaBancariaId !== undefined ? null : comum("banco"),
      ...(rateio ? await camposDoPrincipal(tx, rateio) : { categoriaId: comum("categoriaId"), categoria: comum("categoria"), centroCustoId: comum("centroCustoId") }),
      observacao: p.observacao?.trim() || null,
      renegJuros: doTotal.juros, renegMulta: doTotal.multa, renegDesconto: doTotal.desconto,
      ...(p.plano.length === 1 && combinado(p.plano[0])),
    },
  });

  if (rateio) await gravarRateio(tx, { empresaId: p.empresaId, contaId: nova.id, linhas: rateio });

  for (const [k, c] of contas.entries()) {
    // Guardado: só renegocia se ainda está como lemos (sem boleto emitido nem baixa no meio)
    const r = await tx.contaReceber.updateMany({
      where: { id: c.id, status: c.status, valorRecebido: c.valorRecebido, ...(!p.comBoletoEmitido && { OR: [{ boletoStatus: null }, { boletoStatus: { not: "EMITIDO" as const } }] }) },
      data: { status: "RENEGOCIADO", renegociadaEmId: nova.id, competenciaRenegociacao: mesFechadoDe.has(c.id) ? null : hojeDia },
    });
    if (r.count !== 1) throw new ErroConta(409, "A conta mudou enquanto você renegociava. Atualize a tela.");
    const rec = Number(c.valorRecebido);
    const mesFechado = mesFechadoDe.get(c.id);
    await tx.contaReceberEvento.create({
      data: {
        empresaId: p.empresaId, contaReceberId: c.id, tipo: "RENEGOCIADA", usuarioId: p.usuarioId ?? null,
        detalhe: [`Saldo de ${formatarMoeda(saldos[k])} renegociado em ${numero}`, rec > 0 ? `já recebido ${formatarMoeda(rec)} continua recebido` : null, mesFechado ? `mês ${mesPorExtenso(mesFechado)} já fechado: competência original mantida` : null].filter(Boolean).join(" · "),
      },
    });
  }

  const n = p.plano.length;
  await tx.contaReceberEvento.create({
    data: {
      empresaId: p.empresaId, contaReceberId: nova.id, tipo: "RENEGOCIACAO", usuarioId: p.usuarioId ?? null,
      detalhe: [
        `Saldo ${formatarMoeda(saldo)} de ${contas.map((c, k) => `${c.numero} (${formatarMoeda(saldos[k])})`).join(", ")}`,
        doTotal.juros > 0 ? `juros ${formatarMoeda(doTotal.juros)}` : null,
        doTotal.multa > 0 ? `multa ${formatarMoeda(doTotal.multa)}` : null,
        doTotal.desconto > 0 ? `desconto ${formatarMoeda(doTotal.desconto)}` : null,
        `total ${formatarMoeda(doTotal.aReceber)}`,
        n > 1 ? `em ${n} parcelas` : `vence ${formatarData(dia(p.plano[0].vencimento))}`,
        p.descontoAntecipado ? `desconto até o vencimento ${p.descontoAntecipado.tipo === "PERCENTUAL" ? `${p.descontoAntecipado.valor.toLocaleString("pt-BR")}%` : formatarMoeda(p.descontoAntecipado.valor)}` : null,
        p.lembreteDiasAntes != null ? `lembrete ${rotuloLembrete(p.lembreteDiasAntes).toLowerCase()}` : null,
        p.observacao?.trim() || null,
      ].filter(Boolean).join(" · "),
    },
  });
  const competencia: CompetenciaDaRenegociacao = { data: hoje, mantidas, aviso: avisoCompetenciaMantida(mantidas) };
  const parcelas = n > 1 ? await parcelarConta(tx, {
    empresaId: p.empresaId, contaId: nova.id, usuarioId: p.usuarioId, maximo: MAX_PARCELAS_RENEGOCIACAO,
    parcelas: p.plano.map((x) => ({
      vencimento: x.vencimento, valor: valorDaParcela(x), formaPagamento: x.formaPagamento, contaBancariaId: x.contaBancariaId, descricao: x.descricao,
      ...combinado(x),
      detalhe: ([["juros", x.juros], ["multa", x.multa], ["desconto", x.desconto]] as const).filter(([, v]) => (v ?? 0) > 0).map(([k, v]) => `${k} ${formatarMoeda(v!)}`).join(" · ") || null,
    })),
  }) : [];
  // As cobranças que o cliente vai pagar (a à vista ou cada parcela): a tela emite e envia a partir delas
  const cobrancas = (parcelas.length ? parcelas : [nova]).map((x) => ({
    id: x.id, numero: x.numero, valor: Number(x.valor), vencimento: chaveDiaCivil(x.dataVencimento!), parcelaNumero: x.parcelaNumero, parcelaTotal: x.parcelaTotal,
    formaPagamento: x.formaPagamento, descontoAntecipado: x.descontoAntecipado == null ? null : Number(x.descontoAntecipado),
  }));
  return { id: nova.id, numero, saldo, total: doTotal.aReceber, parcelas: parcelas.map((x) => ({ id: x.id, numero: x.numero })), cobrancas, competencia };
}

/** Só para desfazer a transação do ensaio */
class FimDoEnsaio extends Error {}

/**
 * Ensaia a renegociação inteira e desfaz tudo: a tela confere aqui antes de cancelar o boleto antigo no banco, para não
 * cancelar um boleto e só então descobrir que a renegociação não vale. Lança o mesmo ErroConta que a de verdade.
 */
export async function ensaiarRenegociacao(p: PedidoRenegociar): Promise<void> {
  try {
    await prisma.$transaction(async (tx) => { await renegociar(tx, { ...p, comBoletoEmitido: true }); throw new FimDoEnsaio(); }, { timeout: 30_000 });
  } catch (e) {
    if (!(e instanceof FimDoEnsaio)) throw e;
  }
}

/** A conta da renegociação (à vista ou o lançamento) a partir de qualquer cobrança dela */
async function raizDaRenegociacao(tx: Tx, empresaId: string, contaId: string) {
  await travarConta(tx, contaId);
  const c = await tx.contaReceber.findFirst({ where: { id: contaId, empresaId }, select: { id: true, lancamentoId: true } });
  if (!c) throw new ErroConta(404, "Conta não encontrada. Atualize a página.");
  const raizId = c.lancamentoId ?? c.id;
  if (raizId !== c.id) await travarConta(tx, raizId);
  const raiz = await tx.contaReceber.findFirst({ where: { id: raizId, empresaId } });
  const originais = await tx.contaReceber.findMany({ where: { renegociadaEmId: raizId, empresaId }, orderBy: [{ numero: "asc" }] });
  if (!raiz || !originais.length) throw new ErroConta(409, "Esta conta não é uma renegociação.");
  return { raiz, originais };
}

/**
 * Desfaz a renegociação: só enquanto nenhuma cobrança nova teve dinheiro, boleto, perda ou outra
 * renegociação. A conta nova (e as parcelas) é cancelada com o motivo; as originais voltam a receber.
 */
export function desfazerRenegociacao(tx: Tx, p: { empresaId: string; contaId: string; motivo: string; usuarioId?: string | null }) {
  return comMesAberto(tx, p.empresaId, { receber: { OR: [{ id: p.contaId }, { renegociadaEm: { OR: [{ id: p.contaId }, { parcelas: { some: { id: p.contaId } } }] } }] } }, () => desfazerRenegociacaoSemTrava(tx, p));
}

async function desfazerRenegociacaoSemTrava(tx: Tx, p: { empresaId: string; contaId: string; motivo: string; usuarioId?: string | null }) {
  const inv = motivoTextoDesfazer(p.motivo);
  if (inv) throw new ErroConta(400, inv);
  const motivo = p.motivo.trim().slice(0, 500);
  const { raiz, originais } = await raizDaRenegociacao(tx, p.empresaId, p.contaId);
  for (const o of [...originais].sort((a, b) => a.id.localeCompare(b.id))) await travarConta(tx, o.id);
  const cobrancas = raiz.status === "PARCELADO"
    ? await tx.contaReceber.findMany({ where: { lancamentoId: raiz.id, excluidaEm: null }, orderBy: { parcelaNumero: "asc" } })
    : [raiz];
  for (const c of cobrancas) if (c.id !== raiz.id) await travarConta(tx, c.id);
  const m = motivoNaoDesfazer(raiz, cobrancas);
  if (m) throw new ErroConta(409, m);

  const agora = new Date();
  const texto = `Renegociação desfeita: ${motivo}`;
  const cancelar = cobrancas.some((c) => c.id === raiz.id) ? cobrancas : [...cobrancas, raiz];
  for (const c of cancelar) {
    await tx.contaReceber.update({ where: { id: c.id }, data: { status: "CANCELADO", canceladaEm: agora, motivoCancelamento: texto } });
    if (c.id !== raiz.id) await tx.contaReceberEvento.create({ data: { empresaId: p.empresaId, contaReceberId: c.id, tipo: "CANCELADA", detalhe: texto, usuarioId: p.usuarioId ?? null } });
  }
  for (const o of originais) {
    // A_RECEBER: a regra única de vencidos (marcarContasReceberVencidas) faz voltar a ATRASADO se já venceu
    const r = await tx.contaReceber.updateMany({ where: { id: o.id, status: "RENEGOCIADO" }, data: { status: "A_RECEBER", renegociadaEmId: null, competenciaRenegociacao: null } });
    if (r.count !== 1) throw new ErroConta(409, "A conta mudou enquanto você desfazia. Atualize a tela.");
    await tx.contaReceberEvento.create({
      data: { empresaId: p.empresaId, contaReceberId: o.id, tipo: "RENEGOCIACAO_DESFEITA", usuarioId: p.usuarioId ?? null, detalhe: `Volta a receber ${formatarMoeda(saldoDaConta({ ...o, status: "A_RECEBER" }))}: ${raiz.numero} foi desfeita · ${motivo}` },
    });
  }
  await tx.contaReceberEvento.create({
    data: { empresaId: p.empresaId, contaReceberId: raiz.id, tipo: "RENEGOCIACAO_DESFEITA", usuarioId: p.usuarioId ?? null, detalhe: `${originais.map((o) => o.numero).join(", ")} voltaram a receber · ${motivo}` },
  });
  return { raizId: raiz.id, numero: raiz.numero, originais: originais.map((o) => o.numero) };
}

/** As cobranças do cliente que aparecem para escolher (as que não podem vêm com o porquê) */
export async function renegociaveisDoCliente(empresaId: string, clienteId: string, db: Db = prisma) {
  const contas = await db.contaReceber.findMany({
    where: { empresaId, clienteId, excluidaEm: null, status: { in: ["A_RECEBER", "ATRASADO", "PERDA", "PREVISTO"] } },
    select: {
      id: true, numero: true, descricao: true, valor: true, valorRecebido: true, status: true, boletoStatus: true,
      dataVencimento: true, parcelaNumero: true, parcelaTotal: true, clienteId: true, lancamentoId: true,
      formaPagamento: true, contaBancariaId: true, boletoVencimento: true, medicaoId: true, projetoId: true, lancamento: { select: { medicaoId: true, projetoId: true } },
    },
    orderBy: [{ dataVencimento: "asc" }, { numero: "asc" }],
  });
  const fechados = await mesesFechados(empresaId, db);
  const mesFechado = new Map<string, string>();
  if (fechados.size) {
    const diasDe = await diasDaCompetencia(db, empresaId, contas.filter((c) => !motivoNaoRenegociar(c, { cancelaBoleto: true })));
    for (const [id, dias] of diasDe) {
      const mes = dias.map((d) => d.slice(0, 7)).find((m) => fechados.has(m));
      if (mes) mesFechado.set(id, mes);
    }
  }
  return contas.map((c) => ({
    id: c.id, numero: c.numero, descricao: c.descricao, status: c.status, dataVencimento: c.dataVencimento?.toISOString() ?? null,
    valor: Number(c.valor), recebido: Number(c.valorRecebido), saldo: saldoDaConta(c), parcelaNumero: c.parcelaNumero, parcelaTotal: c.parcelaTotal,
    formaPagamento: c.formaPagamento, contaBancariaId: c.contaBancariaId,
    // Com boleto emitido a conta entra: a tela cancela o boleto depois da confirmação
    boletoEmitido: c.boletoStatus === "EMITIDO", boletoVencimento: c.boletoVencimento?.toISOString() ?? null,
    /** O mês da competência já está fechado ("AAAA-MM"): ao renegociar, a competência original fica (avisoCompetenciaMantida) */
    mesFechado: mesFechado.get(c.id) ?? null,
    motivo: motivoNaoRenegociar(c, { cancelaBoleto: true }),
  }));
}

/** Gaveta: de onde veio a renegociação, encargos, quanto já entrou e se dá para desfazer */
export async function detalheDaRenegociacao(db: Db, conta: { id: string; lancamentoId: string | null; renegociadaEmId: string | null }) {
  const raizId = conta.lancamentoId ?? conta.id;
  const originais = await db.contaReceber.findMany({
    where: { renegociadaEmId: raizId }, select: { id: true, numero: true, valor: true, valorRecebido: true, status: true, competenciaRenegociacao: true }, orderBy: { numero: "asc" },
  });
  const renegociadaEm = conta.renegociadaEmId
    ? await db.contaReceber.findUnique({ where: { id: conta.renegociadaEmId }, select: { id: true, numero: true, status: true, valor: true } })
    : null;
  if (!originais.length) return { renegociadaEm: renegociadaEm ? { ...renegociadaEm, valor: Number(renegociadaEm.valor) } : null, renegociacao: null };
  const raiz = await db.contaReceber.findUnique({ where: { id: raizId } });
  if (!raiz) return { renegociadaEm: null, renegociacao: null };
  const cobrancas = raiz.status === "PARCELADO"
    ? await db.contaReceber.findMany({ where: { lancamentoId: raiz.id, excluidaEm: null }, select: { numero: true, status: true, valorRecebido: true, boletoStatus: true } })
    : [raiz];
  const juros = Number(raiz.renegJuros ?? 0), multa = Number(raiz.renegMulta ?? 0), desconto = Number(raiz.renegDesconto ?? 0);
  const total = Number(raiz.valor);
  const saldo = Math.round((total - juros - multa + desconto) * 100) / 100;
  const recebido = Math.round(cobrancas.reduce((s, c) => s + Number(c.valorRecebido ?? 0), 0) * 100) / 100;
  return {
    renegociadaEm: renegociadaEm ? { ...renegociadaEm, valor: Number(renegociadaEm.valor) } : null,
    renegociacao: {
      id: raiz.id, numero: raiz.numero, status: raiz.status, total, saldo, juros, multa, desconto, recebido,
      composicao: composicaoDoRecebido({ saldo, juros, multa, desconto }, recebido),
      originais: originais.map((o) => ({ id: o.id, numero: o.numero, saldo: Math.round((Number(o.valor) - Number(o.valorRecebido)) * 100) / 100, recebido: Number(o.valorRecebido), competencia: o.competenciaRenegociacao ? chaveDiaCivil(o.competenciaRenegociacao) : null })),
      motivoNaoDesfazer: motivoNaoDesfazer(raiz, cobrancas),
    },
  };
}
