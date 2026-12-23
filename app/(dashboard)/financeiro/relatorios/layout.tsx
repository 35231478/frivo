/**
 * Marca as páginas de relatório do financeiro (só a marca: `display: contents` não muda o desenho) para a regra de
 * CSS das tabelas de relatório no espaço apertado (app/globals.css, [data-pagina-relatorio]): zoom do navegador em 90 a
 * 125% em 1366, como o escritório usa (pedido do Edione, 22/12).
 */
export default function LayoutRelatorios({ children }: { children: React.ReactNode }) {
  return <div className="contents" data-pagina-relatorio>{children}</div>;
}
