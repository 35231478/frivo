"use client";

import { nomeSeguro, TIPOS_IMAGEM } from "@/lib/anexos";
import { prepararDataUrl } from "@/lib/anexos-enviar";
import { useRef, useState } from "react";
import { AlertTriangle, Camera, Check, CheckCheck, ChevronDown, CircleCheck, CircleDashed, FileText, ImagePlus, MessageSquareText, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { ROTULO_STATUS, STATUS_ITEM, respondido, textoFaltas, type FaltasEquipamento, type RespostaItem, type StatusItem } from "@/lib/execucao/pendencias";
import { InputData } from "@/components/ui/input-data";
import { InputHora } from "@/components/ui/input-hora";
import {
  ATENCAO, MAX_DOCUMENTO_PERGUNTA, MAX_IMAGENS_PERGUNTA, avisoDoNumero, camposVisiveis, progressoDoFormulario, configNumero, gravarMultiplos, imagensDaResposta, normalizarResposta, opcoesDaEscolha,
  respostasSimNao, textoEsperado, textoQuantasImagens, valoresMultiplos, type CondicaoPergunta,
} from "@/lib/formularios/perguntas";
import { podeSerNegativa, SinalDeMenos, trocarSinal } from "@/components/tecnico/sinal-de-menos";
import { avaliarFaixa, avisoFaixa, ehCalculada, faixaNaUnidade, grandezaDoItem, textoFaixa } from "@/lib/checklist/faixas";
import { MAX_TEXTO_LONGO } from "@/lib/checklist/tipo";

/* ───────── Tipos (o JSON de GET .../execucao) ───────── */
export interface ItemTela {
  id: string; texto: string; pedirFoto: boolean; pedirObservacao: boolean; ativo: boolean; ordem: number; tipoResposta: "OK_ATENCAO_NA" | "MEDICAO" | "TEXTO_LONGO"; unidade: string | null;
  grandeza?: string | null; valorMin?: number | null; valorMax?: number | null;
}
export interface CampoTela {
  id: string; label: string; /** Texto de ajuda da pergunta (modelo único, 22/12) */ descricao?: string | null; tipo: string; obrigatorio: boolean; ordem: number; opcoes: unknown; ativo: boolean;
  /** Só aparece quando a resposta de outra pergunta atende (a origem é o id da outra) */
  condicao?: CondicaoPergunta | null;
}
export interface EquipamentoTela {
  vinculoId: string;
  feito: boolean;
  observacao: string | null;
  equipamento: { id: string; titulo: string; descricao: string; fabricante: string; tag: string | null; numeroSerie: string | null; local: string | null; unidade: string | null; ativo: boolean; tipo: { id: string; nome: string } | null; garantiaAte?: string | null; obra?: { id: string; numero: string } | null };
  itens: ItemTela[];
  respostas: Record<string, RespostaItem & { audioId: string | null }>;
  fotos: { id: string; itemId: string | null; momento?: "ANTES" | "DEPOIS" | null; criadoEm: string }[];
  formulario: { id: string; nome: string; obrigatorioConcluir: boolean; campos: CampoTela[]; respostas: Record<string, { resposta: string | null; arquivoUrl: string | null }> } | null;
  faltas: FaltasEquipamento;
  completo: boolean;
}

export interface AcoesEquipamento {
  responder: (itemId: string, status: StatusItem) => void;
  /** UX-8 (G4): marca OK, num toque, os itens OK/Atenção/N.A. ainda sem resposta (como no app do técnico) */
  tudoOk: () => void;
  /** Medição: número + unidade (ou "Não se aplica") — sem avaliar o valor */
  medir: (itemId: string, dados: { valor?: number | null; unidade?: string | null; status?: "NAO_SE_APLICA" | null }) => void;
  observarItem: (itemId: string, texto: string) => void;
  adicionarFoto: (itemId: string | null, arquivo: File) => void;
  removerFoto: (fotoId: string) => void;
  observarEquipamento: (texto: string) => void;
  marcarAtendido: (feito: boolean) => void;
  responderCampo: (campo: CampoTela, valor: { resposta?: string | null; arquivoUrl?: string | null }) => void;
}

const COR_STATUS: Record<StatusItem, string> = {
  OK: "bg-success-600 border-success-600 text-white",
  ATENCAO: "bg-atencao border-atencao text-white",
  NAO_SE_APLICA: "bg-ink-muted border-ink-subtle text-white",
};

/** Situação do equipamento na atividade (o chip do cabeçalho do cartão). */
export function situacaoEquipamento(e: EquipamentoTela): { rotulo: string; classe: string; chave: string } {
  const respondidos = e.itens.filter((i) => respondido(i, e.respostas[i.id])).length;
  if (!e.feito) return respondidos || e.fotos.length || (e.observacao ?? "").trim()
    ? { chave: "nao-atendido", rotulo: "Não atendido", classe: "bg-surface-linha text-ink-muted" }
    : { chave: "nao-iniciado", rotulo: "Não iniciado", classe: "bg-surface-linha text-ink-muted" };
  if (e.completo) return { chave: "completo", rotulo: "Completo", classe: "bg-success-50 text-success-700" };
  const n = e.faltas.semResposta.length + e.faltas.semFoto.length + e.faltas.semObservacao.length + (e.faltas.formulario ? 1 : 0);
  return { chave: "pendente", rotulo: `Falta${n === 1 ? "" : "m"} ${n}`, classe: "bg-atencao-claro text-atencao-texto" };
}

/**
 * Cartão de UM equipamento na execução: o checklist do tipo dele (OK / Atenção / Não se aplica, com a
 * foto e a observação que cada item pede), as fotos DELE, a observação e o formulário do tipo. Cada
 * toque grava na hora, só aquele campo.
 */
export function EquipamentoExecucaoCard({ e, aberto, onAlternar, acoes, somenteLeitura, comLocal = false, formularioNaAtividade = false }: {
  /** O tipo de OS tem formulário próprio, respondido na atividade: o equipamento sem checklist não pede para cadastrar um */
  formularioNaAtividade?: boolean;
  /** A OS atende mais de um local: o cartão diz qual */
  comLocal?: boolean;
  e: EquipamentoTela; aberto: boolean; onAlternar: () => void; acoes: AcoesEquipamento; somenteLeitura: boolean;
}) {
  const fotoRef = useRef<HTMLInputElement>(null);
  const alvoFoto = useRef<string | null>(null);
  const sit = situacaoEquipamento(e);
  const respondidos = e.itens.filter((i) => i.ativo && respondido(i, e.respostas[i.id])).length;
  const totalAtivos = e.itens.filter((i) => i.ativo).length;
  const eq = e.equipamento;

  function escolherFoto(itemId: string | null) { alvoFoto.current = itemId; fotoRef.current?.click(); }
  function aoEscolherFoto(ev: React.ChangeEvent<HTMLInputElement>) {
    const arquivos = [...(ev.target.files ?? [])];
    if (fotoRef.current) fotoRef.current.value = "";
    for (const a of arquivos) acoes.adicionarFoto(alvoFoto.current, a);
  }

  // O formulário do tipo (tipo de OS × tipo de equipamento), deste equipamento. Sem checklist, ele vem no lugar dele
  const formulario = e.formulario && (
    <div className="rounded-lg border border-primary-100 bg-primary-50/30 p-3 space-y-3" data-formulario={e.formulario.id}>
      <p className="text-xs font-semibold text-primary-800">
        Formulário: {e.formulario.nome}
        {e.formulario.obrigatorioConcluir && <span className="ml-1.5 text-[10px] font-semibold bg-atrasado-claro text-atrasado px-1.5 py-0.5 rounded-full">obrigatório para concluir</span>}
      </p>
      {camposVisiveis(e.formulario.campos, e.formulario.respostas).map((c) => (
        <CampoFormulario key={c.id} campo={c} valor={e.formulario!.respostas[c.id]} somenteLeitura={somenteLeitura}
          onSalvar={(v) => acoes.responderCampo(c, v)} />
      ))}
    </div>
  );
  const progresso = !totalAtivos && e.formulario ? progressoDoFormulario(e.formulario) : null;

  return (
    <section className={cn("bg-white rounded-card border overflow-hidden", sit.chave === "completo" ? "border-success-200" : "border-surface-border")} data-equipamento-card={eq.id} data-situacao={sit.chave}>
      <button type="button" onClick={onAlternar} aria-expanded={aberto} className="w-full text-left px-4 py-3 flex items-start gap-3 hover:bg-surface-page">
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-ink">{eq.titulo}</span>
            {eq.tag && <span className="font-mono text-[10px] font-semibold border border-surface-border rounded px-1.5 py-0.5 text-ink-muted">TAG {eq.tag}</span>}
          </span>
          <span className="block text-xs text-ink-muted mt-0.5">{[comLocal && eq.unidade, eq.tipo?.nome, eq.local, eq.fabricante].filter(Boolean).join(" · ")}</span>
          {totalAtivos > 0 && <span className="block text-[11px] text-ink-muted mt-0.5" data-progresso>{respondidos} de {totalAtivos} itens respondidos</span>}
          {progresso && <span className="block text-[11px] text-ink-muted mt-0.5" data-progresso>{progresso.feitas} de {progresso.total} perguntas respondidas</span>}
        </span>
        <span className={cn("text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap", sit.classe)} data-chip-situacao>{sit.rotulo}</span>
        <ChevronDown className={cn("w-4 h-4 text-ink-muted shrink-0 mt-0.5 transition-transform", aberto && "rotate-180")} />
      </button>

      {aberto && (
        <div className="border-t border-surface-linha px-4 py-3 space-y-4">
          <input ref={fotoRef} type="file" accept="image/*" capture="environment" multiple onChange={aoEscolherFoto} className="hidden" data-input-foto={eq.id} />

          {e.feito && !e.completo && (
            <p className="text-xs bg-atencao-claro border border-atencao/20 text-atencao-texto rounded-lg px-3 py-2 flex gap-2" data-faltas>
              <AlertTriangle className="w-4 h-4 shrink-0" /> <span>Falta: {textoFaltas(e.faltas)}.</span>
            </p>
          )}

          {/* ── Checklist do tipo; sem checklist, o formulário ligado (ou o da atividade, que já apareceu) ── */}
          {!e.itens.length && formulario ? formulario : (e.itens.length > 0 || !formularioNaAtividade) && <div>
            <p className="text-xs font-semibold text-ink-muted uppercase mb-2">Checklist{eq.tipo ? ` — ${eq.tipo.nome}` : ""}</p>
            {/* G4: 17 itens não precisam de 17 cliques — igual ao app do técnico */}
            {!somenteLeitura && e.itens.some((i) => i.ativo && i.tipoResposta === "OK_ATENCAO_NA" && !e.respostas[i.id]?.status) && (
              <button type="button" onClick={() => acoes.tudoOk()} data-tudo-ok-desktop
                className="w-full mb-2.5 rounded-lg bg-success-600 text-white py-2.5 text-sm font-bold inline-flex items-center justify-center gap-2 hover:bg-success-700">
                <CheckCheck className="w-4 h-4" /> TUDO OK — marca OK o que está sem resposta
              </button>
            )}
            {e.itens.length === 0 ? (
              <p className="text-xs text-ink-muted" data-sem-checklist>
                {eq.tipo ? `O tipo “${eq.tipo.nome}” ainda não tem checklist: cadastre em Configurações › Tipos de equipamento.` : "Equipamento sem tipo: defina o tipo no cadastro para ter checklist."}
              </p>
            ) : (
              <ol className="space-y-2.5">
                {e.itens.map((it, n) => {
                  const r = e.respostas[it.id];
                  const status = r?.status ?? null;
                  const fotosItem = e.fotos.filter((f) => f.itemId === it.id);
                  const medicao = it.tipoResposta === "MEDICAO";
                  // T2 (12): texto longo — a resposta é o texto (na observação), ou "Não se aplica"
                  const textoLongo = it.tipoResposta === "TEXTO_LONGO";
                  const exigeExtra = respondido(it, r) && status !== "NAO_SE_APLICA";
                  const mostraObs = !textoLongo && (it.pedirObservacao || status === "ATENCAO" || !!r?.observacao);
                  const mostraFoto = it.pedirFoto || status === "ATENCAO" || fotosItem.length > 0;
                  // "Atenção" pede foto + observação (escrita ou em áudio), mesmo se o item não pede
                  const faltaFoto = it.ativo && exigeExtra && (it.pedirFoto || status === "ATENCAO") && fotosItem.length === 0;
                  const faltaObs = it.ativo && exigeExtra && (it.pedirObservacao || status === "ATENCAO") && !(r?.observacao ?? "").trim() && !r?.audio;
                  return (
                    <li key={it.id} className="rounded-lg border border-surface-linha p-2.5 space-y-2" data-item={it.id}>
                      <div className="flex items-start gap-2">
                        <span className="text-xs text-ink-muted w-5 shrink-0 pt-0.5 text-right">{n + 1}.</span>
                        <p className={cn("text-sm flex-1", it.ativo ? "text-ink" : "text-ink-muted")}>
                          {it.texto}
                          {!it.ativo && <span className="ml-1.5 text-[10px] font-semibold bg-surface-linha text-ink-muted px-1.5 py-0.5 rounded">saiu do checklist</span>}
                          {it.pedirFoto && <span className="ml-1.5 inline-flex items-center gap-0.5 text-[10px] text-ink-muted"><Camera className="w-3 h-3" /> foto</span>}
                          {it.pedirObservacao && <span className="ml-1.5 inline-flex items-center gap-0.5 text-[10px] text-ink-muted"><MessageSquareText className="w-3 h-3" /> observação</span>}
                        </p>
                      </div>
                      {medicao ? (
                        <MedicaoItem it={it} r={r} somenteLeitura={somenteLeitura} onMedir={(d) => acoes.medir(it.id, d)} />
                      ) : textoLongo ? (
                        <div className="pl-7 space-y-1.5" data-texto-longo={it.id}>
                          <Textarea rows={4} defaultValue={r?.observacao ?? ""} disabled={somenteLeitura || status === "NAO_SE_APLICA"} maxLength={MAX_TEXTO_LONGO}
                            onBlur={(ev) => { if (ev.target.value.trim() !== (r?.observacao ?? "").trim()) acoes.observarItem(it.id, ev.target.value); }}
                            aria-label={`Resposta: ${it.texto}`} />
                          <button type="button" disabled={somenteLeitura} aria-pressed={status === "NAO_SE_APLICA"} data-resposta="NAO_SE_APLICA"
                            onClick={() => acoes.responder(it.id, "NAO_SE_APLICA")}
                            className={cn("min-h-9 px-3 rounded-lg text-xs font-semibold border", status === "NAO_SE_APLICA" ? "bg-surface-alt border-ink text-ink" : "bg-white border-surface-border text-ink-muted")}>
                            {ROTULO_STATUS.NAO_SE_APLICA}
                          </button>
                        </div>
                      ) : (
                      <div className="flex gap-1.5 pl-7" role="group" aria-label={`Resposta: ${it.texto}`}>
                        {STATUS_ITEM.map((s) => (
                          <button key={s} type="button" disabled={somenteLeitura} aria-pressed={status === s} data-resposta={s}
                            onClick={() => acoes.responder(it.id, s)}
                            className={cn("flex-1 min-h-9 px-2 rounded-lg text-xs font-semibold border transition-colors disabled:cursor-default",
                              status === s ? COR_STATUS[s] : "bg-white border-surface-border text-ink-muted hover:border-surface-border")}>
                            {ROTULO_STATUS[s]}
                          </button>
                        ))}
                      </div>
                      )}
                      {r?.audioId && (
                        <div className="pl-7" data-audio-item={it.id}>
                          <audio controls preload="none" src={`/api/checklist-respostas/${r.audioId}/audio`} className="h-9 w-full max-w-xs" aria-label={`Observação em áudio: ${it.texto}`} />
                        </div>
                      )}
                      {mostraObs && (
                        <div className="pl-7">
                          <Textarea rows={2} defaultValue={r?.observacao ?? ""} disabled={somenteLeitura} data-obs-item={it.id}
                            placeholder={it.pedirObservacao ? "Observação (ex.: o valor medido)" : "Descreva o que precisa de atenção"}
                            onBlur={(ev) => { if (ev.target.value.trim() !== (r?.observacao ?? "").trim()) acoes.observarItem(it.id, ev.target.value); }}
                            className={cn(faltaObs && "border-atencao")} aria-label={`Observação: ${it.texto}`} />
                          {faltaObs && <p className="text-[11px] text-atencao-texto mt-0.5">{status === "ATENCAO" ? "“Atenção” pede observação." : "Este item pede observação."}</p>}
                        </div>
                      )}
                      {mostraFoto && (
                        <div className="pl-7">
                          <Fotos fotos={fotosItem} somenteLeitura={somenteLeitura} onRemover={acoes.removerFoto} onAdicionar={() => escolherFoto(it.id)} dataAttr={`foto-item-${it.id}`} />
                          {faltaFoto && <p className="text-[11px] text-atencao-texto mt-0.5">{status === "ATENCAO" ? "“Atenção” pede foto." : "Este item pede foto."}</p>}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </div>}

          {/* ── Fotos e observação DESTE equipamento ── */}
          <div>
            <p className="text-xs font-semibold text-ink-muted uppercase mb-2">Fotos do equipamento</p>
            <Fotos fotos={e.fotos.filter((f) => !f.itemId)} somenteLeitura={somenteLeitura} onRemover={acoes.removerFoto} onAdicionar={() => escolherFoto(null)} dataAttr="fotos-equipamento" />
          </div>
          <div>
            <p className="text-xs font-semibold text-ink-muted uppercase mb-2">Observação do equipamento</p>
            <Textarea rows={2} defaultValue={e.observacao ?? ""} disabled={somenteLeitura} data-obs-equipamento placeholder="O que foi feito, peças trocadas, recomendações…"
              onBlur={(ev) => { if (ev.target.value.trim() !== (e.observacao ?? "").trim()) acoes.observarEquipamento(ev.target.value); }} aria-label="Observação do equipamento" />
          </div>

          {e.itens.length > 0 && formulario}

          {!somenteLeitura && (
            <div className="flex justify-end">
              {e.feito ? (
                <button type="button" onClick={() => acoes.marcarAtendido(false)} className="text-xs font-medium text-ink-muted hover:text-ink inline-flex items-center gap-1" data-nao-atendido>
                  <CircleDashed className="w-3.5 h-3.5" /> Marcar como não atendido
                </button>
              ) : (
                <button type="button" onClick={() => acoes.marcarAtendido(true)} className="text-xs font-medium text-primary-600 hover:text-primary-700 inline-flex items-center gap-1" data-atendido>
                  <CircleCheck className="w-3.5 h-3.5" /> Marcar como atendido
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function Fotos({ fotos, somenteLeitura, onRemover, onAdicionar, dataAttr }: {
  fotos: { id: string; momento?: "ANTES" | "DEPOIS" | null }[]; somenteLeitura: boolean; onRemover: (id: string) => void; onAdicionar: () => void; dataAttr: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2" data-fotos={dataAttr}>
      {fotos.map((f) => (
        <span key={f.id} className="relative" data-foto={f.id}>
          {f.momento && <span className="absolute bottom-1 left-1 z-10 rounded bg-black/60 px-1 text-[10px] font-semibold text-white">{f.momento === "ANTES" ? "Antes" : "Depois"}</span>}
          <a href={`/api/fotos-atendimento/${f.id}`} target="_blank" rel="noreferrer">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/fotos-atendimento/${f.id}?tam=mini`} alt="Foto do atendimento" className="w-16 h-16 rounded-lg object-cover border border-surface-border" loading="lazy" />
          </a>
          {!somenteLeitura && (
            <button type="button" onClick={() => onRemover(f.id)} aria-label="Excluir foto" className="absolute -top-1.5 -right-1.5 bg-white border border-surface-border rounded-full p-0.5 text-ink-muted hover:text-atrasado">
              <X className="w-3 h-3" />
            </button>
          )}
        </span>
      ))}
      {!somenteLeitura && (
        <button type="button" onClick={onAdicionar} className="w-16 h-16 rounded-lg border border-dashed border-surface-border text-ink-muted hover:text-primary-600 hover:border-primary-300 flex flex-col items-center justify-center text-[10px] gap-0.5" data-adicionar-foto>
          <ImagePlus className="w-4 h-4" /> Foto
        </button>
      )}
      {somenteLeitura && fotos.length === 0 && <span className="text-xs text-ink-muted">Sem fotos.</span>}
    </div>
  );
}

/** Um campo do formulário do tipo; grava ao sair do campo (texto) ou ao escolher (botões/lista/foto). */
export function CampoFormulario({ campo: c, valor, somenteLeitura, semRotulo = false, onSalvar }: {
  campo: CampoTela; valor?: { resposta: string | null; arquivoUrl: string | null }; somenteLeitura: boolean;
  /** Quem chama já mostra o texto da pergunta (a aba Formulários da OS numera) */
  semRotulo?: boolean;
  onSalvar: (v: { resposta?: string | null; arquivoUrl?: string | null }) => void;
}) {
  const fotoRef = useRef<HTMLInputElement>(null);
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const v = valor?.resposta ?? "";
  const aoSair = (novo: string) => { if (novo !== v) onSalvar({ resposta: novo }); };
  /** Telefone, e-mail, hora e moeda: confere e grava já formatado (inválido não grava e avisa) */
  const aoSairNormalizado = (novo: string) => {
    const r = normalizarResposta(c.tipo, novo);
    if (!r.ok) { setErro(r.erro); return; }
    setErro(null);
    if (r.valor !== v) onSalvar({ resposta: r.valor });
  };
  return (
    <div className="space-y-1" data-campo-form={c.id}>
      {!semRotulo && <label className={cn("text-sm font-medium", c.ativo ? "text-ink" : "text-ink-muted")}>
        {c.label}{c.obrigatorio && <span className="text-atrasado ml-0.5">*</span>}{!c.ativo && <span className="ml-1 text-[10px]">(removido)</span>}
      </label>}
      {!semRotulo && c.descricao?.trim() && <p className="text-xs text-ink-muted" data-descricao-campo>{c.descricao}</p>}
      {c.tipo === "TEXTO_CURTO" && <Input defaultValue={v} disabled={somenteLeitura} onBlur={(e) => aoSair(e.target.value)} aria-label={c.label} />}
      {c.tipo === "TEXTO_LONGO" && <Textarea rows={2} defaultValue={v} disabled={somenteLeitura} onBlur={(e) => aoSair(e.target.value)} aria-label={c.label} />}
      {c.tipo === "NUMERO" && <CampoNumero campo={c} valor={v} somenteLeitura={somenteLeitura} onSair={aoSair} />}
      {c.tipo === "DATA" && <InputData defaultValue={v} disabled={somenteLeitura} onChange={(v) => aoSair(v)} aria-label={c.label} />}
      {c.tipo === "ASSINATURA" && <Input defaultValue={v} disabled={somenteLeitura} placeholder="Nome de quem assina" aria-label={c.label}
        onBlur={(e) => { if (e.target.value !== v) onSalvar({ resposta: e.target.value, arquivoUrl: e.target.value }); }} />}
      {c.tipo === "SIM_NAO" && (
        <div className="flex flex-wrap gap-2">
          {respostasSimNao(c).map((op) => (
            <button key={op} type="button" disabled={somenteLeitura} aria-pressed={v === op} onClick={() => onSalvar({ resposta: op })} data-resposta-sim-nao={op}
              className={cn("px-4 py-2 rounded-lg text-sm font-medium border", v === op ? (op === ATENCAO ? "bg-atencao border-atencao text-white" : "bg-primary-600 border-primary-600 text-white") : "bg-white border-surface-border text-ink-muted")}>{op}</button>
          ))}
        </div>
      )}
      {c.tipo === "LISTA" && (
        <Select defaultValue={v} disabled={somenteLeitura} onChange={(e) => onSalvar({ resposta: e.target.value })} placeholder="Selecione" aria-label={c.label} data-resposta-lista>
          {opcoesDaEscolha(c.opcoes).map((op) => <option key={op} value={op}>{op}</option>)}
        </Select>
      )}
      {c.tipo === "SELECAO_UNICA" && (
        <div className="space-y-1.5" role="radiogroup" aria-label={c.label}>
          {opcoesDaEscolha(c.opcoes).map((op) => (
            <button key={op} type="button" role="radio" aria-checked={v === op} disabled={somenteLeitura} onClick={() => onSalvar({ resposta: op })} data-opcao-unica={op}
              className={cn("w-full flex items-center gap-2 rounded-lg border px-3 py-2 text-sm text-left", v === op ? "border-primary-600 bg-primary-50 text-ink" : "border-surface-border bg-white text-ink-muted")}>
              <span className={cn("w-4 h-4 rounded-full border-2 shrink-0", v === op ? "border-primary-600 bg-primary-600 shadow-[inset_0_0_0_2px_white]" : "border-surface-border")} aria-hidden />
              {op}
            </button>
          ))}
        </div>
      )}
      {c.tipo === "MULTIPLA_ESCOLHA" && (() => {
        const marcadas = valoresMultiplos(v);
        const alternar = (op: string) => {
          const n = marcadas.includes(op) ? marcadas.filter((x) => x !== op) : [...marcadas, op];
          // na ordem das opções, para ler igual em todo lugar
          onSalvar({ resposta: gravarMultiplos(opcoesDaEscolha(c.opcoes).filter((x) => n.includes(x))) });
        };
        return (
          <div className="space-y-1.5" role="group" aria-label={c.label}>
            {opcoesDaEscolha(c.opcoes).map((op) => {
              const sim = marcadas.includes(op);
              return (
                <button key={op} type="button" role="checkbox" aria-checked={sim} disabled={somenteLeitura} onClick={() => alternar(op)} data-opcao-multipla={op}
                  className={cn("w-full flex items-center gap-2 rounded-lg border px-3 py-2 text-sm text-left", sim ? "border-primary-600 bg-primary-50 text-ink" : "border-surface-border bg-white text-ink-muted")}>
                  <span className={cn("w-4 h-4 rounded-[4px] border-2 shrink-0 inline-flex items-center justify-center", sim ? "border-primary-600 bg-primary-600 text-white" : "border-surface-border")} aria-hidden>
                    {sim && <Check className="w-3 h-3" />}
                  </span>
                  {op}
                </button>
              );
            })}
          </div>
        );
      })()}
      {c.tipo === "HORA" && (
        // hh:mm de 24 horas (tema 6): grava a hora completa; o campo esvaziado grava vazio
        <div data-resposta-hora>
          <InputHora value={v} disabled={somenteLeitura} onChange={(h) => { if (h) aoSairNormalizado(h); }} onTexto={(t) => { if (!t) aoSairNormalizado(""); }} aria-label={c.label} className="w-32" />
        </div>
      )}
      {c.tipo === "TELEFONE" && <Input key={v} type="tel" inputMode="tel" autoComplete="off" defaultValue={v} disabled={somenteLeitura} placeholder="(00) 00000-0000" onBlur={(e) => aoSairNormalizado(e.target.value)} aria-label={c.label} data-resposta-telefone />}
      {c.tipo === "EMAIL" && <Input key={v} type="email" inputMode="email" autoComplete="off" defaultValue={v} disabled={somenteLeitura} placeholder="nome@empresa.com.br" onBlur={(e) => aoSairNormalizado(e.target.value)} aria-label={c.label} data-resposta-email />}
      {c.tipo === "MOEDA" && <Input key={v} inputMode="decimal" defaultValue={v} disabled={somenteLeitura} placeholder="R$ 0,00" onBlur={(e) => aoSairNormalizado(e.target.value)} aria-label={c.label} className="w-40" data-resposta-moeda />}
      {c.tipo === "MULTIPLAS_IMAGENS" && <RespostaImagens campo={c} arquivoUrl={valor?.arquivoUrl ?? null} somenteLeitura={somenteLeitura} onSalvar={onSalvar} onErro={setErro} />}
      {c.tipo === "DOCUMENTO" && <RespostaDocumento campo={c} nome={v} arquivoUrl={valor?.arquivoUrl ?? null} somenteLeitura={somenteLeitura} onSalvar={onSalvar} onErro={setErro} />}
      {erro && <p className="text-xs text-atrasado" role="alert" data-erro-campo>{erro}</p>}
      {c.tipo === "FOTO" && (
        <div className="flex items-center gap-3">
          {valor?.arquivoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={valor.arquivoUrl} alt={c.label} className="w-16 h-16 rounded-lg object-cover border border-surface-border" />
          )}
          {!somenteLeitura && (
            <button type="button" disabled={lendo} onClick={() => fotoRef.current?.click()} className="text-xs font-medium border border-surface-border rounded-lg px-3 py-1.5 inline-flex items-center gap-1 text-ink-muted hover:border-surface-border">
              <Camera className="w-4 h-4" /> {valor?.arquivoUrl ? "Trocar foto" : "Tirar foto"}
            </button>
          )}
          <input ref={fotoRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={async (e) => {
            const f = e.target.files?.[0]; e.target.value = "";
            if (!f) return;
            setLendo(true);
            try {
              const { reduzirImagem, FOTO_GALERIA } = await import("@/lib/imagem-cliente");
              const { imagem } = await reduzirImagem(f, FOTO_GALERIA.ladoMax, FOTO_GALERIA.qualidade);
              setErro(null); onSalvar({ arquivoUrl: imagem.dataUrl });
            } catch (x) { setErro(await motivoDaFoto(x)); } finally { setLendo(false); }
          }} />
        </div>
      )}
    </div>
  );
}

/** Por que a foto não entrou: antes, a HEIC que o navegador não abre sumia sem aviso */
const motivoDaFoto = async (e: unknown) => (await import("@/lib/imagem-cliente")).mensagemDaFoto(e, "Não foi possível ler a foto. Envie outra.");

/** Múltiplas imagens: miniaturas, adicionar várias de uma vez (até o limite) e excluir uma */
function RespostaImagens({ campo: c, arquivoUrl, somenteLeitura, onSalvar, onErro }: {
  campo: CampoTela; arquivoUrl: string | null; somenteLeitura: boolean; onSalvar: (v: { resposta?: string | null; arquivoUrl?: string | null }) => void;
  onErro: (e: string | null) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [lendo, setLendo] = useState(false);
  const imagens = imagensDaResposta(arquivoUrl);
  const gravar = (l: string[]) => onSalvar({ resposta: l.length ? textoQuantasImagens(l.length) : "", arquivoUrl: l.length ? JSON.stringify(l) : null });
  return (
    <div className="flex flex-wrap items-center gap-2" data-resposta-imagens>
      {imagens.map((src, i) => (
        <span key={i} className="relative" data-imagem-resposta={i}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={`${c.label}, imagem ${i + 1}`} className="w-16 h-16 rounded-lg object-cover border border-surface-border" />
          {!somenteLeitura && (
            <button type="button" onClick={() => gravar(imagens.filter((_, j) => j !== i))} aria-label={`Excluir a imagem ${i + 1}`} data-excluir-imagem
              className="absolute -top-1.5 -right-1.5 bg-white border border-surface-border rounded-full p-0.5 text-ink-muted hover:text-atrasado"><X className="w-3 h-3" /></button>
          )}
        </span>
      ))}
      {!somenteLeitura && imagens.length < MAX_IMAGENS_PERGUNTA && (
        <button type="button" disabled={lendo} onClick={() => ref.current?.click()} data-adicionar-imagem
          className="w-16 h-16 rounded-lg border border-dashed border-surface-border text-ink-muted hover:text-primary-600 hover:border-primary-300 flex flex-col items-center justify-center text-[10px] gap-0.5">
          <ImagePlus className="w-4 h-4" /> {lendo ? "Lendo…" : "Imagem"}
        </button>
      )}
      {somenteLeitura && imagens.length === 0 && <span className="text-xs text-ink-muted">Sem imagens.</span>}
      <input ref={ref} type="file" accept="image/*" multiple className="hidden" onChange={async (e) => {
        const escolhidos = [...(e.target.files ?? [])], arquivos = escolhidos.slice(0, MAX_IMAGENS_PERGUNTA - imagens.length); e.target.value = "";
        if (!arquivos.length) return;
        setLendo(true);
        try {
          const { reduzirImagem, FOTO_GALERIA } = await import("@/lib/imagem-cliente");
          const novas: string[] = [];
          const avisos = escolhidos.length > arquivos.length ? [`Máximo de ${MAX_IMAGENS_PERGUNTA} imagens: ${escolhidos.length - arquivos.length} de fora.`] : [];
          for (const f of arquivos) {
            try { novas.push((await reduzirImagem(f, FOTO_GALERIA.ladoMax, FOTO_GALERIA.qualidade)).imagem.dataUrl); }
            catch (x) { avisos.push(`“${f.name}”: ${await motivoDaFoto(x)}`); }
          }
          onErro(avisos.join(" ") || null);
          if (novas.length) gravar([...imagens, ...novas]);
        } finally { setLendo(false); }
      }} />
    </div>
  );
}

/** Documento: um PDF ou imagem; mostra o nome com o link para abrir, trocar e remover */
function RespostaDocumento({ campo: c, nome, arquivoUrl, somenteLeitura, onSalvar, onErro }: {
  campo: CampoTela; nome: string; arquivoUrl: string | null; somenteLeitura: boolean;
  onSalvar: (v: { resposta?: string | null; arquivoUrl?: string | null }) => void; onErro: (e: string | null) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-wrap items-center gap-2" data-resposta-documento>
      {arquivoUrl ? (
        <a href={arquivoUrl} target="_blank" rel="noreferrer" download={nome || "documento"} className="inline-flex items-center gap-1.5 text-sm text-primary-700 hover:underline min-w-0">
          <FileText className="w-4 h-4 shrink-0" /> <span className="truncate max-w-[220px]">{nome || "Documento"}</span>
        </a>
      ) : somenteLeitura ? <span className="text-xs text-ink-muted">Sem documento.</span> : null}
      {!somenteLeitura && (
        <>
          <button type="button" onClick={() => ref.current?.click()} data-anexar-documento
            className="text-xs font-medium border border-surface-border rounded-lg px-3 py-1.5 inline-flex items-center gap-1 text-ink-muted">
            <FileText className="w-4 h-4" /> {arquivoUrl ? "Trocar documento" : "Anexar documento"}
          </button>
          {arquivoUrl && <button type="button" onClick={() => onSalvar({ resposta: "", arquivoUrl: null })} className="text-xs text-ink-muted hover:text-atrasado" data-remover-documento>Remover</button>}
        </>
      )}
      <input ref={ref} type="file" accept="application/pdf,image/*" className="hidden" aria-label={c.label} onChange={(e) => {
        const f = e.target.files?.[0]; e.target.value = "";
        if (!f) return;
        void prepararDataUrl(f, { limite: MAX_DOCUMENTO_PERGUNTA, tipos: ["application/pdf", ...TIPOS_IMAGEM], mensagemTipo: "Envie um PDF ou uma imagem." }).then((p) => {
          if (!p.ok) { onErro(p.erro); return; }
          onErro(null); onSalvar({ resposta: nomeSeguro(p.nome), arquivoUrl: p.dataUrl });
        });
      }} />
    </div>
  );
}

/** Item de MEDIÇÃO: número + unidade, com a faixa esperada (fora dela: só alerta). O ΔT é calculado. */
function MedicaoItem({ it, r, somenteLeitura, onMedir }: {
  it: ItemTela; r?: RespostaItem; somenteLeitura: boolean;
  onMedir: (d: { valor?: number | null; unidade?: string | null; status?: "NAO_SE_APLICA" | null }) => void;
}) {
  const [erro, setErro] = useState<string | null>(null);
  const na = r?.status === "NAO_SE_APLICA";
  const unidade = r?.unidade ?? it.unidade ?? "";
  const grandeza = grandezaDoItem(it);
  const faixa = faixaNaUnidade({ valorMin: it.valorMin ?? null, valorMax: it.valorMax ?? null, unidade: it.unidade, grandeza }, unidade);
  const aviso = na ? null : avisoFaixa(avaliarFaixa(r?.valor, faixa), faixa, unidade);
  const rodape = (
    <>
      {aviso ? <p className="text-xs font-semibold text-atencao-texto inline-flex items-center gap-1" data-fora-da-faixa><AlertTriangle className="w-3.5 h-3.5" /> {aviso}</p>
        : faixa && <p className="text-[11px] text-ink-subtle" data-faixa>Esperado: {textoFaixa(faixa, unidade)}</p>}
    </>
  );
  if (ehCalculada(grandeza)) {
    return (
      <div className="pl-7 space-y-1" data-medicao={it.id} data-calculada>
        <p className="text-sm font-semibold text-ink tabular-nums">{na ? "Não se aplica" : r?.valor !== null && r?.valor !== undefined ? `${String(r.valor).replace(".", ",")} ${unidade}` : "—"} <span className="text-xs font-normal text-ink-subtle">calculado</span></p>
        {rodape}
      </div>
    );
  }
  return (
    <div className="pl-7 space-y-1" data-medicao={it.id}>
      <div className="flex items-center gap-1.5">
        <Input key={`${r?.valor ?? ""}-${na}`} inputMode="decimal" defaultValue={r?.valor === null || r?.valor === undefined ? "" : String(r.valor).replace(".", ",")}
          disabled={somenteLeitura || na} placeholder={na ? "Não se aplica" : "Valor medido"} aria-label={`${it.texto} (${unidade})`} className="max-w-[10rem]"
          onBlur={(ev) => {
            const t = ev.target.value.trim();
            const normal = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t;
            if (!t) { if (r?.valor !== null && r?.valor !== undefined) onMedir({ valor: null }); setErro(null); return; }
            if (!/^-?\d+(\.\d+)?$/.test(normal)) { setErro("Número inválido (use vírgula para decimais)."); return; }
            setErro(null);
            if (Number(normal) !== r?.valor) onMedir({ valor: Number(normal) });
          }} />
        <span className="text-sm font-semibold text-ink-muted min-w-8">{unidade}</span>
        <button type="button" disabled={somenteLeitura} aria-pressed={na} data-resposta="NAO_SE_APLICA" onClick={() => onMedir({ status: na ? null : "NAO_SE_APLICA" })}
          className={cn("min-h-9 px-3 rounded-lg text-xs font-semibold border", na ? COR_STATUS.NAO_SE_APLICA : "bg-white border-surface-border text-ink-muted hover:border-surface-border")}>
          {ROTULO_STATUS.NAO_SE_APLICA}
        </button>
      </div>
      {erro && <p className="text-[11px] text-atrasado">{erro}</p>}
      {rodape}
    </div>
  );
}

/**
 * Número do formulário: a unidade ao lado, a faixa esperada embaixo e, fora dela, o aviso (só alerta, como nas
 * medições do checklist; não bloqueia).
 */
function CampoNumero({ campo: c, valor, somenteLeitura, onSair }: { campo: CampoTela; valor: string; somenteLeitura: boolean; onSair: (v: string) => void }) {
  const [atual, setAtual] = useState(valor);
  const campo = useRef<HTMLInputElement>(null);
  const { unidade } = configNumero(c.opcoes);
  // O campo numérico não aceita só o sinal: o botão vale depois do número
  function sinal() {
    const novo = trocarSinal(atual);
    if (campo.current) campo.current.value = novo;
    setAtual(novo); onSair(novo);
  }
  const esperado = textoEsperado(c.opcoes);
  const aviso = avisoDoNumero(c.opcoes, atual);
  return (
    <div className="space-y-1" data-numero-form>
      <div className="flex items-center gap-2">
        {podeSerNegativa({ texto: c.label, unidade }) && <SinalDeMenos negativo={atual.trim().startsWith("-")} desabilitado={somenteLeitura || !atual.trim()} onTrocar={sinal} />}
        <Input ref={campo} type="number" inputMode="decimal" defaultValue={valor} disabled={somenteLeitura} onChange={(e) => setAtual(e.target.value)} onBlur={(e) => onSair(e.target.value)} aria-label={c.label} className="max-w-[10rem]" />
        {unidade && <span className="text-sm text-ink-muted" data-unidade-form>{unidade}</span>}
      </div>
      {aviso ? (
        <p className="text-xs text-atencao-texto inline-flex items-center gap-1" data-aviso-faixa-form><AlertTriangle className="w-3.5 h-3.5" aria-hidden /> {aviso}</p>
      ) : esperado ? (
        <p className="text-xs text-ink-muted" data-esperado-form>{esperado}</p>
      ) : null}
    </div>
  );
}
