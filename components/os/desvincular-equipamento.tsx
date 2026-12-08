"use client";

/**
 * T5 — o escritório tirando o equipamento da atividade com registros: a MESMA pergunta do app (o que existe e as três
 * saídas: mover para outro equipamento, desvincular e apagar, voltar) e a lista do que foi apagado, com "Recuperar"
 * (até a OS ser concluída). As regras: lib/tecnico/desvincular e lib/execucao/desvincular-equipamento.
 */
import { useState } from "react";
import { ArrowLeftRight, ChevronLeft, RotateCcw, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { cn, formatarDataHora } from "@/lib/utils";
import { conflitoAoMover, textoOQueExiste, type OQueExiste } from "@/lib/tecnico/desvincular";
import type { EquipamentoTela } from "@/components/os/execucao-equipamento";
import type { RemovidoNaTela } from "@/lib/execucao/desvincular-equipamento";

const ITEM = "w-full min-h-[44px] rounded-lg border border-surface-border bg-white px-3 py-2 text-sm font-semibold text-ink inline-flex items-center gap-2 hover:bg-surface-page disabled:opacity-40";

/** O que o equipamento tem nesta atividade, como a tela do escritório vê (o servidor manda o resto em `existe`) */
export function oQueExisteNoEscritorio(e: EquipamentoTela): OQueExiste {
  const respostas = Object.values(e.respostas).filter((r) => !!r.status || r.valor != null || !!(r.observacao ?? "").trim() || !!r.audioId).length
    + Object.values(e.formulario?.respostas ?? {}).filter((v) => !!(v.resposta ?? "").trim() || !!v.arquivoUrl).length;
  return { fotos: e.fotos.length, respostas, materiais: 0, observacao: !!(e.observacao ?? "").trim() };
}

/** A pergunta (com o que existe) — `onEscolher` faz o DELETE com o modo; erro volta em texto */
export function PerguntaDesvincularOs({ e, existe, outros, onFechar, onEscolher }: {
  e: EquipamentoTela; existe: OQueExiste; outros: EquipamentoTela[]; onFechar: () => void;
  onEscolher: (d: { modo: "apagar" } | { modo: "mover"; destinoId: string }) => Promise<string | null>;
}) {
  const [mover, setMover] = useState(false);
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const escolher = async (d: Parameters<typeof onEscolher>[0]) => {
    setGravando(true); setErro(null);
    try { setErro(await onEscolher(d)); } finally { setGravando(false); }
  };
  const respostasDe = (q: EquipamentoTela) => ({ respostas: q.respostas, formulario: q.formulario }) as unknown as Parameters<typeof conflitoAoMover>[0];
  return (
    <Modal aberto tamanho="sm" titulo={mover ? "Mover para" : "Remover desta OS?"} onFechar={onFechar}>
      <div className="space-y-2" data-pergunta-desvincular-os={e.equipamento.id}>
        {!mover ? (
          <>
            <p className="text-sm font-semibold text-ink" data-o-que-existe>{textoOQueExiste(existe)}</p>
            <button type="button" className={ITEM} disabled={gravando || !outros.length} onClick={() => setMover(true)} data-mover-equipamento>
              <ArrowLeftRight className="w-4 h-4 text-ink-muted" /> Mover para outro equipamento
            </button>
            <button type="button" className={cn(ITEM, "text-atrasado")} disabled={gravando} onClick={() => void escolher({ modo: "apagar" })} data-desvincular-apagar>
              <Trash2 className="w-4 h-4" /> Remover com os registros
            </button>
            <button type="button" className={ITEM} onClick={onFechar} data-voltar-desvincular>
              <ChevronLeft className="w-4 h-4 text-ink-muted" /> Voltar
            </button>
          </>
        ) : (
          <>
            {outros.map((q) => {
              const conflito = conflitoAoMover(respostasDe(e), respostasDe(q));
              return (
                <button key={q.equipamento.id} type="button" className={cn(ITEM, "justify-between")} disabled={gravando || conflito}
                  onClick={() => void escolher({ modo: "mover", destinoId: q.equipamento.id })} data-destino-mover={q.equipamento.id}>
                  <span className="min-w-0 truncate">{q.equipamento.titulo}{q.equipamento.tag && <span className="ml-2 font-normal text-ink-muted">TAG {q.equipamento.tag}</span>}</span>
                  {conflito && <span className="shrink-0 text-xs font-normal text-ink-muted">Mesmos itens</span>}
                </button>
              );
            })}
            <button type="button" className={ITEM} onClick={() => setMover(false)} data-voltar-mover>
              <ChevronLeft className="w-4 h-4 text-ink-muted" /> Voltar
            </button>
          </>
        )}
        {erro && <p className="text-xs text-atrasado-texto" data-erro-desvincular>{erro}</p>}
      </div>
    </Modal>
  );
}

/** O que foi apagado ao desvincular nesta atividade, com "Recuperar" (até concluir a OS) */
export function RemovidosDaAtividade({ removidos, podeRecuperar, onRecuperar }: {
  removidos: RemovidoNaTela[]; podeRecuperar: boolean; onRecuperar: (id: string) => Promise<void>;
}) {
  const [recuperando, setRecuperando] = useState<string | null>(null);
  if (!removidos.length) return null;
  return (
    <div className="space-y-1.5" data-removidos-atividade>
      <p className="text-xs font-semibold text-ink-muted">Removidos com os registros</p>
      {removidos.map((r) => (
        <div key={r.id} className="bg-surface-page border border-surface-linha rounded-lg px-2.5 py-2 flex items-center justify-between gap-2" data-removido={r.id}>
          <div className="min-w-0">
            <p className="text-sm text-ink truncate">{r.equipamento}</p>
            <p className="text-[11px] text-ink-muted flex flex-wrap gap-x-2">
              <span>{textoOQueExiste({ fotos: r.fotos, respostas: r.respostas, materiais: r.materiais, observacao: false }).replace(/ neste equipamento$/, "")}</span>
              {r.removidoPor && <span>{r.removidoPor}{r.canal === "app" ? " (app)" : ""}</span>}
              <span>{formatarDataHora(r.removidoEm)}</span>
            </p>
          </div>
          {podeRecuperar && (
            <button type="button" disabled={recuperando === r.id} onClick={async () => { setRecuperando(r.id); try { await onRecuperar(r.id); } finally { setRecuperando(null); } }}
              className="shrink-0 text-xs font-semibold text-acento hover:text-acento-hover inline-flex items-center gap-1 disabled:opacity-40" data-recuperar={r.id}>
              <RotateCcw className="w-3 h-3" /> Recuperar
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
