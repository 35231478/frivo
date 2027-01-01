/**
 * Reajuste anual do contrato (PR4, D8) no servidor: a lista "Reajustes a aplicar", o número do sino e as
 * três decisões (aplicar, adiar, dispensar). NADA aplica sozinho: só a pessoa (com "Contratos › Editar").
 *
 * Aplicar = numa transação com o contrato TRANCADO (FOR UPDATE):
 *  - confere que o aniversário ainda está pendente e que o valor do contrato é o que a pessoa viu;
 *  - grava a decisão no histórico (uma por contrato × ano: o índice único segura clique duplo/duas abas);
 *  - muda o valor do contrato.
 * Depois, a sincronização do PR1 leva o valor novo às previsões que ainda são só previsão, da 1ª cobrança do reajuste em
 * diante (`desdeDoReajuste`: a do aniversário, nunca um mês que já passou). Não é retroativo e não mexe no que já virou
 * cobrança (medição, boleto, recebimento) nem na parcela com valor combinado só para ela.
 *
 * Desfazer (CO-06, decisão do Edione): o reajuste aplicado volta atrás enquanto nenhuma cobrança saiu com o valor
 * reajustado. O valor (e os itens) do contrato voltam ao anterior, as previsões acompanham, o histórico guarda quem
 * desfez e quando, e o aniversário volta a ficar em aberto em "Reajustes a aplicar".
 */
import { itensDaCobranca, reajustarItens, type ItemContrato } from "@/lib/contratos/itens";
import { gravarItensDoContrato, itensDoContrato } from "@/lib/contratos/itens-server";
import { Prisma } from "@prisma/client";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { prisma } from "@/lib/prisma";
import { chaveDiaCivil, partesBR } from "@/lib/fuso";
import { sincronizarPrevisoesDoContrato } from "@/lib/financeiro-server";
import { valorProprioDaConta } from "@/lib/contratos/valor-parcela-server";
import {
  alcanceDoPercentual, anosDecididos, desdeDoAplicado as inicioDoAplicado, desdeDoReajuste, resumoReajustesLigados, sugestaoReajuste, textoCompetencia, textoPercentual, valorReajustado,
  type Competencia, type ContratoReajuste, type HojeReajuste, type PreparoReajuste, type ResumoReajustesLigados, type SugestaoReajuste,
} from "@/lib/contratos/reajuste";
import { valorTotalDaVigencia, type PercentualAvulso } from "@/lib/contratos/renovacao";
import type { BaseDoPercentual } from "@/lib/contratos/atualizar";
import { formatarData, formatarMoeda } from "@/lib/utils";

export class ErroReajuste extends Error {
  constructor(message: string, public status = 409) { super(message); }
}

export const hojeReajuste = (agora = new Date()): HojeReajuste => {
  const p = partesBR(agora);
  return { ano: p.ano, mes: p.mes + 1, dia: p.dia };
};

type Db = Prisma.TransactionClient | typeof prisma;

const CAMPOS = {
  id: true, numero: true, status: true, dataInicio: true, dataFim: true, periodicidade: true, intervaloMeses: true, nfseReferencia: true, valorMensal: true, reajusteAtivo: true, reajusteIndice: true,
  reajustePercentual: true, reajusteMesAniversario: true, reajusteDataBase: true, reajusteNotificar: true, reajusteNotificarDias: true, reajusteAdiadoAte: true, reajusteExigeAceite: true,
  descontoTipo: true, desconto: true, servicoId: true,
  itens: { orderBy: [{ ordem: "asc" }, { criadoEm: "asc" }] },
  reajustesPreparo: true,
} satisfies Prisma.ContratoSelect;
type ContratoLido = Prisma.ContratoGetPayload<{ select: typeof CAMPOS }>;

export type LinhaReajuste = SugestaoReajuste & {
  contratoId: string; numero: string; cliente: string;
};

/** Os anos de aniversário já decididos (aplicado ou dispensado), por contrato */
async function decididosPorContrato(db: Db, contratoIds: string[]) {
  const decisoes = contratoIds.length
    ? await db.reajusteContrato.findMany({ where: { contratoId: { in: contratoIds }, anoReferencia: { not: null } }, select: { contratoId: true, anoReferencia: true, mesReferencia: true, itensAntes: true } })
    : [];
  const mapa = new Map<string, number[]>();
  for (const d of decisoes) mapa.set(d.contratoId, [...(mapa.get(d.contratoId) ?? []), ...anosDecididos([d])]);
  return mapa;
}

/**
 * As competências já cobradas de cada contrato, do ano passado em diante: a conta que deixou de ser só previsão (medição,
 * mesmo em rascunho; a receber; recebida; boleto emitido; parcelada) ou a medição do contrato. O reajuste não as alcança.
 */
