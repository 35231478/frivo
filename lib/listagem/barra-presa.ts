/**
 * A barra presa das listas que seguem o Conta Azul (components/listagem/barra-presa): ao rolar, a pesquisa, o período,
 * o "Voltar ao topo" e as páginas ficam presos no alto, e o cabeçalho da tabela logo embaixo dela.
 */
export const ALTURA_BARRA_PRESA = 56;
/** O cabeçalho entra 2px embaixo da barra: a borda da tabela não acompanha o `sticky` e deixaria passar um fio da linha */
export const ENCAIXE_CABECALHO = 2;
/** O que rola a página no painel (app/(dashboard)/layout) */
export const ID_ROLAGEM = "conteudo-scroll";
/** A distância do `top` do cabeçalho preso (a barra calcula: a altura dela menos o respiro da área que rola) */
export const VAR_TOPO_PRESO = "--topo-preso";

/** A barra aparece quando a barra de filtros da tela saiu inteira pelo alto da área que rola */
export const mostraBarraPresa = (m: { filtrosFundo: number; areaTopo: number }) => m.filtrosFundo <= m.areaTopo;

/**
 * Quanto o cabeçalho desce para ficar embaixo da barra (a tabela que rola na horizontal não aceita `sticky`): 0 antes
 * de chegar lá, e nunca além da última linha. Sem a barra (`comBarra: false`), encosta no topo da área que rola.
 */
export function deslocamentoCabecalho(m: { areaTopo: number; tabelaTopo: number; tabelaAltura: number; cabecalhoAltura: number; comBarra?: boolean }): number {
  const desce = m.areaTopo + (m.comBarra === false ? 0 : ALTURA_BARRA_PRESA - ENCAIXE_CABECALHO) - m.tabelaTopo;
  return Math.max(0, Math.min(desce, m.tabelaAltura - 2 * m.cabecalhoAltura));
}
