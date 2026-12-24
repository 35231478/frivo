"use client";

import { useEffect, useRef } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { toqueLeve } from "@/lib/haptico";
import { ESCOLHIDO, NAO_ESCOLHIDO, SIGNIFICADO_SITUACAO } from "@/components/tecnico/escolha";
import { ObservacaoVoz, type MarcaFoto } from "@/components/tecnico/captura";
import { BotaoCamera, type DesfazerFoto } from "@/components/tecnico/camera-sequencia";
import { FotosDoEquipamento } from "@/components/tecnico/fotos-equipamento";
import { ROTULO_SITUACAO, SITUACOES_EQUIPAMENTO, situacaoValida, type SituacaoEquipamento } from "@/lib/relatorio-os/situacao";
import {
  MAX_NECESSIDADE, MSG_NORMAL_COM_ATENCAO, avisoNormalComAtencao, caixasDeTexto, dadosDaSituacao, decidirSituacao, ehFotoProblema, pedeDescricao, proximaSituacao,
  situacaoNaTela, valorSituacao, trocaComDefeito, type DadosSituacao, type MudancaSituacao, type RegrasSituacao, type ValorSituacao,
} from "@/lib/tecnico/situacao-equipamento";
import type { EquipamentoTela, FotoTela } from "@/lib/tecnico/offline/tipos";


type Mudanca = MudancaSituacao;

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

/** Item 9 (A33): o que a caixa "O que está acontecendo" precisa da tela do equipamento (o áudio e a foto do problema) */
export interface CaixaProblema {
  /** O áudio atual (src para ouvir); null = sem áudio */
  audio: string | null;
  onAudio: (dataUrl: string | null) => void;
  /** A foto do problema: a mesma câmera do equipamento (um jeito só) */
  /** Item 3: pode devolver como desfazer a foto (a miniatura da câmera apaga) */
  onFoto: (dataUrl: string) => Promise<void | DesfazerFoto>;
  onRemoverFoto?: (f: FotoTela) => void;
  titulo: string;
  marca?: MarcaFoto;
}

/**
 * "Situação" do equipamento: Normal / Atenção / Parado (as palavras do relatório e do escritório, ROTULO_SITUACAO)
 * numa barra dividida (tocar na escolhida desmarca). Sem escolha, a sugestão pelo checklist aparece marcada como
 * sugestão (só na tela: não grava).
 * Item 9 (A22+A33): a empresa decide se é obrigatória (padrão: conta no "Faltam N"), opcional ou desligada. Em Atenção
 * ou Parado abre "O que está acontecendo" (texto, ditado ou áudio; obrigatório) com a "Foto do problema"; em Normal a
 * caixa some. Normal com item em Atenção no checklist: uma linha discreta embaixo da barra.
 * P-10: é a ÚNICA caixa de texto em Atenção/Parado (lib/tecnico/situacao-equipamento › caixasDeTexto); com a observação
 * já escrita e o "O que está acontecendo" vazio, ela mostra a observação e grava nela (`aoObservar`).
 */