export async function competenciasCobradas(db: Db, contratoIds: string[], hoje: HojeReajuste): Promise<Map<string, Competencia[]>> {
  const mapa = new Map<string, Competencia[]>();
  if (!contratoIds.length) return mapa;
  const [contas, medicoes] = await Promise.all([
    db.contaReceber.findMany({
      where: {
        contratoId: { in: contratoIds }, refAno: { gte: hoje.ano - 1 }, refMes: { not: null }, excluidaEm: null, status: { not: "CANCELADO" },
        OR: [{ status: { not: "PREVISTO" } }, { medicaoId: { not: null } }, { lancamentoId: { not: null } }, { boletoStatus: "EMITIDO" }],
      },
      select: { contratoId: true, refAno: true, refMes: true },
    }),
    db.medicao.findMany({
      where: { contratoId: { in: contratoIds }, ano: { gte: hoje.ano - 1 }, mes: { not: null }, tipo: { not: "ADICIONAL" }, status: { not: "CANCELADA" } },
      select: { contratoId: true, ano: true, mes: true },
    }),
  ]);
  for (const x of [...contas.map((c) => ({ id: c.contratoId!, ano: c.refAno!, mes: c.refMes! })), ...medicoes.map((m) => ({ id: m.contratoId!, ano: m.ano!, mes: m.mes! }))]) {
    const lista = mapa.get(x.id) ?? [];
    if (!lista.some((m) => m.ano === x.ano && m.mes === x.mes)) lista.push({ ano: x.ano, mes: x.mes });
    mapa.set(x.id, lista);
  }
  return mapa;
}

const dia = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const numero = (v: unknown) => (v == null ? null : Number(v));
/** O contrato lido do banco como a regra pura o quer (o valor novo é o que os itens somam) */
export const contratoDaRegra = (c: ContratoLido, cobradas?: Competencia[]): ContratoReajuste => ({
  ...c, cobradas, itens: itensDaCobranca(c), desconto: { tipo: c.descontoTipo, valor: numero(c.desconto) },
  preparos: c.reajustesPreparo.map((p): PreparoReajuste => ({
    ano: p.anoReferencia, indice: p.indice, percentual: numero(p.percentual),
    cartaEm: p.cartaEm?.toISOString() ?? null, cartaEmail: p.cartaEmail, cartaValorNovo: numero(p.cartaValorNovo),
    aceiteEm: dia(p.aceiteEm), aceiteNome: p.aceiteNome, aceiteValorNovo: numero(p.aceiteValorNovo),
  })),
});

/**
 * "Reajustes a aplicar": pendentes primeiro, depois os que vêm chegando e os adiados. Entram todos os contratos ativos
 * com o reajuste anual ligado, por qualquer índice (o "Sem reajuste" só com o percentual já informado). `ids`: só estes (a carta).
 */
export async function listarReajustes(empresaId: string, agora = new Date(), ids?: string[]): Promise<LinhaReajuste[]> {
  const hoje = hojeReajuste(agora);
  const contratos = await prisma.contrato.findMany({
    where: { empresaId, status: "ATIVO", ...(ids ? { id: { in: ids } } : {}) },
    select: { ...CAMPOS, cliente: { select: { nome: true, nomeFantasia: true } } },
    orderBy: { numero: "asc" },
  });
  const todos = contratos.map((c) => c.id);
  const [decididos, cobradas] = await Promise.all([decididosPorContrato(prisma, todos), competenciasCobradas(prisma, todos, hoje)]);
  const ordem = { PENDENTE: 0, EM_BREVE: 1, ADIADO: 2 } as const;
  return contratos
    .map((c) => {
      const s = sugestaoReajuste(contratoDaRegra(c, cobradas.get(c.id)), decididos.get(c.id) ?? [], hoje);
      return s ? { ...s, contratoId: c.id, numero: c.numero, cliente: nomeExibido(c.cliente) } : null;
    })
    .filter((l): l is LinhaReajuste => !!l)
    .sort((a, b) => Number(a.semRegra) - Number(b.semRegra) || ordem[a.situacao] - ordem[b.situacao]
      || a.aniversario.ano - b.aniversario.ano || a.aniversario.mes - b.aniversario.mes || a.numero.localeCompare(b.numero, "pt-BR", { numeric: true }));
}

/** Para a tela vazia: quantos contratos ativos têm o reajuste ligado e qual o próximo aniversário */
export async function resumoDosReajustesLigados(empresaId: string, agora = new Date()): Promise<ResumoReajustesLigados> {
  const contratos = await prisma.contrato.findMany({
    where: { empresaId, status: "ATIVO", reajusteAtivo: true },
    select: { numero: true, status: true, dataInicio: true, valorMensal: true, reajusteAtivo: true, reajusteIndice: true, reajustePercentual: true, reajusteMesAniversario: true, reajusteDataBase: true },
  });
  return resumoReajustesLigados(contratos, hojeReajuste(agora));
}

