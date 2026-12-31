"use client";

/**
 * D1 — PAUSAR / IMPEDIMENTO no app do técnico (sem sinal também: grava na fila e vale já na tela).
 *  - "Pausar atividade": motivo obrigatório da lista da empresa (Configurações › Motivos de pausa); observação e foto
 *    opcionais (o "Outro" pede o texto). A foto vai para as fotos do serviço com a legenda "Pausa: <motivo>".
 *  - Pausada: a faixa diz o motivo e há quanto tempo; "Retomar" volta para a execução. Impedimento também permite
 *    "Encerrar sem concluir" (precisa voltar: o escritório reagenda, com o motivo). Item 15 (A26): antes de
 *    encerrar, o "Recado para a próxima equipe" (opcional), que vai pela fila junto.
 */
import { useState } from "react";
import { AvisoRascunho, useRascunhoGuardado } from "@/components/tecnico/rascunho-guardado";
import { Bell, PackageSearch, PauseCircle, PlayCircle, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/avisos";
import { BotaoDitar, BotaoFoto, Miniatura } from "@/components/tecnico/captura";
import { CampoRecado } from "@/components/tecnico/continuidade";
import { colegasJuntos } from "@/lib/equipes/presentes";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { opsDoRecado } from "@/lib/tecnico/continuidade";
import { novoClientId } from "@/lib/tecnico/offline/motor";
import { useLiberarParaIniciar } from "@/components/tecnico/simultaneas";
import { irPara, useTecnico } from "@/components/tecnico/contexto";
import { CartaoFormulario } from "@/components/tecnico/formulario-atividade";
import { faltamParaImpedir } from "@/lib/tecnico/formularios-atividade";
import { MOTIVO_OFICINA, MOTIVOS_PADRAO, motivoDeMaterial, OBSERVACAO_MAX, duracaoCurta, problemaDaPausa, type MotivoPausaTela } from "@/lib/pausas/regras";
import type { ExecucaoTela, NovaOperacao, RetratoAtividade } from "@/lib/tecnico/offline/tipos";
import { useAgora } from "@/lib/tecnico/use-agora-certa";

type Registrar = (ops: NovaOperacao[]) => Promise<void>;
const semSinal = () => typeof navigator !== "undefined" && navigator.onLine === false;

/** g2-35: o botão da faixa do impedimento */
export const ROTULO_ENCERRAR_SEM_CONCLUIR = "Encerrar sem concluir";
/** g2-36: a faixa da visita encerrada sem concluir (o topo diz "Não concluída") */
export const textoNaoConcluida = (motivo: string) => `Não concluída: ${motivo.trim().replace(/\.+$/, "")}. Aguardando reagendamento.`;
/** g2-33: um toast só ao pausar; sem sinal, o curto */
export const MSG_PAUSADA = "Atividade pausada.";
export const MSG_PAUSA_SEM_SINAL = "Pausa salva. Sobe quando houver sinal.";
/** g2-32: a legenda da foto da pausa, sem travessão */
export const legendaFotoPausa = (motivo: string) => `Pausa: ${motivo}`.slice(0, 120);

/** Os motivos que o técnico vê: os da empresa (retrato); retrato antigo = os padrões (o servidor confere pelo nome) */
export function motivosDoRetrato(r: Pick<RetratoAtividade, "motivosPausa">): MotivoPausaTela[] {
  if (r.motivosPausa?.length) return r.motivosPausa;
  // Sem a lista, não se sabe se a empresa aceitou o motivo da oficina: fica de fora
  return MOTIVOS_PADRAO.filter((m) => m !== MOTIVO_OFICINA).map((m) => ({ id: `padrao:${m.nome}`, nome: m.nome, tipo: m.tipo, pedeTexto: m.pedeTexto }));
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
/** Quem está no app pode gravar a execução? Fora do ProvedorTecnico (peças soltas nos testes), pode. */
export function usePodeGravar(): boolean {
  try { return useTecnico().usuario?.podeGravar !== false; } catch { return true; }
}

export function FaixaPausa({ x, registrar, semRetomar }: { x: ExecucaoTela; registrar: Registrar; semRetomar?: boolean }) {
  const agora = useAgora();
  const { retomar, gravando: retomando } = useRetomar(x, registrar);
  const [encerrando, setEncerrando] = useState(false);
  const [perguntando, setPerguntando] = useState(false);
  // Acesso só de consulta: a pausa aparece, sem Retomar nem Encerrar (o servidor recusaria; varredura do app, 22/12)
  const podeGravar = usePodeGravar();
  const gravando = retomando || encerrando;
  if (x.naoConcluida) {
    return (
      <p className="rounded-card border border-surface-border bg-surface-alt px-3 py-3 text-sm text-ink" data-visita-nao-concluida>
        {textoNaoConcluida(x.naoConcluida.motivo)}
      </p>
    );
  }
  const p = x.pausa;
  if (!p) return null;
  const atividadeId = x.atividade.id;
  const faltam = faltamParaImpedir(x);
  // Item 15 (A26): encerrar pede, antes, o "Recado para a próxima equipe" (opcional), que vai na fila junto
  async function encerrar(recado: string) {
    setPerguntando(false);
    setEncerrando(true);
    try {
      await registrar([...opsDoRecado(atividadeId, recado), { tipo: "naoConcluida", atividadeId, dados: { pausaClientId: p!.clientId } }]);
      // g2-19: "celular" (o "aparelho" se confundia com o de ar)
      toast(semSinal() ? "Visita encerrada no celular: sobe quando houver sinal." : "Visita encerrada sem concluir. O escritório reagenda.");
    } finally { setEncerrando(false); }
  }
  return (
    // A18: pausada é cinza (parada, sem ser erro nem prazo), com o motivo; sem o ícone de enfeite
    <section className="rounded-card border border-surface-border bg-surface-alt p-4 space-y-3" data-pausada={p.impedimento ? "impedimento" : "intervalo"} aria-live="polite">
      {/* g2-34: uma linha só, o tempo junto do motivo — "Pausada há 26 min · Falta de peça" (na OS e no equipamento; o
          topo da OS diz só "Pausada"). Sem o "O escritório foi avisado." */}
      <p className="text-base text-ink" data-texto-pausada>
        <span className="font-bold">Pausada há {duracaoCurta(agora - new Date(p.inicio).getTime())}</span>
        {" · "}<span className="font-semibold" data-motivo-pausada>{p.motivo}</span>
      </p>
      {p.observacao && <p className="text-sm text-ink break-words" data-observacao-pausa>{p.observacao}</p>}
      {!semRetomar && podeGravar && (
        <button type="button" onClick={retomar} disabled={gravando} data-retomar
          className="w-full rounded-card bg-primary-600 text-white py-4 text-base font-bold inline-flex items-center justify-center gap-2 touch-target disabled:opacity-50">
          <PlayCircle className="w-5 h-5" aria-hidden /> Retomar
        </button>
      )}
      {p.impedimento && podeGravar && (
        <button type="button" onClick={() => setPerguntando(true)} disabled={gravando} data-encerrar-nao-concluida
          className="w-full rounded-card border border-atrasado/30 bg-white text-atrasado-texto py-3 text-sm font-semibold inline-flex items-center justify-center gap-2 touch-target disabled:opacity-50">
          <XCircle className="w-4 h-4" aria-hidden /> {ROTULO_ENCERRAR_SEM_CONCLUIR}
        </button>
      )}
      {/* O formulário do tipo de OS obrigatório ao encerrar sem concluir: responde antes (o servidor confere de novo) */}
      {perguntando && faltam.length > 0 && (
        <Modal aberto folha titulo="Antes de encerrar" onFechar={() => setPerguntando(false)}>
          <div className="space-y-3" data-falta-para-encerrar={faltam.length}>
            {faltam.map((p) => {
              const f = x.formulariosAtividade?.find((q) => q.id === p.formularioId);
              return f && <CartaoFormulario key={f.id} f={f} falta={p} onClick={() => { setPerguntando(false); irPara({ ver: "os", a: atividadeId, f: f.id }); }} />;
            })}
            <button type="button" onClick={() => setPerguntando(false)} className="w-full rounded-card border border-surface-border bg-white py-3 font-semibold text-ink touch-target">Voltar</button>
          </div>
        </Modal>
      )}
      {perguntando && !faltam.length && <ModalEncerrarVisita atividadeId={atividadeId} motivo={p.motivo} onFechar={() => setPerguntando(false)} onEncerrar={(recado) => void encerrar(recado)} />}
    </section>
  );
}

/**
 * "Encerrar a visita como não concluída?" — item 15 (A26): com o "Recado para a próxima equipe" (opcional, com Ditar).
 * Cancelar não grava nada; o recado vazio não vai.
 */
export function ModalEncerrarVisita({ atividadeId, motivo, onFechar: fechar, onEncerrar }: { atividadeId: string; motivo: string; onFechar: () => void; onEncerrar: (recado: string) => void }) {
  const [recado, setRecado] = useState("");
  const guardado = useRascunhoGuardado({ chave: `encerrar:${atividadeId}`, campos: { recado }, preenchido: !!recado.trim(), restaurar: (c) => setRecado(c.recado) });
  const onFechar = () => { guardado.esquecer(); fechar(); };
  // g2-35: a pergunta curta; o motivo em texto simples
  return (
    <Modal aberto folha titulo="Encerrar a visita sem concluir?" onFechar={onFechar}>
      <div className="space-y-4" data-modal-encerrar-visita>
        <p className="text-sm text-ink" data-motivo-encerrar>{motivo.trim().replace(/\.+$/, "")}. O escritório reagenda.</p>
        <AvisoRascunho recuperado={guardado.recuperado} aoRecomecar={() => { setRecado(""); guardado.dispensar(); }} />
        <CampoRecado valor={recado} onChange={setRecado} />
        <button type="button" onClick={() => { guardado.esquecer(); onEncerrar(recado); }} data-confirmar-encerrar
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
 * "Pedir material", na área de Materiais: um atalho para a mesma pausa, com "Falta de peça/material" já marcado. O registro
 * e o aviso ao escritório são os da pausa. Pedir sem pausar a visita não existe (decisão do Edione em aberto).
 */
export function BotaoPedirMaterial({ r, x, registrar, aoPedir }: { r: RetratoAtividade; x: ExecucaoTela; registrar: Registrar; aoPedir?: () => void }) {
  const [aberto, setAberto] = useState(false);
  const podeGravar = usePodeGravar();
  if (!podeGravar || !podePausar(x)) return null;
  return (
    <>
      <button type="button" onClick={() => setAberto(true)} data-pedir-material
        className="w-full rounded-card border border-surface-border bg-white text-ink py-3 text-sm font-semibold inline-flex items-center justify-center gap-2 touch-target active:bg-surface-alt">
        <PackageSearch className="w-5 h-5 text-primary-700" aria-hidden /> Pedir material
      </button>
      {aberto && <ModalPausar r={r} x={x} registrar={registrar} pedido onFechar={() => setAberto(false)} aoPausar={aoPedir} />}
    </>
  );
}

/**
 * O modal do motivo da pausa. Também serve à pergunta das OS simultâneas ("Pausar e iniciar esta?"): aí pausa a OUTRA
 * OS (só o id dela e os motivos da empresa) e `aoPausar` segue com o toque que esperava.
 */
export function ModalPausar({ r, x, os, registrar, onFechar: fechar, aoPausar, textoSugerido, pedido = false }: {
  /** OS simultâneas: a OS que para, quando não é a da tela (o número vai no título) */ os?: string;
  r: Pick<RetratoAtividade, "motivosPausa" | "presentes">; x: { atividade: Pick<ExecucaoTela["atividade"], "id"> }; registrar: Registrar; onFechar: () => void;
  aoPausar?: () => void;
  /** OS simultâneas: o texto pronto do motivo que pede texto ("Atender a OS-0012"), para não digitar na pressa */
  textoSugerido?: string;
  /** "Pedir material": o motivo da falta de material já vem marcado */
  pedido?: boolean;
}) {
  const motivos = motivosDoRetrato(r);
  const inicial = pedido ? motivoDeMaterial(motivos) : null;
  const [escolhido, setEscolhido] = useState<MotivoPausaTela | null>(inicial);
  const [observacao, setObservacao] = useState("");
  const [foto, setFoto] = useState<string | null>(null);
  const [gravando, setGravando] = useState(false);
  const problema = problemaDaPausa(escolhido, observacao);
  // 24/12: o app fechado pelo sistema com a câmera da pausa aberta: o motivo, o texto e a foto voltam
  const guardado = useRascunhoGuardado({
    chave: `pausar:${x.atividade.id}`, campos: { motivoId: escolhido?.id ?? null, observacao, foto }, preenchido: !!foto || (!!observacao.trim() && observacao.trim() !== textoSugerido),
    restaurar: (c) => { setEscolhido(motivos.find((m) => m.id === c.motivoId) ?? null); setObservacao(c.observacao); setFoto(c.foto); },
  });
  const onFechar = () => { guardado.esquecer(); fechar(); };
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
      if (foto) ops.push({ tipo: "fotoOs", atividadeId, dados: { dataUrl: foto, equipamentoId: null, legenda: legendaFotoPausa(escolhido.nome), clientId: novoClientId() } });
      await registrar(ops);
      if (semSinal()) toast(MSG_PAUSA_SEM_SINAL, "info");
      else toast(MSG_PAUSADA);
      aoPausar?.();
      onFechar();
    } finally { setGravando(false); }
  }
  const juntos = colegasJuntos(r.presentes);
  return (
    // g2-29: a folha de baixo, como o Concluir, o extra e o "Faltam N"
    <Modal aberto folha titulo={os ? `Pausar ${rotuloDaOs(os)}` : "Pausar atividade"} onFechar={onFechar}>
      <div className="space-y-4" data-modal-pausar>
        <AvisoRascunho recuperado={guardado.recuperado} aoRecomecar={() => { setEscolhido(inicial); setObservacao(""); setFoto(null); guardado.dispensar(); }} />
        <fieldset className="space-y-2">
          {/* 23/12: a atividade é uma só para a dupla; quem pausa precisa saber que o colega também para */}
          {juntos.length > 0 && <p className="text-base text-ink" data-pausa-da-equipe>A pausa vale também para {new Intl.ListFormat("pt-BR").format(juntos)}.</p>}
          <legend className="text-sm font-semibold text-ink mb-1">Motivo</legend>
          <p className="flex items-center gap-1.5 text-sm text-ink-muted" data-legenda-sino><Bell className="w-4 h-4 shrink-0" aria-hidden /> Avisa o escritório</p>
          <div className="grid gap-2" role="radiogroup" aria-label="Motivo da pausa">
            {motivos.map((m) => {
              const sel = escolhido?.id === m.id;
              const avisa = m.tipo !== "INTERVALO";
              return (
                <button key={m.id} type="button" role="radio" aria-checked={sel} onClick={() => { setEscolhido(m); if (textoSugerido) setObservacao((t) => (m.pedeTexto ? t.trim() || textoSugerido : t === textoSugerido ? "" : t)); }} data-motivo-pausa={m.nome}
                  aria-label={avisa ? `${m.nome}, avisa o escritório` : m.nome}
                  className={cn("w-full text-left rounded-card border px-4 py-3 min-h-[48px] text-base font-medium inline-flex items-center justify-between gap-2",
                    sel ? "border-primary-500 bg-primary-50 text-ink ring-2 ring-primary-500/30" : "border-surface-border bg-white text-ink")}>
                  <span>{m.nome}</span>
                  {/* g2-30: sem "Avisa o escritório" repetido em cada motivo — o sino marca os que avisam */}
                  {avisa && <Bell className="w-4 h-4 shrink-0 text-ink-muted" aria-hidden data-avisa-escritorio />}
                </button>
              );
            })}
          </div>
        </fieldset>
        <label className="block space-y-1">
          <span className="text-sm font-medium text-ink">{escolhido?.pedeTexto ? "Qual o motivo?" : "Observação (opcional)"}</span>
          <textarea value={observacao} onChange={(e) => setObservacao(e.target.value)} rows={2} maxLength={OBSERVACAO_MAX} data-observacao-pausar
            placeholder={escolhido?.pedeTexto ? "Escreva o motivo" : pedido ? "Ex.: 1 capacitor 35 µF" : "Ex.: peça chega amanhã às 10h"} className="w-full rounded-card border border-surface-border px-3 py-3 text-base" />
        </label>
        <BotaoDitar valor={observacao} onChange={(t) => setObservacao(t.slice(0, OBSERVACAO_MAX))} rotulo={escolhido?.pedeTexto ? "motivo da pausa" : "observação da pausa"} />
        <div className="space-y-2">
          {foto ? <Miniatura src={foto} alt="foto da pausa" pendente onRemover={() => setFoto(null)} /> : <BotaoFoto onde="pausa" rotulo="Foto (opcional)" onFoto={setFoto} />}
        </div>
        {/* g2-31: o botão principal padrão, fixo no rodapé da folha (antes, preto e abaixo da dobra) */}
        <div className="sticky bottom-0 -mx-1 px-1 pt-2 pb-1 bg-white space-y-1 after:absolute after:inset-x-0 after:top-full after:h-5 after:bg-white after:content-['']" data-rodape-pausar>
          <button type="button" disabled={!!problema || gravando} onClick={pausar} data-confirmar-pausa
            className="w-full rounded-card bg-primary-600 text-white py-4 text-base font-bold active:bg-primary-700 disabled:opacity-40 touch-target">Pausar</button>
          {problema && <p className="text-sm text-ink-muted text-center" data-falta-pausa>{problema}</p>}
        </div>
      </div>
    </Modal>
  );
}
