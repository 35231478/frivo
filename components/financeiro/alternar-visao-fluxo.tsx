import Link from "next/link";
import { cn } from "@/lib/utils";

/** O par Diário | Mensal do Fluxo de caixa (Parte 4), com o mesmo filtro de conta nas duas visões */
export function AlternarVisaoFluxo({ visao, hrefDiario, hrefMensal }: { visao: "diario" | "mensal"; hrefDiario: string; hrefMensal: string }) {
  const item = (ativo: boolean) => cn(
    "px-3 py-1.5 text-sm font-medium rounded-md transition-colors",
    ativo ? "bg-white text-ink shadow-sm" : "text-ink-muted hover:text-ink",
  );
  return (
    <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-surface-alt border border-surface-border" role="group" aria-label="Visão" data-alternar-visao>
      <Link href={hrefDiario} className={item(visao === "diario")} aria-current={visao === "diario" ? "page" : undefined} data-visao="diario">Diário</Link>
      <Link href={hrefMensal} className={item(visao === "mensal")} aria-current={visao === "mensal" ? "page" : undefined} data-visao="mensal">Mensal</Link>
    </div>
  );
}
