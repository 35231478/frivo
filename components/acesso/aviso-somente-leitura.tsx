import { Eye } from "lucide-react";
import { MENSAGEM_SOMENTE_LEITURA } from "@/lib/acesso/somente-leitura";

/**
 * Acesso e contador, PR 3: a faixa fina do topo para quem está em SOMENTE LEITURA (o perfil Contador). Explica por que
 * não há botões de alterar nas telas e por que uma gravação seria recusada (lib/acesso/somente-leitura).
 */
export function AvisoSomenteLeitura({ empresa }: { empresa?: string | null }) {
  return (
    <div role="status" data-aviso-somente-leitura
      className="flex items-center gap-2 border-b border-surface-border bg-surface-alt px-4 sm:px-6 py-1.5 text-xs text-ink-muted print:hidden">
      <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">
        {/* No celular o topo não mostra a empresa, e o contador que atende várias não sabe de qual são os números */}
        {empresa && <strong className="block font-semibold text-ink lg:hidden" data-aviso-leitura-empresa>{empresa}</strong>}
        {MENSAGEM_SOMENTE_LEITURA}
      </span>
    </div>
  );
}
