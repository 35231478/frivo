import { AlertTriangle } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { cn } from "@/lib/utils";
import { AVISO_JORNADA_VAZIA, DICA_JORNADA_VAZIA } from "@/lib/admissao/admissao";

/**
 * PJ4.2 (decisão 6): o contrato usa {{jornada}} e a ficha está sem jornada. Só avisa (o link e a assinatura seguem);
 * o porquê fica na dica. `curto`: na lista ("Sem jornada"); inteiro no painel da ficha.
 */
export function AvisoJornadaContrato({ curto = false, className }: { curto?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs text-atencao-texto", className)} data-aviso-jornada-contrato>
      <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden />
      <span>{curto ? "Sem jornada" : AVISO_JORNADA_VAZIA}</span>
      <Dica rotulo="Jornada do contrato" texto={DICA_JORNADA_VAZIA} />
    </span>
  );
}
