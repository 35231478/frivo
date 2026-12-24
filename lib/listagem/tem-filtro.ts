/**
 * O endereço da lista tem pesquisa ou filtro? Separa "vazia pela primeira vez" de "sem resultado"
 * (components/ui/sem-dado.tsx). O que é da tela não conta: aba, ordem, tamanho da página, período, volta, qual relatório
 * está aberto e o desenho dele (colunas, linhas, gráfico, base). Sem isso, "Limpar filtros" fechava o relatório.
 */
const NAO_E_FILTRO = new Set([
  "aba", "secao", "ordem", "dir", "por", "porPagina", "pagina", "visao", "view", "tipo", "lado", "voltar", "veiculo",
  "periodo", "ref", "prel", "de", "ate", "mes", "ano", "dia", "data", "ordenar",
  "modelo", "personalizado", "editar", "lista", "form",
  "colunas", "linhas", "coluna", "grafico", "totais", "detalhe", "base", "valor", "regime", "periodicidade",
]);

/** `daTela`: o que nesta lista é filtro, embora noutra seja aba ou período ("tipo" em Faturas e Orçamentos) */
export const eFiltro = (param: string, daTela: readonly string[] = []) => daTela.includes(param) || !NAO_E_FILTRO.has(param);

export function temFiltro(sp: Record<string, string | string[] | undefined>, daTela: readonly string[] = []): boolean {
  return Object.entries(sp).some(([k, v]) => eFiltro(k, daTela) && (Array.isArray(v) ? v.length > 0 : !!v?.trim()));
}
