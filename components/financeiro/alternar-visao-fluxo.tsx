import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * Os rótulos da barra do fluxo, como no Conta Azul: o mês e o ano já se explicam (o rótulo fica só para o leitor de tela) e
 * os outros vão para o lado do campo. No celular, sem espaço ao lado, continuam em cima.
 */
export const ROTULOS_DA_BARRA = cn(
  "[&_[data-periodo-rotulo-tela]]:sr-only [&_[data-rotulo-ano]]:sr-only",
  "lg:[&_[data-seletor-contas]]:flex-row lg:[&_[data-seletor-contas]]:items-center",
  "lg:[&_[data-seletor-contas]]:gap-2",
  "lg:[&_label]:flex lg:[&_label]:items-center lg:[&_label]:gap-2 lg:[&_label]:space-y-0",
);

/** O par Diário | Mensal do Fluxo de caixa (Parte 4), com o mesmo filtro de conta nas duas visões */
export function AlternarVisaoFluxo({ visao, hrefDiario, hrefMensal }: { visao: "diario" | "mensal"; hrefDiario: string; hrefMensal: string }) {
  const item = (ativo: boolean) => cn(
    "inline-flex items-center px-3 py-1.5 text-sm font-medium rounded-md transition-colors",
    ativo ? "bg-white text-ink shadow-sm" : "text-ink-muted hover:text-ink",
  );
  return (
    <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-surface-alt border border-surface-border" role="group" aria-label="Visão" data-alternar-visao>
      <Link href={hrefDiario} className={item(visao === "diario")} aria-current={visao === "diario" ? "page" : undefined} data-visao="diario">Diário</Link>
      <Link href={hrefMensal} className={item(visao === "mensal")} aria-current={visao === "mensal" ? "page" : undefined} data-visao="mensal">Mensal</Link>
    </div>
  );
}
