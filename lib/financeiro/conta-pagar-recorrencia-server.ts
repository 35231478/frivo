/**
 * DESPESA RECORRENTE (contas a pagar) — o servidor: criar a regra, gerar as ocorrências, rolar o
 * horizonte, pausar/retomar/encerrar, pular uma ocorrência e editar com escopo.
 *
 * O desenho é o mesmo do contrato recorrente (lib/financeiro-server.ts):
 *  - uma conta por competência da regra, com a competência gravada na conta (refAno/refMes) e um
 *    ÍNDICE ÚNICO (recorrencia, ano, mês) no banco: é ele, e não o código, que impede gerar duas vezes;
 *  - sempre com fim (P4, docs/contas-pagar/p4-repeticao.md): a regra nova termina após N ocorrências e as contas
 *    nascem todas de uma vez, na mesma transação da regra, numeradas ("5/12"), com o rateio e o código da regra;
 *  - as regras sem término de antes do P4 seguem com o horizonte rolante (~12 meses) que um cron empurra;
 *  - cada conta gerada é INDEPENDENTE: pagar, ajustar ou cancelar uma não mexe na regra nem nas outras;
 *  - dinheiro é razão: nada é apagado. Pular uma ocorrência é CANCELAR a conta; encerrar a regra é
 *    status na regra + cancelamento das contas FUTURAS que ainda estão em aberto (as pagas e as
 *    passadas ficam como estão).
 */
import { SEM_DESPESA_EXCLUIDA } from "@/lib/financeiro/despesa-excluida";
import { falhaNaRotina } from "@/lib/rotinas/servidor";
import { enquantoDerTempo } from "@/lib/rotinas/tempo";
import { empresasComModulo } from "@/lib/modulos/servidor";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { soEmUso } from "@/lib/rotinas/servidor";
import { vencimentoOriginalAoTrocar } from "@/lib/financeiro/vencimento-original";
import { chaveDiaCivil, hojeDiaCivil, partesBR } from "@/lib/fuso";
import { proximoNumeroContaPagar, recalcularContaPagar } from "@/lib/financeiro-server";
import { contaPadraoDaEmpresa } from "@/lib/financeiro/conta-padrao";
import { distribuirRateio, motivoRateioInvalido, temRateio, type LinhaRateio } from "@/lib/financeiro/rateio";
import { PAGAMENTOS_COM_ENCARGO, valorLancadoPagar } from "@/lib/financeiro/pagamento-pagar";
import { acompanharValorNoRateioPagar, gravarRateioPagar, lerRateioPagar } from "@/lib/financeiro/rateio-pagar-server";
import { ocorrenciasDaRegra, passoEmMeses, porMes, vencimentoDaOcorrenciaN, type RegraComFim } from "@/lib/financeiro/recorrencia";
import {
  MSG_CONTA_PAGA, MSG_ENCERRADA, MSG_JA_RECORRENTE, MSG_TERMINO_INVALIDO,
  competenciaAntes, numerosDasOcorrencias, ocorrenciasValidas, regraSemFim, competenciasDaRegra, descricaoDaOcorrencia, limiteDaGeracao, ocorrenciaEditavel,
  ocorrenciasDoEscopo, regraDoEscopo, vencimentoDaOcorrencia,
  type Competencia, type EscopoEdicao, type RegraRecorrencia,
} from "./conta-pagar-recorrencia";
import { registrarEventoCP } from "@/lib/financeiro/conta-pagar-evento-server";
import { descreverAlteracoes } from "@/lib/financeiro/conta-receber-gestao";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { diferencas, mudou } from "@/lib/auditoria/trilha";
import { ehRepeticaoDeFolha } from "@/lib/financeiro/sigilo-folha-server";
import { ErroMesFechado, comMesAberto, exigirMesAberto, mesFechadoDasContas, type MesesAceitos } from "@/lib/financeiro/mes-fechado-server";
import { diaDaDespesa } from "@/lib/financeiro/competencia";

/** Meses à frente que uma regra sem término mantém gerados */
export const HORIZONTE_MESES = 12;

export class ErroRecorrencia extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

type Db = typeof prisma | Prisma.TransactionClient;

/** O rateio guardado na regra (JSON), ou [] quando ela não tem */
export function rateioDaRegra(json: unknown): LinhaRateio[] {
  const linhas = Array.isArray(json) ? (json as LinhaRateio[]) : [];
  return temRateio(linhas) ? linhas : [];
}

export const competenciaCorrente = (): Competencia => {
  const { ano, mes } = partesBR();
  return { ano, mes: mes + 1 }; // partesBR devolve o mês com base zero
};

/** O que a conta gerada herda da regra */
const dadosHerdados = (r: {
  descricao: string; favorecidoNome: string; fornecedorId: string | null; tecnicoId: string | null;
  categoriaId: string | null; centroCustoId: string | null; formaPagamento: string | null; observacao: string | null;
  contaBancariaId?: string | null; codigoReferencia?: string | null;
}) => ({
  fornecedorId: r.fornecedorId,
  fornecedor: r.favorecidoNome,
  tecnicoId: r.tecnicoId,
  categoriaId: r.categoriaId,
  centroCustoId: r.centroCustoId,
  formaPagamento: (r.formaPagamento ?? null) as never,
  observacao: r.observacao,
  // Conta de pagamento: a da regra. Regra antiga (sem conta) não apaga a que a ocorrência já tem
  ...(r.contaBancariaId ? { contaBancariaId: r.contaBancariaId } : {}),
  ...(r.codigoReferencia ? { codigoReferencia: r.codigoReferencia } : {}),
});

/**
 * Gera as contas que faltam para a regra, até o término (data ou número de ocorrências; o horizonte só nas regras
 * antigas sem fim). Idempotente: o que já existe na competência não nasce de novo — nem quando duas chamadas correm
 * ao mesmo tempo (o índice único recusa e a competência é pulada). Dentro de uma transação, passe o `db` (a regra
 * nova gera as contas na mesma transação em que nasce).
 */
