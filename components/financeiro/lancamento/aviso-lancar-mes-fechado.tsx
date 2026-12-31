import { Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import { msgLancarEmMesFechado } from "@/lib/financeiro/mes-fechado";

/** Antes de lançar num mês fechado (na tela e na planilha): o resultado muda e o contador precisa do pacote de novo */
export function AvisoLancarMesFechado({ meses, className }: { meses?: readonly string[] | null; className?: string }) {
  if (!meses?.length) return null;
  return (
    <p role="status" className={cn("flex items-start gap-2 rounded-lg border border-atencao/40 bg-atencao-claro px-3 py-2 text-sm text-atencao-texto", className)} data-aviso-lancar-mes-fechado={meses.join(",")}>
      <Lock className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />
      <span className="min-w-0">{msgLancarEmMesFechado(meses)}</span>
    </p>
  );
}
