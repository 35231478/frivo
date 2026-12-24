/**
 * Cadastros iguais ao Field (Equipes › Colaboradores): DEMITIR. Regras puras: a data e o motivo que o escritório
 * informa. O demitido fica inativo (as mesmas travas do Inativar), sai da lista padrão e volta pelo filtro Demitidos;
 * reativar é readmitir (limpa a data e o motivo).
 */

export const MOTIVO_DEMISSAO_MAX = 500;

export type DemissaoLida = { ok: true; data: Date; motivo: string | null } | { ok: false; campo: "data" | "motivo"; erro: string };

/** Lê o corpo do Demitir: `data` no formato AAAA-MM-DD (o dia, sem hora) e `motivo` opcional */
export function lerDemissao(corpo: unknown, dataAdmissao: Date | null = null): DemissaoLida {
  const c = (corpo ?? {}) as { data?: unknown; motivo?: unknown };
  const texto = typeof c.data === "string" ? c.data.trim() : "";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto);
  if (!m) return { ok: false, campo: "data", erro: "Informe a data da demissão." };
  const data = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12));
  if (Number.isNaN(data.getTime()) || data.getUTCDate() !== Number(m[3])) return { ok: false, campo: "data", erro: "Data da demissão inválida. Confira o campo." };
  if (dataAdmissao && data.getTime() < Date.UTC(dataAdmissao.getUTCFullYear(), dataAdmissao.getUTCMonth(), dataAdmissao.getUTCDate())) {
    return { ok: false, campo: "data", erro: "A demissão não pode ser antes da admissão. Confira as datas." };
  }
  const motivo = typeof c.motivo === "string" ? c.motivo.trim() : "";
  if (motivo.length > MOTIVO_DEMISSAO_MAX) return { ok: false, campo: "motivo", erro: `O motivo pode ter até ${MOTIVO_DEMISSAO_MAX} caracteres.` };
  return { ok: true, data, motivo: motivo || null };
}

/** "Demitido em 05/03/2027" (o selo da lista e do topo da ficha) */
export function textoDemitido(data: Date | string): string {
  const d = typeof data === "string" ? new Date(data) : data;
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `Demitido em ${dd}/${mm}/${d.getUTCFullYear()}`;
}
