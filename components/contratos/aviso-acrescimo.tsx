import { AlertTriangle } from "lucide-react";
import { avisoDeAcrescimo, type Acrescimos } from "@/lib/contratos/acrescimos";
import { cn } from "@/lib/utils";

/** O aviso de acréscimo perto (ou além) de 25%: na visualização e, ao vivo, embaixo do total no Editar. Nunca trava */
export function AvisoAcrescimo({ a }: { a: Acrescimos }) {
  const aviso = avisoDeAcrescimo(a);
  if (!aviso) return null;
  return (
    <p role="status" data-aviso-acrescimo={aviso.passou ? "passou" : "perto"}
      className={cn("flex items-start gap-2 rounded-lg px-3 py-2 text-sm", aviso.passou ? "bg-atrasado-claro text-atrasado-texto" : "bg-atencao-claro text-atencao-texto")}>
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {aviso.texto}
    </p>
  );
}
