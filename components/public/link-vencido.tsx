import { Clock } from "lucide-react";

/**
 * SEG-12: o link público que passou de 180 dias desde o último envio (lib/publico/validade). Nenhum dado do documento e
 * nenhuma marca, como o LinkIndisponivel. A empresa reenvia e o link volta a abrir.
 */
export function LinkVencido() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center" data-link-vencido>
      <Clock className="w-12 h-12 text-ink-subtle mb-4" aria-hidden />
      <h1 className="text-xl font-bold text-ink">Link vencido</h1>
      <p className="text-sm text-ink-muted mt-2 max-w-sm">
        Este link venceu. Peça à empresa que o enviou um novo envio do documento.
      </p>
    </div>
  );
}
