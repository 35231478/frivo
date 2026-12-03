/**
 * ATENDIMENTO WHATSAPP — telefone (puro). O WhatsApp identifica a pessoa pelo wa_id: só dígitos, com o DDI
 * ("5562999990000"). Aqui fica o que transforma o que a pessoa digita nesse formato.
 */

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
