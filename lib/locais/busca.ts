/**
 * ACHAR O LOCAL CERTO entre muitos do mesmo cliente (rede de lojas, escolas, condomínios): o texto que distingue dois
 * locais de nome parecido e a busca por palavras em qualquer ordem, iguais em todo seletor de local. Puro.
 */
export interface LocalParaBuscar {
  id: string; nome: string; ativo?: boolean | null;
  logradouro?: string | null; numero?: string | null; complemento?: string | null; bairro?: string | null; cidade?: string | null; estado?: string | null;
  cep?: string | null; cnpj?: string | null; razaoSocial?: string | null;
}

/** Acima disto a lista de locais ganha o campo de pesquisa */
export const LOCAIS_SEM_BUSCA = 6;

const limpo = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Todas as palavras digitadas aparecem no texto, em qualquer ordem, sem acento */
export function temAsPalavras(texto: string, busca: string): boolean {
  const alvo = limpo(texto);
  return limpo(busca).split(/\s+/).filter(Boolean).every((p) => alvo.includes(p));
}

/**
 * O filtro de uma lista: primeiro o trecho como foi digitado ("Produto 17" não traz o "Produto 117"); só quando ele não
 * aparece em ninguém, as palavras em qualquer ordem ("flores goiania" acha "Rua das Flores, Goiânia").
 */
export function filtrarPorBusca<T>(itens: readonly T[], textoDe: (item: T, i: number) => string, busca: string): T[] {
  const q = limpo(busca).trim();
  if (!q) return [...itens];
  const textos = itens.map((x, i) => limpo(textoDe(x, i)));
  const trecho = itens.filter((_, i) => textos[i].includes(q));
  if (trecho.length) return trecho;
  const palavras = q.split(/\s+/);
  return itens.filter((_, i) => palavras.every((p) => textos[i].includes(p)));
}

/** "Rua das Flores, 120, Centro, Goiânia/GO": só o que está preenchido */
export function enderecoDoLocal(u: LocalParaBuscar): string {
  const rua = [u.logradouro, u.numero].map((v) => v?.trim()).filter(Boolean).join(", ");
  const cidade = [u.cidade, u.estado].map((v) => v?.trim()).filter(Boolean).join("/");
  return [rua, u.bairro?.trim(), cidade].filter(Boolean).join(", ");
}

/** O que acha o local além do nome e do endereço: CEP e CNPJ (com e sem pontuação), complemento e razão social */
export function outrosTermosDoLocal(u: LocalParaBuscar): string {
  return [u.complemento, u.razaoSocial, ...[u.cep, u.cnpj].flatMap((v) => (v ? [v, v.replace(/\D/g, "")] : []))].filter(Boolean).join(" ");
}

export const localCombina = (u: LocalParaBuscar, busca: string) => temAsPalavras(`${u.nome} ${enderecoDoLocal(u)} ${outrosTermosDoLocal(u)}`, busca);
