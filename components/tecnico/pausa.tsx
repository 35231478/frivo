"use client";

/**
 * D1 — PAUSAR / IMPEDIMENTO no app do técnico (sem sinal também: grava na fila e vale já na tela).
 *  - "Pausar atividade": motivo obrigatório da lista da empresa (Configurações › Motivos de pausa); observação e foto
 *    opcionais (o "Outro" pede o texto). A foto vai para as fotos do serviço com a legenda "Pausa — <motivo>".
 *  - Pausada: a faixa diz o motivo e há quanto tempo; "Retomar" volta para a execução. Impedimento também permite
 *    "Encerrar a visita: não concluída" (precisa voltar: o escritório reagenda, com o motivo). Item 15 (A26): antes de
 *    encerrar, o "Recado para a próxima equipe" (opcional), que vai pela fila junto.
 */
import { useEffect, useState } from "react";
import { PauseCircle, PlayCircle, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/avisos";
import { BotaoDitar, BotaoFoto, Miniatura } from "@/components/tecnico/captura";
import { CampoRecado } from "@/components/tecnico/continuidade";
import { opsDoRecado } from "@/lib/tecnico/continuidade";
import { novoClientId } from "@/lib/tecnico/offline/motor";
import { useLiberarParaIniciar } from "@/components/tecnico/simultaneas";
import { MOTIVOS_PADRAO, OBSERVACAO_MAX, duracaoCurta, problemaDaPausa, type MotivoPausaTela } from "@/lib/pausas/regras";
import type { ExecucaoTela, NovaOperacao, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

type Registrar = (ops: NovaOperacao[]) => Promise<void>;
const semSinal = () => typeof navigator !== "undefined" && navigator.onLine === false;

/** Os motivos que o técnico vê: os da empresa (retrato); retrato antigo = os padrões (o servidor confere pelo nome) */
export function motivosDoRetrato(r: Pick<RetratoAtividade, "motivosPausa">): MotivoPausaTela[] {
  if (r.motivosPausa?.length) return r.motivosPausa;
  return MOTIVOS_PADRAO.map((m) => ({ id: `padrao:${m.nome}`, nome: m.nome, tipo: m.tipo, pedeTexto: m.pedeTexto }));
}

function useMinuto() {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setAgora(Date.now()), 30_000); return () => clearInterval(t); }, []);
  return agora;
}

/** Retomar a atividade pausada (a faixa do equipamento e o botão principal da OS usam o mesmo). */
export function useRetomar(x: ExecucaoTela, registrar: Registrar) {
  const [gravando, setGravando] = useState(false);
  // OS simultâneas: retomar é voltar a ocupar o técnico (a regra da empresa confere antes)
  const liberar = useLiberarParaIniciar();
  async function retomar() {
    if (!x.pausa) return;
    setGravando(true);
    try {
      if (!(await liberar(x.atividade.id))) return; await registrar([{ tipo: "retomar", atividadeId: x.atividade.id, dados: { pausaClientId: x.pausa.clientId } }]); toast("Atividade retomada."); }
    finally { setGravando(false); }
  }
  return { retomar, gravando };
}

/**
 * A faixa da atividade pausada: motivo, há quanto tempo, Retomar (e, impedimento, encerrar como não concluída).
 * Na OS o "Retomar" é o botão principal do rodapé (`semRetomar`); no equipamento ele fica na faixa.
 */