/** O número do sino: só os pendentes com reajuste ligado (adiado, "vem chegando" e sem reajuste não tocam o sino) */
export async function contarReajustesPendentes(empresaId: string, agora = new Date()) {
  const contratos = await prisma.contrato.findMany({
    where: { empresaId, status: "ATIVO", reajusteAtivo: true },
    select: { id: true, status: true, dataInicio: true, valorMensal: true, reajusteAtivo: true, reajusteIndice: true, reajustePercentual: true, reajusteMesAniversario: true, reajusteDataBase: true, reajusteAdiadoAte: true },
  });
  const decididos = await decididosPorContrato(prisma, contratos.map((c) => c.id));
  const hoje = hojeReajuste(agora);
  return contratos.filter((c) => sugestaoReajuste(c, decididos.get(c.id) ?? [], hoje)?.situacao === "PENDENTE").length;
}

type Acao =
  /** `valorNovoEsperado`: o valor da prévia; se a conta de agora der outro, recusa */
  | { acao: "APLICAR"; ano: number; valorEsperado: number; valorNovoEsperado?: number }
  | { acao: "ADIAR"; ano: number; dias: number }
  | { acao: "DISPENSAR"; ano: number; motivo?: string | null };

/** A sugestão do contrato agora, trancado; erro se o aniversário pedido não está mais em aberto */
export async function sugestaoTrancada(tx: Prisma.TransactionClient, empresaId: string, contratoId: string, ano: number, agora: Date, fimAnterior: string | null = null) {
  const [trava] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM contratos WHERE id = ${contratoId} AND empresa_id = ${empresaId} FOR UPDATE`;
  if (!trava) throw new ErroReajuste("Contrato não encontrado. Atualize a página.", 404);
  const c = await tx.contrato.findUniqueOrThrow({ where: { id: contratoId }, select: CAMPOS });
  if (c.status !== "ATIVO" || !(Number(c.valorMensal) > 0)) throw new ErroReajuste("O contrato não está ativo ou está sem valor: não há o que reajustar.");
  const hoje = hojeReajuste(agora);
  const cobradas = (await competenciasCobradas(tx, [contratoId], hoje)).get(contratoId);
  const regra = contratoDaRegra(c, cobradas), anos = (await decididosPorContrato(tx, [contratoId])).get(contratoId) ?? [];
  const s = sugestaoReajuste(regra, anos, hoje);
  if (!s || s.aniversario.ano !== ano) throw new ErroReajuste("Este reajuste não está mais em aberto (alguém já decidiu ou o contrato mudou). Atualize a tela.");
  return { c, s, naRenovacao: fimAnterior ? alcanceDoPercentual(regra, anos, hoje, fimAnterior) : null };
}

/** Por que o reajuste ainda não pode ser aplicado (null = pode) */
function impedimento(s: SugestaoReajuste): string | null {
  if (s.falta === "PERCENTUAL") return "Informe o percentual do reajuste antes de aplicar.";
  if (s.falta === "RENOVACAO") return "O contrato termina antes da primeira cobrança com o valor novo: renove o contrato primeiro.";
  if (s.falta === "ACEITE") return "Este contrato pede o aceite do cliente: registre o aceite antes de aplicar.";
  if (!s.aplicavel) return `O aniversário é em ${textoCompetencia(s.aniversario)}: o reajuste pode ser aplicado a partir do mês anterior.`;
  return null;
}

/** `fimAnterior`: veio junto da renovação, e o valor novo começa na vigência nova (a que vem depois deste fim) */
export async function decidirReajuste(empresaId: string, contratoId: string, a: Acao, usuarioId: string, agora = new Date(), fimAnterior: string | null = null) {
  if (a.acao === "ADIAR") {
    return prisma.$transaction(async (tx) => {
      const { s } = await sugestaoTrancada(tx, empresaId, contratoId, a.ano, agora);
      if (s.situacao === "EM_BREVE") throw new ErroReajuste("O aniversário ainda não chegou: não há o que adiar.");
      const h = hojeReajuste(agora);
      const ate = new Date(Date.UTC(h.ano, h.mes - 1, h.dia + a.dias));
      await tx.contrato.update({ where: { id: contratoId }, data: { reajusteAdiadoAte: ate } });
      return { situacao: "ADIADO" as const, adiadoAte: ate.toISOString().slice(0, 10) };
    });
  }

  if (a.acao === "DISPENSAR") {
    return prisma.$transaction(async (tx) => {
      const { c, s } = await sugestaoTrancada(tx, empresaId, contratoId, a.ano, agora);
      await tx.reajusteContrato.create({
        data: {
          empresaId, contratoId, indice: s.indice ?? "PERCENTUAL_FIXO", percentual: s.percentual, valorAnterior: s.valorAtual, valorNovo: s.valorAtual,
          anoReferencia: s.aniversario.ano, mesReferencia: s.aniversario.mes, situacao: "DISPENSADO", usuarioId, motivo: a.motivo?.trim() || null, data: agora,
        },
      });
      await tx.contrato.update({ where: { id: c.id }, data: { reajusteAdiadoAte: null } });
      return { situacao: "DISPENSADO" as const };
    }).catch(duplicado);
  }

  // APLICAR
  const feito = await prisma.$transaction(async (tx) => {
    const { s, naRenovacao } = await sugestaoTrancada(tx, empresaId, contratoId, a.ano, agora, fimAnterior);
    const motivo = impedimento(s);
    if (motivo) throw new ErroReajuste(motivo);
    const outro = (x: number, y: number) => Math.round(x * 100) !== Math.round(y * 100);
    if (outro(s.valorAtual, a.valorEsperado)) {
      throw new ErroReajuste(`O valor do contrato mudou (agora ${formatarMoeda(s.valorAtual)}). Atualize a tela e confira o reajuste.`);
    }
    if (a.valorNovoEsperado != null && outro(s.valorNovo, a.valorNovoEsperado)) {
      throw new ErroReajuste(`O valor novo mudou (agora ${formatarMoeda(s.valorNovo)}). Atualize a tela e confira o reajuste.`);
    }
    const { antes, valorNovo } = await gravarReajuste(tx, empresaId, contratoId, {
      indice: s.indice ?? "PERCENTUAL_FIXO", percentual: s.percentual, valorAtual: s.valorAtual, aniversario: s.aniversario, usuarioId, agora, desde: naRenovacao?.desde,
      motivo: s.aceite ? `Aceite do cliente em ${formatarData(s.aceite.em)}${s.aceite.nome ? `, por ${s.aceite.nome}` : ""}.` : null,
    });
    return { antes, percentual: s.percentual, valorAtual: s.valorAtual, valorNovo, valeDesde: naRenovacao ? naRenovacao.valeDesde : s.valeDesde, desde: naRenovacao?.desde ?? desdeDoReajuste(antes, s.aniversario, hojeReajuste(agora)) };
  }).catch(duplicado);
  return depoisDoReajuste(contratoId, feito, usuarioId, agora);
}

/** O valor total da vigência acompanha o valor novo (a mesma conta do Salvar e do Renovar); sem término, fica como está */
function totalComValor(c: { dataInicio: Date; dataFim: Date | null; periodicidade: string; intervaloMeses: number | null }, valor: number) {
  const valorTotal = valorTotalDaVigencia(valor, chaveDiaCivil(c.dataInicio), c.dataFim ? chaveDiaCivil(c.dataFim) : null, c);
  return valorTotal != null ? { valorTotal } : {};
}

/** Grava o reajuste e o valor novo do contrato (trancado). `aniversario` null = o percentual avulso, sem aniversário */
async function gravarReajuste(tx: Prisma.TransactionClient, empresaId: string, contratoId: string, x: {
  indice: string; percentual: number; valorAtual: number; aniversario: Competencia | null; motivo: string | null; usuarioId: string; agora: Date;
  /** Só no que vem junto da renovação: a 1ª competência com o valor novo */
  desde?: Competencia;
}) {
  const antes = await tx.contrato.findUniqueOrThrow({ where: { id: contratoId } });
  // Contratos (itens, 15/12): o valor é a soma dos itens − desconto — o percentual vai para cada item (e para o
  // desconto em R$), e o valor novo é o que os itens somam (a prévia faz a mesma conta: valorNovoDe)
  const gravados = await itensDoContrato(tx, contratoId);
  const desconto = { tipo: antes.descontoTipo, valor: numero(antes.desconto) };
  const itensAtuais = itensDaCobranca({ ...antes, itens: gravados });
  const r = reajustarItens(itensAtuais, desconto, valorReajustado(x.valorAtual, x.percentual));
  const itensAntes: ItensAntes = { itens: gravados.length ? itensAtuais : [], desconto: desconto.valor, ...(x.desde && { desde: { ano: x.desde.ano, mes: x.desde.mes } }) };
  await tx.reajusteContrato.create({
    data: {
      empresaId, contratoId, indice: x.indice, percentual: x.percentual, valorAnterior: x.valorAtual, valorNovo: r.liquido,
      anoReferencia: x.aniversario?.ano ?? null, mesReferencia: x.aniversario?.mes ?? null, situacao: "APLICADO", usuarioId: x.usuarioId, data: x.agora, itensAntes, motivo: x.motivo,
    },
  });
  await gravarItensDoContrato(tx, contratoId, r.itens);
  await tx.contrato.update({
    where: { id: contratoId },
    data: { valorMensal: r.liquido, ...totalComValor(antes, r.liquido), ...(r.desconto.tipo === "VALOR" ? { desconto: r.desconto.valor } : {}), ...(x.aniversario ? { reajusteAdiadoAte: null } : {}) },
  });
  return { antes, valorNovo: r.liquido };
}

/**
 * As previsões que ainda são só previsão acompanham, da 1ª cobrança do reajuste em diante, com evento na linha do tempo
 * (o reajuste já está gravado: uma falha aqui não pode virar erro 500 para quem aplicou). Devolve o texto do aviso.
 */
async function depoisDoReajuste(contratoId: string, feito: {
  antes: Awaited<ReturnType<typeof gravarReajuste>>["antes"]; percentual: number; valorAtual: number; valorNovo: number; valeDesde: Competencia | null; desde: Competencia;
}, usuarioId: string, agora: Date) {
  const sinc = await sincronizarPrevisoesDoContrato(contratoId, feito.antes, usuarioId, { desde: feito.desde }).catch((e) => {
    console.error("[reajuste] previsões não sincronizadas", contratoId, e);
    return { atualizadas: 0, canceladas: 0, preservadas: 0 };
  });
  const partes = [`Reajuste de ${textoPercentual(feito.percentual)} aplicado: ${formatarMoeda(feito.valorAtual)} → ${formatarMoeda(feito.valorNovo)}.`];
  if (feito.valeDesde && indiceDe(feito.valeDesde) > indiceDe(hojeReajuste(agora))) partes.push(`Vale a partir da cobrança de ${textoCompetencia(feito.valeDesde)}.`);
  if (sinc.preservadas) partes.push(sinc.preservadas === 1 ? "1 parcela com valor combinado ficou como estava." : `${sinc.preservadas} parcelas com valor combinado ficaram como estavam.`);
  return {
    situacao: "APLICADO" as const,
    valorAnterior: feito.valorAtual, valorNovo: feito.valorNovo, previsoesAtualizadas: sinc.atualizadas, previsoesPreservadas: sinc.preservadas,
    valeDesde: feito.valeDesde, texto: partes.join(" "),
  };
}

// ───────────────────────── Percentual avulso (Renovar contrato, 23/12) ─────────────────────────

/**
 * Reajustar com um percentual digitado, fora do que estava previsto. Com o aniversário já em aberto (ou no mês que vem),
 * é ele que se decide, com este percentual: o ano não pede reajuste outra vez. Com menos de 12 meses, vale do primeiro
 * aniversário em diante. Depois disso, longe do aniversário, é um reajuste avulso: vale da cobrança deste mês em diante e
 * o aniversário seguinte continua valendo. Junto da renovação (`fimAnterior`), começa na vigência nova. O contrato que pede o aceite
 * do cliente segue pelo Reajustes. As regras do valor, dos itens, das previsões e do Desfazer são as mesmas.
 */
export async function reajustarComPercentual(empresaId: string, contratoId: string, e: PercentualAvulso, usuarioId: string, agora = new Date(), fimAnterior: string | null = null) {
  const feito = await prisma.$transaction(async (tx) => {
    const [trava] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM contratos WHERE id = ${contratoId} AND empresa_id = ${empresaId} FOR UPDATE`;
    if (!trava) throw new ErroReajuste("Contrato não encontrado. Atualize a página.", 404);
    const c = await tx.contrato.findUniqueOrThrow({ where: { id: contratoId }, select: CAMPOS });
    if (c.status !== "ATIVO" || !(Number(c.valorMensal) > 0)) throw new ErroReajuste("O contrato não está ativo ou está sem valor: não há o que reajustar.");
    if (c.reajusteExigeAceite) throw new ErroReajuste("Este contrato pede o aceite do cliente: reajuste em Contratos › Reajustes.");
    const valorAtual = Number(c.valorMensal);
    if (Math.round(valorAtual * 100) !== Math.round(e.valorEsperado * 100)) {
      throw new ErroReajuste(`O valor do contrato mudou (agora ${formatarMoeda(valorAtual)}). Atualize a tela e confira o reajuste.`);
    }
    const hoje = hojeReajuste(agora);
    const { aniversario, desde, valeDesde } = alcanceDoPercentual(
      contratoDaRegra(c, (await competenciasCobradas(tx, [contratoId], hoje)).get(contratoId)), (await decididosPorContrato(tx, [contratoId])).get(contratoId) ?? [], hoje, fimAnterior,
    );
    if (!valeDesde) throw new ErroReajuste("O contrato termina antes da primeira cobrança com o valor novo: renove o contrato primeiro.");
    const { antes, valorNovo } = await gravarReajuste(tx, empresaId, contratoId, { indice: e.indice, percentual: e.percentual, valorAtual, aniversario, motivo: null, usuarioId, agora, ...(fimAnterior && { desde }) });
    return { antes, percentual: e.percentual, valorAtual, valorNovo, valeDesde, desde };
  }).catch(duplicado);
  return depoisDoReajuste(contratoId, feito, usuarioId, agora);
}

