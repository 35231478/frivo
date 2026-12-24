import type { ReactNode } from "react";
import type { MarcaDaEntrada } from "@/lib/portal/empresa-da-entrada";

/**
 * A moldura das telas de ENTRADA do portal (entrar, criar a senha, esqueci a senha, nova senha), um jeito só: a marca da
 * EMPRESA prestadora, o cartão branco com o formulário e uma linha de apoio. Sem saber a empresa (o primeiro acesso pelo
 * endereço, sem link), fica só "Portal do cliente": o cliente é da empresa, não do Frivo.
 */
export function PortalEntrada({ children, rodape, marca }: { children: ReactNode; rodape?: ReactNode; marca?: MarcaDaEntrada | null }) {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 bg-surface-page" data-portal-entrada>
      <div className="w-full max-w-[400px]">
        <div className="flex flex-col items-center text-center mb-8" data-entrada-marca={marca ? "empresa" : "sem-empresa"}>
          {marca?.logo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={marca.logo} alt={marca.nome} className="h-14 w-auto max-w-[240px] object-contain" />
          )}
          {marca && !marca.logo && <p className="font-display text-2xl font-bold text-ink break-words">{marca.nome}</p>}
          {marca
            ? <p className="text-ink-muted text-sm mt-3">Portal do cliente</p>
            : <p className="font-display text-2xl font-bold text-ink">Portal do cliente</p>}
        </div>
        <div className="bg-white rounded-card shadow-card border border-surface-border px-6 py-7 md:px-8">{children}</div>
        {rodape && <p className="text-center text-xs text-ink-muted mt-6">{rodape}</p>}
      </div>
    </div>
  );
}
