/**
 * EDITAR ATIVIDADE IGUAL AO FIELD (docs/os-field/igual-ao-field.md, parte 2) — regras puras, sem banco.
 *
 * O Field deixa o escritório acertar a "Data e Hora de início" e a "Data e Hora de conclusão" ("Ajuste se necessário")
 * e escrever a "Descrição da conclusão". Aqui fica o que vale:
 *  - só a atividade iniciada (em andamento ou concluída) tem início; só a concluída tem conclusão;
 *  - a conclusão não vem antes do início;
 *  - nenhuma das duas no futuro (5 minutos de folga para o relógio do aparelho);
 *  - a descrição da conclusão tem no máximo 10.000 caracteres (o contador do Field).
 */
import { instanteBR, partesBR } from "@/lib/fuso";

export const CONCLUSAO_MAX = 10_000;
export const OBSERVACAO_MAX = 10_000;
const FOLGA_FUTURO_MS = 5 * 60_000;

export interface PedidoHorarios {
  /** a situação que fica gravada (a pedida, ou a de antes) */
  status: string;
  /** undefined = não mexe; null = limpa; texto = a data */
  iniciadaEm?: string | null;
  concluidaEm?: string | null;
  /** o que está gravado hoje (para comparar o par) */
  iniciadaAntes: Date | null;
  concluidaAntes: Date | null;
}

export type ResultadoHorarios =
  | { ok: true; iniciadaEm?: Date | null; concluidaEm?: Date | null }
  | { ok: false; erro: string };

function lerData(v: string | null | undefined): Date | null | undefined | "invalida" {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? "invalida" : d;
}

export function conferirHorarios(p: PedidoHorarios, agora: Date): ResultadoHorarios {
  const ini = lerData(p.iniciadaEm);
  const fim = lerData(p.concluidaEm);
  if (ini === "invalida") return { ok: false, erro: "Data de início inválida. Confira o campo." };
  if (fim === "invalida") return { ok: false, erro: "Data de conclusão inválida. Confira o campo." };
  const iniciada = p.status === "EM_ANDAMENTO" || p.status === "CONCLUIDA";
  if (ini && !iniciada) return { ok: false, erro: "Só a atividade em andamento ou concluída tem data de início." };
  // Em andamento, só com o término já informado (o que já foi feito e falta concluir): a hora pode ser corrigida
  if (fim && p.status !== "CONCLUIDA" && !(p.status === "EM_ANDAMENTO" && p.concluidaAntes)) return { ok: false, erro: "Só a atividade concluída tem data de conclusão." };
  const limite = agora.getTime() + FOLGA_FUTURO_MS;
  if ((ini && ini.getTime() > limite) || (fim && fim.getTime() > limite)) return { ok: false, erro: "O início e a conclusão não podem ficar no futuro. Confira a data e a hora." };
  const iniFinal = ini !== undefined ? ini : p.iniciadaAntes;
  const fimFinal = fim !== undefined ? fim : p.concluidaAntes;
  if (iniFinal && fimFinal && fimFinal.getTime() < iniFinal.getTime()) return { ok: false, erro: "A conclusão não pode ser antes do início. Confira as datas." };
  return { ok: true, ...(ini !== undefined ? { iniciadaEm: ini } : {}), ...(fim !== undefined ? { concluidaEm: fim } : {}) };
}

/** "Data e Hora de início": o que mostrar no campo (o gravado; na concluída sem início, vazio) */
export function textoContador(texto: string | null | undefined, max: number): string {
  return `${(texto ?? "").length} / ${max}`;
}

/** Diferença que ainda conta como "no previsto" */
const FOLGA_PREVISTO_MS = 60 * 60_000;
const instante = (v: string | Date | null | undefined): number | null => {
  const t = v ? new Date(v).getTime() : NaN;
  return Number.isNaN(t) ? null : t;
};

/**
 * "Ajuste se necessário" só onde o horário real foge do esperado em mais de uma hora: o início contra o agendamento; a
 * conclusão contra o início mais a duração estimada (sem duração, quando passou de 24 horas do início).
 */
export function horariosForaDoPrevisto(p: {
  dataAgendada?: string | Date | null; duracaoMin?: number | string | null; iniciadaEm?: string | Date | null; concluidaEm?: string | Date | null;
}): { inicio: boolean; conclusao: boolean } {
  const agenda = instante(p.dataAgendada), ini = instante(p.iniciadaEm), fim = instante(p.concluidaEm);
  const duracao = Number(p.duracaoMin) > 0 ? Number(p.duracaoMin) * 60_000 : null;
  return {
    inicio: agenda !== null && ini !== null && Math.abs(ini - agenda) > FOLGA_PREVISTO_MS,
    conclusao: ini !== null && fim !== null && (duracao !== null ? Math.abs(fim - ini - duracao) > FOLGA_PREVISTO_MS : fim - ini > 24 * FOLGA_PREVISTO_MS),
  };
}

/** A data que "Agendar visita" já traz: a próxima hora cheia de hoje; depois das 17h, amanhã às 8h */
export function proximoHorario(agora: Date): string {
  const { ano, mes, dia, hora } = partesBR(agora);
  const data = hora >= 17 ? instanteBR(ano, mes, dia + 1, 8) : instanteBR(ano, mes, dia, Math.max(hora + 1, 8));
  return data.toISOString();
}