/** A base da prévia de "Atualizar contratos" com percentual informado, por contrato. Só leitura; gravar é `reajustarComPercentual` */
export async function basesDoPercentual(empresaId: string, ids: string[], agora = new Date()): Promise<Map<string, BaseDoPercentual>> {
  const contratos = await prisma.contrato.findMany({ where: { empresaId, id: { in: ids } }, select: CAMPOS });
  const achados = contratos.map((c) => c.id), hoje = hojeReajuste(agora);
  const [cobradas, decididos] = await Promise.all([competenciasCobradas(prisma, achados, hoje), decididosPorContrato(prisma, achados)]);
  return new Map(contratos.map((c) => {
    const regra = contratoDaRegra(c, cobradas.get(c.id)), anos = decididos.get(c.id) ?? [];
    const { aniversario, valeDesde } = alcanceDoPercentual(regra, anos, hoje);
    const valorMensal = Number(c.valorMensal ?? 0);
    return [c.id, {
      valorMensal, itens: regra.itens ?? [], desconto: regra.desconto ?? { tipo: null, valor: null }, indice: c.reajusteAtivo ? c.reajusteIndice : null, aniversario,
      ...(c.dataFim && (({ aniversario: a, valeDesde: v }) => ({ aniversarioRenovando: a, valeDesdeRenovando: v }))(alcanceDoPercentual({ ...regra, status: "ATIVO", dataFim: null }, anos, hoje, chaveDiaCivil(c.dataFim)))),
      impede: !(valorMensal > 0) ? "SEM_VALOR" : c.reajusteExigeAceite ? "ACEITE" : c.status !== "ATIVO" ? "INATIVO" : !valeDesde ? "TERMINA" : null,
    }];
  }));
}

