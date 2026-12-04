/**
 * ATENDIMENTO WHATSAPP — telefone (puro). O WhatsApp identifica a pessoa pelo wa_id: só dígitos, com o DDI
 * ("5562999990000"). Aqui fica o que transforma o que a pessoa digita nesse formato.
 */

import { formatarTelefone as formatarLocal } from "@/lib/utils";

/** Só os dígitos */
export const soDigitos = (t: string | null | undefined) => (t ?? "").replace(/\D/g, "");

/**
 * O número digitado no formato do WhatsApp: com "+" na frente, já vem com o DDI (de qualquer país); sem "+", com DDD
 * (10 ou 11 dígitos) ganha o 55 do Brasil, e com 12 a 15 dígitos já tem o DDI. Inválido = null.
 */
export function telefoneParaWhatsapp(t: string | null | undefined): string | null {
  if ((t ?? "").trim().startsWith("+")) {
    const i = soDigitos(t);
    return i.length >= 8 && i.length <= 15 ? i : null;
  }
  const d = soDigitos(t).replace(/^0+/, "");
  if (d.length === 10 || d.length === 11) return `55${d}`;
  if (d.length >= 12 && d.length <= 15) return d;
  return null;
}

/** "5562999990000" → "+55 62 99999-0000" (só para mostrar) */
export function formatarTelefone(waId: string): string {
  const d = soDigitos(waId);
  const m = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(d);
  if (m) return `+55 ${m[1]} ${m[2]}-${m[3]}`;
  return d ? `+${d}` : "";
}

/**
 * A chave que acha o mesmo telefone escrito de jeitos diferentes: DDD + os 8 últimos dígitos.
 *  - "5562999990000" (o wa_id), "(62) 99999-0000", "62 9999-0000" (sem o 9 da frente) → "6299990000";
 *  - aceita com ou sem o 55 e com o zero de discagem na frente ("062…");
 *  - sem DDD (8 ou 9 dígitos) não identifica ninguém: o mesmo número existe em todo DDD → null.
 */
export function chaveTelefone(t: string | null | undefined): string | null {
  let d = soDigitos(t).replace(/^0+/, "");
  if (d.length >= 12 && d.startsWith("55")) d = d.slice(2);
  if (d.length !== 10 && d.length !== 11) return null;
  return d.slice(0, 2) + d.slice(-8);
}

/** O telefone do WhatsApp no jeito que o cadastro guarda: "(62) 99999-0000" (do Brasil) ou "+…" (de fora) */
export function telefoneParaCadastro(waId: string): string {
  const d = soDigitos(waId);
  return d.startsWith("55") && (d.length === 12 || d.length === 13) ? formatarLocal(d.slice(2)) : `+${d}`;
}

/**
 * A chave do número de uma CONVERSA (o wa_id, sempre com o DDI): só número do Brasil (55 + DDD) identifica alguém
 * pelo cadastro. Um número de fora (ex.: "14155550100", dos EUA) não pode passar por um de Bauru (DDD 14) → null.
 */
export function chaveDoWaId(waId: string | null | undefined): string | null {
  const d = soDigitos(waId);
  return d.startsWith("55") && (d.length === 12 || d.length === 13) ? chaveTelefone(d) : null;
}
