/**
 * ATENDIMENTO WHATSAPP (PR 5) — as PREFERÊNCIAS do atendimento de cada empresa: os alarmes e a resposta automática fora
 * do expediente. Regras puras (sem banco). Ficam na coluna `config` (JSON) da conta, que veio pronta no PR 1: nenhum
 * SQL. Conta sem nada gravado = os padrões abaixo.
 *
 *  - ALARMES (ajuste do dono): conversa sem resposta e conversa sem virar OS depois de X minutos, contados SÓ dentro do
 *    horário comercial da empresa (Configurações › Horário comercial). Cada um pode ser desligado (vazio).
 *  - RESPOSTA AUTOMÁTICA fora do expediente (ajuste do dono): opcional, por empresa, com o texto da empresa. Nasce
 *    desligada; o texto sugerido usa a hora em que o expediente da empresa abre.
 */
import { z } from "zod";
import { horaFalada, JORNADA_PADRAO, type Jornada } from "@/lib/atendimento/prazo";

/** Os padrões dos alarmes, em minutos do horário comercial */
export const SEM_RESPOSTA_PADRAO_MIN = 30;
export const SEM_OS_PADRAO_MIN = 120;
/** Os limites do campo: de 5 minutos a 5 dias de expediente (10 h cada) */
export const ALARME_MIN = 5;
export const ALARME_MAX = 5 * 10 * 60;
export const TEXTO_AUTOMATICO_MAX = 1000;

export interface PreferenciasAtendimento {
  alarmes: {
    /** Conversa com a última mensagem do cliente sem resposta há X minutos (null = desligado) */
    semRespostaMin: number | null;
    /** Conversa aberta há X minutos sem OS nem orçamento ligados (null = desligado) */
    semOsMin: number | null;
  };
  respostaAutomatica: {
    ativa: boolean;
    /** null = o texto sugerido (com a hora de abertura da empresa) */
    texto: string | null;
  };
}

export const PREFERENCIAS_PADRAO: PreferenciasAtendimento = {
  alarmes: { semRespostaMin: SEM_RESPOSTA_PADRAO_MIN, semOsMin: SEM_OS_PADRAO_MIN },
  respostaAutomatica: { ativa: false, texto: null },
};

const minutos = (nome: string) => z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  z.number({ invalid_type_error: `${nome}: informe os minutos.` }).int(`${nome}: use minutos inteiros.`)
    .min(ALARME_MIN, `${nome}: no mínimo ${ALARME_MIN} minutos.`).max(ALARME_MAX, `${nome}: no máximo ${ALARME_MAX} minutos.`).nullable(),
);

/** O que a tela de Configurações manda (e o que fica gravado) */
export const preferenciasSchema = z.object({
  alarmes: z.object({
    semRespostaMin: minutos("Sem resposta"),
    semOsMin: minutos("Sem OS"),
  }),
  respostaAutomatica: z.object({
    ativa: z.boolean(),
    texto: z.preprocess(
      (v) => (typeof v === "string" ? v.trim() || null : v ?? null),
      z.string().max(TEXTO_AUTOMATICO_MAX, `A resposta automática passa de ${TEXTO_AUTOMATICO_MAX} caracteres.`).nullable(),
    ),
  }),
});

/**
 * Lê o que está gravado na conta, campo a campo: o que faltar ou estiver fora do formato fica com o padrão (uma
 * gravação antiga ou parcial nunca desliga um alarme sem querer).
 */
export function lerPreferencias(config: unknown): PreferenciasAtendimento {
  const c = (config && typeof config === "object" && !Array.isArray(config) ? config : {}) as Record<string, unknown>;
  const a = (c.alarmes && typeof c.alarmes === "object" ? c.alarmes : {}) as Record<string, unknown>;
  const r = (c.respostaAutomatica && typeof c.respostaAutomatica === "object" ? c.respostaAutomatica : {}) as Record<string, unknown>;
  const min = (v: unknown, padrao: number) => {
    if (v === null) return null; // desligado de propósito
    const n = Number(v);
    return typeof v === "number" && Number.isInteger(n) && n >= ALARME_MIN && n <= ALARME_MAX ? n : padrao;
  };
  const texto = typeof r.texto === "string" && r.texto.trim() ? r.texto.trim().slice(0, TEXTO_AUTOMATICO_MAX) : null;
  return {
    alarmes: { semRespostaMin: min(a.semRespostaMin, SEM_RESPOSTA_PADRAO_MIN), semOsMin: min(a.semOsMin, SEM_OS_PADRAO_MIN) },
    respostaAutomatica: { ativa: r.ativa === true, texto },
  };
}

/** Junta as preferências na `config` da conta sem apagar outras chaves que um dia estejam lá */
export function gravarPreferencias(config: unknown, p: PreferenciasAtendimento): Record<string, unknown> {
  const base = config && typeof config === "object" && !Array.isArray(config) ? (config as Record<string, unknown>) : {};
  return { ...base, alarmes: p.alarmes, respostaAutomatica: p.respostaAutomatica };
}

/** A hora em que o expediente costuma abrir: a de segunda-feira, ou a do primeiro dia com expediente */
export function horaDeAbertura(jornada: Jornada): number {
  const j = jornada.some((e) => !!e && e.fim > e.inicio) ? jornada : JORNADA_PADRAO;
  const e = j[1] ?? j.find((x) => !!x);
  return e!.inicio;
}

/** O texto sugerido: "Recebemos sua mensagem. Nosso atendimento retorna a partir das 8h." (com a hora da empresa) */
export const textoSugerido = (jornada: Jornada) =>
  `Recebemos sua mensagem. Nosso atendimento retorna a partir das ${horaFalada(horaDeAbertura(jornada))}.`;

/** O texto que sai: o da empresa ou o sugerido */
export const textoDaResposta = (p: PreferenciasAtendimento, jornada: Jornada) => p.respostaAutomatica.texto ?? textoSugerido(jornada);

/** "30 min", "2 h", "1 h 30 min" (o campo de minutos dito para ler) */
export function minutosFalados(m: number): string {
  const h = Math.floor(m / 60), r = m % 60;
  if (!h) return `${r} min`;
  return r ? `${h} h ${r} min` : `${h} h`;
}