/** Os itens e o desconto do contrato antes do reajuste (itens vazio: o contrato não tinha item gravado) */
type ItensAntes = { itens: ItemContrato[]; desconto: number | null; desde?: Competencia };
const indiceDe = (c: Competencia) => c.ano * 12 + c.mes;

/** Outra decisão do mesmo aniversário entrou primeiro (índice único) */
function duplicado(e: unknown): never {
  if ((e as { code?: string })?.code === "P2002") throw new ErroReajuste("Este reajuste já foi decidido por outra pessoa. Atualize a tela.");
  throw e;
}

// ───────────────────────── Desfazer (CO-06) ─────────────────────────

type ReajusteAplicado = { contratoId: string; anoReferencia: number | null; mesReferencia: number | null; valorAnterior: unknown; data: Date; criadoEm: Date; itensAntes?: unknown };
type RegraDoContrato = { periodicidade: string | null; intervaloMeses: number | null; nfseReferencia: string | null };

/** De que competência em diante as cobranças levam o valor deste reajuste (o avulso, do mês em que foi aplicado) */
function desdeDoAplicado(r: ReajusteAplicado, c: RegraDoContrato): Competencia {
  const p = partesBR(r.data);
  return inicioDoAplicado(r, c) ?? { ano: p.ano, mes: p.mes + 1 };
}

