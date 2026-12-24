import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cn, formatarMoeda } from "@/lib/utils";
import { hrefInterno, type ListaIA } from "@/lib/ia/lista";

/**
 * A lista com link abaixo da resposta do Frivo IA (Fase 1, item 3): o resumo (quantidade e, quando o perfil vê
 * valores, o total) e cada registro abrindo a tela certa. Tudo vem do RESULTADO da ferramenta, não do texto da IA:
 * o número é o mesmo da tela que "Abrir na tela" mostra.
 */

export function contagemLista(l: Pick<ListaIA, "quantidade" | "unidade">) {
  if (!l.unidade) return null;
  const [um, varios] = l.unidade;
  return `${l.quantidade} ${l.quantidade === 1 ? um : varios}`;
}

export function ListaRespostaIA({ lista, aoAbrir }: { lista: ListaIA; aoAbrir?: () => void }) {
  if (!hrefInterno(lista.href)) return null;
  const itens = lista.itens.filter((i) => hrefInterno(i.href));
  const resumo = [contagemLista(lista), lista.total != null ? formatarMoeda(lista.total) : null].filter(Boolean).join(" · ");
  return (
    <section className="mt-3 rounded-lg border border-surface-border bg-white overflow-hidden" data-lista-ia>
      <header className="flex items-baseline justify-between gap-3 px-3 py-2 bg-surface-alt/60 border-b border-surface-border">
        <h3 className="text-xs font-semibold text-ink truncate">{lista.titulo}</h3>
        {resumo && <p className="text-xs text-ink-muted tabular-nums shrink-0" data-resumo-lista>{resumo}</p>}
      </header>
      {itens.length > 0 && (
        <ul className="divide-y divide-surface-border">
          {itens.map((i, k) => (
            <li key={`${i.href}-${k}`}>
              <Link href={i.href} onClick={aoAbrir} className="flex items-start justify-between gap-3 px-3 py-2 hover:bg-surface-alt" data-item-lista-ia>
                <span className="min-w-0">
                  <span className="block text-sm text-ink break-words sm:truncate">{i.rotulo}</span>
                  {i.detalhe && <span className="block text-xs text-ink-muted break-words sm:truncate">{i.detalhe}</span>}
                </span>
                {i.valor != null && <span className="text-sm text-ink tabular-nums shrink-0">{formatarMoeda(i.valor)}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link href={lista.href} onClick={aoAbrir} data-abrir-lista
        className={cn("flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium text-primary-600 hover:bg-primary-50", itens.length > 0 && "border-t border-surface-border")}>
        {lista.restantes > 0 ? `Ver mais ${lista.restantes} na tela` : "Abrir na tela"}
        <ChevronRight className="w-3.5 h-3.5" aria-hidden />
      </Link>
    </section>
  );
}
