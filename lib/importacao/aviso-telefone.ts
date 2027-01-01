/**
 * O telefone sem DDD entra como está (o Frivo não adivinha o DDD), mas o WhatsApp e a ligação do app não chegam nele:
 * a prévia diz a linha, e a pessoa completa na planilha antes de gravar. 0800, 4004 e 3003 não têm DDD.
 */
export const CAMPOS_TELEFONE = ["telefone", "celular", "whatsapp"];
export function avisosDeTelefone(dados: Record<string, unknown> | undefined): string[] {
  return CAMPOS_TELEFONE.flatMap((c) => {
    const t = typeof dados?.[c] === "string" ? String(dados[c]).trim() : "";
    const n = t.replace(/\D/g, "");
    if (/^(400|300)\d{5}$/.test(n)) return [];
    if (n.length === 8 || n.length === 9) return [`${c}: “${t}” está sem o DDD.`];
    if (n.length > 13 && /[/;|]/.test(t)) return [`${c}: “${t}” tem mais de um número. Deixar um só.`];
    return [];
  });
}
