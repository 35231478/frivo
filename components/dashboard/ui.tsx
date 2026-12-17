import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { cn, formatarMoeda } from "@/lib/utils";

/**
 * Peças visuais do painel, no padrão do Conta Azul e do Field (anotação do Edione, 16/12: "tirar a cara de IA"):
 * cartões brancos, título simples sem ícone, rótulo em caixa de frase, o número em destaque e uma linha de contexto.
 * Números ficam sempre na cor do texto; a cor de status aparece só num ponto ao lado da linha de contexto, e só quando
 * pede atenção (atencao, critico), sempre acompanhada de texto.
 */

export type Tom = "neutro" | "info" | "ok" | "atencao" | "critico";

/** Só os tons que pedem atenção ganham cor (o ponto e o texto do contexto); o resto fica neutro */
const TOM_CONTEXTO: Partial<Record<Tom, { ponto: string; texto: string }>> = {
  atencao: { ponto: "bg-atencao", texto: "text-atencao-texto" },
  critico: { ponto: "bg-atrasado", texto: "text-atrasado-texto" },
};

export function Bloco({ titulo, href, link = "Ver tudo", children, className, id }: {
  titulo: string; href?: string; link?: string; children: React.ReactNode; className?: string; id?: string;
}) {
  return (
    <section data-bloco={id} aria-labelledby={id ? `bloco-${id}` : undefined}
      className={cn("bg-white rounded-card border border-surface-border shadow-card p-5 flex flex-col min-w-0", className)}>
      <header className="flex items-center justify-between gap-3 mb-4">
        <h2 id={id ? `bloco-${id}` : undefined} className="font-display text-[15px] font-semibold text-ink">{titulo}</h2>
        {href && (
          <Link href={href} className="rounded text-sm font-medium text-acento hover:text-acento-hover hover:underline shrink-0">{link}</Link>
        )}
      </header>
      {children}
    </section>
  );
}

/** Indicador: rótulo, número grande e uma linha de contexto. */
export function Kpi({ rotulo, valor, moeda, detalhe, href, tom = "neutro" }: {
  rotulo: string; valor: number; moeda?: boolean; detalhe?: string; href?: string; tom?: Tom;
}) {
  const contexto = TOM_CONTEXTO[tom];
  const corpo = (
    <>
      <p className="text-[13px] text-ink-muted leading-tight truncate">{rotulo}</p>
      <p className={cn("font-display font-semibold text-ink tracking-tight tabular-nums mt-2 whitespace-nowrap", moeda ? "text-xl lg:text-[22px]" : "text-2xl")}>
        {moeda ? formatarMoeda(valor) : valor.toLocaleString("pt-BR")}
      </p>
      {detalhe && (
        <p className={cn("text-xs mt-1 leading-snug flex items-center gap-1.5", contexto ? contexto.texto : "text-ink-muted")} data-kpi-tom={contexto ? tom : undefined}>
          {contexto && <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", contexto.ponto)} aria-hidden />}
          <span className="min-w-0">{detalhe}</span>
        </p>
      )}
    </>
  );
  const cls = "block rounded-lg border border-surface-border bg-white px-4 py-3.5 min-w-0";
  return href
    ? <Link href={href} className={cn(cls, "hover:border-acento/50 hover:shadow-card transition-[border-color,box-shadow]")}>{corpo}</Link>
    : <div className={cls}>{corpo}</div>;
}

/** `valores`: blocos com valores em R$ ficam em 1 coluna no celular, para o número caber inteiro. */
export function GradeKpi({ children, colunas = 4, valores }: { children: React.ReactNode; colunas?: 2 | 3 | 4; valores?: boolean }) {
  return (
    <div className={cn("grid gap-3", valores ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-2", colunas === 3 && "lg:grid-cols-3", colunas === 4 && "lg:grid-cols-4")}>
      {children}
    </div>
  );
}

export function Vazio({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-ink-muted text-center py-6">{children}</p>;
}

export function BlocoComErro({ titulo }: { titulo: string }) {
  return (
    <Bloco titulo={titulo}>
      <p className="text-sm text-ink-muted flex items-center gap-2 py-4">
        <AlertTriangle className="w-4 h-4 text-atencao" aria-hidden /> Não foi possível carregar este bloco agora.
      </p>
    </Bloco>
  );
}

export { formatarMoeda };
