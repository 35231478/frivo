/**
 * O endereço da lista tem pesquisa ou filtro? Separa "vazia pela primeira vez" de "sem resultado"
 * (components/ui/sem-dado.tsx). O que é da tela (aba, ordem, tamanho da página, período, volta) não conta.
 */
const NAO_E_FILTRO = new Set([
  "aba", "secao", "ordem", "dir", "por", "porPagina", "pagina", "visao", "view", "tipo", "lado", "voltar", "veiculo",
  "periodo", "ref", "prel", "de", "ate", "mes", "ano", "dia", "data",
]);

export const eFiltro = (param: string) => !NAO_E_FILTRO.has(param);

export function temFiltro(sp: Record<string, string | string[] | undefined>): boolean {
  return Object.entries(sp).some(([k, v]) => eFiltro(k) && (Array.isArray(v) ? v.length > 0 : !!v?.trim()));
}
