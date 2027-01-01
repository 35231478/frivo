/** "62 3201-1000 / 62 99201-1000" na mesma célula são dois telefones; um só, ou o que não é telefone, volta inteiro */
export function telefonesDaCelula(t: string | undefined): string[] {
  if (!t) return [];
  const partes = t.split(/\s*[/;|]\s*|\s+(?:e|ou)\s+/i).filter(Boolean);
  return partes.length > 1 && partes.every((p) => { const n = p.replace(/\D/g, "").length; return n >= 8 && n <= 13; }) ? partes : [t];
}

/**
 * O zero de discagem na frente ("062999110008", "(062) 3201-1000"): no cadastro o número começa no DDD, e com o zero o
 * WhatsApp, a ligação e a busca não acham o cliente. DDD não tem zero: 0800, 0300 e 0500 ficam como estão.
 */
export function semZeroDeDiscagem(t: string): string {
  return t.split(/(\s*[/;|]\s*|\s+(?:e|ou)\s+)/i).map((p) => {
    const m = /^[\d\s().-]+$/.test(p) && /^0([1-9]{2})(9\d{4}|[2-9]\d{3})(\d{4})$/.exec(p.replace(/\D/g, ""));
    return m ? `(${m[1]}) ${m[2]}-${m[3]}` : p;
  }).join("");
}