export async function gerarContasDaRecorrencia(
  recorrenciaId: string,
  o: { hoje?: Competencia; empresaId?: string; db?: Db } = {},
): Promise<number> {
  const db = o.db ?? prisma;
  const hoje = o.hoje ?? competenciaCorrente();
  const regra = await db.contaPagarRecorrencia.findFirst({
    where: { id: recorrenciaId, ...(o.empresaId ? { empresaId: o.empresaId } : {}) },
  });
  if (!regra || regra.situacao !== "ATIVA") return 0;
  // A repetição do módulo comum nasce inteira (criarRepeticaoPagar): não há o que gerar depois
  if (regra.frequencia) return 0;

  const limite = limiteDaGeracao(regra as unknown as RegraRecorrencia, hoje, HORIZONTE_MESES);
  const todas = competenciasDaRegra(regra as unknown as RegraRecorrencia, limite);
  // Competência passada não nasce: a despesa recorrente começa a valer de onde está
  const alvos = todas.filter((c) => !competenciaAntes(c, hoje));
  if (alvos.length === 0) return 0;

  const existentes = await db.contaPagar.findMany({
    where: { recorrenciaId },
    select: { refAno: true, refMes: true, recorrenciaNumero: true },
  });
  const jaTem = new Set(existentes.map((c) => `${c.refAno}-${c.refMes}`));
  const numerosUsados = new Set(existentes.map((c) => c.recorrenciaNumero).filter((n): n is number => n != null));
  const competencias = existentes.filter((c) => c.refAno && c.refMes).map((c) => ({ ano: c.refAno!, mes: c.refMes! }));
  // Regra sem conta de pagamento (as antigas): a ocorrência nasce com a conta padrão da empresa
  const contaPadrao = regra.contaBancariaId || alvos.every((c) => jaTem.has(`${c.ano}-${c.mes}`))
    ? null : await contaPadraoDaEmpresa(regra.empresaId);
  const valor = Number(regra.valor);
  const rateio = rateioDaRegra(regra.rateio);
  const rateioDaConta = rateio.length ? distribuirRateio(rateio, valor) : [];

  let criadas = 0;
  for (const c of alvos) {
    if (jaTem.has(`${c.ano}-${c.mes}`)) continue;
    // O "5/12": a posição da competência entre as contas da regra (as canceladas contam). Número já usado (regra antiga
    // com buraco) fica sem número: a lista calcula pela competência
    const posicao = competencias.filter((x) => competenciaAntes(x, c)).length + 1;
    const recorrenciaNumero = numerosUsados.has(posicao) ? null : posicao;
    const numero = await proximoNumeroContaPagar(regra.empresaId, db);
    try {
      const conta = await db.contaPagar.create({
        data: {
          empresaId: regra.empresaId,
          numero,
          recorrenciaId: regra.id,
          recorrenciaNumero,
          refAno: c.ano,
          refMes: c.mes,
          descricao: descricaoDaOcorrencia(regra.descricao, c.ano, c.mes),
          valorTotal: valor,
          valorPago: 0,
          saldoRestante: valor,
          valorEstimado: regra.valorEstimado,
          status: "PENDENTE",
          dataVencimento: vencimentoDaOcorrencia(regra as unknown as RegraRecorrencia, c.ano, c.mes),
          contaBancariaId: contaPadrao,
          ...dadosHerdados(regra),
        },
        select: { id: true },
      });
      if (rateioDaConta.length) await gravarRateioPagar(db, { empresaId: regra.empresaId, contaId: conta.id, linhas: rateioDaConta });
      competencias.push(c);
      if (recorrenciaNumero != null) numerosUsados.add(recorrenciaNumero);
      criadas++;
    } catch (e) {
      // P2002 = outra rodada criou a mesma competência no meio do caminho: é o dedup funcionando
      if ((e as { code?: string })?.code !== "P2002") throw e;
    }
  }
  return criadas;
}

/** Horizonte rolante: todas as regras ativas sem término ganham os meses que faltam. */
export async function rolarHorizonteDeRecorrentes(o: { empresaId?: string } = {}) {
  const todas = await prisma.contaPagarRecorrencia.findMany({
    where: { ...(o.empresaId ? { empresaId: o.empresaId } : {}), situacao: "ATIVA" },
    select: { id: true, empresaId: true },
    orderBy: { criadoEm: "asc" },
  });
  // Loja de Módulos: empresa com o Financeiro desligado fica de fora da rodada. Religando, a regra
  // ganha os meses do horizonte a partir dali (a geração olha de hoje em diante: sem retroativo).
  const ligadas = new Set(await empresasComModulo(await soEmUso(todas.map((r) => r.empresaId)), "financeiro"));
  const regras = todas.filter((r) => ligadas.has(r.empresaId));
  let contas = 0;
  let falhas = 0;
  for (const r of enquantoDerTempo(regras)) {
    try { contas += await gerarContasDaRecorrencia(r.id); }
    catch (e) { falhas++; console.error("[recorrentes] regra", r.id, (e as Error)?.message); await falhaNaRotina(r.empresaId, e); }
  }
  return { regras: regras.length, contas, falhas };
}

/* ───────── as ocorrências ───────── */

/** As contas da regra a partir de uma competência (inclusive), da mais antiga para a mais nova */
export function contasDaRecorrencia(recorrenciaId: string, db: Db = prisma) {
  return db.contaPagar.findMany({
    where: { recorrenciaId },
    orderBy: [{ recorrenciaNumero: "asc" }, { refAno: "asc" }, { refMes: "asc" }],
    select: { id: true, refAno: true, refMes: true, recorrenciaNumero: true, status: true, valorPago: true, valorTotal: true, dataVencimento: true, vencimentoOriginal: true, observacao: true },
  });
}

/**
 * O "5/12" das contas de repetição de uma página da lista (P4): o número de cada uma no conjunto da regra e o total,
 * quando a regra tem fim. Uma consulta para todas as regras da página.
 */
export async function numerosDaRepeticao(empresaId: string, contas: readonly { recorrenciaId: string | null }[], db: Db = prisma) {
  const ids = [...new Set(contas.map((c) => c.recorrenciaId).filter((x): x is string => !!x))];
  const mapa = new Map<string, { numero: number; total: number | null }>();
  if (!ids.length) return mapa;
  const [regras, todas] = await Promise.all([
    db.contaPagarRecorrencia.findMany({ where: { id: { in: ids }, empresaId }, select: { id: true, fimAno: true, fimMes: true, ocorrencias: true, frequencia: true } }),
    db.contaPagar.findMany({ where: { recorrenciaId: { in: ids }, empresaId }, select: { id: true, recorrenciaId: true, refAno: true, refMes: true, recorrenciaNumero: true } }),
  ]);
  for (const r of regras) {
    for (const [id, n] of numerosDasOcorrencias(todas.filter((c) => c.recorrenciaId === r.id), !regraSemFim(r), r.frequencia ? r.ocorrencias : null)) mapa.set(id, n);
  }
  return mapa;
}

