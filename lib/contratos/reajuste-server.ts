/**
 * Reajuste anual do contrato (PR4, D8) no servidor: a lista "Reajustes a aplicar", o número do sino e as
 * três decisões (aplicar, adiar, dispensar). NADA aplica sozinho: só a pessoa (com "Contratos › Editar").
 *
 * Aplicar = numa transação com o contrato TRANCADO (FOR UPDATE):
 *  - confere que o aniversário ainda está pendente e que o valor do contrato é o que a pessoa viu;
 *  - grava a decisão no histórico (uma por contrato × ano: o índice único segura clique duplo/duas abas);
 *  - muda o valor do contrato.
 * Depois, a sincronização do PR1 leva o valor novo às previsões que ainda são só previsão, da competência
 * corrente em diante. Não é retroativo e não mexe no que já virou cobrança (medição, boleto, recebimento).
 *
 * Desfazer (CO-06, decisão do Edione): o reajuste aplicado volta atrás enquanto nenhuma cobrança saiu com o valor
 * reajustado. O valor (e os itens) do contrato voltam ao anterior, as previsões acompanham, o histórico guarda quem
 * desfez e quando, e o aniversário volta a ficar em aberto em "Reajustes a aplicar".
 */
import { itensDaCobranca, reajustarItens } from "@/lib/contratos/itens";
import { gravarItensDoContrato, itensDoContrato } from "@/lib/contratos/itens-server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { partesBR } from "@/lib/fuso";
import { sincronizarPrevisoesDoContrato } from "@/lib/financeiro-server";
import {
  reajusteSugerivel, resumoReajustesLigados, sugestaoReajuste, textoCompetencia, textoPercentual, type HojeReajuste, type ResumoReajustesLigados, type SugestaoReajuste,
} from "@/lib/contratos/reajuste";
import { formatarMoeda } from "@/lib/utils";

export class ErroReajuste extends Error {
  constructor(message: string, public status = 409) { super(message); }
}

export const hojeReajuste = (agora = new Date()): HojeReajuste => {
  const p = partesBR(agora);
  return { ano: p.ano, mes: p.mes + 1, dia: p.dia };
};

const CAMPOS = {
  id: true, numero: true, status: true, dataInicio: true, valorMensal: true, reajusteAtivo: true, reajusteIndice: true,
  reajustePercentual: true, reajusteMesAniversario: true, reajusteNotificar: true, reajusteNotificarDias: true, reajusteAdiadoAte: true,
} satisfies Prisma.ContratoSelect;

export type LinhaReajuste = SugestaoReajuste & {
  contratoId: string; numero: string; cliente: string;
};

/** Os anos de aniversário já decididos (aplicado ou dispensado), por contrato */
async function decididosPorContrato(contratoIds: string[]) {
  const decisoes = contratoIds.length
    ? await prisma.reajusteContrato.findMany({ where: { contratoId: { in: contratoIds }, anoReferencia: { not: null } }, select: { contratoId: true, anoReferencia: true } })
    : [];
  const mapa = new Map<string, number[]>();
  for (const d of decisoes) mapa.set(d.contratoId, [...(mapa.get(d.contratoId) ?? []), d.anoReferencia!]);
  return mapa;
}

/** "Reajustes a aplicar": pendentes primeiro, depois adiados e os que vêm chegando */
export async function listarReajustes(empresaId: string, agora = new Date()): Promise<LinhaReajuste[]> {
  const hoje = hojeReajuste(agora);
  const contratos = await prisma.contrato.findMany({
    where: { empresaId, status: "ATIVO", reajusteAtivo: true, reajusteIndice: "PERCENTUAL_FIXO" },
    select: { ...CAMPOS, cliente: { select: { nome: true, nomeFantasia: true } } },
    orderBy: { numero: "asc" },
  });
  const decididos = await decididosPorContrato(contratos.map((c) => c.id));
  const ordem = { PENDENTE: 0, ADIADO: 1, EM_BREVE: 2 } as const;
  return contratos
    .map((c) => {
      const s = sugestaoReajuste(c, decididos.get(c.id) ?? [], hoje);
      return s ? { ...s, contratoId: c.id, numero: c.numero, cliente: c.cliente.nomeFantasia ?? c.cliente.nome } : null;
    })
    .filter((l): l is LinhaReajuste => !!l)
    .sort((a, b) => ordem[a.situacao] - ordem[b.situacao] || a.aniversario.ano - b.aniversario.ano || a.aniversario.mes - b.aniversario.mes || a.numero.localeCompare(b.numero));
}

