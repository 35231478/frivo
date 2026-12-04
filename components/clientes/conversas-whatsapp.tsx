import Link from "next/link";
import { MessageCircle } from "lucide-react";
import { formatarData } from "@/lib/utils";

export interface ConversaDoCliente { id: string; titulo: string; situacao: string; ultimaMensagemEm: string | null; previa: string | null }

/** Atendimento WhatsApp (PR 4): as conversas do cliente, com o atalho para cada uma na tela de Atendimento */
export function ConversasWhatsappCliente({ conversas }: { conversas: ConversaDoCliente[] }) {
  return (
    <ul className="divide-y divide-surface-border" data-conversas-cliente>
      {conversas.map((c) => (
        <li key={c.id} className="py-2.5 first:pt-0 last:pb-0">
          <Link href={`/atendimento?c=${encodeURIComponent(c.id)}`} data-conversa-cliente={c.id}
            className="flex items-start gap-2.5 rounded-lg -mx-2 px-2 py-1 hover:bg-surface-alt">
            <MessageCircle className="w-4 h-4 mt-0.5 shrink-0 text-ok-texto" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="flex items-center justify-between gap-2">
                <span className="font-medium text-ink truncate">{c.titulo}</span>
                <span className="text-xs text-ink-muted shrink-0">
                  {c.situacao === "ABERTA" ? "Aberta" : "Encerrada"}
                  {c.ultimaMensagemEm && ` · ${formatarData(c.ultimaMensagemEm, "dd/MM/yyyy HH:mm")}`}
                </span>
              </span>
              {c.previa && <span className="block text-sm text-ink-muted truncate">{c.previa}</span>}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