/** As ocorrências FUTURAS ainda em aberto (as que uma pausa ou um encerramento cancela) */
const futurasEmAberto = (contas: Awaited<ReturnType<typeof contasDaRecorrencia>>, depois: Competencia) =>
  contas.filter((c) => (c.refAno && c.refMes
    ? competenciaAntes(depois, { ano: c.refAno, mes: c.refMes })
    // repetição por dia ou semana (sem competência na conta): pelo vencimento, depois do mês corrente
    : !!c.dataVencimento && competenciaAntes(depois, { ano: c.dataVencimento.getUTCFullYear(), mes: c.dataVencimento.getUTCMonth() + 1 })) &&
    ocorrenciaEditavel({ id: c.id, refAno: c.refAno, refMes: c.refMes, status: c.status, valorPago: Number(c.valorPago) }));

/**
 * Cancela (não apaga) um conjunto de contas, com o motivo na observação. `motivoCancelamento` (D12): o motivo digitado
 * por quem cancelou, no campo próprio.
 */
/** A observação da conta cancelada pela repetição: a da pessoa fica, e o porquê do sistema vai depois (VF-31) */
export const observacaoAoCancelar = (atual: string | null | undefined, motivo: string) =>
  atual?.trim() ? `${atual.trimEnd()}\n${motivo}` : motivo;

/**
 * Cancela as ocorrências em aberto. O porquê do sistema vai para a observação, DEPOIS do que a pessoa escreveu (antes
 * o texto fixo apagava a observação, VF-31). `motivoCancelamento` só leva o motivo que a pessoa digitou (D12).
 */
async function cancelarContas(empresaId: string, ids: string[], motivo: string, o: { usuarioId?: string | null; motivoCancelamento?: string } = {}) {
  const { usuarioId, motivoCancelamento } = o;
  if (ids.length === 0) return 0;
  return prisma.$transaction((tx) => comMesAberto(tx, empresaId, { pagar: { id: { in: ids } } }, async () => {
    const abertas = await tx.contaPagar.findMany({
      where: { id: { in: ids }, status: { in: ["PENDENTE", "VENCIDO"] }, valorPago: 0 },
      select: { id: true, observacao: true },
    });
    let canceladas = 0;
    for (const c of abertas) {
      // Paga em outra aba no meio do caminho: fica como está
      const { count } = await tx.contaPagar.updateMany({
        where: { id: c.id, status: { in: ["PENDENTE", "VENCIDO"] }, valorPago: 0 },
        data: { status: "CANCELADO", observacao: observacaoAoCancelar(c.observacao, motivo), ...(motivoCancelamento && { motivoCancelamento }) },
      });
      canceladas += count;
      if (count) await registrarEventoCP({ empresaId, contaPagarId: c.id, tipo: "CANCELADA", detalhe: motivoCancelamento || motivo, usuarioId }, tx);
    }
    return canceladas;
  }));
}

/** Pular UMA ocorrência: a conta é cancelada (status, nunca delete) e a regra continua valendo. */
export async function pularOcorrencia(empresaId: string, contaId: string, motivoCancelamento?: string, usuarioId?: string | null) {
  const conta = await prisma.contaPagar.findFirst({ where: { id: contaId, empresaId } });
  if (!conta) throw new ErroRecorrencia("Conta não encontrada. Atualize a página.", 404);
  if (!conta.recorrenciaId) throw new ErroRecorrencia("Esta conta não é de uma despesa recorrente.", 400);
  if (!ocorrenciaEditavel({ id: conta.id, refAno: conta.refAno, refMes: conta.refMes, status: conta.status, valorPago: Number(conta.valorPago) })) {
    throw new ErroRecorrencia(MSG_CONTA_PAGA, 409);
  }
  await cancelarContas(empresaId, [conta.id], "Ocorrência pulada: a despesa recorrente continua valendo.", { motivoCancelamento, usuarioId });
  return { ok: true };
}

/* ───────── a regra ───────── */

export interface DadosRecorrencia {
  descricao: string;
  favorecidoNome: string;
  fornecedorId?: string | null;
  tecnicoId?: string | null;
  categoriaId?: string | null;
  centroCustoId?: string | null;
  formaPagamento?: string | null;
  /** Conta de pagamento das ocorrências (já conferida como da empresa) */
  contaBancariaId?: string | null;
  observacao?: string | null;
  /** Código de referência que cada ocorrência repete */
  codigoReferencia?: string | null;
  /** O rateio que cada ocorrência repete (já conferido; a categoria e o centro acima são os da maior linha) */
  rateio?: readonly LinhaRateio[] | null;
  passoMeses: number;
  diaVencimento: number;
  ajusteDiaNaoUtil?: string | null;
  valor: number;
  valorEstimado?: boolean;
  inicioAno: number;
  inicioMes: number;
  fimAno?: number | null;
  fimMes?: number | null;
  ocorrencias?: number | null;
}

/** Cria a regra e já gera todas as contas, na mesma transação: ou nasce tudo, ou nada. */
export function criarRecorrencia(empresaId: string, d: DadosRecorrencia, usuarioId?: string | null) {
  return prisma.$transaction((tx) => criarRecorrenciaNa(tx, empresaId, d, usuarioId), { timeout: 60_000, maxWait: 10_000 });
}

/** `antesDeGerar`: a conta que já existe entra na regra antes de as outras nascerem (tornarContaRecorrente) */
async function criarRecorrenciaNa(
  db: Prisma.TransactionClient, empresaId: string, d: DadosRecorrencia, usuarioId?: string | null, antesDeGerar?: (regraId: string) => Promise<unknown>,
) {
  const regra = await db.contaPagarRecorrencia.create({
    data: {
      empresaId,
      descricao: d.descricao.trim(),
      favorecidoNome: d.favorecidoNome.trim(),
      fornecedorId: d.fornecedorId ?? null,
      tecnicoId: d.tecnicoId ?? null,
      categoriaId: d.categoriaId ?? null,
      centroCustoId: d.centroCustoId ?? null,
      formaPagamento: (d.formaPagamento || null) as never,
      contaBancariaId: d.contaBancariaId || null,
      observacao: d.observacao || null,
      codigoReferencia: d.codigoReferencia?.trim() || null,
      ...(d.rateio && temRateio(d.rateio) && { rateio: d.rateio as unknown as Prisma.InputJsonValue }),
      passoMeses: d.passoMeses,
      diaVencimento: d.diaVencimento,
      ajusteDiaNaoUtil: d.ajusteDiaNaoUtil || "MANTER",
      valor: d.valor,
      valorEstimado: !!d.valorEstimado,
      inicioAno: d.inicioAno,
      inicioMes: d.inicioMes,
      fimAno: d.fimAno ?? null,
      fimMes: d.fimMes ?? null,
      ocorrencias: d.ocorrencias ?? null,
      criadoPorId: usuarioId ?? null,
    },
  });
  await antesDeGerar?.(regra.id);
  const contas = await gerarContasDaRecorrencia(regra.id, { db });
  return { regra, contas };
}

/* ───────── a repetição do módulo comum (a Nova despesa) ───────── */

