import Link from "next/link";
import { Lock } from "lucide-react";
import { msgMesFechado } from "@/lib/financeiro/mes-fechado";

/** A conta de um mês fechado: por que ela não muda, com o caminho para reabrir. `mes`: "AAAA-MM" */
export function AvisoMesFechado({ mes }: { mes?: string | null }) {
  if (!mes) return null;
  return (
    <p className="flex items-start gap-2 rounded-lg border border-surface-border bg-surface-alt px-3 py-2 text-sm text-ink" data-aviso-mes-fechado={mes}>
      <Lock className="w-4 h-4 mt-0.5 shrink-0 text-ink-muted" aria-hidden />
      <span className="min-w-0">
        {msgMesFechado([mes])}{" "}
        <Link href={`/financeiro/fechamento?mes=${mes}`} className="text-primary-600 font-medium whitespace-nowrap hover:underline">Abrir</Link>
      </span>
    </p>
  );
}
