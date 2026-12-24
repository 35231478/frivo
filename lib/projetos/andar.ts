/**
 * O ANDAR no nome da etapa da obra ("3º andar: infraestrutura") — regra pura: quem repete a etapa por andar e quem mostra o
 * andamento por andar leem daqui.
 */

/** O número do andar no nome: o que vem com º/ª ou junto de andar, pavimento, piso; depois, o da torre ou bloco; senão, o único número do nome */
function numeroNoNome(nome: string): { de: number; ate: number; valor: number } | null {
  const achados = [...nome.matchAll(/\d+/g)].map((m) => ({ de: m.index!, ate: m.index! + m[0].length, valor: Number(m[0]) }));
  // "Torre 2: 3º andar" é o 3º andar
  const andar = achados.find((a) => /^\s*[ºª°]/.test(nome.slice(a.ate)) || /^\s*(andar|pavimento|piso|pav\b)/i.test(nome.slice(a.ate)) || /(andar|pavimento|piso|pav\.?)\s*$/i.test(nome.slice(0, a.de)))
    ?? achados.find((a) => /(torre|bloco)\s*$/i.test(nome.slice(0, a.de)));
  return andar ?? (achados.length === 1 && achados[0].valor < 1000 ? achados[0] : null);
}

/** O andar da etapa repetida (null = o nome não tem andar) */
export const andarDoNome = (nome: string): number | null => numeroNoNome(nome)?.valor ?? null;
/** "1º andar: infraestrutura" no andar 3 = "3º andar: infraestrutura"; sem número, o andar entra na frente */
export function nomeNoAndar(nome: string, andar: number): string {
  const n = numeroNoNome(nome);
  if (!n) return `${andar}º andar: ${nome.trim()}`.slice(0, 120);
  const largura = n.ate - n.de; // "Andar 01" segue "Andar 02"
  return (nome.slice(0, n.de) + String(andar).padStart(nome[n.de] === "0" ? largura : 0, "0") + nome.slice(n.ate)).slice(0, 120);
}