/** O que cada ocorrência da repetição herda (os campos da conta, já conferidos como da empresa) */
export interface DadosDaRepeticaoPagar {
  descricao: string;
  valor: number;
  fornecedorId: string | null;
  /** O nome do favorecido: o do fornecedor ou o do colaborador */
  fornecedorNome: string;
  fornecedorCnpj: string | null;
  /** O colaborador (salário, pró-labore), no lugar do fornecedor */
  tecnicoId?: string | null;
  /** Valor a confirmar: cada ocorrência nasce "a confirmar" */
  valorEstimado?: boolean;
  categoriaId: string | null;
  centroCustoId: string | null;
  contaBancariaId: string | null;
  formaPagamento: string | null;
  codigoReferencia: string | null;
  observacao: string | null;
  projetoId: string | null;
}

/** "Repetição 5/12": a observação de origem de cada ocorrência fica na regra; a conta guarda o número */
export const detalheDaOcorrenciaPagar = (n: number, total: number) => `Repetição ${n}/${total}`;

/**
 * Repetir lançamento na Nova despesa (P4, o bloco comum de lib/financeiro/recorrencia.ts, igual ao contas a receber):
 * a regra e TODAS as ocorrências, dentro da transação de quem chama. Cada ocorrência é uma conta a pagar inteira e
 * independente ("PENDENTE"), com o vencimento e a competência dela e o "5/12" (recorrenciaNumero; o índice único
 * regra + número é a trava contra conta em dobro). Por mês e por ano a conta guarda também a competência (refAno,
 * refMes), e a regra o passo em meses: pausar, encerrar e "esta e as próximas" funcionam como nas regras de antes.
 * O rateio vai na regra e em cada conta.
 */
export async function criarRepeticaoPagar(tx: Prisma.TransactionClient, p: {
  empresaId: string; usuarioId: string | null; regra: RegraComFim; dados: DadosDaRepeticaoPagar; rateio: readonly LinhaRateio[] | null; mesesAceitos?: MesesAceitos;
}) {
  const { empresaId, regra, dados } = p;
  const rateio = p.rateio && temRateio(p.rateio) ? p.rateio : null;
  const [ia, im] = regra.competenciaInicial.slice(0, 7).split("-").map(Number);
  const mensal = porMes(regra.unidade);
  const ocorrencias = ocorrenciasDaRegra(regra);
  await exigirMesAberto(tx, empresaId, ocorrencias.map((o) => o.competencia), p.mesesAceitos);
  const recorrencia = await tx.contaPagarRecorrencia.create({
    data: {
      empresaId, descricao: dados.descricao.trim(), favorecidoNome: dados.fornecedorNome, fornecedorId: dados.fornecedorId,
      tecnicoId: dados.tecnicoId ?? null, valorEstimado: !!dados.valorEstimado,
      categoriaId: dados.categoriaId, centroCustoId: dados.centroCustoId, contaBancariaId: dados.contaBancariaId,
      formaPagamento: (dados.formaPagamento || null) as never, observacao: dados.observacao,
      codigoReferencia: dados.codigoReferencia,
      ...(rateio && { rateio: rateio as unknown as Prisma.InputJsonValue }),
      passoMeses: mensal ? passoEmMeses(regra.unidade, regra.passo) : 1,
      diaVencimento: regra.diaVencimento, ajusteDiaNaoUtil: regra.ajusteDiaNaoUtil ?? "MANTER",
      valor: dados.valor, inicioAno: ia, inicioMes: im, ocorrencias: regra.ocorrencias,
      frequencia: regra.unidade, passo: regra.passo, primeiroVencimento: new Date(regra.primeiroVencimento),
      criadoPorId: p.usuarioId,
    },
  });
  const contas: { id: string; numero: string; recorrenciaNumero: number | null }[] = [];
  for (const o of ocorrencias) {
    const [ca, cm] = o.competencia.slice(0, 7).split("-").map(Number);
    const numero = await proximoNumeroContaPagar(empresaId, tx);
    const c = await tx.contaPagar.create({
      data: {
        empresaId, numero, recorrenciaId: recorrencia.id, recorrenciaNumero: o.numero,
        ...(mensal && { refAno: ca, refMes: cm }),
        fornecedorId: dados.fornecedorId, fornecedor: dados.fornecedorNome, fornecedorCnpj: dados.fornecedorCnpj,
        tecnicoId: dados.tecnicoId ?? null, valorEstimado: !!dados.valorEstimado,
        descricao: dados.descricao.trim(), valorTotal: dados.valor, valorPago: 0, saldoRestante: dados.valor, status: "PENDENTE",
        dataVencimento: new Date(o.vencimento), dataCompetencia: new Date(o.competencia),
        formaPagamento: (dados.formaPagamento || null) as never, contaBancariaId: dados.contaBancariaId,
        categoriaId: dados.categoriaId, centroCustoId: dados.centroCustoId, codigoReferencia: dados.codigoReferencia,
        observacao: dados.observacao, projetoId: dados.projetoId,
        // Financeiro › Histórico: quem pediu a repetição adicionou todas as ocorrências (nascem juntas)
        criadoPorId: p.usuarioId ?? null,
      },
      select: { id: true, numero: true, recorrenciaNumero: true },
    });
    if (rateio) await gravarRateioPagar(tx, { empresaId, contaId: c.id, linhas: [...rateio] });
    contas.push(c);
  }
  return { recorrencia, contas };
}

const MSG_PAUSADA = "Despesa recorrente pausada: esta ocorrência não será cobrada.";

/** Pausar: para de gerar e tira da frente as contas futuras ainda em aberto. */
export async function pausarRecorrencia(empresaId: string, id: string, usuarioId?: string | null) {
  const regra = await buscarRegra(empresaId, id);
  if (regra.situacao === "ENCERRADA") throw new ErroRecorrencia(MSG_ENCERRADA, 409);
  const canceladas = await cancelarContas(
    empresaId,
    futurasEmAberto(await contasDaRecorrencia(id), competenciaCorrente()).map((c) => c.id),
    MSG_PAUSADA, { usuarioId },
  );
  await prisma.contaPagarRecorrencia.update({ where: { id }, data: { situacao: "PAUSADA", pausadaEm: new Date() } });
  await naTrilha(regra, usuarioId, "Pausou a despesa recorrente", [`Contas futuras canceladas: ${canceladas}`]);
  return { canceladas };
}

/**
 * Retomar: volta a valer do mês corrente em diante. As contas que a PAUSA cancelou voltam a ficar em aberto (CE-19:
 * sem isso os meses pausados nunca mais seriam cobrados, porque a geração pula a competência que já tem conta). A
 * cancelada à mão ou pulada continua cancelada, e a que ficou depois do término (mudado na pausa) também.
 */
