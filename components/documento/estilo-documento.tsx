import type { CSSProperties, ReactNode } from "react";
import { AjusteFolhas } from "@/components/documento/ajuste-folhas";
import { CSS_APERTO } from "@/lib/documentos/folhas-impressao";
import { cn, formatarCpfCnpj } from "@/lib/utils";
import { rotuloDocumento } from "@/lib/documento";

/**
 * O PADRÃO DOS DOCUMENTOS impressos (docs/varredura/pdfs.md): uma escala de letra, um título de seção, uma tabela e um
 * quadro de total para todos os documentos que saem pela impressão do navegador.
 *  - o título de seção vai junto do conteúdo (nunca sozinho no pé da folha);
 *  - a linha da tabela não parte; o cabeçalho dela se repete em cada folha; os nomes das colunas por extenso;
 *  - o total sai na mesma folha da última linha (`CorpoTabela`);
 *  - valores à direita, com o "R$" no nome da coluna.
 */
export const DOC = {
  secao: "py-5 print:py-3.5",
  titulo: "text-sm print:text-[13px] font-bold text-ink mb-2 print:mb-1.5 break-after-avoid",
  texto: "text-sm print:text-xs",
  /** O nome do cliente, do fornecedor, do objeto */
  destaque: "text-[15px] print:text-[13px] font-bold text-ink leading-snug",
  tabela: "w-full border-collapse text-[13px] print:text-[11px] leading-snug",
  cabecalho: "bg-surface-alt border-y border-ink/15 print:[print-color-adjust:exact]",
  th: "px-2 py-1.5 print:py-1 align-bottom font-semibold text-ink-muted text-xs print:text-[11px]",
  linha: "border-b border-surface-linha print:[print-color-adjust:exact]",
  /** Zebra leve, pela posição do item (a última linha fica num grupo à parte, onde o `even:` recomeçaria) */
  zebra: (i: number) => (i % 2 ? "bg-surface-alt/60" : ""),
  td: "px-2 py-1.5 print:py-1 align-top",
  numero: "text-right tabular-nums whitespace-nowrap",
  presoAoDeCima: "break-inside-avoid break-before-avoid",
} as const;

/**
 * As linhas da tabela com o fechamento dela (subtotal, total) no mesmo grupo da última linha: os dois saem sempre na
 * mesma folha. Não basta o `break-before: avoid` num bloco depois da tabela: quando ela já vem de outra folha, o Chrome o
 * ignora e o total ficava sozinho na folha seguinte. `partir`: a última linha é longa demais para caber inteira.
 */
export function CorpoTabela({ linhas, linhaTotal, fecho, colunas, partir = false }: {
  linhas: ReactNode[];
  /** O total por coluna: uma linha (`<tr>`) da própria tabela */
  linhaTotal?: ReactNode; fecho?: ReactNode; colunas: number; partir?: boolean;
}) {
  if (!fecho && !linhaTotal) return <tbody>{linhas}</tbody>;
  return (
    <>
      {linhas.length > 1 && <tbody>{linhas.slice(0, -1)}</tbody>}
      <tbody className={partir ? undefined : "break-inside-avoid"}>
        {linhas.slice(-1)}
        {linhaTotal}
        {fecho && <tr data-fecho-tabela><td colSpan={colunas} className="p-0">{fecho}</td></tr>}
      </tbody>
    </>
  );
}

/**
 * A folha A4 dos documentos: a mesma margem em todos, com lugar para o rodapé. O elemento com `data-folhas` é o documento
 * medido: a última folha com menos de um terço de conteúdo aperta os espaços (lib/documentos/folhas-impressao.ts).
 */
export function EstiloFolha() {
  return (
    <>
      <style>{`
        @page { size: A4; margin: 1.5cm; }
        @media print {
          html, body { background: white !important; }
          .print-hide { display: none !important; }
        }
      ${CSS_APERTO}`}</style>
      <AjusteFolhas />
    </>
  );
}

/** Os números do período, lado a lado, antes da tabela */
export function QuadroResumo({ itens }: { itens: readonly (readonly [string, string])[] }) {
  return (
    <dl className="grid gap-2 my-5 print:my-3.5 grid-cols-2 sm:[grid-template-columns:var(--colunas)] print:[grid-template-columns:var(--colunas)] break-inside-avoid" style={{ "--colunas": `repeat(${itens.length}, minmax(0, 1fr))` } as CSSProperties}>
      {itens.map(([rotulo, valor]) => (
        <div key={rotulo} className="rounded border border-surface-border px-2 py-1.5">
          <dt className="text-xs print:text-[10px] text-ink-muted">{rotulo}</dt>
          <dd className="text-sm print:text-xs font-bold text-ink tabular-nums whitespace-nowrap">{valor}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Uma linha de rótulo e valor do quadro de totais */
export function LinhaTotal({ rotulo, valor, desconto, forte, ...attrs }: { rotulo: ReactNode; valor: ReactNode; desconto?: boolean; forte?: boolean } & Record<`data-${string}`, string | boolean | undefined>) {
  return (
    <div className="flex justify-between gap-3 px-3 py-0.5 text-[13px] print:text-[11px]" {...attrs}>
      <span className={forte ? "font-semibold text-ink" : "text-ink-muted"}>{rotulo}</span>
      <span className={cn("tabular-nums whitespace-nowrap", desconto ? "text-atrasado" : "text-ink", forte && "font-bold")}>{valor}</span>
    </div>
  );
}

/** Um dado do documento: o rótulo em cima, o valor embaixo */
export function Dado({ rotulo, className, children }: { rotulo: ReactNode; className?: string; children: ReactNode }) {
  return (
    <div className={cn("min-w-0 [overflow-wrap:anywhere]", className)}>
      <dt className="text-xs print:text-[11px] text-ink-muted">{rotulo}</dt>
      <dd className="font-medium text-ink">{children}</dd>
    </div>
  );
}

/** Quem assina: a linha, o nome e o CPF ou CNPJ. Não parte e não fica sozinha numa folha */
export function LinhaAssinatura({ nome, documento, ...attrs }: { nome: string; documento?: string | null } & Record<`data-${string}`, string | boolean | undefined>) {
  return (
    <div className="mx-auto w-80 max-w-full pt-14 print:pt-12 text-center text-sm print:text-xs break-inside-avoid break-before-avoid" {...attrs}>
      <div className="border-t border-ink" />
      <p className="font-semibold mt-1 text-ink [overflow-wrap:anywhere]">{nome}</p>
      {documento && <p className="text-ink-muted">{rotuloDocumento(documento)} {formatarCpfCnpj(documento)}</p>}
    </div>
  );
}

/** O total do documento: faixa clara com o valor em destaque, igual em todos */
export function ValorTotal({ rotulo, valor, atributos }: { rotulo: string; valor: string; atributos?: Record<string, string | boolean | undefined> }) {
  return (
    <div className="flex justify-between items-center gap-3 rounded-md bg-primary-50 px-3 py-2 print:py-1.5 print:[print-color-adjust:exact]">
      <span className="text-sm print:text-[13px] font-bold text-primary-700">{rotulo}</span>
      <span className="text-lg print:text-base font-bold text-primary-700 tabular-nums whitespace-nowrap" {...atributos}>{valor}</span>
    </div>
  );
}
