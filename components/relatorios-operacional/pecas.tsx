"use client";

import Link from "next/link";
import type { ComponentType, ReactNode } from "react";
import { Eye, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { Dica } from "@/components/ui/dica";
import { textoMedia } from "@/lib/relatorios-operacional/abas";

/** Um bloco do relatório: o título, a explicação na ⓘ e, à direita, o olho que abre a lista inteira */
export function Bloco({ titulo, dica, sub, href, children, className, id }: {
  titulo: string; dica?: string; sub?: ReactNode; href?: string; children: ReactNode; className?: string; id: string;
}) {
  return (
    <section className={cn("card p-4 min-w-0", className)} data-bloco={id}>
      <div className="flex items-start justify-between gap-2 mb-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-ink flex items-center gap-1">{titulo}{dica && <Dica texto={dica} rotulo={titulo} />}</h2>
          {sub && <p className="text-xs text-ink-muted">{sub}</p>}
        </div>
        {href && <Olho href={href} rotulo={`Abrir a lista: ${titulo}`} />}
      </div>
      {children}
    </section>
  );
}

/** O olho do Field: abre a lista que formou o número */
export function Olho({ href, rotulo }: { href: string; rotulo: string }) {
  return (
    <Link href={href} prefetch={false} aria-label={rotulo} title="Abrir a lista" data-olho
      className="inline-flex items-center justify-center w-8 h-8 -m-1 rounded-md text-ink-subtle hover:bg-surface-alt hover:text-acento shrink-0">
      <Eye className="w-4 h-4" aria-hidden />
    </Link>
  );
}

/** Um número grande: o cartão inteiro abre a lista. A ⓘ fica fora do link. */
export function CartaoNumero({ id, rotulo, valor, sub, dica, href, icone: Icone, longo, cor }: {
  id: string; rotulo: string; valor: string; sub?: string; dica?: string; href: string; icone: ComponentType<{ className?: string }>;
  /** Valor comprido em cartão estreito ("110h 20min"): letra menor no celular */
  longo?: boolean;
  /** A cor da situação que o número conta (lib/operacao/situacao); sem ela, o texto comum */
  cor?: string;
}) {
  return (
    <div className="relative min-w-0" data-cartao={id}>
      <Link href={href} prefetch={false} aria-label={`${rotulo}: ${valor}. Abrir a lista`} className="card block h-full px-4 py-3 transition-colors hover:border-acento/40 hover:bg-acento-claro/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-acento">
        <span className={cn("flex items-center gap-1.5 text-xs text-ink-muted", dica && "pr-5")}><Icone className="hidden sm:block w-3.5 h-3.5 text-ink-subtle shrink-0" /><span className="truncate">{rotulo}</span></span>
        <span className="mt-1 flex items-end justify-between gap-2">
          <span className={cn("font-display font-semibold tabular-nums text-ink leading-tight whitespace-nowrap", longo ? "text-lg sm:text-2xl" : "text-2xl")} style={cor ? { color: cor } : undefined} data-valor>{valor}</span>
          <Eye className="w-4 h-4 mb-1 text-ink-subtle shrink-0" aria-hidden />
        </span>
        {sub && <span className="block text-[11px] text-ink-subtle truncate">{sub}</span>}
      </Link>
      {dica && <span className="absolute top-2.5 right-3.5"><Dica texto={dica} rotulo={rotulo} /></span>}
    </div>
  );
}

/** As cinco estrelas da média (a fração preenche a estrela) */
export function Estrelas({ media, tamanho = "w-4 h-4" }: { media: number | null; tamanho?: string }) {
  return (
    <span className="inline-flex items-center gap-0.5" role="img" aria-label={media === null ? "Sem avaliação" : `${textoMedia(media)} de 5`}>
      {[1, 2, 3, 4, 5].map((n) => {
        const parte = Math.max(0, Math.min(1, (media ?? 0) - (n - 1)));
        return (
          <span key={n} className={cn("relative inline-block", tamanho)}>
            <Star className={cn("absolute inset-0 text-ink-subtle", tamanho)} aria-hidden />
            {parte > 0 && <span className="absolute inset-0 overflow-hidden" style={{ width: `${parte * 100}%` }}><Star className={cn("text-atencao fill-atencao max-w-none", tamanho)} aria-hidden /></span>}
          </span>
        );
      })}
    </span>
  );
}

/** As barras deitadas de uma distribuição (por tipo, por nota): o nome, a barra, o número e o percentual. Cada linha abre a lista. */
export function BarrasDistribuicao({ itens, total, rotulo, formatar }: { itens: { id: string; nome: ReactNode; texto: string; quantas: number; href: string }[]; total: number; rotulo: string; /** O valor em reais, no lugar da quantidade */ formatar?: (v: number) => string }) {
  const escrever = formatar ?? ((v: number) => v.toLocaleString("pt-BR"));
  const maior = Math.max(1, ...itens.map((i) => i.quantas));
  return (
    <ul className="space-y-1" aria-label={rotulo} data-distribuicao>
      {itens.map((i) => {
        const pct = total ? (i.quantas / total) * 100 : 0;
        const corpo = (
          <>
            <span className="w-28 sm:w-40 shrink-0 truncate text-ink" title={i.texto}>{i.nome}</span>
            <span className="flex-1 h-2.5 rounded-sm bg-surface-alt overflow-hidden"><span className="block h-full rounded-sm bg-acento" style={{ width: `${(i.quantas / maior) * 100}%` }} /></span>
            <span className={cn("text-right tabular-nums font-semibold text-ink whitespace-nowrap", formatar ? "w-24" : "w-10")}>{escrever(i.quantas)}</span>
            <span className="w-12 text-right tabular-nums text-ink-muted">{pct.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</span>
          </>
        );
        const classe = "flex items-center gap-2 text-xs py-1 px-1.5 -mx-1.5 rounded-md";
        return (
          <li key={i.id} data-item={i.id}>
            {i.quantas > 0
              ? <Link href={i.href} prefetch={false} aria-label={`${i.texto}: ${formatar ? formatar(i.quantas) : i.quantas}. Abrir a lista`} className={cn(classe, "hover:bg-surface-alt")}>{corpo}</Link>
              : <span className={classe}>{corpo}</span>}
          </li>
        );
      })}
    </ul>
  );
}
