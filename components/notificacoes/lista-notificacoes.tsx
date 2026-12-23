"use client";

import Link from "next/link";
import { Mail, MailOpen, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { horaBR } from "@/lib/fuso";
import { agruparPorDia, type Notificacao } from "@/lib/notificacoes/regras";

const ACAO = "inline-flex items-center justify-center w-8 h-8 max-lg:w-11 max-lg:h-11 rounded-md text-ink-muted hover:text-ink hover:bg-surface-alt transition-colors";

/**
 * A lista de notificações do sino e da Central (padrão Field): agrupada pelo dia, com o ponto do não lido, o título, o
 * texto e a hora; à direita, a estrela e o envelope. O toque na linha marca como lida e abre o registro.
 */
export function ListaNotificacoes({ itens, onMarcar, onAbrir }: {
  itens: readonly Notificacao[];
  onMarcar: (id: string, mudanca: { lida?: boolean; favorita?: boolean }) => void;
  onAbrir?: () => void;
}) {
  return (
    <div data-lista-notificacoes>
      {agruparPorDia(itens).map((g) => (
        <section key={g.chave} aria-label={g.rotulo} data-dia-notificacoes={g.chave}>
          <h3 className="px-4 pt-3 pb-1 text-xs font-semibold text-ink-muted">{g.rotulo}</h3>
          <ul className="divide-y divide-surface-linha">
            {g.itens.map((n) => {
              const conteudo = (
                <>
                  <span aria-hidden className={cn("mt-1.5 w-2 h-2 rounded-full shrink-0", n.lida ? "bg-transparent" : "bg-ok")} data-ponto={n.lida ? "lida" : "nao-lida"} />
                  <span className="min-w-0 flex-1">
                    <span className={cn("block text-sm break-words", n.lida ? "text-ink-muted" : "font-medium text-ink")}>{n.titulo}{!n.lida && <span className="sr-only"> (não lida)</span>}</span>
                    {n.texto && <span className="block text-xs text-ink-muted line-clamp-2 break-words">{n.texto}</span>}
                    <time dateTime={n.em} className="block text-xs text-ink-subtle tabular-nums mt-0.5">{horaBR(n.em)}</time>
                  </span>
                </>
              );
              const classe = "flex-1 min-w-0 flex items-start gap-2.5 pl-4 py-3 text-left";
              const abrir = () => { if (!n.lida) onMarcar(n.id, { lida: true }); onAbrir?.(); };
              return (
                <li key={n.id} className="flex items-start pr-2 hover:bg-surface-alt/60 transition-colors" data-notificacao={n.id}>
                  {n.url ? <Link href={n.url} prefetch={false} onClick={abrir} className={classe}>{conteudo}</Link>
                    : <button type="button" onClick={() => { if (!n.lida) onMarcar(n.id, { lida: true }); }} className={classe}>{conteudo}</button>}
                  <span className="flex items-center pt-2 shrink-0">
                    <button type="button" className={ACAO} onClick={() => onMarcar(n.id, { favorita: !n.favorita })} aria-pressed={n.favorita} data-favoritar
                      aria-label={n.favorita ? "Tirar dos favoritos" : "Marcar como favorita"} title={n.favorita ? "Tirar dos favoritos" : "Marcar como favorita"}>
                      <Star className={cn("w-4 h-4", n.favorita && "fill-atencao text-atencao")} aria-hidden />
                    </button>
                    <button type="button" className={ACAO} onClick={() => onMarcar(n.id, { lida: !n.lida })} data-marcar-lida
                      aria-label={n.lida ? "Marcar como não lida" : "Marcar como lida"} title={n.lida ? "Marcar como não lida" : "Marcar como lida"}>
                      {n.lida ? <MailOpen className="w-4 h-4" aria-hidden /> : <Mail className="w-4 h-4" aria-hidden />}
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
