"use client";

import { useEffect } from "react";
import { Printer } from "lucide-react";
import { useImprimirComFotos } from "@/components/relatorio/fotos-na-impressao";

/** Espera as imagens da página carregarem antes de abrir a impressão (as fotos do relatório vêm por rota) */
export function AutoPrint() {
  const { fotos, imprimir } = useImprimirComFotos();
  useEffect(() => {
    const timer = setTimeout(() => void imprimir(), 600);
    return () => clearTimeout(timer);
  }, [imprimir]);

  if (fotos) return (
    <p className="print-hide print:hidden text-center text-xs text-ink-muted mt-4 tabular-nums" aria-live="polite" data-carregando-fotos>
      Carregando fotos: {fotos.prontas} de {fotos.total}
    </p>
  );

  return (
    <p className="print-hide print:hidden text-center text-xs text-ink-muted mt-4">
      A impressão não abriu?{" "}
      <button
        type="button"
        onClick={() => void imprimir()}
        className="inline-flex items-center gap-1 text-primary-600 hover:underline font-semibold"
      >
        <Printer className="w-3.5 h-3.5" /> Imprimir
      </button>
    </p>
  );
}
