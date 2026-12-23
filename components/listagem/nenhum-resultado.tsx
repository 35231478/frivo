import type { ReactNode } from "react";

/**
 * A lista sem nenhuma linha por causa do período, da pesquisa ou de um filtro (como no Conta Azul): o desenho, "Nenhum
 * resultado encontrado" e a dica de trocar os filtros. `motivo` diz o que se procurou; `children`, os atalhos (Tirar
 * filtro, Ver todo o período, o primeiro passo).
 */
export function NenhumResultado({ motivo, children }: { motivo?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-10 text-center" data-lista-vazia>
      <svg viewBox="0 0 120 88" className="w-28 h-auto mb-1" aria-hidden data-desenho-vazio>
        <ellipse cx="60" cy="80" rx="46" ry="5" className="fill-surface-alt" />
        <rect x="24" y="12" width="56" height="62" rx="5" className="fill-white stroke-surface-border" strokeWidth="2" />
        <path d="M34 28h26M34 39h36M34 50h20" className="stroke-surface-border" strokeWidth="4" strokeLinecap="round" fill="none" />
        <circle cx="78" cy="52" r="15" className="fill-primary-50 stroke-primary-500" strokeWidth="3" />
        <path d="m89 63 11 11" className="stroke-primary-500" strokeWidth="5" strokeLinecap="round" />
      </svg>
      <p className="text-sm font-semibold text-ink">Nenhum resultado encontrado</p>
      {motivo && <p className="text-sm text-ink-muted" data-motivo-vazio>{motivo}</p>}
      <p className="text-xs text-ink-muted">Altere o período, a pesquisa ou os filtros.</p>
      {children}
    </div>
  );
}