export function SituacaoDoEquipamento({ e, so, aoMudar, aoObservar, onde, regras, problema }: {
  e: EquipamentoTela; so: boolean; aoMudar: (m: Mudanca) => Promise<unknown>;
  /** P-10: grava a observação do equipamento (a caixa única quando ela mostra a observação já escrita) */ aoObservar: (texto: string) => unknown;
  /** Em qual aba está (a vistoria mostra nas duas) */ onde: "checklist" | "fotos";
  /** Como a empresa usa a Situação (o retrato traz; ausente = retrato antigo: opcional e nada obrigatório, como antes) */ regras?: RegrasSituacao;
  /** A caixa do problema (ausente = sem áudio e sem foto: só o texto) */ problema?: CaixaProblema;
}) {
  const t = situacaoNaTela(e);
  if (regras?.situacao === "DESLIGADA") return null;
  const obrigatoria = regras?.situacao === "OBRIGATORIA";
  // A caixa abre em Atenção/Parado. O que já estava gravado sem situação (ou só leitura) continua à vista, como antes.
  // P-10: a coluna que ela mostra e grava (a observação já escrita, ou o "O que está acontecendo")
  const campo = caixasDeTexto(e, so, regras).oQueAcontece;
  const caixa = campo !== null;
  const naObservacao = campo === "observacao";
  const descricao = (naObservacao ? e.observacao : e.necessidade) ?? "";
  const fotos = e.fotos.filter(ehFotoProblema);
  /** Voltar para Normal com o defeito escrito: ele vai para a observação como "Resolvido: …" (e volta, no toque errado) */
  const escolher = (nova: SituacaoEquipamento | null) => {
    if (nova) toqueLeve();
    const troca = trocaComDefeito(e, nova);
    void (async () => {
      await aoMudar(troca ? { situacao: nova, necessidade: troca.necessidade } : { situacao: nova });
      if (troca) await aoObservar(troca.observacao);
    })();
  };
  return (
    <section className="space-y-2" data-secao="situacao" data-situacao-equip={onde}>
      <h2 className="text-sm font-bold text-ink">
        Situação{obrigatoria && <span className="text-atrasado ml-0.5" aria-hidden data-situacao-obrigatoria>*</span>}
      </h2>
      <div className="grid grid-cols-3 rounded-card border border-surface-border bg-white overflow-hidden divide-x divide-surface-border" role="group" aria-label="Situação do equipamento" data-opcoes-situacao>
        {SITUACOES_EQUIPAMENTO.map((s) => {
          const escolhida = t.escolhida === s, sugerida = t.sugestao && t.sugerida === s;
          return (
            <button key={s} type="button" disabled={so} aria-pressed={escolhida} data-situacao={s} data-escolhida={escolhida || undefined} data-sugerida={sugerida || undefined}
              aria-label={sugerida ? `${ROTULO_SITUACAO[s]}, sugestão pelo checklist` : undefined}
              onClick={() => escolher(proximaSituacao(t.escolhida, s))}
              className={cn("min-h-[52px] px-1 py-1.5 text-sm leading-tight inline-flex flex-col items-center justify-center touch-target transition-colors",
                escolhida ? cn(ESCOLHIDO[SIGNIFICADO_SITUACAO[s]], "font-bold") : sugerida ? "bg-white text-ink font-semibold" : cn(NAO_ESCOLHIDO, "font-semibold active:bg-surface-alt"))}>
              <span className="inline-flex items-center gap-1">{escolhida && <Check className="w-4 h-4" aria-hidden data-check-escolhido />}{ROTULO_SITUACAO[s]}</span>
              {sugerida && <span className="text-xs font-medium text-ink-muted" data-rotulo-sugestao>Sugestão</span>}
            </button>
          );
        })}
      </div>
      {/* Normal com Atenção no checklist: só uma linha, sem faixa (não trava nada) */}
      {avisoNormalComAtencao(e) && <p className="text-xs font-semibold text-atencao-texto" role="status" data-aviso-normal-atencao>{MSG_NORMAL_COM_ATENCAO}</p>}
      {caixa && (
        <div className="space-y-2" data-o-que-acontece={campo}>
          <ObservacaoVoz key={campo} rotulo="O que está acontecendo" obrigatoria={!!regras && pedeDescricao(situacaoValida(e.situacao))} crescer linhas={2}
            maxLength={naObservacao ? undefined : MAX_NECESSIDADE}
            valor={descricao} desabilitado={so} placeholder="Ex.: compressor não parte"
            onSalvar={(texto) => (naObservacao ? void aoObservar(texto) : void aoMudar({ necessidade: texto.slice(0, MAX_NECESSIDADE) }))}
            audio={problema?.audio ?? null} onAudio={problema && !so ? problema.onAudio : undefined} />
          {problema && (fotos.length > 0 || !so) && (
            <div className="flex flex-wrap items-center gap-2" data-fotos-problema>
              <FotosDoEquipamento fotos={fotos} onRemover={so ? undefined : problema.onRemoverFoto} />
              {!so && (
                <BotaoCamera rotulo={fotos.length ? `Foto do problema (${fotos.length})` : regras?.fotoProblema === "OBRIGATORIA" ? "Foto do problema (pedida)" : "Foto do problema"}
                  titulo={problema.titulo} marca={problema.marca}
                  passos={() => [{ chave: "problema", rotulo: "Foto do problema", varias: true, onFoto: problema.onFoto }]} />
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