export function FaixaPausa({ x, registrar, semRetomar }: { x: ExecucaoTela; registrar: Registrar; semRetomar?: boolean }) {
  const agora = useMinuto();
  const { retomar, gravando: retomando } = useRetomar(x, registrar);
  const [encerrando, setEncerrando] = useState(false);
  const [perguntando, setPerguntando] = useState(false);
  const gravando = retomando || encerrando;
  if (x.naoConcluida) {
    return (
      <p className="rounded-card border border-surface-border bg-surface-alt px-3 py-3 text-sm text-ink" data-visita-nao-concluida>
        Visita encerrada como não concluída ({x.naoConcluida.motivo}). O escritório vai reagendar.
      </p>
    );
  }
  const p = x.pausa;
  if (!p) return null;
  const atividadeId = x.atividade.id;
  // Item 15 (A26): encerrar pede, antes, o "Recado para a próxima equipe" (opcional), que vai na fila junto
  async function encerrar(recado: string) {
    setPerguntando(false);
    setEncerrando(true);
    try {
      await registrar([...opsDoRecado(atividadeId, recado), { tipo: "naoConcluida", atividadeId, dados: { pausaClientId: p!.clientId } }]);
      toast(semSinal() ? "Visita encerrada no aparelho: sobe quando houver sinal." : "Visita encerrada como não concluída. O escritório vai reagendar.");
    } finally { setEncerrando(false); }
  }
  return (
    // A18: pausada é cinza (parada, sem ser erro nem prazo), com o motivo; sem o ícone de enfeite
    <section className="rounded-card border border-surface-border bg-surface-alt p-4 space-y-3" data-pausada={p.impedimento ? "impedimento" : "intervalo"} aria-live="polite">
      {/* Sem travessão: "Pausada", o motivo e há quanto tempo, cada um no seu espaço. Na OS, o topo já diz "Pausada" e o
          motivo (A18: sem repetir): a faixa fica com o tempo */}
      <p className="flex flex-wrap items-baseline gap-x-2 text-base text-ink" data-texto-pausada>
        {!semRetomar && <span className="font-bold">Pausada</span>}
        {!semRetomar && <span className="font-semibold">{p.motivo}</span>}
        <span className={semRetomar ? "font-semibold" : "text-ink-muted"}>{semRetomar ? "Há" : "há"} {duracaoCurta(agora - new Date(p.inicio).getTime())}</span>
      </p>
      {p.observacao && <p className="text-sm text-ink break-words" data-observacao-pausa>{p.observacao}</p>}
      {p.impedimento && <p className="text-xs text-ink-muted">O escritório foi avisado.{p.pendente ? " (sobe quando houver sinal)" : ""}</p>}
      {!semRetomar && (
        <button type="button" onClick={retomar} disabled={gravando} data-retomar
          className="w-full rounded-card bg-primary-600 text-white py-4 text-base font-bold inline-flex items-center justify-center gap-2 touch-target disabled:opacity-50">
          <PlayCircle className="w-5 h-5" aria-hidden /> Retomar
        </button>
      )}
      {p.impedimento && (
        <button type="button" onClick={() => setPerguntando(true)} disabled={gravando} data-encerrar-nao-concluida
          className="w-full rounded-card border border-atrasado/30 bg-white text-atrasado-texto py-3 text-sm font-semibold inline-flex items-center justify-center gap-2 touch-target disabled:opacity-50">
          <XCircle className="w-4 h-4" aria-hidden /> Encerrar a visita: não concluída (precisa voltar)
        </button>
      )}
      {perguntando && <ModalEncerrarVisita motivo={p.motivo} onFechar={() => setPerguntando(false)} onEncerrar={(recado) => void encerrar(recado)} />}
    </section>
  );
}

/**
 * "Encerrar a visita como não concluída?" — item 15 (A26): com o "Recado para a próxima equipe" (opcional, com Ditar).
 * Cancelar não grava nada; o recado vazio não vai.
 */
function ModalEncerrarVisita({ motivo, onFechar, onEncerrar }: { motivo: string; onFechar: () => void; onEncerrar: (recado: string) => void }) {
  const [recado, setRecado] = useState("");
  return (
    <Modal aberto titulo="Encerrar a visita como não concluída?" onFechar={onFechar}>
      <div className="space-y-4" data-modal-encerrar-visita>
        <p className="text-sm text-ink" data-motivo-encerrar>“{motivo}”: o escritório vai reagendar a visita.</p>
        <CampoRecado valor={recado} onChange={setRecado} />
        <button type="button" onClick={() => onEncerrar(recado)} data-confirmar-encerrar
          className="w-full rounded-card bg-atrasado text-white py-4 text-base font-bold touch-target">Encerrar visita</button>
        <button type="button" onClick={onFechar} data-cancelar-encerrar className="w-full rounded-card border border-surface-border bg-white py-3 font-semibold text-ink touch-target">Cancelar</button>
      </div>
    </Modal>
  );
}

/** Dá para pausar: em andamento, sem pausa aberta e sem só-leitura. */
export const podePausar = (x: Pick<ExecucaoTela, "atividade" | "pausa" | "bloqueada">) => x.atividade.status === "EM_ANDAMENTO" && !x.pausa && !x.bloqueada;

/**
 * "Pausar atividade" (impedimento ou intervalo) e o modal do motivo. Na OS é um item do menu "Mais ações"
 * (`className` e `aoFechar`: o menu fecha junto quando o modal fecha).
 */
export function BotaoPausar({ r, x, registrar, className, aoFechar }: { r: RetratoAtividade; x: ExecucaoTela; registrar: Registrar; className?: string; aoFechar?: () => void }) {
  const [aberto, setAberto] = useState(false);
  if (!podePausar(x)) return null;
  return (
    <>
      <button type="button" onClick={() => setAberto(true)} data-pausar
        className={cn("w-full rounded-card border border-surface-border bg-white text-ink py-3 text-sm font-semibold inline-flex items-center justify-center gap-2 touch-target", className)}>
        <PauseCircle className="w-5 h-5 text-ink-muted" aria-hidden /> Pausar atividade
      </button>
      {aberto && <ModalPausar r={r} x={x} registrar={registrar} onFechar={() => { setAberto(false); aoFechar?.(); }} />}
    </>
  );
}

