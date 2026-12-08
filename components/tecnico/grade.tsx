"use client";

/**
 * A GRADE do app do técnico: um jeito só de montar as telas no celular (390 px).
 *  - margem lateral: a do <main> da casca (16 px); nada encosta na borda;
 *  - card: fundo branco, borda e raio de card; entre cards, 12 px (`PILHA`);
 *  - texto: título do card (`TITULO_CARTAO`), linha de apoio (`APOIO`) e legenda (`LEGENDA`); frase explicativa vira
 *    legenda curta ou vai para a ajuda (ⓘ);
 *  - linha de lista (`LinhaApp`): ícone à esquerda, rótulo, valor curto à direita e a seta; 56 px de altura (o toque
 *    mínimo é 44 px em todo o app: `touch-target`);
 *  - subtela (`TopoSubtela`): o voltar sempre no alto, à esquerda, e o título logo abaixo.
 */
import { Children } from "react";
import { ArrowLeft, ChevronRight, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export const CARTAO = "bg-white rounded-card border border-surface-border";
/** O espaço entre os blocos de uma tela */
export const PILHA = "space-y-3";
export const TITULO_TELA = "text-2xl font-bold text-ink leading-tight";
export const TITULO_CARTAO = "text-base font-semibold text-ink";
export const APOIO = "text-sm text-ink-muted";
export const LEGENDA = "text-xs text-ink-muted";
/**
 * Título de um grupo de linhas ("Meu dinheiro"): rótulo fora do card, alinhado ao texto dele, sem maiúsculas
 * gritadas — o peso separa (docs/padrao-visual-app-tecnico.md)
 */
export const TITULO_GRUPO = "px-1 text-sm font-semibold text-ink-muted";
/** Os botões de largura inteira do app: o principal (acento) e o secundário (contorno) — os do primeiro acesso */
export const BOTAO_PRINCIPAL = "w-full rounded-card bg-acento text-white min-h-[48px] py-3 text-base font-bold inline-flex items-center justify-center gap-2 disabled:opacity-50 touch-target";
export const BOTAO_SECUNDARIO = "w-full rounded-card border border-surface-border bg-white text-ink min-h-[48px] py-3 text-base font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50 touch-target";
/** O campo de texto do app (o mesmo do "Avisar o escritório" do primeiro acesso) */
export const CAMPO_TEXTO = "w-full rounded-lg border border-surface-border bg-white px-3 py-2 text-base text-ink focus:outline-none focus:ring-2 focus:ring-acento";
/** Nome de cliente, endereço e descrição de equipamento: no máximo 2 linhas, com reticências */
export const DUAS_LINHAS = "line-clamp-2 break-words";
/**
 * Ações lado a lado numa caixa só, divididas por um fio (topo da OS, "Ler QR / Da lista", Corrigir / Excluir da
 * despesa): uma definição para todas; cada botão dentro dá a própria altura de toque (mínimo 44 px)
 */
export const BARRA_DIVIDIDA = "flex bg-white rounded-card border border-surface-border overflow-hidden [&>*~*]:border-l [&>*~*]:border-surface-border [&>*]:rounded-none";

type PropsLinha = {
  Icone: LucideIcon; rotulo: string;
  /** Valor curto à direita (R$ 135,00 · Feito hoje · Ligadas) */
  valor?: React.ReactNode;
  /** Legenda embaixo do valor ("a receber", "pendente") */
  legendaValor?: string;
  /** Linha de apoio embaixo do rótulo (curta) */
  apoio?: React.ReactNode;
  tom?: "normal" | "alerta";
  onClick?: () => void; href?: string;
  className?: string;
} & Record<`data-${string}`, string | boolean | undefined>;

/** A linha de lista do app: ícone à esquerda, rótulo, valor à direita e a seta (abre a tela dela). */
export function LinhaApp({ Icone, rotulo, valor, legendaValor, apoio, tom = "normal", onClick, href, className, ...dados }: PropsLinha) {
  const corpo = (
    <>
      <Icone className={cn("w-5 h-5 shrink-0", tom === "alerta" ? "text-atrasado-texto" : "text-ink-muted")} aria-hidden />
      <span className="min-w-0 flex-1">
        <span className={cn("block font-semibold truncate", tom === "alerta" ? "text-atrasado-texto" : "text-ink")} data-rotulo-linha>{rotulo}</span>
        {apoio && <span className={cn("block truncate", LEGENDA)} data-apoio-linha>{apoio}</span>}
      </span>
      {valor !== undefined && valor !== null && valor !== "" && (
        <span className="shrink-0 text-right leading-tight" data-valor-linha>
          <span className="block text-sm font-semibold text-ink tabular-nums">{valor}</span>
          {legendaValor && <span className="block text-[11px] text-ink-muted">{legendaValor}</span>}
        </span>
      )}
      <ChevronRight className="w-5 h-5 shrink-0 text-ink-subtle" aria-hidden />
    </>
  );
  const classe = cn("w-full min-h-[56px] px-4 py-2 flex items-center gap-3 text-left active:bg-surface-alt touch-target", className);
  return href
    ? <a href={href} className={classe} {...dados}>{corpo}</a>
    : <button type="button" onClick={onClick} className={classe} {...dados}>{corpo}</button>;
}

/** Um grupo de linhas: o título (legenda) e as linhas num card só, separadas por um fio. Sem linha, não aparece. */
export function GrupoApp({ titulo, children, ...dados }: { titulo?: string; children: React.ReactNode } & Record<`data-${string}`, string | boolean | undefined>) {
  const linhas = Children.toArray(children);
  if (!linhas.length) return null;
  return (
    <section className="space-y-1.5" {...dados}>
      {titulo && <h2 className={TITULO_GRUPO}>{titulo}</h2>}
      <div className={cn(CARTAO, "overflow-hidden divide-y divide-surface-border")}>{linhas}</div>
    </section>
  );
}

/** O voltar do app: no alto, à esquerda, com o nome da tela de onde veio ("← Meu dia", "← Perfil"). */
export function BotaoVoltar({ rotulo, onClick, ...dados }: { rotulo: string; onClick: () => void } & Record<`data-${string}`, string | boolean | undefined>) {
  return (
    <button type="button" onClick={onClick} className="-ml-2 inline-flex items-center gap-1.5 px-2 text-base font-semibold text-primary-700 touch-target" {...dados}>
      <ArrowLeft className="w-5 h-5" aria-hidden /> {rotulo}
    </button>
  );
}

/** O alto de uma subtela: o voltar (sempre no mesmo lugar) e o título. */
export function TopoSubtela({ voltar, onVoltar, titulo, extra }: { voltar: string; onVoltar: () => void; titulo: React.ReactNode; extra?: React.ReactNode }) {
  return (
    <div className="space-y-1" data-topo-subtela>
      <BotaoVoltar rotulo={voltar} onClick={onVoltar} data-voltar-subtela />
      <h1 className={cn(TITULO_TELA, "flex items-center gap-2")}>{titulo}{extra}</h1>
    </div>
  );
}
