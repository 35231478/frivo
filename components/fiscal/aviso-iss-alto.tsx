import { AlertTriangle } from "lucide-react";
import { avisoIssAlto } from "@/lib/fiscal/aviso-iss";

/** O aviso da alíquota de ISS acima do teto, abaixo do campo (não impede salvar, como em Multa e juros) */
export function AvisoIssAlto({ valor }: { valor: string | null | undefined }) {
  const aviso = avisoIssAlto(valor);
  return aviso ? <p className="flex items-start gap-2 text-sm text-atencao-texto" data-aviso-iss-alto><AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden /> {aviso}</p> : null;
}
