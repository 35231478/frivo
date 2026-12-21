/**
 * G8 (teste de campo 19/12): o nome do cliente no relatório saía abreviado ("Conselho da Coord.reg. de Educ. de ...",
 * como veio do cadastro). Mostra primeiro o nome escrito por extenso, entre o nome fantasia e a razão social; o outro
 * fica embaixo, menor. Empate (os dois por extenso, ou os dois abreviados): o nome fantasia primeiro, como antes.
 */

/** Sufixos de empresa não contam como abreviação ("Ltda.", "S.A.", "Cia.", "ME", "EPP") */
const SUFIXO_EMPRESA = /\b(ltda|s\.?\s?a|s\/a|cia|me|epp|eireli|mei)\.?(?=\s|$)/gi;

/** Quantas palavras abreviadas o nome tem: "Coord.reg. de Educ." = 3 ("Coord.", "reg.", "Educ.") */
export function abreviacoes(nome: string | null | undefined): number {
  const limpo = (nome ?? "").replace(SUFIXO_EMPRESA, " ");
  return (limpo.match(/\p{L}{1,7}\.(?=\p{L}|\s|$)/gu) ?? []).length;
}

export function nomesDoCliente(c: { nome: string; nomeFantasia?: string | null }): { principal: string; outro: string | null } {
  const nome = c.nome.trim();
  const fantasia = (c.nomeFantasia ?? "").trim();
  if (!fantasia || fantasia.toLowerCase() === nome.toLowerCase()) return { principal: nome || fantasia, outro: null };
  return abreviacoes(nome) < abreviacoes(fantasia) ? { principal: nome, outro: fantasia } : { principal: fantasia, outro: nome };
}
