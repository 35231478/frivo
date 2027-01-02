/**
 * PROJETOS / OBRAS (O-1, PR B) — as regras PURAS de gerar as OS das etapas (sem banco): os dias de cada etapa pela
 * frequência e pelos dias da obra, a prévia, o que falta criar (idempotente pela chave), o reagendamento (mover, criar,
 * cancelar só o que ainda não começou) e as OS futuras não iniciadas (o cancelamento em lote). O servidor está em
 * lib/projetos/os-server.ts.
 *
 * A CHAVE da OS gerada diz qual dia (ou semana) da etapa ela cobre: "D:AAAA-MM-DD" (uma por dia), "S:AAAA-MM-DD" (uma por
 * semana: a segunda-feira) e "U" (uma para o período). Gerar de novo só cria a chave que ainda não existe.
 * Nunca gera no passado, nem em feriado (os nacionais e os de Configurações › Feriados, quando quem chama informa).
 */
import { z } from "zod";
import { FREQUENCIAS, somarDias, type Frequencia } from "@/lib/projetos/regras";

export interface DiasDaObra {
  incluiSabado: boolean; incluiDomingo: boolean;
  /** O dia é feriado para a empresa (sem informar, só o dia da semana conta) */
  ehFeriado?: (dia: string) => boolean;
}
export interface EtapaParaGerar {
  id: string; nome: string; dataInicio: string | null; dataFim: string | null; frequenciaOs: Frequencia | string; tipoOsId: string | null;
}
export interface OsPlanejada { etapaId: string; chave: string; dia: string; prazo: string }

/** Nenhuma geração cria mais do que isto de uma vez (uma obra de 120 dias com 8 etapas diárias fica bem abaixo) */
export const MAX_OS_POR_GERACAO = 600;
export const MSG_SEM_PERIODO = "Sem período";
export const MSG_SEM_TIPO = "Sem tipo de OS";
export const MSG_PERIODO_PASSADO = "Período já passou";
export const MSG_SEM_DIA_TRABALHO = "Sem dia de trabalho no período";

/** 0 = domingo … 6 = sábado (o dia civil, sem fuso) */
export const diaDaSemana = (dia: string) => new Date(`${dia}T00:00:00Z`).getUTCDay();
export const diaPermitido = (dia: string, obra: DiasDaObra) => {
  const d = diaDaSemana(dia);
  return (d !== 6 || obra.incluiSabado) && (d !== 0 || obra.incluiDomingo) && !obra.ehFeriado?.(dia);
};
/** A segunda-feira da semana do dia */
export const segundaDaSemana = (dia: string) => somarDias(dia, -((diaDaSemana(dia) + 6) % 7));

function diasDoPeriodo(inicio: string, fim: string): string[] {
  const r: string[] = [];
  for (let d = inicio; d <= fim && r.length < 3700; d = somarDias(d, 1)) r.push(d);
  return r;
}

/**
 * As OS que a etapa deve ter de hoje em diante (as chaves e os dias). `problema`: por que a etapa não gera nada
 * (sem período, sem tipo de OS, período passado).
 */
export function planejarEtapa(e: EtapaParaGerar, obra: DiasDaObra, hoje: string): { os: OsPlanejada[]; problema: string | null } {
  if (!e.dataInicio || !e.dataFim) return { os: [], problema: MSG_SEM_PERIODO };
  if (!e.tipoOsId) return { os: [], problema: MSG_SEM_TIPO };
  const dias = diasDoPeriodo(e.dataInicio, e.dataFim).filter((d) => diaPermitido(d, obra));
  const futuros = dias.filter((d) => d >= hoje);
  if (!futuros.length) return { os: [], problema: e.dataFim < hoje ? MSG_PERIODO_PASSADO : MSG_SEM_DIA_TRABALHO };
  const freq = (FREQUENCIAS as readonly string[]).includes(e.frequenciaOs) ? e.frequenciaOs : "UNICA";
  if (freq === "DIARIA") return { os: futuros.map((d) => ({ etapaId: e.id, chave: `D:${d}`, dia: d, prazo: d })), problema: null };
  if (freq === "SEMANAL") {
    const semanas = new Map<string, string[]>();
    for (const d of dias) { const s = segundaDaSemana(d); semanas.set(s, [...(semanas.get(s) ?? []), d]); }
    const os: OsPlanejada[] = [];
    for (const [s, ds] of semanas) {
      const prazo = ds[ds.length - 1];
      const dia = ds.find((d) => d >= hoje);
      if (dia) os.push({ etapaId: e.id, chave: `S:${s}`, dia, prazo });
    }
    return { os, problema: null };
  }
  return { os: [{ etapaId: e.id, chave: "U", dia: futuros[0], prazo: dias[dias.length - 1] }], problema: null };
}

