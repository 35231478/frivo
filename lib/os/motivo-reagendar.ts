/**
 * POR QUE A VISITA MUDOU DE DIA (24/12): quem remarca pelo celular diz o motivo num toque, e ele fica no histórico da OS
 * ("Movida para 26/12/2026 às 09:00. Motivo: Cliente não estava no local."). É opcional: arrastar na Agenda e na Linha do
 * tempo segue sem perguntar.
 */
export const MOTIVOS_REAGENDAR = ["Cliente não estava no local", "Cliente pediu outra data", "Faltou material", "Equipe indisponível", "Sem acesso ao equipamento"] as const;
export const MOTIVO_REAGENDAR_MAX = 120;

/** O motivo que chegou do aparelho, num texto de uma linha; vazio = sem motivo */
export const lerMotivoReagendar = (v: unknown): string | null =>
  (typeof v === "string" ? v.replace(/\s+/g, " ").trim().replace(/\.+$/, "").slice(0, MOTIVO_REAGENDAR_MAX) : "") || null;

export const textoDoMotivo = (motivo: string | null) => (motivo ? `. Motivo: ${motivo}.` : "");
