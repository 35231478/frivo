/**
 * EDITOR DA NOTA (Frente F, item 3b): os e-mails que recebem a NFS-e (PDF e XML), sem banco.
 * Eles NÃO vão ao PlugNotas: o tomador da nota continua com um e-mail só (o de cobrança), como antes. A lista serve ao
 * "Enviar por e-mail" da nota autorizada.
 */

/** Teto de e-mails por nota (o e-mail sai com todos no "Para"/"Cópia") */
export const MAX_EMAILS_NOTA = 10;
const EMAIL = /^[^\s@,;<>"']+@[^\s@,;<>"']+\.[^\s@,;<>"']{2,}$/;

export const emailValido = (e: string) => e.length <= 254 && EMAIL.test(e);

/** Separa o que a pessoa digitou ("a@x.com; b@x.com, c@x.com") em endereços */
export const separarEmails = (texto: string) => texto.split(/[\s,;]+/).map((e) => e.trim()).filter(Boolean);

/** Só os válidos, sem repetir (sem diferença de maiúscula), na ordem, até o teto */
export function normalizarEmails(lista: readonly unknown[] | null | undefined): string[] {
  const vistos = new Set<string>();
  const saida: string[] = [];
  for (const v of lista ?? []) {
    if (typeof v !== "string") continue;
    const e = v.trim();
    const chave = e.toLowerCase();
    if (!emailValido(e) || vistos.has(chave)) continue;
    vistos.add(chave); saida.push(e);
    if (saida.length >= MAX_EMAILS_NOTA) break;
  }
  return saida;
}