/** Os feriados que tiraram dia de trabalho das etapas, de hoje em diante (a prévia mostra) */
export function feriadosNasEtapas(etapas: readonly Pick<EtapaParaGerar, "dataInicio" | "dataFim">[], obra: DiasDaObra, hoje: string): string[] {
  if (!obra.ehFeriado) return [];
  const semFeriado = { ...obra, ehFeriado: undefined };
  const dias = etapas.flatMap((e) => (e.dataInicio && e.dataFim ? diasDoPeriodo(e.dataInicio, e.dataFim) : []));
  return [...new Set(dias)].filter((d) => d >= hoje && diaPermitido(d, semFeriado) && obra.ehFeriado!(d)).sort();
}

export interface PreviaEtapa { etapaId: string; nome: string; novas: number; jaGeradas: number; primeira: string | null; ultima: string | null; problema: string | null; /** Por que as OS nascem sem técnico (a equipe ou o técnico não pode) */ semTecnico?: string | null }

/** O que falta criar: as chaves planejadas que ainda não existem para a etapa (gerar de novo não duplica) */
export function planoDeGeracao(etapas: readonly EtapaParaGerar[], obra: DiasDaObra, existentes: readonly { etapaId: string | null; chave: string | null }[], hoje: string) {
  const ja = new Set(existentes.filter((x) => x.etapaId && x.chave).map((x) => `${x.etapaId}|${x.chave}`));
  const criar: OsPlanejada[] = [];
  const previa: PreviaEtapa[] = [];
  for (const e of etapas) {
    const p = planejarEtapa(e, obra, hoje);
    const novas = p.os.filter((o) => !ja.has(`${e.id}|${o.chave}`));
    criar.push(...novas);
    previa.push({
      etapaId: e.id, nome: e.nome, novas: novas.length, jaGeradas: existentes.filter((x) => x.etapaId === e.id && x.chave).length,
      primeira: novas[0]?.dia ?? null, ultima: novas.at(-1)?.dia ?? null, problema: p.os.length ? null : p.problema,
    });
  }
  return { criar, previa };
}

/* ───────── as OS já geradas e o que ainda não começou ───────── */

export interface OsExistente {
  vinculoId: string; etapaId: string | null; chave: string | null; origem: string;
  /** O dia que a geração marcou ("AAAA-MM-DD") */
  dataPrevista: string | null;
  os: { id: string; numero: string; status: string; atividadeId: string | null; atividadeStatus: string | null; dia: string | null; feitos: number } | null;
}

/**
 * A OS ainda não começou (pode mudar de data ou ser cancelada em lote): aberta ou agendada, a atividade agendada, nenhum
 * equipamento atendido e de hoje em diante. A mesma regra do PMOC (lib/pmoc-futuras).
 */
export function naoIniciada(x: OsExistente, hoje: string): boolean {
  const os = x.os;
  if (!os) return false;
  if (os.status !== "ABERTA" && os.status !== "AGENDADA") return false;
  if (os.atividadeStatus && os.atividadeStatus !== "AGENDADA") return false;
  if (os.feitos > 0) return false;
  return !!os.dia && os.dia >= hoje;
}

export interface PlanoReagendar {
  criar: OsPlanejada[];
  mover: { vinculoId: string; osId: string; numero: string; atividadeId: string | null; de: string; para: string; prazo: string }[];
  cancelar: { vinculoId: string; osId: string; numero: string; dia: string }[];
  /** OS que a data mudou à mão: o reagendamento não mexe (a pessoa escolheu) */
  mantidas: string[];
}

/**
 * Deixa a agenda igual às etapas: cria o que falta, move a OS gerada que não começou (se ninguém mudou a data à mão) e
 * cancela a gerada que não começou e não cabe mais (período encurtado, fim de semana tirado, frequência trocada).
 * A OS ligada à mão (VINCULADA), a iniciada, a passada e a fechada nunca mudam.
 */
