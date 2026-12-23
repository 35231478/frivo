/**
 * A página da lista de um relatório. A tela recebe só as linhas da página (50, ou 25/100 pelo `por`); os totais, os
 * cartões e o Exportar continuam com todas. Com anos de dados, mandar todas as linhas fazia a página passar de
 * dezenas de MB (a Análise de pagamentos e recebimentos de 3 anos tinha 46 MB).
 */
import { lerPaginacao, paginaValida, type ParamsUrl } from "@/lib/listagem";

export interface PaginaDoRelatorio<T> {
  linhas: T[];
  pagina: number;
  porPagina: number;
  /** Quantas linhas há ao todo (o "de 312" do rodapé) */
  total: number;
}

/** As linhas da página pedida na URL (`pagina` e `por`); página além do fim vira a última */
export function paginaDoRelatorio<T>(linhas: readonly T[], sp: ParamsUrl): PaginaDoRelatorio<T> {
  const { pagina: pedida, porPagina } = lerPaginacao(sp);
  const pagina = paginaValida(pedida, porPagina, linhas.length);
  return { linhas: linhas.slice((pagina - 1) * porPagina, pagina * porPagina), pagina, porPagina, total: linhas.length };
}
