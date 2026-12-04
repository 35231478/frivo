/**
 * ATENDIMENTO WHATSAPP (PR 5) — o EMBEDDED SIGNUP no navegador. Regra pura: ler a mensagem que o fluxo da Meta manda à
 * janela do Frivo no fim (o número e a WABA escolhidos). Só aceita mensagem vinda de facebook.com.
 */

export function lerSessaoDoSignup(origem: string, dado: unknown): { fim: "ok"; phoneNumberId: string; wabaId: string } | { fim: "cancelou" } | null {
  if (!/^https:\/\/([a-z0-9-]+\.)*facebook\.com$/.test(origem)) return null;
  let j: any = dado;
  if (typeof dado === "string") { try { j = JSON.parse(dado); } catch { return null; } }
  if (j?.type !== "WA_EMBEDDED_SIGNUP") return null;
  if (j.event === "CANCEL" || j.event === "ERROR") return { fim: "cancelou" };
  const phoneNumberId = String(j.data?.phone_number_id ?? "");
  const wabaId = String(j.data?.waba_id ?? "");
  if (j.event?.startsWith("FINISH") && /^\d{5,30}$/.test(phoneNumberId) && /^\d{5,30}$/.test(wabaId)) return { fim: "ok", phoneNumberId, wabaId };
  return null;
}

