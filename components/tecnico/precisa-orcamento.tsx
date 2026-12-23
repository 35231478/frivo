"use client";

/**
 * "PRECISA DE ORÇAMENTO" no app do técnico (leva campo 05/12, item 23). No menu "⋯" da OS e no "Concluir atividade":
 * marca (com observação curta opcional) que a OS precisa de orçamento. Grava na fila (sem sinal também) e o servidor
 * confere ao sincronizar. Desmarca enquanto a atividade não foi concluída. Tipo de OS com "Ao concluir, pedir
 * orçamento": sem botão, só o aviso discreto. As regras estão em lib/tecnico/precisa-orcamento.
 */
import { useState } from "react";
import { Calculator } from "lucide-react";
import { cn } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/avisos";
import { BotaoDitar } from "@/components/tecnico/captura";
import {
  AVISO_ORCAMENTO_AO_CONCLUIR, OBS_ORCAMENTO_MAX, ROTULO_PRECISA_ORCAMENTO, obsOrcamento, type PrecisaOrcamento,
} from "@/lib/tecnico/precisa-orcamento";
import { defeitosDaAtividade, desmarcouOrcamento, guardarDesmarcouOrcamento, sugereOrcamento, textoDefeitos } from "@/lib/tecnico/orcamento-situacao";
import { contarAmbientes } from "@/lib/tecnico/medidas";
import type { ExecucaoTela, NovaOperacao } from "@/lib/tecnico/offline/tipos";

type Registrar = (ops: NovaOperacao[]) => Promise<void>;
const semSinal = () => typeof navigator !== "undefined" && navigator.onLine === false;

/** g2-48: o toast curto (antes, "Marcado: a OS precisa de orçamento. O escritório vai ver.") */
export const MSG_ORCAMENTO_MARCADO = "Precisa de orçamento: marcado.";
export const MSG_ORCAMENTO_DESMARCADO = "Pedido de orçamento desmarcado.";
/** Sem sinal, vai no mesmo toast (g2-19: sem "aparelho") */
export const MSG_ORCAMENTO_SEM_SINAL = "Sobe quando houver sinal.";

/** O aviso discreto do tipo de OS que já pede orçamento ao concluir */
export function AvisoOrcamentoAoConcluir({ className }: { className?: string }) {
  return (
    <p className={cn("text-sm text-ink-muted inline-flex items-center gap-2", className)} data-aviso-orcamento-ao-concluir>
      <Calculator className="w-4 h-4 shrink-0" aria-hidden /> {AVISO_ORCAMENTO_AO_CONCLUIR}
    </p>
  );
}

/** O campo da observação (o mesmo no menu, no concluir e na vistoria) */
export function CampoObservacao({ valor, onChange }: { valor: string; onChange: (v: string) => void }) {
  return (
    <>
      <label className="block space-y-1">
        <span className="text-sm font-medium text-ink">Observação (opcional)</span>
        <textarea value={valor} onChange={(e) => onChange(e.target.value.slice(0, OBS_ORCAMENTO_MAX))} rows={2} maxLength={OBS_ORCAMENTO_MAX}
          data-observacao-orcamento placeholder="Ex.: trocar o compressor da condensadora 2"
          className="w-full rounded-card border border-surface-border px-3 py-3 text-base" />
      </label>
      <BotaoDitar valor={valor} onChange={(t) => onChange(t.slice(0, OBS_ORCAMENTO_MAX))} rotulo="observação do orçamento" />
    </>
  );
}

/** O item do menu "⋯": marca, muda a observação ou desmarca. Atividade encerrada: nada (o servidor também recusa) */
export function BotaoPrecisaOrcamento({ x, registrar, className, aoFechar }: { x: ExecucaoTela; registrar: Registrar; className?: string; aoFechar?: () => void }) {
  const [aberto, setAberto] = useState(false);
  if (x.bloqueada) return null;
  if (x.orcamento?.aoConcluir) return <AvisoOrcamentoAoConcluir className="px-1 py-2" />;
  const marcado = !!x.orcamento?.precisa;
  return (
    <>
      <button type="button" onClick={() => setAberto(true)} data-precisa-orcamento={marcado ? "marcado" : "desmarcado"}
        className={cn("w-full rounded-card border border-surface-border bg-white text-ink py-3 text-sm font-semibold inline-flex items-center justify-center gap-2 touch-target", className)}>
        <Calculator className="w-5 h-5 text-primary-700" aria-hidden /> {ROTULO_PRECISA_ORCAMENTO}
        {marcado && <span className="ml-auto text-sm font-semibold text-primary-700" data-orcamento-marcado>Marcado</span>}
      </button>
      {aberto && <ModalPrecisaOrcamento x={x} registrar={registrar} onFechar={() => { setAberto(false); aoFechar?.(); }} />}
    </>
  );
}

