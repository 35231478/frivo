import { cn } from "@/lib/utils";

/**
 * O equipamento da OS está inativo no cadastro (trocado, retirado): o técnico confere antes de mexer nele. O dado vem com
 * a OS, então aparece sem sinal também. `curto`: só o fato, na linha da lista.
 */
export function AvisoInativo({ ativo, curto, className }: { ativo?: boolean; curto?: boolean; className?: string }) {
  if (ativo !== false) return null;
  const texto = curto ? "Inativo no cadastro" : "Equipamento inativo no cadastro. Confirmar com o escritório.";
  return curto
    ? <span className={cn("text-atencao-texto", className)} data-equip-inativo>{texto}</span>
    : <p className={cn("text-sm text-atencao-texto", className)} data-equip-inativo>{texto}</p>;
}