export async function retomarRecorrencia(empresaId: string, id: string, usuarioId?: string | null) {
  const regra = await buscarRegra(empresaId, id);
  if (regra.situacao === "ENCERRADA") throw new ErroRecorrencia(MSG_ENCERRADA, 409);
  const reabertas = await prisma.$transaction(async (tx) => {
    const { count } = await tx.contaPagarRecorrencia.updateMany({ where: { id, empresaId, situacao: "PAUSADA" }, data: { situacao: "ATIVA", pausadaEm: null } });
    // Conta de mês fechado não volta sozinha: a pessoa reabre o mês antes, como no Reabrir da conta
    return count ? comMesAberto(tx, empresaId, { pagar: { recorrenciaId: id } }, () => reabrirDaPausa(tx, regra, usuarioId)) : 0;
  }, { timeout: 60_000, maxWait: 10_000 });
  await naTrilha(regra, usuarioId, "Retomou a despesa recorrente", reabertas ? [`Contas da pausa reabertas: ${reabertas}`] : undefined);
  return { reabertas, contas: await gerarContasDaRecorrencia(id) };
}

async function reabrirDaPausa(tx: Prisma.TransactionClient, regra: Awaited<ReturnType<typeof buscarRegra>>, usuarioId?: string | null) {
  const { empresaId } = regra;
  const { ano, mes } = competenciaCorrente();
  const dentro = dentroDoPeriodo(regra, { ano, mes });
  const canceladas = (await tx.contaPagar.findMany({
    where: { empresaId, recorrenciaId: regra.id, status: "CANCELADO", valorPago: 0, observacao: { endsWith: MSG_PAUSADA }, ...SEM_DESPESA_EXCLUIDA, dataVencimento: { gte: new Date(Date.UTC(ano, mes - 1, 1)) } },
    select: { id: true, observacao: true, refAno: true, refMes: true },
  })).filter(dentro);
  for (const c of canceladas) {
    await tx.contaPagar.update({ where: { id: c.id }, data: { status: "PENDENTE", observacao: c.observacao!.slice(0, -MSG_PAUSADA.length).trimEnd() || null } });
    await recalcularContaPagar(c.id, tx);
    await registrarEventoCP({ empresaId, contaPagarId: c.id, tipo: "DESCANCELADA", detalhe: "Despesa recorrente retomada.", usuarioId }, tx);
  }
  return canceladas.length;
}

/**
 * Encerrar (é o que "excluir" faz): a regra para de vez e as contas FUTURAS em aberto são
 * canceladas — sem conta fantasma no fluxo de caixa. O histórico fica inteiro: nada é apagado, e as
 * contas pagas (ou do mês corrente) continuam como estão.
 *
 * `aPartirDe`: o "Cancelar lançamento" com "Esta e as próximas em aberto". Saem a conta escolhida e as seguintes a ela
 * na repetição, com o motivo digitado; as anteriores continuam em aberto.
 */
export async function encerrarRecorrencia(
  empresaId: string, id: string, motivo?: string | null, usuarioId?: string | null, aPartirDe?: { contaId: string; motivoCancelamento?: string },
) {
  const regra = await buscarRegra(empresaId, id);
  const contas = await contasDaRecorrencia(id);
  let ids = futurasEmAberto(contas, competenciaCorrente()).map((c) => c.id);
  if (aPartirDe) {
    const lista = contas.map((c) => ({ id: c.id, refAno: c.refAno, refMes: c.refMes, recorrenciaNumero: c.recorrenciaNumero, status: c.status, valorPago: Number(c.valorPago) }));
    const alvo = lista.find((c) => c.id === aPartirDe.contaId);
    if (!alvo) throw new ErroRecorrencia("Conta não encontrada. Atualize a página.", 404);
    if (!ocorrenciaEditavel(alvo)) throw new ErroRecorrencia(MSG_CONTA_PAGA, 409);
    ids = ocorrenciasDoEscopo(lista, alvo, "ESTA_E_PROXIMAS").map((c) => c.id);
  } else if (regra.situacao === "ENCERRADA") return { canceladas: 0, jaEncerrada: true };
  const canceladas = await cancelarContas(
    empresaId, ids, "Despesa recorrente encerrada: esta ocorrência não será cobrada.", { usuarioId, motivoCancelamento: aPartirDe?.motivoCancelamento },
  );
  // Já encerrada e com contas em aberto: só as contas saem, o encerramento de antes não é reescrito
  if (regra.situacao === "ENCERRADA") return { canceladas, jaEncerrada: true };
  await prisma.contaPagarRecorrencia.update({
    where: { id },
    data: { situacao: "ENCERRADA", encerradaEm: new Date(), encerramentoMotivo: motivo?.trim() || null },
  });
  await naTrilha(regra, usuarioId, "Encerrou a despesa recorrente", [`Contas futuras canceladas: ${canceladas}`, motivo?.trim() ? `Motivo: ${motivo.trim()}` : ""]);
  return { canceladas, jaEncerrada: false };
}

/** A exclusão de "esta e as próximas" ou de todas: a regra para de vez e a rotina não gera de novo. Na transação de quem exclui */
export async function encerrarNaExclusao(tx: Prisma.TransactionClient, p: { empresaId: string; id: string; motivo: string; usuarioId?: string | null; excluidas: number }) {
  const { count } = await tx.contaPagarRecorrencia.updateMany({
    where: { id: p.id, empresaId: p.empresaId, situacao: { not: "ENCERRADA" } },
    data: { situacao: "ENCERRADA", encerradaEm: new Date(), encerramentoMotivo: p.motivo },
  });
  if (!count) return;
  const regra = await tx.contaPagarRecorrencia.findUniqueOrThrow({ where: { id: p.id, empresaId: p.empresaId } });
  await naTrilha(regra, p.usuarioId, "Encerrou a despesa recorrente", [`Contas excluídas: ${p.excluidas}`, `Motivo: ${p.motivo}`], regra, tx);
}

/** Quem mexeu na repetição: a de folha vai para o grupo da folha, que pede a permissão Folha para ler */
async function naTrilha(
  regra: Awaited<ReturnType<typeof buscarRegra>>, usuarioId: string | null | undefined, acao: string, mudancas: string[] = [], antes = regra, tx?: Prisma.TransactionClient,
) {
  const ehFolha = await ehRepeticaoDeFolha(regra.empresaId);
  const folha = ehFolha(regra) || ehFolha(antes);
  await registrarTrilha({ empresaId: regra.empresaId, usuarioId, grupo: folha ? "FOLHA" : "DESPESA", acao, nome: regra.descricao, mudancas }, tx);
}

