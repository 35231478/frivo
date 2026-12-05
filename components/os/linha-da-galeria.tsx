import { cn, formatarDataHora } from "@/lib/utils";
import { partesDaGaleria } from "@/lib/os/galeria";

/**
 * T2 (20): "Da galeria · tirada em 03/12/2026 16:42" na foto do serviço (app e escritório). A data é a informação
 * nova: a linha quebra antes dela quando falta espaço, mas nunca a corta (sem truncate nesta linha).
 */
export function LinhaDaGaleria({ tiradaEm, className }: { tiradaEm: string | null | undefined; className?: string }) {
  const p = partesDaGaleria(tiradaEm, formatarDataHora);
  return (
    <span className={cn("block text-ink-muted break-words", className)} data-foto-da-galeria>
      {p.rotulo}
      {p.data && <>{" "}<span className="whitespace-nowrap" data-data-galeria>{p.data}</span></>}
    </span>
  );
}