/**
 * Saiu cobrança com o valor reajustado? Da 1ª competência do reajuste em diante: uma medição do contrato (ou a que levou
 * a previsão dele) criada DEPOIS do reajuste, ou uma conta que deixou de ser só previsão com valor diferente do anterior.
 * O mês cobrado antes de aplicar saiu no valor antigo: não impede desfazer. Canceladas e excluídas não contam.
 */
export async function saiuCobrancaComValorNovo(db: Db, r: ReajusteAplicado, c: RegraDoContrato) {
  const desde = desdeDoAplicado(r, c);
  const { contratoId } = r;
  // Da competência do reajuste em diante; a conta sem competência conta se nasceu depois do reajuste
  const daCompetencia = { OR: [{ refAno: { gt: desde.ano } }, { refAno: desde.ano, refMes: { gte: desde.mes } }, { refAno: null, criadoEm: { gte: r.criadoEm } }] };
  const contas = await db.contaReceber.findMany({
    where: {
      contratoId, excluidaEm: null, status: { not: "CANCELADO" }, AND: [daCompetencia, {
        OR: [{ status: { not: "PREVISTO" } }, { medicaoId: { not: null } }, { lancamentoId: { not: null } }, { boletoStatus: "EMITIDO" }],
      }],
    },
    select: { id: true, refAno: true, valor: true, medicao: { select: { criadoEm: true, status: true } } },
  });
  for (const conta of contas) {
    if (conta.medicao && conta.medicao.status !== "CANCELADA") {
      if (conta.medicao.criadoEm >= r.criadoEm) return true;
      continue;
    }
    if (conta.refAno == null) return true;
    if (Math.round(Number(conta.valor) * 100) === Math.round(Number(r.valorAnterior) * 100)) continue;
    if ((await valorProprioDaConta(db, conta.id)) != null) continue;
    return true;
  }
  const medicao = await db.medicao.findFirst({
    where: {
      contratoId, tipo: { not: "ADICIONAL" }, status: { notIn: ["RASCUNHO", "CANCELADA"] }, criadoEm: { gte: r.criadoEm },
      OR: [{ ano: { gt: desde.ano } }, { ano: desde.ano, mes: { gte: desde.mes } }],
    },
    select: { id: true },
  });
  return !!medicao;
}