const termino = (r: { fimAno: number | null; fimMes: number | null; ocorrencias: number | null }) =>
  r.ocorrencias ? `${r.ocorrencias} vezes` : r.fimAno && r.fimMes ? `até ${String(r.fimMes).padStart(2, "0")}/${r.fimAno}` : "sem fim";

async function buscarRegra(empresaId: string, id: string) {
  const regra = await prisma.contaPagarRecorrencia.findFirst({ where: { id, empresaId } });
  if (!regra) throw new ErroRecorrencia("Despesa recorrente não encontrada. Atualize a página.", 404);
  return regra;
}

/** Edita a REGRA (sem escopo: vale para as ocorrências futuras em aberto, que são regeradas). */
export async function atualizarRecorrencia(empresaId: string, id: string, d: Partial<DadosRecorrencia>, usuarioId?: string | null) {
  const regra = await buscarRegra(empresaId, id);
  if (regra.situacao === "ENCERRADA") throw new ErroRecorrencia(MSG_ENCERRADA, 409);

  await prisma.contaPagarRecorrencia.update({
    where: { id },
    data: {
      ...(d.descricao !== undefined && { descricao: d.descricao.trim() }),
      ...(d.favorecidoNome !== undefined && { favorecidoNome: d.favorecidoNome.trim() }),
      ...(d.fornecedorId !== undefined && { fornecedorId: d.fornecedorId }),
      ...(d.tecnicoId !== undefined && { tecnicoId: d.tecnicoId }),
      ...(d.categoriaId !== undefined && { categoriaId: d.categoriaId }),
      ...(d.centroCustoId !== undefined && { centroCustoId: d.centroCustoId }),
      ...(d.formaPagamento !== undefined && { formaPagamento: (d.formaPagamento || null) as never }),
      ...(d.contaBancariaId !== undefined && { contaBancariaId: d.contaBancariaId || null }),
      ...(d.observacao !== undefined && { observacao: d.observacao || null }),
      ...(d.codigoReferencia !== undefined && { codigoReferencia: d.codigoReferencia?.trim() || null }),
      ...(d.passoMeses !== undefined && { passoMeses: d.passoMeses }),
      ...(d.diaVencimento !== undefined && { diaVencimento: d.diaVencimento }),
      ...(d.ajusteDiaNaoUtil !== undefined && { ajusteDiaNaoUtil: d.ajusteDiaNaoUtil || "MANTER" }),
      ...(d.valor !== undefined && { valor: d.valor }),
      ...(d.valorEstimado !== undefined && { valorEstimado: d.valorEstimado }),
      ...(d.fimAno !== undefined && { fimAno: d.fimAno }),
      ...(d.fimMes !== undefined && { fimMes: d.fimMes }),
      ...(d.ocorrencias !== undefined && { ocorrencias: d.ocorrencias }),
    },
  });

  // As futuras em aberto acompanham a regra nova; as pagas e as passadas ficam como estão
  const atualizada = await buscarRegra(empresaId, id);
  const mudancas = [
    ...diferencas([
      { key: "descricao", label: "Descrição" }, { key: "favorecidoNome", label: "Favorecido" }, { key: "valor", label: "Valor", formato: "moeda" },
      { key: "diaVencimento", label: "Dia do vencimento" }, { key: "passoMeses", label: "Repete a cada (meses)" },
    ], regra, atualizada),
    mudou("Término", termino(regra), termino(atualizada)) ?? "",
    regra.categoriaId !== atualizada.categoriaId ? "Categoria alterada" : "",
    regra.centroCustoId !== atualizada.centroCustoId ? "Centro de custo alterado" : "",
    regra.contaBancariaId !== atualizada.contaBancariaId ? "Conta bancária alterada" : "",
  ].filter(Boolean);
  // Folha antes OU depois: fica no grupo da folha
  if (mudancas.length) await naTrilha(atualizada, usuarioId, "Alterou a despesa recorrente", mudancas, regra);
  const contas = await contasDaRecorrencia(id);
  const alvo = competenciaCorrente();
  const futuras = futurasEmAberto(contas, alvo);
  for (const c of futuras) await aplicarRegraNaConta(atualizada, c);
  // término pode ter andado para a frente: gera o que passou a caber
  const geradas = await gerarContasDaRecorrencia(id);
  // término pode ter encolhido: o que ficou fora da regra sai do caminho
  const fora = await ocorrenciasForaDaRegra(atualizada, alvo);
  const canceladas = await cancelarContas(empresaId, fora, "Fora do período da despesa recorrente: ocorrência cancelada.", { usuarioId });
  return { atualizadas: futuras.length, geradas, canceladas };
}

/**
 * A competência ainda cabe na regra (o término pode ter encurtado, ou o passo mudado)? A de antes do início cabe: o
 * início anda com o "esta e as próximas", e o que ficou para trás segue como estava. Por dia ou semana não há
 * competência na conta, e a regra nasce inteira: cabe sempre.
 */
function dentroDoPeriodo(regra: Awaited<ReturnType<typeof buscarRegra>>, hoje: Competencia) {
  const r = { ...regra, situacao: "ATIVA" } as unknown as RegraRecorrencia;
  const validas = new Set(competenciasDaRegra(r, limiteDaGeracao(r, hoje, HORIZONTE_MESES)).map((c) => `${c.ano}-${c.mes}`));
  const inicio = { ano: regra.inicioAno, mes: regra.inicioMes };
  return (c: { refAno: number | null; refMes: number | null }) =>
    !c.refAno || !c.refMes || competenciaAntes({ ano: c.refAno, mes: c.refMes }, inicio) || validas.has(`${c.refAno}-${c.refMes}`);
}

/** As contas em aberto cuja competência a regra não gera mais */
async function ocorrenciasForaDaRegra(regra: Awaited<ReturnType<typeof buscarRegra>>, hoje: Competencia) {
  const dentro = dentroDoPeriodo(regra, hoje);
  return futurasEmAberto(await contasDaRecorrencia(regra.id), hoje).filter((c) => !dentro(c)).map((c) => c.id);
}

/** Copia para a conta o que a regra manda (valor, vencimento, descrição e os herdados). */
async function aplicarRegraNaConta(
  regra: Awaited<ReturnType<typeof buscarRegra>>, c: { id: string; refAno: number | null; refMes: number | null; recorrenciaNumero: number | null },
) {
  const contaId = c.id;
  const valor = Number(regra.valor);
  const venc = vencimentoNaSerie(regra, c, regra.diaVencimento);
  await prisma.contaPagar.update({
    where: { id: contaId },
    data: {
      // A repetição do módulo comum tem a descrição como foi digitada, sem o mês
      descricao: regra.frequencia || !c.refAno || !c.refMes ? regra.descricao : descricaoDaOcorrencia(regra.descricao, c.refAno, c.refMes),
      valorTotal: valor,
      saldoRestante: valor,
      valorEstimado: regra.valorEstimado,
      ...(venc && { dataVencimento: venc }),
      ...dadosHerdados(regra),
    },
  });
  // Com rateio, a categoria e o centro são os da maior linha, no valor novo
  await acompanharValorNoRateioPagar(prisma, { empresaId: regra.empresaId, contaId, novoTotal: valor });
}