function ModalPrecisaOrcamento({ x, registrar, onFechar }: { x: ExecucaoTela; registrar: Registrar; onFechar: () => void }) {
  const marcado = !!x.orcamento?.precisa;
  const [observacao, setObservacao] = useState(x.orcamento?.observacao ?? "");
  const [gravando, setGravando] = useState(false);
  async function gravar(d: PrecisaOrcamento) {
    setGravando(true);
    try {
      await registrar([{ tipo: "precisaOrcamento", atividadeId: x.atividade.id, dados: d }]);
      // g2-48: um toast só (antes, dois seguidos sem sinal)
      const msg = d.marcado ? MSG_ORCAMENTO_MARCADO : MSG_ORCAMENTO_DESMARCADO;
      if (semSinal()) toast(`${msg} ${MSG_ORCAMENTO_SEM_SINAL}`, "info");
      else toast(msg);
      onFechar();
    } finally { setGravando(false); }
  }
  return (
    <Modal aberto titulo={ROTULO_PRECISA_ORCAMENTO} onFechar={onFechar}>
      <div className="space-y-4" data-modal-orcamento>
        <CampoObservacao valor={observacao} onChange={setObservacao} />
        <button type="button" disabled={gravando} onClick={() => gravar({ marcado: true, observacao: obsOrcamento(observacao) })} data-confirmar-orcamento
          className="w-full rounded-card bg-primary-600 text-white py-4 text-base font-bold disabled:opacity-40 touch-target">
          {marcado ? "Salvar observação" : "Marcar: precisa de orçamento"}
        </button>
        {marcado && (
          <button type="button" disabled={gravando} onClick={() => gravar({ marcado: false, observacao: null })} data-desmarcar-orcamento
            className="w-full rounded-card border border-surface-border py-3 font-semibold touch-target disabled:opacity-40">Desmarcar</button>
        )}
      </div>
    </Modal>
  );
}

/**
 * A escolha no "Concluir atividade" (estado no modal; a gravação vai junto com a conclusão, antes dela). Item 4 (2ª
 * rodada): `sugerido` = a caixa veio marcada pela situação dos equipamentos (Atenção ou Parado), sem toque do técnico
 */
export interface EscolhaOrcamento { marcado: boolean; observacao: string; sugerido?: boolean }
export function escolhaInicial(x: ExecucaoTela): EscolhaOrcamento {
  const precisa = !!x.orcamento?.precisa;
  // Item 4: já marcada quando algum equipamento ficou em Atenção ou Parado; desmarcada pelo técnico, não remarca
  const sugerido = !precisa && sugereOrcamento(x) && !desmarcouOrcamento(x.atividade.id);
  return { marcado: precisa || sugerido, observacao: x.orcamento?.observacao ?? "", ...(sugerido && { sugerido: true }) };
}

/** A gravação que a conclusão leva antes do "concluir": só quando a escolha mudou o que a OS já tinha */
export function orcamentoDaConclusao(x: ExecucaoTela, e: EscolhaOrcamento): PrecisaOrcamento | null {
  if (x.orcamento?.aoConcluir) return null;
  const observacao = e.marcado ? obsOrcamento(e.observacao) : null;
  const antes = { marcado: !!x.orcamento?.precisa, observacao: x.orcamento?.precisa ? obsOrcamento(x.orcamento.observacao) : null };
  if (antes.marcado === e.marcado && antes.observacao === observacao) return null;
  return { marcado: e.marcado, observacao };
}

export function OrcamentoNaConclusao({ x, valor, onChange }: { x: ExecucaoTela; valor: EscolhaOrcamento; onChange: (e: EscolhaOrcamento) => void }) {
  if (x.orcamento?.aoConcluir) return (
    <div className="space-y-1" data-orcamento-vistoria>
      <AvisoOrcamentoAoConcluir />
      <p className="text-sm font-semibold text-ink" data-ambientes-medidos={x.orcamento.medidas?.length ?? 0}>{contarAmbientes(x.orcamento.medidas?.length ?? 0)}</p>
    </div>
  );
  // Item 4: o porquê da marcação automática, em rótulo e número ("Sugestão 1 em Atenção"), só enquanto ela vale
  const porque = valor.sugerido && valor.marcado ? textoDefeitos(defeitosDaAtividade(x)) : null;
  function mudar(marcado: boolean) {
    // Desmarcou com a sugestão valendo: fica desmarcado (reabrir o Concluir não remarca); marcou de novo: esquece
    if (!marcado && sugereOrcamento(x)) guardarDesmarcouOrcamento(x.atividade.id, true);
    if (marcado) guardarDesmarcouOrcamento(x.atividade.id, false);
    onChange({ ...valor, marcado, sugerido: false });
  }
  return (
    <div className="space-y-2" data-orcamento-conclusao data-orcamento-sugerido={porque ? "sim" : undefined}>
      <label className="flex items-center gap-3 rounded-card border border-surface-border bg-white px-4 py-3 min-h-[56px] touch-target">
        <input type="checkbox" checked={valor.marcado} onChange={(e) => mudar(e.target.checked)} data-marcar-orcamento
          className="w-5 h-5 accent-primary-600" />
        <span className="min-w-0 leading-snug">
          <span className="block text-base font-semibold text-ink">{ROTULO_PRECISA_ORCAMENTO}</span>
          {porque && (
            <span className="flex flex-wrap gap-x-2 text-sm text-ink-muted" data-orcamento-porque>
              <span>Sugestão</span>{" "}<span>{porque}</span>
            </span>
          )}
        </span>
      </label>
      {valor.marcado && <CampoObservacao valor={valor.observacao} onChange={(observacao) => onChange({ ...valor, observacao })} />}
    </div>
  );
}
