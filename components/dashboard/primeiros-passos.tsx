"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, X } from "lucide-react";
import { CHAVE_PRIMEIROS_PASSOS, type PrimeirosPassos as Dados } from "@/lib/implantacao/primeiros-passos";
import { cn } from "@/lib/utils";

/**
 * "Primeiros passos" no Início da empresa nova: até 6 itens, contados do cadastro, cada um com um botão. O próximo item
 * leva o botão cheio. Some quando termina ou quando a pessoa fecha (a escolha é só dela, em preferencias_usuario).
 */
export function PrimeirosPassos({ dados }: { dados: Dados }) {
  const [fechado, setFechado] = useState(false);
  if (fechado) return null;

  function fechar() {
    setFechado(true);
    void fetch(`/api/preferencias/${CHAVE_PRIMEIROS_PASSOS}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fechado: true }) }).catch(() => {});
  }

  return (
    <section className="rounded-card border border-surface-border bg-white shadow-card" aria-labelledby="primeiros-passos" data-primeiros-passos={`${dados.feitos}/${dados.total}`}>
      <div className="flex items-center gap-3 border-b border-surface-border px-4 py-2 sm:px-5">
        <h2 id="primeiros-passos" className="text-base font-medium text-ink">Primeiros passos</h2>
        <span className="text-[13px] text-ink-muted tabular-nums">{dados.feitos} de {dados.total}</span>
        <button type="button" onClick={fechar} aria-label="Fechar os primeiros passos" data-fechar-primeiros-passos
          className="-mr-2 ml-auto inline-flex h-11 w-11 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-page hover:text-ink">
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>
      <ol className="divide-y divide-surface-border">
        {dados.passos.map((p, i) => {
          const proximo = p.id === dados.proximo?.id;
          return (
            <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 sm:px-5" data-passo={p.id} data-feito={p.feito}>
              <span aria-hidden className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums",
                p.feito ? "bg-ok-claro text-ok-texto" : proximo ? "bg-acento text-white" : "bg-surface-page text-ink-muted")}>
                {p.feito ? <Check className="h-3.5 w-3.5" /> : i + 1}
              </span>
              <span className={cn("min-w-0 flex-1 text-sm", p.feito ? "text-ink-muted" : "text-ink")}>{p.titulo}{p.feito && <span className="sr-only"> (feito)</span>}
                {p.falta && <span className="block text-[13px] text-atencao-texto" data-passo-falta>{p.falta}</span>}
              </span>
              {p.feito && p.complemento && <Link href={p.href} className="btn-secondary" data-passo-complemento>{p.complemento}</Link>}
              {!p.feito && (
                <span className="flex basis-full flex-wrap items-center gap-2 pl-9 sm:basis-auto sm:pl-0">
                  {p.outro && <Link href={p.outro.href} className={proximo && p.outro.destaque ? "btn-primary" : "btn-secondary"} data-passo-outro>{p.outro.rotulo}</Link>}
                  <Link href={p.href} className={proximo && !p.outro?.destaque ? "btn-primary" : "btn-secondary"} data-passo-botao>{p.botao}</Link>
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
