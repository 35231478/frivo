import { MessageSquareText } from "lucide-react";
import { formatarData } from "@/lib/utils";
import type { AjustePedido } from "@/lib/orcamentos/ajuste";

const PROXIMO_PASSO = "O orçamento voltou para rascunho: ajuste e envie de novo.";

/** PC2-13: na ficha do orçamento, o pedido de ajuste do cliente em aberto (quem, quando e o comentário) */
export function AvisoAjustePedido({ ajuste }: { ajuste: AjustePedido }) {
  return (
    <section className="rounded-card border border-atencao/30 bg-atencao-claro px-5 py-4 flex items-start gap-3" data-ajuste-pedido>
      <MessageSquareText className="w-5 h-5 shrink-0 mt-0.5 text-atencao-texto" aria-hidden />
      <div className="min-w-0 space-y-1">
        <p className="font-semibold text-ink">
          O cliente pediu ajuste{ajuste.quem ? `: ${ajuste.quem}` : ""}, em {formatarData(ajuste.em, "dd/MM/yyyy 'às' HH:mm")}
        </p>
        <p className="text-sm text-ink whitespace-pre-line" data-ajuste-comentario>“{ajuste.comentario}”</p>
        <p className="text-xs text-ink-muted">{PROXIMO_PASSO}</p>
      </div>
    </section>
  );
}
