import Link from "next/link";
import { Dica } from "@/components/ui/dica";
import type { ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * As peças de TODAS as telas do portal do cliente (um jeito só): o título da página, a seção (cartão com cabeçalho), o
 * estado vazio e a lista de dados. Tipografia e espaçamentos do escritório: título em Archivo 2xl, seção em cartão com
 * cabeçalho de 14px, respiro de 24px entre blocos. Sem ícone decorativo no título (sóbrio).
 */

export function PortalTitulo({ titulo, descricao, dica, acoes, voltar }: {
  titulo: string; descricao?: ReactNode; acoes?: ReactNode;
  /** O que a tela faz, na (i) ao lado do título: o subtítulo fica só para dado ("Em aberto: R$ ...") */
  dica?: ReactNode;
  /** Volta para a lista (detalhe): o rótulo é o nome da lista ("Equipamentos") */
  voltar?: { href: string; rotulo: string };
}) {
  return (
    <header className="space-y-2" data-portal-titulo>
      {voltar && (
        <Link href={voltar.href} className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-acento max-md:-my-3 max-md:min-h-[44px] max-md:pr-3" data-portal-voltar>
          <ChevronLeft className="w-4 h-4" aria-hidden /> {voltar.rotulo}
        </Link>
      )}
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold text-ink tracking-tight break-words">{titulo}{dica && <Dica texto={dica} rotulo={titulo} className="ml-1.5 align-middle" />}</h1>
          {descricao && <p className="text-sm text-ink-muted mt-1">{descricao}</p>}
        </div>
        {acoes && <div className="flex items-center gap-2 flex-wrap">{acoes}</div>}
      </div>
    </header>
  );
}

/** Cartão com cabeçalho: título, contagem/apoio e a ação à direita ("Ver todos"). `corpo="lista"`: linhas encostadas na borda. */
export function PortalSecao({ titulo, apoio, acao, children, corpo = "padded", className, ...dados }: {
  titulo: string; apoio?: ReactNode; acao?: ReactNode; children: ReactNode; corpo?: "padded" | "lista"; className?: string;
} & Record<`data-${string}`, string | boolean | undefined>) {
  return (
    <section {...dados} className={cn("bg-white rounded-card border border-surface-border shadow-card overflow-hidden", className)}>
      <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-surface-linha">
        <h2 className="text-sm font-semibold text-ink min-w-0">
          {titulo}
          {apoio !== undefined && <span className="ml-2 font-normal text-ink-muted tabular-nums">{apoio}</span>}
        </h2>
        {/* No celular o link do quadro tem 44 px de toque, sem aumentar o cabeçalho (docs/padrao-celular.md) */}
        {acao && <div className="shrink-0 text-sm max-md:-my-3 max-md:[&>a]:inline-flex max-md:[&>a]:min-h-[44px] max-md:[&>a]:items-center max-md:[&>a]:pl-4">{acao}</div>}
      </div>
      <div className={corpo === "padded" ? "p-5" : ""}>{children}</div>
    </section>
  );
}

/** Estado vazio: o que não há e, quando cabe, o que fazer */
export function PortalVazio({ icone: Icone, titulo, texto, acao, compacto = false }: {
  icone: React.ComponentType<{ className?: string }>; titulo: string; texto?: string; acao?: ReactNode; compacto?: boolean;
}) {
  return (
    <div className={cn("flex flex-col items-center text-center gap-1.5", compacto ? "py-6 px-4" : "py-12 px-6")} data-portal-vazio>
      <span className="mb-1 inline-flex items-center justify-center w-10 h-10 rounded-full bg-surface-page border border-surface-border">
        <Icone className="w-5 h-5 text-ink-subtle" />
      </span>
      <p className="text-sm font-medium text-ink">{titulo}</p>
      {texto && <p className="text-sm text-ink-muted max-w-sm">{texto}</p>}
      {acao && <div className="mt-2">{acao}</div>}
    </div>
  );
}

/** Lista de dados (rótulo pequeno em cima, valor embaixo), em grade */
export function PortalDados({ itens, colunas = 3 }: { itens: { rotulo: string; valor: ReactNode | null | undefined }[]; colunas?: 2 | 3 | 4 }) {
  const visiveis = itens.filter((i) => i.valor !== null && i.valor !== undefined && i.valor !== "");
  return (
    <dl className={cn("grid grid-cols-2 gap-x-6 gap-y-4", colunas === 3 && "md:grid-cols-3", colunas === 4 && "md:grid-cols-4")}>
      {visiveis.map((i) => (
        <div key={i.rotulo} className="min-w-0">
          <dt className="text-xs text-ink-muted">{i.rotulo}</dt>
          <dd className="text-sm text-ink mt-0.5 break-words">{i.valor}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Linha de uma lista dentro da seção (principal à esquerda, apoio embaixo, o que fica à direita) */
export function PortalLinha({ principal, apoio, direita, href, externo, ...dados }: {
  principal: ReactNode; apoio?: ReactNode; direita?: ReactNode; href?: string; externo?: boolean;
} & Record<`data-${string}`, string | boolean | undefined>) {
  const corpo = (
    <div className={cn("flex items-center justify-between gap-3 px-5 py-3", href && "hover:bg-surface-page transition-colors")}>
      <div className="min-w-0">
        <div className="text-sm font-medium text-ink break-words sm:truncate">{principal}</div>
        {apoio && <div className="text-xs text-ink-muted mt-0.5 break-words sm:truncate">{apoio}</div>}
      </div>
      {direita && <div className="shrink-0 flex items-center gap-2 text-sm">{direita}</div>}
    </div>
  );
  const atributos = { ...dados, className: "block border-b border-surface-linha last:border-0" };
  if (!href) return <div {...atributos}>{corpo}</div>;
  return externo
    ? <a href={href} target="_blank" rel="noopener noreferrer" {...atributos}>{corpo}</a>
    : <Link href={href} {...atributos}>{corpo}</Link>;
}

/** "03/12/2026" a partir de "AAAA-MM-DD" (o dia civil, sem fuso) */
export const diaBR = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");