/* ───────── editar uma OCORRÊNCIA com escopo ───────── */

export interface MudancaDaOcorrencia {
  valorTotal?: number;
  dataVencimento?: Date | null;
  /** Regra antiga sem fim: o término, contando esta conta (P4, sempre com fim). Obrigatório nela */
  ocorrencias?: number;
}

/**
 * O vencimento de uma ocorrência da regra com outro dia: o mês em que ELA vence não muda. A competência pode ser de outro
 * mês (a energia de janeiro que vence em fevereiro), então na repetição do módulo comum o mês vem do 1º vencimento e do
 * número da ocorrência; nas regras de antes, a competência é o mês do vencimento. Por dia ou semana, não há dia fixo.
 */
function vencimentoNaSerie(
  regra: Awaited<ReturnType<typeof buscarRegra>>, c: { refAno: number | null; refMes: number | null; recorrenciaNumero: number | null }, diaVencimento: number,
): Date | undefined {
  if (!c.refAno || !c.refMes) return undefined;
  const ajusteDiaNaoUtil = (regra.ajusteDiaNaoUtil ?? "MANTER") as RegraComFim["ajusteDiaNaoUtil"];
  if (regra.frequencia && regra.primeiroVencimento && c.recorrenciaNumero) {
    return new Date(vencimentoDaOcorrenciaN({
      unidade: regra.frequencia as RegraComFim["unidade"], passo: regra.passo ?? 1, diaVencimento, ajusteDiaNaoUtil, primeiroVencimento: chaveDiaCivil(regra.primeiroVencimento),
    }, c.recorrenciaNumero));
  }
  return vencimentoDaOcorrencia({ diaVencimento, ajusteDiaNaoUtil: regra.ajusteDiaNaoUtil ?? "MANTER" }, c.refAno, c.refMes);
}

/**
 * Edita a conta gerada com o alcance escolhido:
 *  - "ESTA": só aquela conta (ajuste pontual do mês);
 *  - "ESTA_E_PROXIMAS": muda a REGRA daqui para a frente (valor e dia do vencimento) e repassa às
 *    contas futuras que ainda estão em aberto.
 * Em nenhum dos dois uma conta paga, parcialmente paga ou cancelada é tocada (só a cancelada pela pausa acompanha).
 */
export async function editarOcorrenciaComEscopo(
  empresaId: string, contaId: string, escopo: EscopoEdicao, pedido: MudancaDaOcorrencia, usuarioId?: string | null,
) {
  const conta = await prisma.contaPagar.findFirst({ where: { id: contaId, empresaId } });
  if (!conta) throw new ErroRecorrencia("Conta não encontrada. Atualize a página.", 404);
  if (!conta.recorrenciaId) throw new ErroRecorrencia("Esta conta não é de uma despesa recorrente.", 400);
  const alvo = { id: conta.id, refAno: conta.refAno, refMes: conta.refMes, recorrenciaNumero: conta.recorrenciaNumero, status: conta.status, valorPago: Number(conta.valorPago) };
  if (!ocorrenciaEditavel(alvo)) throw new ErroRecorrencia(MSG_CONTA_PAGA, 409);
  // A tela manda o vencimento mesmo quando só o valor mudou: a data igual não é mudança, e as próximas ficam com a delas
  const mesmaData = !!pedido.dataVencimento && !!conta.dataVencimento && chaveDiaCivil(pedido.dataVencimento) === chaveDiaCivil(conta.dataVencimento);
  const mudanca = mesmaData ? { ...pedido, dataVencimento: undefined } : pedido;

  const regra = await buscarRegra(empresaId, conta.recorrenciaId);
  const contas = await contasDaRecorrencia(conta.recorrenciaId);
  // Regra pausada: as próximas que a pausa cancelou mudam junto (continuam canceladas) e voltam certas ao retomar
  const daPausa = (c: (typeof contas)[number]) => regra.situacao === "PAUSADA" && c.status === "CANCELADO" && !!c.observacao?.endsWith(MSG_PAUSADA);
  const lista = contas.map((c) => ({
    id: c.id, refAno: c.refAno, refMes: c.refMes, recorrenciaNumero: c.recorrenciaNumero, status: daPausa(c) ? "PENDENTE" : c.status, valorPago: Number(c.valorPago),
  }));
  const alcance = ocorrenciasDoEscopo(lista, alvo, escopo);
  // Conferido antes de mexer na regra: a ocorrência de um mês fechado não muda
  const fechadas = await mesFechadoDasContas(empresaId, "pagar", alcance.map((c) => c.id));
  if (fechadas.size) throw new ErroMesFechado([...fechadas.values()]);
  let terminoNovo = false;

  // A regra e as contas mudam juntas: ou tudo, ou nada
  await prisma.$transaction(async (tx) => {
    if (escopo === "ESTA_E_PROXIMAS" && conta.refAno && conta.refMes) {
      if (regra.situacao === "ENCERRADA") throw new ErroRecorrencia(MSG_ENCERRADA, 409);
      // Sempre com fim (P4): a regra antiga sem fim, mexida daqui para a frente, ganha o término
      const semFim = regraSemFim(regra);
      if (semFim && !ocorrenciasValidas(mudanca.ocorrencias)) throw new ErroRecorrencia(MSG_TERMINO_INVALIDO, 400);
      // O dia civil gravado (meia-noite UTC), sem depender do fuso do servidor
      const dia = mudanca.dataVencimento ? mudanca.dataVencimento.getUTCDate() : regra.diaVencimento;
      const mudancas = regraDoEscopo(regra as unknown as RegraRecorrencia, { ano: conta.refAno, mes: conta.refMes }, {
        ...(mudanca.valorTotal !== undefined && { valor: mudanca.valorTotal }),
        diaVencimento: dia,
      });
      await tx.contaPagarRecorrencia.update({
        where: { id: regra.id },
        data: {
          ...(mudancas.valor !== undefined && { valor: mudancas.valor }),
          ...(mudancas.diaVencimento !== undefined && { diaVencimento: mudancas.diaVencimento }),
          inicioAno: mudancas.inicioAno,
          inicioMes: mudancas.inicioMes,
          ...(mudancas.ocorrencias !== undefined && { ocorrencias: mudancas.ocorrencias }),
          // contado a partir desta conta, que passa a ser o início da regra
          ...(semFim && { ocorrencias: mudanca.ocorrencias }),
        },
      });
      terminoNovo = semFim;
    }

    for (const c of alcance) {
      const atual = contas.find((x) => x.id === c.id)!;
      const venc = c.id === conta.id ? mudanca.dataVencimento
        : mudanca.dataVencimento ? vencimentoNaSerie(regra, atual, mudanca.dataVencimento.getUTCDate()) : undefined;
      const valor = mudanca.valorTotal ?? Number(atual.valorTotal);
      await tx.contaPagar.update({
        where: { id: c.id },
        data: {
          ...(mudanca.valorTotal !== undefined && { valorTotal: valor, saldoRestante: valor }),
          ...(venc !== undefined && { dataVencimento: venc, ...vencimentoOriginalAoTrocar(atual, venc) }),
        },
      });
      if (mudanca.valorTotal !== undefined) await acompanharValorNoRateioPagar(tx, { empresaId, contaId: c.id, novoTotal: valor });
      // VENCIDO ↔ PENDENTE acompanha a data nova
      if (venc !== undefined) await recalcularContaPagar(c.id, tx);
      if (c.id === conta.id) continue; // o evento da própria conta é o da edição (a rota)
      const dia = (d: Date | null) => (d ? chaveDiaCivil(d) : null);
      const texto = descreverAlteracoes(
        { valor: Number(atual.valorTotal), dataVencimento: dia(atual.dataVencimento) }, { valor, ...(venc !== undefined && { dataVencimento: dia(venc) }) },
      );
      if (texto) await registrarEventoCP({ empresaId, contaPagarId: c.id, tipo: "EDITADA", usuarioId, detalhe: `Alterada junto com a ${conta.numero} (esta e as próximas em aberto): ${texto}` }, tx);
    }
  }, { timeout: 60_000, maxWait: 10_000 });
  if (terminoNovo && conta.recorrenciaId) {
    // O término novo: nasce o que passou a caber e sai do caminho o que ficou depois do fim
    const atualizada = await buscarRegra(empresaId, conta.recorrenciaId);
    await gerarContasDaRecorrencia(atualizada.id);
    await cancelarContas(empresaId, await ocorrenciasForaDaRegra(atualizada, competenciaCorrente()), "Fora do período da despesa recorrente: ocorrência cancelada.", { usuarioId });
  }
  return { alcancadas: alcance.length };
}

