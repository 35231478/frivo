import type { ReactNode } from "react";
import { FrivoLogo } from "@/components/layout/frivo-logo";

/**
 * A moldura das telas de ENTRADA do portal (entrar, criar a senha, esqueci a senha, nova senha) — um jeito só: o logo
 * do Frivo (antes de entrar não se sabe a empresa prestadora), o cartão branco com o formulário e uma linha de apoio.
 */
export function PortalEntrada({ children, rodape }: { children: ReactNode; rodape?: ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 bg-surface-page" data-portal-entrada>
      <div className="w-full max-w-[400px]">
        <div className="flex flex-col items-center mb-8">
          {/* Sem o "by Termofrio": o cliente é da empresa prestadora, não do produto */}
          <FrivoLogo size="lg" variant="dark" showSubtitle={false} />
          <p className="text-ink-muted text-sm mt-3">Portal do cliente</p>
        </div>
        <div className="bg-white rounded-card shadow-card border border-surface-border px-6 py-7 md:px-8">{children}</div>
        {rodape && <p className="text-center text-xs text-ink-muted mt-6">{rodape}</p>}
      </div>
    </div>
  );
}
