/**
 * PC2-19: o topo das páginas públicas abertas pelo portal. O logo e o nome da empresa prestadora (os mesmos do
 * cabeçalho do portal), no lugar do logo do Frivo. Sem logo cadastrado, só o nome. No celular, com logo, só o logo
 * na tela (o leitor de tela lê o nome; ele não cabe ao lado do "Imprimir / PDF" e já está no cabeçalho do documento).
 */
export function TopoDaEmpresa({ empresaNome, logo }: { empresaNome: string; logo: string | null }) {
  return (
    <div className="flex items-center gap-3 min-w-0" data-topo-empresa>
      {logo && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logo} alt="" className="h-9 w-auto max-w-[120px] object-contain shrink-0" data-topo-empresa-logo />
      )}
      {empresaNome && <p className={logo ? "max-sm:sr-only font-display font-semibold text-ink truncate" : "font-display font-semibold text-ink truncate"} data-topo-empresa-nome>{empresaNome}</p>}
    </div>
  );
}