/* ───────── tornar uma conta avulsa em recorrente ───────── */

/** O rateio da conta, no valor da regra (null quando a conta não tem rateio ou o valor não dá para dividir) */
async function rateioParaRegra(contaId: string, valor: number, db: Db = prisma): Promise<LinhaRateio[] | null> {
  const linhas = await lerRateioPagar(db, contaId);
  if (!temRateio(linhas)) return null;
  const novas = distribuirRateio(linhas, valor);
  return motivoRateioInvalido(valor, novas) ? null : novas;
}

/**
 * Pega uma conta que já existe e a transforma na PRIMEIRA ocorrência de uma despesa recorrente:
 * a conta não é recriada (continua com o número, os pagamentos e o histórico dela) — ganha a regra,
 * a competência, e as próximas ocorrências nascem a partir dela.
 */
export async function tornarContaRecorrente(empresaId: string, contaId: string, d: Omit<DadosRecorrencia, "descricao" | "favorecidoNome" | "inicioAno" | "inicioMes"> & Partial<Pick<DadosRecorrencia, "descricao" | "favorecidoNome" | "inicioAno" | "inicioMes">>, usuarioId?: string | null) {
  return prisma.$transaction(async (tx) => {
    // A conta fica travada até o fim: dois pedidos juntos não criam duas regras (e as contas de cada uma)
    await tx.$executeRaw`SELECT id FROM contas_pagar WHERE id = ${contaId} AND empresa_id = ${empresaId} FOR UPDATE`;
    const conta = await tx.contaPagar.findFirst({ where: { id: contaId, empresaId }, include: { pagamentos: PAGAMENTOS_COM_ENCARGO } });
    if (!conta) throw new ErroRecorrencia("Conta não encontrada. Atualize a página.", 404);
    const valor = d.valor ?? valorLancadoPagar(conta);
    if (conta.recorrenciaId) throw new ErroRecorrencia(MSG_JA_RECORRENTE, 409);
    if (conta.status === "CANCELADO") throw new ErroRecorrencia("Conta cancelada não vira despesa recorrente.", 409);

    const base = conta.dataVencimento ?? hojeDiaCivil();
    const inicio = { ano: d.inicioAno ?? base.getUTCFullYear(), mes: d.inicioMes ?? base.getUTCMonth() + 1 };
    // O mês de referência da repetição pode mudar a competência da conta sem data própria
    const ref = { refAno: inicio.ano, refMes: inicio.mes };
    if (diaDaDespesa(conta).slice(0, 7) !== diaDaDespesa({ ...conta, ...ref }).slice(0, 7))
      await exigirMesAberto(tx, empresaId, [diaDaDespesa(conta), diaDaDespesa({ ...conta, ...ref })]);
    const { regra } = await criarRecorrenciaNa(tx, empresaId, {
      ...d,
      descricao: d.descricao ?? conta.descricao,
      favorecidoNome: d.favorecidoNome ?? conta.fornecedor,
      fornecedorId: d.fornecedorId ?? conta.fornecedorId,
      tecnicoId: d.tecnicoId ?? conta.tecnicoId,
      categoriaId: d.categoriaId ?? conta.categoriaId,
      centroCustoId: d.centroCustoId ?? conta.centroCustoId,
      formaPagamento: d.formaPagamento ?? conta.formaPagamento,
      contaBancariaId: d.contaBancariaId ?? conta.contaBancariaId,
      codigoReferencia: d.codigoReferencia ?? conta.codigoReferencia,
      // a conta com rateio repete o rateio (as linhas no valor da regra)
      rateio: d.rateio ?? await rateioParaRegra(conta.id, valor, tx),
      valor,
      inicioAno: inicio.ano,
      inicioMes: inicio.mes,
    }, usuarioId, (regraId) =>
      // A conta que já existia entra primeiro: é a 1ª ocorrência ("1/12"), mesmo com o mês dela já passado, e a geração
      // nem abre a mesma competência nem repete o número
      tx.contaPagar.update({
        where: { id: conta.id },
        data: { recorrenciaId: regraId, refAno: inicio.ano, refMes: inicio.mes, recorrenciaNumero: 1 },
      }));
    return { regra };
  }, { timeout: 60_000, maxWait: 10_000 });
}
