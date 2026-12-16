"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn, formatarMoeda } from "@/lib/utils";
import { Dica } from "@/components/ui/dica";

/** Lê o estado recolhido/aberto guardado (se houver chave); default = abertoInicial. */
function usarEstadoAberto(abertoInicial: boolean, lembrarComo?: string) {
  const [aberto, setAberto] = useState(abertoInicial);
  // Hidrata do localStorage só no cliente (o SSR não lê), para lembrar a última escolha por tela.
  useEffect(() => {
    if (!lembrarComo) return;
    try { const v = localStorage.getItem(`painel-totais:${lembrarComo}`); if (v === "0" || v === "1") setAberto(v === "1"); } catch { /* sem storage */ }
  }, [lembrarComo]);
  const alternar = () => setAberto((a) => {
    const novo = !a;
    if (lembrarComo) { try { localStorage.setItem(`painel-totais:${lembrarComo}`, novo ? "1" : "0"); } catch { /* sem storage */ } }
    return novo;
  });
  return [aberto, alternar] as const;
}

/**
 * O título da seleção, com o artigo na concordância da unidade: "Total da conta selecionada" (uma, sem o "1"),
 * "Total das 3 contas selecionadas", "Total do orçamento selecionado", "Total dos 2 orçamentos selecionados".
 */
export function tituloSelecao(n: number, unidade: [string, string], feminino: boolean): string {
  const o = feminino ? "a" : "o";
  return n === 1 ? `Total d${o} ${unidade[0]} selecionad${o}` : `Total d${o}s ${n} ${unidade[1]} selecionad${o}s`;
}

export interface LinhaTotal {
  chave: string;
  rotulo: string;
  v: number;
  q?: number;
  /** Cor do valor (classe de texto da paleta) — ex.: text-atrasado nos vencidos */
  cor?: string;
  dica?: string;
}

/**
 * Painel de totais no rodapé da lista (padrão do Conta Azul): abre/fecha pela setinha e mostra
 *  - sem seleção: os totais do PERÍODO (a mesma quebra dos cards de cima), com o total em destaque;
 *  - com linhas marcadas: "Total das 3 contas selecionadas" / "Total do orçamento selecionado" e a mesma quebra,
 *    só do que está marcado — recalculado a cada marca/desmarca (o cálculo é da tela: lib/listagem/totais-selecao).
 *    O artigo concorda com a unidade (`tituloSelecao`).
 * Responsivo: título e destaque empilham no celular; as linhas da quebra ficam em 2 colunas.
 */
export function PainelTotais({ periodo, selecao, unidade, feminino, abertoInicial = true, lembrarComo, className, extra }: {
  periodo: { rotulo: string; subtitulo?: string; total: LinhaTotal; linhas: LinhaTotal[] };
  /** Null/0 = sem seleção (mostra o período). `naPagina` < `n` quando parte da seleção não está nesta página */
  selecao?: { n: number; naPagina?: number; total: LinhaTotal; linhas: LinhaTotal[] } | null;
  /** ["conta", "contas"] para as quantidades e o título da seleção */
  unidade: [string, string];
  /** O gênero da unidade, para o artigo do título ("das"/"dos"). Sem isso, vale o fim da palavra: "conta" e "nota"
   *  são femininas, "orçamento" é masculino. Informe quando a palavra engana ("OS", "ordem de serviço") */
  feminino?: boolean;
  abertoInicial?: boolean;
  /** Se informado, lembra o estado recolhido/aberto por tela (localStorage) */
  lembrarComo?: string;
  className?: string;
  /** Algo a mais na linha de cima (ex.: um aviso) */
  extra?: ReactNode;
}) {
  const [aberto, setAberto] = usarEstadoAberto(abertoInicial, lembrarComo);
  const comSelecao = !!selecao && selecao.n > 0;
  const total = comSelecao ? selecao!.total : periodo.total;
  const linhas = comSelecao ? selecao!.linhas : periodo.linhas;
  const n = selecao?.n ?? 0;
  const naPagina = selecao?.naPagina ?? n;
  const fem = feminino ?? unidade[0].endsWith("a");
  const titulo = tituloSelecao(n, unidade, fem);
  const qtd = (q?: number) => (q == null ? null : `${q} ${q === 1 ? unidade[0] : unidade[1]}`);
  return (
    <section className={cn("border-t border-surface-border bg-surface-alt/40", className)} data-painel-totais data-modo={comSelecao ? "selecao" : "periodo"} aria-label="Totais">
      <div className="flex items-start justify-between gap-3 px-3 py-2">
        <div className="min-w-0">
          <h3 className="text-[13px] font-semibold text-ink" data-painel-titulo>{comSelecao ? titulo : "Totais do período"}</h3>
          <p className="text-[11px] text-ink-muted" data-painel-subtitulo>
            {comSelecao
              ? (naPagina < n ? `${naPagina} nesta página: a soma é só ${fem ? "delas" : "deles"}` : "Só do que está marcado")
              : (periodo.subtitulo ?? periodo.rotulo)}
          </p>
          {extra}
        </div>
        <div className="flex items-start gap-2 shrink-0 text-right">
          <div>
            <p className="text-[11px] text-ink-muted whitespace-nowrap">{total.rotulo} (R$)</p>
            <p className="text-sm font-bold text-ink tabular-nums" data-painel-total>{formatarMoeda(total.v)}</p>
          </div>
          <button type="button" onClick={() => setAberto()} aria-expanded={aberto} aria-controls="painel-totais-quebra"
            className="p-1 -mr-1 rounded-md text-ink-muted hover:text-ink hover:bg-surface-alt" title={aberto ? "Recolher" : "Ver a quebra"} data-painel-alternar>
            <ChevronDown className={cn("w-4 h-4 transition-transform", aberto && "rotate-180")} />
          </button>
        </div>
      </div>
      {aberto && (
        <dl id="painel-totais-quebra" className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1 px-3 pb-2" data-painel-quebra>
          {linhas.map((l) => (
            <div key={l.chave} className="flex items-baseline justify-between gap-3 text-[13px]" data-painel-linha={l.chave}>
              <dt className="flex items-center gap-1 text-ink-muted min-w-0">
                <span className="truncate">{l.rotulo} (R$)</span>
                {l.dica && <Dica texto={l.dica} rotulo={l.rotulo} />}
              </dt>
              <dd className="text-right whitespace-nowrap">
                <span className={cn("font-semibold tabular-nums", l.cor ?? "text-ink")} data-painel-valor>{formatarMoeda(l.v)}</span>
                {l.q != null && <span className="ml-1.5 text-[11px] text-ink-subtle" data-painel-qtd>{qtd(l.q)}</span>}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
