/**
 * G7 (teste de campo 19/12, iPhone): as páginas que vão para o cliente desenham até a borda da tela (viewport-fit=cover,
 * app/layout.tsx), e no iPhone o relógio e a barra de cima ficavam POR CIMA do texto ("Leia o relatório abaixo..."
 * aparecia embaixo do relógio). Aqui:
 *  - o conteúdo começa depois da área segura de cima e termina antes da de baixo (o indicador de início);
 *  - a faixa do relógio fica branca e fixa: o texto que rola passa por baixo dela, não por baixo dos números.
 * Fora do iPhone (área segura zero) nada muda. As variáveis ficam em app/globals.css (--area-segura-topo/baixo).
 */
export function AreaSeguraDoCliente({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div aria-hidden data-faixa-do-relogio className="fixed inset-x-0 top-0 z-50 h-[var(--area-segura-topo)] bg-white print:hidden" />
      <div data-area-segura className="pt-[var(--area-segura-topo)] pb-[var(--area-segura-baixo)] print:p-0">{children}</div>
    </>
  );
}