/**
 * O modal do motivo da pausa. Também serve à pergunta das OS simultâneas ("Pausar e iniciar esta?"): aí pausa a OUTRA
 * OS (só o id dela e os motivos da empresa) e `aoPausar` segue com o toque que esperava.
 */
export function ModalPausar({ r, x, registrar, onFechar, aoPausar }: {
  r: Pick<RetratoAtividade, "motivosPausa">; x: { atividade: Pick<ExecucaoTela["atividade"], "id"> }; registrar: Registrar; onFechar: () => void;
  aoPausar?: () => void;
}) {
  const motivos = motivosDoRetrato(r);
  const [escolhido, setEscolhido] = useState<MotivoPausaTela | null>(null);
  const [observacao, setObservacao] = useState("");
  const [foto, setFoto] = useState<string | null>(null);
  const [gravando, setGravando] = useState(false);
  const problema = problemaDaPausa(escolhido, observacao);
  async function pausar() {
    if (problema || !escolhido) return;
    setGravando(true);
    try {
      const atividadeId = x.atividade.id;
      const obs = observacao.trim() || null;
      const ops: NovaOperacao[] = [{
        tipo: "pausar", atividadeId,
        dados: { clientId: novoClientId(), motivoId: escolhido.id.startsWith("padrao:") ? null : escolhido.id, motivo: escolhido.nome, impedimento: escolhido.tipo === "IMPEDIMENTO", observacao: obs },
      }];
      // A foto da pausa é uma foto do serviço (um jeito só): a legenda diz de qual pausa
      if (foto) ops.push({ tipo: "fotoOs", atividadeId, dados: { dataUrl: foto, equipamentoId: null, legenda: `Pausa — ${escolhido.nome}`.slice(0, 120), clientId: novoClientId() } });
      await registrar(ops);
      toast(escolhido.tipo === "IMPEDIMENTO" ? "Atividade pausada. O escritório vai ser avisado." : "Atividade pausada.");
      if (semSinal()) toast("Sem sinal agora: a pausa ficou no aparelho e sobe sozinha quando o sinal voltar.", "info");
      aoPausar?.();
      onFechar();
    } finally { setGravando(false); }
  }
  return (
    <Modal aberto titulo="Pausar atividade" onFechar={onFechar}>
      <div className="space-y-4" data-modal-pausar>
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold text-ink mb-1">Motivo</legend>
          <div className="grid gap-2" role="radiogroup" aria-label="Motivo da pausa">
            {motivos.map((m) => {
              const sel = escolhido?.id === m.id;
              return (
                <button key={m.id} type="button" role="radio" aria-checked={sel} onClick={() => setEscolhido(m)} data-motivo-pausa={m.nome}
                  className={cn("w-full text-left rounded-card border px-4 py-3 min-h-[48px] text-base font-medium inline-flex items-center justify-between gap-2",
                    sel ? "border-primary-500 bg-primary-50 text-ink ring-2 ring-primary-500/30" : "border-surface-border bg-white text-ink")}>
                  <span>{m.nome}</span>
                  {/* A18 (varredura): o tipo do motivo em texto, sem pílula */}
                  <span className="text-xs font-semibold text-ink-muted shrink-0">
                    {m.tipo === "INTERVALO" ? "Intervalo" : "Avisa o escritório"}
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>
        <label className="block space-y-1">
          <span className="text-sm font-medium text-ink">{escolhido?.pedeTexto ? "Qual o motivo?" : "Observação (opcional)"}</span>
          <textarea value={observacao} onChange={(e) => setObservacao(e.target.value)} rows={2} maxLength={OBSERVACAO_MAX} data-observacao-pausar
            placeholder={escolhido?.pedeTexto ? "Escreva o motivo" : "Ex.: peça chega amanhã às 10h"} className="w-full rounded-card border border-surface-border px-3 py-3 text-base" />
        </label>
        <BotaoDitar valor={observacao} onChange={(t) => setObservacao(t.slice(0, OBSERVACAO_MAX))} rotulo={escolhido?.pedeTexto ? "motivo da pausa" : "observação da pausa"} />
        <div className="space-y-2">
          {foto ? <Miniatura src={foto} alt="foto da pausa" pendente onRemover={() => setFoto(null)} /> : <BotaoFoto rotulo="Foto (opcional)" onFoto={setFoto} />}
        </div>
        <button type="button" disabled={!!problema || gravando} onClick={pausar} data-confirmar-pausa
          className="w-full rounded-card bg-ink text-white py-4 text-base font-bold disabled:opacity-40 touch-target">Pausar</button>
        {problema && <p className="text-sm text-ink-muted text-center" data-falta-pausa>{problema}</p>}
      </div>
    </Modal>
  );
}