export function planoReagendar(etapas: readonly EtapaParaGerar[], obra: DiasDaObra, existentes: readonly OsExistente[], hoje: string): PlanoReagendar {
  const r: PlanoReagendar = { criar: [], mover: [], cancelar: [], mantidas: [] };
  const geradas = existentes.filter((x) => x.origem === "GERADA" && x.etapaId && x.chave);
  const porChave = new Map(geradas.map((x) => [`${x.etapaId}|${x.chave}`, x]));
  const planejadas = new Set<string>();
  const etapasIds = new Set(etapas.map((e) => e.id));
  for (const e of etapas) {
    for (const o of planejarEtapa(e, obra, hoje).os) {
      const k = `${e.id}|${o.chave}`;
      planejadas.add(k);
      const x = porChave.get(k);
      if (!x) { r.criar.push(o); continue; }
      if (!naoIniciada(x, hoje) || !x.os!.dia || x.os!.dia === o.dia) continue;
      if (x.dataPrevista && x.os!.dia !== x.dataPrevista) { r.mantidas.push(x.os!.numero); continue; }
      r.mover.push({ vinculoId: x.vinculoId, osId: x.os!.id, numero: x.os!.numero, atividadeId: x.os!.atividadeId, de: x.os!.dia, para: o.dia, prazo: o.prazo });
    }
  }
  for (const x of geradas) {
    if (!etapasIds.has(x.etapaId!) || planejadas.has(`${x.etapaId}|${x.chave}`) || !naoIniciada(x, hoje)) continue;
    r.cancelar.push({ vinculoId: x.vinculoId, osId: x.os!.id, numero: x.os!.numero, dia: x.os!.dia! });
  }
  r.cancelar.sort((a, b) => a.dia.localeCompare(b.dia) || a.numero.localeCompare(b.numero));
  r.mover.sort((a, b) => a.para.localeCompare(b.para));
  return r;
}

/** As OS da obra (ou da etapa) que ainda não começaram: o impacto do cancelamento em lote */
export function futurasNaoIniciadas(existentes: readonly OsExistente[], hoje: string, etapaId?: string | null) {
  return existentes
    .filter((x) => naoIniciada(x, hoje) && (!etapaId || x.etapaId === etapaId))
    .map((x) => ({ vinculoId: x.vinculoId, osId: x.os!.id, numero: x.os!.numero, dia: x.os!.dia!, etapaId: x.etapaId }))
    .sort((a, b) => a.dia.localeCompare(b.dia) || a.numero.localeCompare(b.numero));
}

/* ───────── os pedidos das telas ───────── */

export const MOTIVO_MIN = 3;
const motivo = z.string({ required_error: "Informe o motivo." }).trim().min(MOTIVO_MIN, "Informe o motivo (mín. 3 caracteres).").max(300, "Até 300 caracteres.");

const idOpcional = z.string().trim().optional().nullable().transform((v) => v || null);
/** "Gerar OS": as etapas escolhidas, com os ajustes feitos na própria tela (frequência, tipo de OS, quem executa) */
export const gerarSchema = z.object({
  etapas: z.array(z.object({
    id: z.string().min(1),
    frequenciaOs: z.enum(FREQUENCIAS),
    tipoOsId: idOpcional,
    tecnicoId: idOpcional,
    equipeId: idOpcional,
  })).min(1, "Escolha ao menos uma etapa.").max(100),
  incluiSabado: z.boolean(),
  incluiDomingo: z.boolean(),
  /** false = só a prévia (nada é gravado) */
  confirmar: z.boolean().default(false),
});
export const reagendarSchema = z.object({ confirmar: z.boolean().default(false), motivo: motivo.optional() });
export const cancelarFuturasSchema = z.object({ motivo, etapaId: idOpcional, confirmar: z.boolean().default(false) });
export const vincularSchema = z.object({
  numero: z.string({ required_error: "Informe o número da OS." }).trim().min(1, "Informe o número da OS.").max(40),
  etapaId: idOpcional,
});
export const quantidadeSchema = z.object({
  quantidadeExecutada: z.union([z.literal(""), z.null(), z.coerce.number({ invalid_type_error: "Quantidade inválida. Confira o campo." }).min(0, "Quantidade inválida. Confira o campo.").max(9_999_999, "Quantidade inválida. Confira o campo.")])
    .transform((v) => (v === "" || v === null ? null : Math.round(v * 100) / 100)),
});

export const MSG_OS_NAO_ENCONTRADA = "OS não encontrada. Atualize a página.";
export const MSG_OS_OUTRO_CLIENTE = "A OS é de outro cliente.";
export const MSG_OS_EM_OUTRA_OBRA = (numero: string) => `A OS já está na obra ${numero}.`;
export const MSG_SO_VINCULADA = "Só a OS ligada à mão pode ser desligada. A OS gerada pela etapa se cancela.";

/** O texto curto da OS gerada ("Instalação dos aparelhos — OBR-1 Climatização da sede") */
export const descricaoDaOs = (etapa: string, obra: { numero: string; titulo: string }) => `${etapa} — ${obra.numero} ${obra.titulo}`.slice(0, 500);