/**
 * O reajuste do contrato que ainda se desfaz: o último aplicado (e não desfeito), com o contrato ainda no valor que
 * ele deu e nenhuma cobrança com o valor novo. Devolve o aniversário (o `ano` que o POST manda; null = avulso) ou null.
 */
export async function reajusteDesfazivel(empresaId: string, contratoId: string): Promise<{ id: string; ano: number | null } | null> {
  const contrato = await prisma.contrato.findFirst({ where: { id: contratoId, empresaId }, select: { valorMensal: true, periodicidade: true, intervaloMeses: true, nfseReferencia: true } });
  if (!contrato) return null;
  const r = await ultimoAplicado(prisma, contratoId);
  if (!r) return null;
  if (Math.round(Number(contrato.valorMensal ?? 0) * 100) !== Math.round(Number(r.valorNovo) * 100)) return null;
  if (await saiuCobrancaComValorNovo(prisma, r, contrato)) return null;
  return { id: r.id, ano: r.anoReferencia };
}

export type LinhaAplicado = {
  contratoId: string; numero: string; cliente: string; ano: number; aniversario: Competencia | null; indice: string; percentual: number;
  valorAnterior: number; valorNovo: number; aplicadoEm: string; porNome: string | null; desfazivel: boolean;
};

/** Quantos dias um reajuste aplicado fica na tela de Reajustes (depois, só no contrato) */
export const DIAS_APLICADOS = 60;

/** Os reajustes aplicados há pouco, com o Desfazer de cada um (ou não, quando já saiu cobrança com o valor novo) */
export async function listarAplicados(empresaId: string, agora = new Date()): Promise<LinhaAplicado[]> {
  const xs = await prisma.reajusteContrato.findMany({
    where: { empresaId, situacao: "APLICADO", desfeitoEm: null, anoReferencia: { not: null }, data: { gte: new Date(agora.getTime() - DIAS_APLICADOS * 86_400_000) } },
    include: { usuario: { select: { nome: true } }, contrato: { select: { numero: true, cliente: { select: { nome: true, nomeFantasia: true } } } } },
    orderBy: [{ data: "desc" }, { criadoEm: "desc" }],
    take: 200,
  });
  return Promise.all(xs.map(async (r) => ({
    contratoId: r.contratoId, numero: r.contrato.numero, cliente: nomeExibido(r.contrato.cliente),
    ano: r.anoReferencia!, aniversario: r.mesReferencia ? { ano: r.anoReferencia!, mes: r.mesReferencia } : null, indice: r.indice, percentual: Number(r.percentual),
    valorAnterior: Number(r.valorAnterior), valorNovo: Number(r.valorNovo), aplicadoEm: r.data.toISOString(), porNome: r.usuario?.nome ?? null,
    desfazivel: (await reajusteDesfazivel(empresaId, r.contratoId))?.id === r.id,
  })));
}

const ultimoAplicado = (db: Prisma.TransactionClient | typeof prisma, contratoId: string) => db.reajusteContrato.findFirst({
  // Sem aniversário: só o percentual avulso, que guarda os itens de antes (os registros antigos, sem eles, não se desfazem)
  where: { contratoId, situacao: "APLICADO", desfeitoEm: null, OR: [{ anoReferencia: { not: null } }, { itensAntes: { not: Prisma.DbNull } }] },
  orderBy: [{ data: "desc" }, { criadoEm: "desc" }],
});

export const MSG_REAJUSTE_COM_COBRANCA = "Já saiu cobrança com o valor reajustado: o reajuste não se desfaz mais.";

const mesmosItens = (a: readonly ItemContrato[], b: readonly ItemContrato[]) => a.length === b.length
  && a.every((x, i) => x.quantidade === b[i].quantidade && x.servicoId === b[i].servicoId && Math.round(x.valorUnitario * 100) === Math.round(b[i].valorUnitario * 100));

