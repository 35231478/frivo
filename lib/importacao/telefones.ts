/** "62 3201-1000 / 62 99201-1000" na mesma célula são dois telefones; um só, ou o que não é telefone, volta inteiro */
export function telefonesDaCelula(t: string | undefined): string[] {
  if (!t) return [];
  const partes = t.split(/\s*[/;|]\s*|\s+(?:e|ou)\s+/i).filter(Boolean);
  return partes.length > 1 && partes.every((p) => { const n = p.replace(/\D/g, "").length; return n >= 8 && n <= 13; }) ? partes : [t];
}
