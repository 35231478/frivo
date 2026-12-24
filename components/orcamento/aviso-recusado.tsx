import { XCircle } from "lucide-react";
import { formatarData } from "@/lib/utils";

/** O orçamento recusado pelo cliente: quem, quando e o motivo, à vista na ficha (na linha do tempo ele se perde) */
export function AvisoRecusado({ quem, motivo, em }: { quem: string | null; motivo: string; em: Date | null }) {
  return (
    <section className="rounded-card border border-atrasado/20 bg-atrasado-claro px-5 py-4 flex items-start gap-3" data-aviso-recusado>
      <XCircle className="w-5 h-5 shrink-0 mt-0.5 text-atrasado-texto" aria-hidden />
      <div className="min-w-0 space-y-1">
        <p className="font-semibold text-ink">O cliente recusou{quem ? `: ${quem}` : ""}{em ? `, em ${formatarData(em, "dd/MM/yyyy 'às' HH:mm")}` : ""}</p>
        <p className="text-sm text-ink whitespace-pre-line">“{motivo}”</p>
      </div>
    </section>
  );
}
