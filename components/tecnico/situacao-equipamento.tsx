"use client";

import { useEffect, useRef } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { toqueLeve } from "@/lib/haptico";
import { ESCOLHIDO, NAO_ESCOLHIDO, SIGNIFICADO_SITUACAO } from "@/components/tecnico/escolha";
import { ObservacaoVoz } from "@/components/tecnico/captura";
import { ROTULO_SITUACAO, SITUACOES_EQUIPAMENTO, type SituacaoEquipamento } from "@/lib/relatorio-os/situacao";
import {
  MAX_NECESSIDADE, dadosDaSituacao, decidirSituacao, proximaSituacao, situacaoNaTela, valorSituacao,
  type DadosSituacao, type ValorSituacao,
} from "@/lib/tecnico/situacao-equipamento";
import type { EquipamentoTela } from "@/lib/tecnico/offline/tipos";


type Mudanca = { situacao: SituacaoEquipamento | null } | { necessidade: string | null };

/**
 * A gravação da situação com o valor que o técnico estava vendo (`antes`, a regra de quem prevalece). Dois toques
 * seguidos, antes de a tela reler o aparelho: o segundo parte do que o primeiro gravou, não do retrato.
 */
export function useGravarSituacao(e: EquipamentoTela, gravar: (dados: DadosSituacao) => Promise<unknown>) {
  const visto = useRef<ValorSituacao>(valorSituacao(e));
  useEffect(() => { visto.current = valorSituacao(e); }, [e.situacao, e.necessidade]); // eslint-disable-line react-hooks/exhaustive-deps
  return (muda: Mudanca) => {
    const dados = dadosDaSituacao(visto.current, muda);
    const { grava } = decidirSituacao(visto.current, dados);
    if (!Object.keys(grava).length) return Promise.resolve();
    visto.current = { ...visto.current, ...grava };
    return gravar(dados);
  };
}

/**
 * "Situação" do equipamento: Normal / Atenção / Parado (as palavras do relatório e do escritório, ROTULO_SITUACAO)
 * numa barra dividida (tocar na escolhida desmarca) e
 * "O que precisa", curto, com o Ditar. Sem escolha, a sugestão pelo checklist aparece marcada como sugestão (só na
 * tela: não grava). Opcional: não conta no "falta" nem trava o Concluir.
 */
export function SituacaoDoEquipamento({ e, so, aoMudar, onde }: {
  e: EquipamentoTela; so: boolean; aoMudar: (m: Mudanca) => Promise<unknown>;
  /** Em qual aba está (a vistoria mostra nas duas) */ onde: "checklist" | "fotos";
}) {
  const t = situacaoNaTela(e);
  return (
    <section className="space-y-2" data-secao="situacao" data-situacao-equip={onde}>
      <h2 className="text-sm font-bold text-ink">Situação</h2>
      <div className="grid grid-cols-3 rounded-card border border-surface-border bg-white overflow-hidden divide-x divide-surface-border" role="group" aria-label="Situação do equipamento" data-opcoes-situacao>
        {SITUACOES_EQUIPAMENTO.map((s) => {
          const escolhida = t.escolhida === s, sugerida = t.sugestao && t.sugerida === s;
          return (
            <button key={s} type="button" disabled={so} aria-pressed={escolhida} data-situacao={s} data-escolhida={escolhida || undefined} data-sugerida={sugerida || undefined}
              aria-label={sugerida ? `${ROTULO_SITUACAO[s]}, sugestão pelo checklist` : undefined}
              onClick={() => { const nova = proximaSituacao(t.escolhida, s); if (nova) toqueLeve(); void aoMudar({ situacao: nova }); }}
              className={cn("min-h-[52px] px-1 py-1.5 text-sm leading-tight inline-flex flex-col items-center justify-center touch-target transition-colors",
                escolhida ? cn(ESCOLHIDO[SIGNIFICADO_SITUACAO[s]], "font-bold") : sugerida ? "bg-white text-ink font-semibold" : cn(NAO_ESCOLHIDO, "font-semibold active:bg-surface-alt"))}>
              <span className="inline-flex items-center gap-1">{escolhida && <Check className="w-4 h-4" aria-hidden data-check-escolhido />}{ROTULO_SITUACAO[s]}</span>
              {sugerida && <span className="text-[11px] font-medium text-ink-muted" data-rotulo-sugestao>Sugestão</span>}
            </button>
          );
        })}
      </div>
      <ObservacaoVoz rotulo="O que precisa" linhas={1} maxLength={MAX_NECESSIDADE} valor={e.necessidade ?? ""} desabilitado={so} placeholder="Ex.: troca do capacitor"
        onSalvar={(texto) => void aoMudar({ necessidade: texto.slice(0, MAX_NECESSIDADE) })} />
    </section>
  );
}
