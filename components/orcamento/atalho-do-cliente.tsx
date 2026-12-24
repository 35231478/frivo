import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { COR_STATUS_FINANCEIRO_CALC } from "@/lib/clientes/status-financeiro-regra";
import { cn } from "@/lib/utils";

/** Embaixo do cliente escolhido: o cadastro dele em outra aba e o aviso de parcela vencida (sem o valor) */
export function AtalhoDoCliente({ clienteId, inadimplente }: { clienteId: string; inadimplente: boolean }) {
  return (
    <span className="mt-1.5 flex flex-wrap items-center gap-2 text-xs" data-atalho-do-cliente>
      <Link prefetch={false} href={`/clientes/${clienteId}`} target="_blank" className="inline-flex items-center gap-1 font-medium text-primary-600 hover:underline">
        Abrir cadastro <ExternalLink className="h-3 w-3" aria-hidden />
      </Link>
      {inadimplente && (
        <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold", COR_STATUS_FINANCEIRO_CALC.INADIMPLENTE)} title="Tem parcela vencida em aberto" data-inadimplente>Inadimplente</span>
      )}
    </span>
  );
}
