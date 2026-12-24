import { AlertTriangle } from "lucide-react";
import { problemaDoBoleto, TEXTO_PROBLEMA, type ContaComBoleto, type ProblemaBoleto } from "@/lib/financeiro/boleto-problema";

/** Os que mexem com dinheiro: o do boleto vencido e o do código que falta já estão na linha da parcela */
const NO_DETALHE: ProblemaBoleto[] = ["PAGO_EM_DOBRO", "PAGO_ENCERRADA", "PAGO_SEM_BAIXA", "RECEBIDO_POR_FORA"];

/** A mesma causa da marca vermelha da lista (lib/financeiro/boleto-problema), escrita no topo do detalhe */
export function AvisoBoletoProblema({ conta }: { conta: ContaComBoleto }) {
  const problema = problemaDoBoleto(conta);
  if (!problema || !NO_DETALHE.includes(problema)) return null;
  return (
    <p className="flex items-start gap-2 rounded-lg border border-atencao/40 bg-atencao-claro px-3 py-2 text-sm text-atencao-texto" role="status" data-aviso-boleto={problema}>
      <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />
      <span className="min-w-0"><strong className="font-semibold">Boleto:</strong> {TEXTO_PROBLEMA[problema]}</span>
    </p>
  );
}
