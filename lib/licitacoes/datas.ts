/**
 * Licitações, fase 1 (PR C) — as DATAS CRÍTICAS do cartão, regra pura (tela, servidor e testes).
 *
 *  - Tipos: esclarecimento, impugnação, visita, envio da proposta, recurso, contrarrazões, assinatura do contrato,
 *    vencimento da ata (criada com a ata da licitação ganha) e outra. A sessão não é uma data daqui: é a do próprio cartão (sessaoEm), e entra nas listas como "Sessão".
 *  - Data com ou sem hora. Sem hora, grava o fim do dia em Brasília (23:59): o prazo vale o dia todo.
 *  - Dias úteis (o prazo de recurso, art. 165 da Lei 14.133: 3 dias úteis; contrarrazões, mais 3): conta a partir do
 *    dia SEGUINTE, pula sábado, domingo e os feriados nacionais. Feriado estadual e municipal não entram: a tela pede
 *    para conferir com o edital.
 *  - Sem vocabulário de ramo: o módulo anda sozinho.
 */
import { z } from "zod";
import { chaveDiaBR, chaveDiaCivil, diasAteDiaCivil, horaBR, instanteBR } from "@/lib/fuso";

export const TIPOS_DATA = ["ESCLARECIMENTO", "IMPUGNACAO", "VISITA", "PROPOSTA", "RECURSO", "CONTRARRAZOES", "ASSINATURA", "ATA", "OUTRA"] as const;
export type TipoData = (typeof TIPOS_DATA)[number];
export const ROTULO_TIPO_DATA: Record<TipoData, string> = {
  ESCLARECIMENTO: "Pedido de esclarecimento", IMPUGNACAO: "Impugnação", VISITA: "Visita técnica", PROPOSTA: "Envio da proposta",
  RECURSO: "Recurso", CONTRARRAZOES: "Contrarrazões", ASSINATURA: "Assinatura do contrato", ATA: "Vencimento da ata", OUTRA: "Outra",
};
/** O nome curto (no cartão e nas listas) */
export const CURTO_TIPO_DATA: Record<TipoData | "SESSAO" | "DOCUMENTO", string> = {
  ESCLARECIMENTO: "Esclarecimento", IMPUGNACAO: "Impugnação", VISITA: "Visita", PROPOSTA: "Proposta", RECURSO: "Recurso",
  CONTRARRAZOES: "Contrarrazões", ASSINATURA: "Assinatura", ATA: "Ata vence", OUTRA: "Data", SESSAO: "Sessão", DOCUMENTO: "Documento",
};
export const ehTipoData = (t: string): t is TipoData => (TIPOS_DATA as readonly string[]).includes(t);
/** O nome da data: em "Outra", o que a pessoa escreveu */
export const nomeDaData = (tipo: string, descricao: string | null | undefined) =>
  tipo === "OUTRA" ? (descricao?.trim() || CURTO_TIPO_DATA.OUTRA) : CURTO_TIPO_DATA[tipo as TipoData] ?? tipo;

/** Prazo de recurso e de contrarrazões (art. 165 da Lei 14.133): 3 dias úteis cada */
export const DIAS_UTEIS_RECURSO = 3;
/** "Próximas datas" no quadro: hoje e os próximos 7 dias (e as que passaram sem concluir) */
export const JANELA_PROXIMAS_DIAS = 7;
/** O sino e as Pendências avisam a data que chega em até 3 dias (a mesma "atenção" do cartão) */
export const AVISO_DATAS_DIAS = 3;

// ---------------------------------------------------------------------------------------------------------------
// Dias úteis

const dois = (n: number) => String(n).padStart(2, "0");
const chaveUTC = (d: Date) => `${d.getUTCFullYear()}-${dois(d.getUTCMonth() + 1)}-${dois(d.getUTCDate())}`;

/** O domingo de Páscoa (algoritmo de Meeus/Jones/Butcher, calendário gregoriano) */
function pascoa(ano: number): Date {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(ano, mes - 1, dia));
}

