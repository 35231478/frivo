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
  if (ini && !iniciada) return { ok: false, erro: "Só a atividade em execução ou concluída tem data de início." };
  if (fim && p.status !== "CONCLUIDA") return { ok: false, erro: "Só a atividade concluída tem data de conclusão." };
  const limite = agora.getTime() + FOLGA_FUTURO_MS;
  if ((ini && ini.getTime() > limite) || (fim && fim.getTime() > limite)) return { ok: false, erro: "O início e a conclusão não podem ficar no futuro." };
  const iniFinal = ini !== undefined ? ini : p.iniciadaAntes;
  const fimFinal = fim !== undefined ? fim : p.concluidaAntes;
  if (iniFinal && fimFinal && fimFinal.getTime() < iniFinal.getTime()) return { ok: false, erro: "A conclusão não pode ser antes do início." };
  return { ok: true, ...(ini !== undefined ? { iniciadaEm: ini } : {}), ...(fim !== undefined ? { concluidaEm: fim } : {}) };
}

/** "Data e Hora de início": o que mostrar no campo (o gravado; na concluída sem início, vazio) */
export function textoContador(texto: string | null | undefined, max: number): string {
  return `${(texto ?? "").length} / ${max}`;
}