/** Para a tela vazia: quantos contratos ativos têm o reajuste ligado e qual o próximo aniversário */
export async function resumoDosReajustesLigados(empresaId: string, agora = new Date()): Promise<ResumoReajustesLigados> {
  const contratos = await prisma.contrato.findMany({
    where: { empresaId, status: "ATIVO", reajusteAtivo: true, reajusteIndice: "PERCENTUAL_FIXO" },
    select: CAMPOS,
  });
  return resumoReajustesLigados(contratos, hojeReajuste(agora));
}

/** O número do sino: só os pendentes (adiado e "vem chegando" não tocam o sino) */
export async function contarReajustesPendentes(empresaId: string, agora = new Date()) {
  return (await listarReajustes(empresaId, agora)).filter((l) => l.situacao === "PENDENTE").length;
}

type Acao =
  | { acao: "APLICAR"; ano: number; valorEsperado: number }
  | { acao: "ADIAR"; ano: number; dias: number }
  | { acao: "DISPENSAR"; ano: number; motivo?: string | null };

/** A sugestão do contrato agora, trancado; erro se o aniversário pedido não está mais em aberto */
async function sugestaoTrancada(tx: Prisma.TransactionClient, empresaId: string, contratoId: string, ano: number, agora: Date) {
  const [trava] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM contratos WHERE id = ${contratoId} AND empresa_id = ${empresaId} FOR UPDATE`;
  if (!trava) throw new ErroReajuste("Contrato não encontrado.", 404);
  const c = await tx.contrato.findUniqueOrThrow({ where: { id: contratoId }, select: CAMPOS });
  if (!reajusteSugerivel(c)) throw new ErroReajuste("Este contrato não tem reajuste anual por percentual fixo ligado (ou não está ativo).");
  const decisoes = await tx.reajusteContrato.findMany({ where: { contratoId, anoReferencia: { not: null } }, select: { anoReferencia: true } });
  const s = sugestaoReajuste(c, decisoes.map((d) => d.anoReferencia!), hojeReajuste(agora));
  if (!s || s.aniversario.ano !== ano) throw new ErroReajuste("Este reajuste não está mais em aberto (alguém já decidiu ou o contrato mudou). Atualize a tela.");
  return { c, s };
}

export async function decidirReajuste(empresaId: string, contratoId: string, a: Acao, usuarioId: string, agora = new Date()) {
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
      if (s.situacao === "EM_BREVE") throw new ErroReajuste("O aniversário ainda não chegou: dispense quando ele chegar.");
      await tx.reajusteContrato.create({
        data: {
          empresaId, contratoId, indice: "PERCENTUAL_FIXO", percentual: s.percentual, valorAnterior: s.valorAtual, valorNovo: s.valorAtual,
          anoReferencia: s.aniversario.ano, mesReferencia: s.aniversario.mes, situacao: "DISPENSADO", usuarioId, motivo: a.motivo?.trim() || null, data: agora,
        },
      });
      await tx.contrato.update({ where: { id: c.id }, data: { reajusteAdiadoAte: null } });
      return { situacao: "DISPENSADO" as const };
    }).catch(duplicado);
  }

  // APLICAR
  const feito = await prisma.$transaction(async (tx) => {
    const { s } = await sugestaoTrancada(tx, empresaId, contratoId, a.ano, agora);
    if (s.situacao === "EM_BREVE") throw new ErroReajuste(`O reajuste vale a partir de ${textoCompetencia(s.aniversario)}: aplique quando o aniversário chegar.`);
    if (Math.round(s.valorAtual * 100) !== Math.round(a.valorEsperado * 100)) {
      throw new ErroReajuste(`O valor do contrato mudou (agora ${formatarMoeda(s.valorAtual)}). Atualize a tela e confira o reajuste.`);
    }
    const antes = await tx.contrato.findUniqueOrThrow({ where: { id: contratoId } });
    // Contratos (itens, 15/12): o valor é a soma dos itens − desconto — o percentual vai para cada item (e para o
    // desconto em R$), e o valor novo é o que os itens somam (igual ao sugerido; a sobra de centavo vai num item)
    const r = reajustarItens(
      itensDaCobranca({ ...antes, itens: await itensDoContrato(tx, contratoId) }),
      { tipo: antes.descontoTipo, valor: antes.desconto != null ? Number(antes.desconto) : null }, s.valorNovo,
    );
    const feitoS = { ...s, valorNovo: r.liquido };
    await tx.reajusteContrato.create({
      data: {
        empresaId, contratoId, indice: "PERCENTUAL_FIXO", percentual: s.percentual, valorAnterior: s.valorAtual, valorNovo: feitoS.valorNovo,
        anoReferencia: s.aniversario.ano, mesReferencia: s.aniversario.mes, situacao: "APLICADO", usuarioId, data: agora,
      },
    });
    await gravarItensDoContrato(tx, contratoId, r.itens);
    await tx.contrato.update({
      where: { id: contratoId },
      data: { valorMensal: feitoS.valorNovo, ...(r.desconto.tipo === "VALOR" ? { desconto: r.desconto.valor } : {}), reajusteAdiadoAte: null },
    });
    return { antes, s: feitoS };
  }).catch(duplicado);

  // As previsões que ainda são só previsão acompanham (da competência corrente em diante), com evento na linha do tempo
  // (o reajuste já está gravado: uma falha aqui não pode virar erro 500 para quem aplicou)
  const sinc = await sincronizarPrevisoesDoContrato(contratoId, feito.antes, usuarioId).catch((e) => {
    console.error("[reajuste] previsões não sincronizadas", contratoId, e);
    return { atualizadas: 0, canceladas: 0 };
  });
  return {
    situacao: "APLICADO" as const,
    valorAnterior: feito.s.valorAtual, valorNovo: feito.s.valorNovo, previsoesAtualizadas: sinc.atualizadas,
    texto: `Reajuste de ${textoPercentual(feito.s.percentual)} aplicado: ${formatarMoeda(feito.s.valorAtual)} → ${formatarMoeda(feito.s.valorNovo)}.`,
  };
}

/** Outra decisão do mesmo aniversário entrou primeiro (índice único) */
function duplicado(e: unknown): never {
  if ((e as { code?: string })?.code === "P2002") throw new ErroReajuste("Este reajuste já foi decidido por outra pessoa. Atualize a tela.");
  throw e;
}

// ───────────────────────── Desfazer (CO-06) ─────────────────────────

/** A competência (ano, mês 1-12) em que o reajuste foi aplicado: dali em diante as cobranças levaram o valor novo */
function competenciaDoReajuste(data: Date) {
  const p = partesBR(data);
  return { ano: p.ano, mes: p.mes + 1 };
}

/**
 * Saiu cobrança com o valor reajustado? Uma conta a receber do contrato, da competência do reajuste em diante, que
 * deixou de ser só previsão (medição, parcelamento, boleto emitido, a receber, recebida...), ou uma medição do
 * contrato nessas competências que passou do rascunho. Canceladas e excluídas não contam.
 */
export async function saiuCobrancaComValorNovo(db: Prisma.TransactionClient | typeof prisma, contratoId: string, aplicadoEm: Date) {
  const desde = competenciaDoReajuste(aplicadoEm);
  // Da competência do reajuste em diante; a conta sem competência conta se nasceu depois do reajuste
  const daCompetencia = { OR: [{ refAno: { gt: desde.ano } }, { refAno: desde.ano, refMes: { gte: desde.mes } }, { refAno: null, criadoEm: { gte: aplicadoEm } }] };
  const conta = await db.contaReceber.findFirst({
    where: {
      contratoId, excluidaEm: null, status: { not: "CANCELADO" }, AND: [daCompetencia, {
        OR: [{ status: { not: "PREVISTO" } }, { medicaoId: { not: null } }, { lancamentoId: { not: null } }, { boletoStatus: "EMITIDO" }],
      }],
    },
    select: { id: true },
  });
  if (conta) return true;
  const medicao = await db.medicao.findFirst({
    where: {
      contratoId, status: { notIn: ["RASCUNHO", "CANCELADA"] },
      OR: [{ ano: { gt: desde.ano } }, { ano: desde.ano, mes: { gte: desde.mes } }],
    },
    select: { id: true },
  });
  return !!medicao;
}

/**
 * O reajuste do contrato que ainda se desfaz: o último aplicado (e não desfeito), com o contrato ainda no valor que
 * ele deu e nenhuma cobrança com o valor novo. Devolve o aniversário (o `ano` que o POST manda) ou null.
 */
export async function reajusteDesfazivel(empresaId: string, contratoId: string): Promise<{ id: string; ano: number } | null> {
  const contrato = await prisma.contrato.findFirst({ where: { id: contratoId, empresaId }, select: { valorMensal: true } });
  if (!contrato) return null;
  const r = await ultimoAplicado(prisma, contratoId);
  if (!r || r.anoReferencia == null) return null;
  if (Math.round(Number(contrato.valorMensal ?? 0) * 100) !== Math.round(Number(r.valorNovo) * 100)) return null;
  if (await saiuCobrancaComValorNovo(prisma, contratoId, r.data)) return null;
  return { id: r.id, ano: r.anoReferencia };
}

const ultimoAplicado = (db: Prisma.TransactionClient | typeof prisma, contratoId: string) => db.reajusteContrato.findFirst({
  where: { contratoId, situacao: "APLICADO", desfeitoEm: null, anoReferencia: { not: null } },
  orderBy: [{ data: "desc" }, { criadoEm: "desc" }],
});

export const MSG_REAJUSTE_COM_COBRANCA = "Já saiu cobrança com o valor reajustado: o reajuste não se desfaz mais.";

/** Desfazer o reajuste aplicado do aniversário `ano` (Contratos › Editar, a mesma permissão de aplicar) */
export async function desfazerReajuste(empresaId: string, contratoId: string, ano: number, usuario: { id: string; nome: string | null }, agora = new Date()) {
  const feito = await prisma.$transaction(async (tx) => {
    const [trava] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM contratos WHERE id = ${contratoId} AND empresa_id = ${empresaId} FOR UPDATE`;
    if (!trava) throw new ErroReajuste("Contrato não encontrado.", 404);
    // CE-11: o dispensado por engano volta a sugerir; o valor do contrato não mudou, então só a decisão se desfaz
    const dispensado = await tx.reajusteContrato.findFirst({ where: { contratoId, situacao: "DISPENSADO", desfeitoEm: null, anoReferencia: ano }, select: { id: true } });
    if (dispensado) {
      await tx.reajusteContrato.update({ where: { id: dispensado.id }, data: { anoReferencia: null, anoDesfeito: ano, desfeitoEm: agora, desfeitoPorNome: usuario.nome?.trim() || null } });
      return null;
    }
    const r = await ultimoAplicado(tx, contratoId);
    if (!r || r.anoReferencia !== ano) throw new ErroReajuste(`Não há reajuste aplicado de ${ano} para desfazer (só o último aplicado se desfaz). Atualize a tela.`);
    const antes = await tx.contrato.findUniqueOrThrow({ where: { id: contratoId } });
    const valorAnterior = Number(r.valorAnterior);
    if (Math.round(Number(antes.valorMensal ?? 0) * 100) !== Math.round(Number(r.valorNovo) * 100)) {
      throw new ErroReajuste(`O valor do contrato mudou depois do reajuste (agora ${formatarMoeda(Number(antes.valorMensal ?? 0))}): o reajuste não se desfaz.`);
    }
    if (await saiuCobrancaComValorNovo(tx, contratoId, r.data)) throw new ErroReajuste(MSG_REAJUSTE_COM_COBRANCA);
    // Os itens (e o desconto em R$) voltam na mesma proporção, até a soma bater com o valor anterior
    const v = reajustarItens(
      itensDaCobranca({ ...antes, itens: await itensDoContrato(tx, contratoId) }),
      { tipo: antes.descontoTipo, valor: antes.desconto != null ? Number(antes.desconto) : null }, valorAnterior,
    );
    await gravarItensDoContrato(tx, contratoId, v.itens);
    await tx.contrato.update({
      where: { id: contratoId },
      data: { valorMensal: v.liquido, ...(v.desconto.tipo === "VALOR" ? { desconto: v.desconto.valor } : {}) },
    });
    await tx.reajusteContrato.update({
      where: { id: r.id },
      data: { anoReferencia: null, anoDesfeito: ano, desfeitoEm: agora, desfeitoPorNome: usuario.nome?.trim() || null },
    });
    return { antes, valorNovo: Number(r.valorNovo), valorAnterior: v.liquido };
  });
  if (!feito) return { situacao: "DESFEITO" as const, texto: `Dispensa do reajuste de ${ano} desfeita: o reajuste volta a ser sugerido.` };
  const sinc = await sincronizarPrevisoesDoContrato(contratoId, feito.antes, usuario.id).catch((e) => {
    console.error("[reajuste] previsões não sincronizadas ao desfazer", contratoId, e);
    return { atualizadas: 0, canceladas: 0 };
  });
  return {
    situacao: "DESFEITO" as const, valorAnterior: feito.valorAnterior, previsoesAtualizadas: sinc.atualizadas,
    texto: `Reajuste de ${ano} desfeito: o contrato volta a ${formatarMoeda(feito.valorAnterior)}.`,
  };
}