const cacheFeriados = new Map<number, Set<string>>();
/** Os feriados NACIONAIS do ano ("AAAA-MM-DD"): os de data fixa (Lei 662/1949, 6.802/1980, 14.759/2023) e a Sexta-feira Santa */
export function feriadosNacionais(ano: number): Set<string> {
  let s = cacheFeriados.get(ano);
  if (!s) {
    const fixos = ["01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "12-25", ...(ano >= 2024 ? ["11-20"] : [])];
    const sexta = pascoa(ano); sexta.setUTCDate(sexta.getUTCDate() - 2);
    s = new Set([...fixos.map((d) => `${ano}-${d}`), chaveUTC(sexta)]);
    cacheFeriados.set(ano, s);
  }
  return s;
}

/** O dia ("AAAA-MM-DD") é útil: de segunda a sexta e não é feriado nacional */
export function ehDiaUtil(chave: string): boolean {
  const d = new Date(`${chave}T00:00:00Z`);
  const semana = d.getUTCDay();
  return semana !== 0 && semana !== 6 && !feriadosNacionais(d.getUTCFullYear()).has(chave);
}

/**
 * O dia final de um prazo de `n` dias úteis contado a partir de `inicio` ("AAAA-MM-DD"): exclui o dia do início e
 * inclui o do fim (art. 183 da Lei 14.133). null com a data inválida ou n fora de 1 a 60.
 */
export function somarDiasUteis(inicio: string, n: number): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(inicio) || !Number.isInteger(n) || n < 1 || n > 60) return null;
  const d = new Date(`${inicio}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || chaveUTC(d) !== inicio) return null;
  let contados = 0;
  while (contados < n) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (ehDiaUtil(chaveUTC(d))) contados++;
  }
  return chaveUTC(d);
}

// ---------------------------------------------------------------------------------------------------------------
// O instante e o texto

/** "AAAA-MM-DD" + "HH:mm" (opcional) → o instante; sem hora, o fim do dia em Brasília */
export function quandoDe(dia: string, hora?: string | null): { quando: Date; temHora: boolean } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dia);
  if (!m) return null;
  const [a, mes, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const teste = new Date(Date.UTC(a, mes - 1, d));
  if (teste.getUTCMonth() !== mes - 1 || teste.getUTCDate() !== d) return null;
  if (!hora) return { quando: instanteBR(a, mes - 1, d, 23, 59), temHora: false };
  const h = /^(\d{2}):(\d{2})$/.exec(hora);
  if (!h || Number(h[1]) > 23 || Number(h[2]) > 59) return null;
  return { quando: instanteBR(a, mes - 1, d, Number(h[1]), Number(h[2])), temHora: true };
}

/** O instante gravado → os campos da tela ("AAAA-MM-DD" e "HH:mm" ou "") */
export function camposDoQuando(quando: Date | string, temHora: boolean): { dia: string; hora: string } {
  return { dia: chaveDiaBR(quando), hora: temHora ? horaBR(quando) : "" };
}

export type TomData = "atrasado" | "atencao" | "previsto" | "ok";
export interface SituacaoData { texto: string; tom: TomData; dias: number; passou: boolean }

/**
 * A data na lista e no cartão: "Hoje 17:00", "Amanhã", "12/12 10:00", "Passou 08/12" e o tom (passou e hoje: atrasado;
 * até 3 dias: atenção). Concluída: a data e o tom "ok". `curto` (no cartão): sem a hora depois de amanhã e só "Passou".
 * Data com hora que já passou hoje também é "Passou".
 */
export function situacaoData(quando: Date | string, temHora: boolean, op: { concluida?: boolean; agora?: Date; curto?: boolean } = {}): SituacaoData {
  const agora = op.agora ?? new Date();
  const q = new Date(quando);
  const dias = diasAteDiaCivil(chaveDiaBR(q), agora) ?? 0;
  const data = chaveDiaBR(q).slice(5).split("-").reverse().join("/");
  const hora = temHora ? ` ${horaBR(q)}` : "";
  const passou = !op.concluida && q.getTime() < agora.getTime();
  if (op.concluida) return { texto: `${data}${hora}`, tom: "ok", dias, passou: false };
  if (passou) return { texto: op.curto ? "Passou" : dias === 0 ? `Passou ${horaBR(q)}` : `Passou ${data}`, tom: "atrasado", dias, passou };
  if (dias === 0) return { texto: `Hoje${hora}`, tom: "atrasado", dias, passou };
  if (dias === 1) return { texto: `Amanhã${hora}`, tom: "atencao", dias, passou };
  return { texto: `${data}${op.curto ? "" : hora}`, tom: dias <= AVISO_DATAS_DIAS ? "atencao" : "previsto", dias, passou };
}

/** O documento da empresa vence antes do dia da sessão (vencer no próprio dia da sessão ainda vale) */
export function venceAntesDaSessao(validoAte: Date | string, sessaoEm: Date | string): boolean {
  return chaveDiaCivil(validoAte) < chaveDiaBR(sessaoEm);
}

// ---------------------------------------------------------------------------------------------------------------
// A próxima data do cartão

export interface DataDoCartao { tipo: string; descricao: string | null; quando: string; temHora: boolean }
/**
 * A data que o cartão mostra: a mais cedo entre as não concluídas (a que passou primeiro) e a sessão, se ainda não
 * passou. Sem nenhuma, a sessão que passou (o "Passou" do cartão). null sem datas e sem sessão.
 */
export function proximaDoCartao(sessaoEm: string | null, datas: { tipo: string; descricao: string | null; quando: string | Date; temHora: boolean; concluida: boolean }[], agora = new Date()): DataDoCartao | null {
  const candidatas: DataDoCartao[] = datas.filter((d) => !d.concluida)
    .map((d) => ({ tipo: d.tipo, descricao: d.descricao, quando: new Date(d.quando).toISOString(), temHora: d.temHora }));
  const sessao = sessaoEm ? { tipo: "SESSAO", descricao: null, quando: new Date(sessaoEm).toISOString(), temHora: true } : null;
  if (sessao && (diasAteDiaCivil(chaveDiaBR(sessao.quando), agora) ?? -1) >= 0) candidatas.push(sessao);
  if (!candidatas.length) return sessao;
  return candidatas.reduce((a, b) => (Date.parse(b.quando) < Date.parse(a.quando) ? b : a));
}

// ---------------------------------------------------------------------------------------------------------------
// Validação

export const dataSchema = z.object({
  tipo: z.string({ required_error: "Escolha o tipo." }).refine((v) => ehTipoData(v), "Escolha o tipo."),
  descricao: z.string().trim().max(200, "Até 200 caracteres.").optional().nullable().transform((v) => v || null),
  /** "AAAA-MM-DD" */
  dia: z.string({ required_error: "Informe a data." }).trim().min(1, "Informe a data."),
  /** "HH:mm" (opcional: sem hora, vale o dia todo) */
  hora: z.string().trim().optional().nullable().transform((v) => v || null),
  responsavelId: z.string().trim().optional().nullable().transform((v) => v || null),
}).superRefine((d, ctx) => {
  if (d.tipo === "OUTRA" && !d.descricao) ctx.addIssue({ code: "custom", path: ["descricao"], message: "Diga que data é." });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.dia) || !quandoDe(d.dia)) ctx.addIssue({ code: "custom", path: ["dia"], message: "Data inválida." });
  else if (d.hora && !quandoDe(d.dia, d.hora)) ctx.addIssue({ code: "custom", path: ["hora"], message: "Hora inválida." });
}).transform((d) => {
  const q = quandoDe(d.dia, d.hora)!;
  return { tipo: d.tipo as TipoData, descricao: d.descricao, quando: q.quando, temHora: q.temHora, responsavelId: d.responsavelId };
});
export type DataInput = z.infer<typeof dataSchema>;

export const concluirSchema = z.object({ concluida: z.boolean({ required_error: "Dados inválidos.", invalid_type_error: "Dados inválidos." }) });
