"use client";

/** As partes da tela Dados da empresa: o índice leva a cada uma sem rolar à procura */
export const PARTES_EMPRESA = [
  { id: "empresa-dados", rotulo: "Dados da empresa" },
  { id: "empresa-endereco", rotulo: "Endereço" },
  { id: "empresa-banco", rotulo: "Dados bancários" },
  { id: "empresa-rt", rotulo: "Responsáveis técnicos" },
] as const;

/** O ponto de chegada, logo acima de cada parte */
export const Ancora = ({ id }: { id: (typeof PARTES_EMPRESA)[number]["id"] }) => <span id={id} className="block h-0 !mt-0 scroll-mt-4" aria-hidden />;

export function IndiceEmpresa() {
  return (
    <nav aria-label="Partes dos dados da empresa" className="flex flex-wrap gap-x-5 gap-y-1 border-b border-surface-linha lg:flex-col lg:flex-nowrap lg:gap-0 lg:border-b-0 lg:self-start lg:sticky lg:top-4" data-indice-empresa>
      {PARTES_EMPRESA.map((p) => (
        <button key={p.id} type="button" className="min-h-10 text-sm text-left font-medium text-primary-600 hover:text-primary-700"
          onClick={() => document.getElementById(p.id)?.scrollIntoView({ behavior: "smooth", block: "start" })}>{p.rotulo}</button>
      ))}
    </nav>
  );
}
