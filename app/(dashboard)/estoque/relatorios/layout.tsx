/**
 * Marca os relatórios do estoque, como os do financeiro (só a marca: `display: contents` não muda o desenho): a mesma
 * regra de CSS das tabelas de relatório (app/globals.css, [data-pagina-relatorio]).
 */
export default function LayoutRelatoriosEstoque({ children }: { children: React.ReactNode }) {
  return <div className="contents" data-pagina-relatorio="estoque">{children}</div>;
}