/** Desfazer o reajuste aplicado do aniversário `ano` (Contratos › Editar, a mesma permissão de aplicar) */
export async function desfazerReajuste(empresaId: string, contratoId: string, ano: number | null, usuario: { id: string; nome: string | null }, agora = new Date()) {
  const feito = await prisma.$transaction(async (tx) => {
    const [trava] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM contratos WHERE id = ${contratoId} AND empresa_id = ${empresaId} FOR UPDATE`;
    if (!trava) throw new ErroReajuste("Contrato não encontrado. Atualize a página.", 404);
    // CE-11: o dispensado por engano volta a sugerir; o valor do contrato não mudou, então só a decisão se desfaz
    const dispensado = ano == null ? null : await tx.reajusteContrato.findFirst({ where: { contratoId, situacao: "DISPENSADO", desfeitoEm: null, anoReferencia: ano }, select: { id: true } });
    if (dispensado) {
      await tx.reajusteContrato.update({ where: { id: dispensado.id }, data: { anoReferencia: null, anoDesfeito: ano, desfeitoEm: agora, desfeitoPorNome: usuario.nome?.trim() || null } });
      return null;
    }
    const r = await ultimoAplicado(tx, contratoId);
    if (!r || r.anoReferencia !== ano) throw new ErroReajuste(`Não há reajuste aplicado${ano ? ` de ${ano}` : ""} para desfazer (só o último aplicado se desfaz). Atualize a tela.`);
    const antes = await tx.contrato.findUniqueOrThrow({ where: { id: contratoId } });
    const valorAnterior = Number(r.valorAnterior);
    if (Math.round(Number(antes.valorMensal ?? 0) * 100) !== Math.round(Number(r.valorNovo) * 100)) {
      throw new ErroReajuste(`O valor do contrato mudou depois do reajuste (agora ${formatarMoeda(Number(antes.valorMensal ?? 0))}): o reajuste não se desfaz.`);
    }
    if (await saiuCobrancaComValorNovo(tx, r, antes)) throw new ErroReajuste(MSG_REAJUSTE_COM_COBRANCA);
    // Os itens (e o desconto em R$) voltam aos de antes, exatos; se alguém mexeu neles depois, na mesma proporção
    const gravados = await itensDoContrato(tx, contratoId);
    const atuais = itensDaCobranca({ ...antes, itens: gravados });
    const guardado = r.itensAntes as ItensAntes | null;
    const base = guardado && (guardado.itens.length ? guardado.itens : itensDaCobranca({ ...antes, valorMensal: valorAnterior, itens: [] }));
    const doReajuste = base && reajustarItens(base, { tipo: antes.descontoTipo, valor: guardado.desconto }, valorReajustado(valorAnterior, Number(r.percentual)));
    const v = doReajuste && mesmosItens(doReajuste.itens, atuais) && (doReajuste.desconto.valor ?? 0) === (numero(antes.desconto) ?? 0)
      ? { itens: guardado.itens, desconto: guardado.desconto, liquido: valorAnterior }
      : (() => {
        const x = reajustarItens(atuais, { tipo: antes.descontoTipo, valor: numero(antes.desconto) }, valorAnterior);
        return { itens: x.itens, desconto: x.desconto.valor, liquido: x.liquido };
      })();
    await gravarItensDoContrato(tx, contratoId, v.itens);
    await tx.contrato.update({
      where: { id: contratoId },
      data: { valorMensal: v.liquido, ...totalComValor(antes, v.liquido), ...(antes.descontoTipo === "VALOR" ? { desconto: v.desconto } : {}) },
    });
    await tx.reajusteContrato.update({
      where: { id: r.id },
      data: { anoReferencia: null, anoDesfeito: ano, desfeitoEm: agora, desfeitoPorNome: usuario.nome?.trim() || null },
    });
    return { antes, desde: desdeDoAplicado(r, antes), valorAnterior: v.liquido };
  });
  if (!feito) return { situacao: "DESFEITO" as const, texto: `Dispensa do reajuste de ${ano} desfeita: o reajuste volta a ser sugerido.` };
  const sinc = await sincronizarPrevisoesDoContrato(contratoId, feito.antes, usuario.id, { desde: feito.desde }).catch((e) => {
    console.error("[reajuste] previsões não sincronizadas ao desfazer", contratoId, e);
    return { atualizadas: 0, canceladas: 0, preservadas: 0 };
  });
  return {
    situacao: "DESFEITO" as const, valorAnterior: feito.valorAnterior, previsoesAtualizadas: sinc.atualizadas,
    texto: `Reajuste${ano ? ` de ${ano}` : ""} desfeito: o contrato volta a ${formatarMoeda(feito.valorAnterior)}.`,
  };
}
