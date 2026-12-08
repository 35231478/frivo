"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, ClipboardCheck, FileText, Quote } from "lucide-react";
import { cn, formatarDataHora } from "@/lib/utils";
import { ChipEstado } from "@/components/tecnico/cartao-equipamento";
import { Lightbox, type ItemLightbox } from "@/components/ui/lightbox";
import { OsAdicionais, type AdicionalOs } from "@/components/os/os-adicionais";
import { EnvioRelatorioAtividade } from "@/components/os/envio-relatorio-atividade";
import type { EnvioTela } from "@/lib/relatorio-envio/server";
import type { FotoGaleria } from "@/lib/os/galeria";
import type { LinhaDaVisita } from "@/lib/os/ficha/atendimento";

/**
 * FICHA DA OS (parte 2): o ATENDIMENTO da visita, dentro do cartão dela. Cada equipamento como no app do técnico
 * (a sala, a linha curta, o chip do estado), com o relato entre aspas (quem e quando), o checklist resumido que abre as
 * respostas, as fotos de antes e depois e os adicionais pedidos ali, com Cobrar e Não cobrar no próprio equipamento.
 * No rodapé, o relatório da visita (enviado, aberto, conferir e enviar, reenviar, ver).
 *
 * Só leitura do que o campo fez; as ações são as de sempre (adicionais e envio do relatório, com as permissões delas).
 */

const FOTOS_NA_LINHA = 6;

export function AtendimentoDaVisita({ osId, atividade, adicionais, fotos, envio, onVerRelatorio }: {
  osId: string;
  atividade: { id: string; status: string };
  /** Os adicionais desta visita */
  adicionais: AdicionalOs[];
  /** As fotos da execução desta visita (galeria da OS) */
  fotos: FotoGaleria[];
  envio: { envios: EnvioTela[]; onMudou: () => void } | null;
  onVerRelatorio: () => void;
}) {
  const [linhas, setLinhas] = useState<LinhaDaVisita[] | null>(null);
  const [erro, setErro] = useState(false);
  const [aberto, setAberto] = useState<string | null>(null);
  const [foto, setFoto] = useState<{ itens: ItemLightbox[]; indice: number } | null>(null);

  useEffect(() => {
    let vivo = true;
    setErro(false);
    fetch(`/api/ordens/${osId}/atividades/${atividade.id}/atendimento`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => { if (vivo) setLinhas(d.equipamentos ?? []); })
      .catch(() => { if (vivo) setErro(true); });
    return () => { vivo = false; };
  }, [osId, atividade.id, atividade.status]);

  const ids = new Set((linhas ?? []).map((l) => l.equipamentoId));
  // O adicional sem equipamento (ou de um que saiu da visita) fica no fim da visita: nenhum some
  const soltos = linhas ? adicionais.filter((a) => !a.equipamentoId || !ids.has(a.equipamentoId)) : [];
  const concluida = atividade.status === "CONCLUIDA";

  function abrirFotos(lista: FotoGaleria[], i: number, sala: string) {
    setFoto({
      indice: i,
      itens: lista.map((f) => ({
        src: f.src, baixar: f.baixar, nomeArquivo: `foto-${f.id}.jpg`, titulo: f.legenda || sala,
        detalhes: [sala, f.momento === "ANTES" ? "Antes" : f.momento === "DEPOIS" ? "Depois" : null, f.item, f.enviadoPor && `por ${f.enviadoPor}`],
      })),
    });
  }

  return (
    <div className="space-y-3" data-atendimento-visita={atividade.id}>
      {erro && <p className="text-xs text-atrasado-texto" data-erro-atendimento>Não foi possível carregar o atendimento desta visita.</p>}
      {!linhas && !erro && <p className="text-xs text-ink-muted" aria-live="polite">Carregando o atendimento…</p>}
      {linhas && linhas.length > 0 && (
        <ul className="space-y-2">
          {linhas.map((l) => {
            const daFoto = fotos.filter((f) => f.equipamentoId === l.equipamentoId);
            const doEquip = adicionais.filter((a) => a.equipamentoId === l.equipamentoId);
            const checklistAberto = aberto === l.vinculoId;
            return (
              <li key={l.vinculoId} className="rounded-lg bg-white border border-surface-border p-3 space-y-2" data-equipamento-visita={l.equipamentoId} data-estado={l.estado}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink truncate" data-sala-equip>{l.sala}</p>
                    {l.linha && <p className="text-xs text-ink-muted truncate" data-ident-equip>{l.linha}</p>}
                  </div>
                  <ChipEstado estado={l.estado} />
                </div>
                {l.necessidade && (
                  <p className="text-sm text-ink" data-necessidade><span className="text-ink-muted">O que está acontecendo: </span>{l.necessidade}</p>
                )}
                {l.relato && (
                  <div className="flex items-start gap-2" data-relato>
                    <Quote className="w-3.5 h-3.5 text-ink-subtle shrink-0 mt-1" aria-hidden />
                    <p className="text-sm text-ink">
                      <span className="whitespace-pre-wrap">“{l.relato.texto}”</span>
                      {(l.relato.quem || l.relato.quando) && (
                        <span className="block text-xs text-ink-muted mt-0.5" data-relato-quem>
                          {[l.relato.quem, l.relato.quando && formatarDataHora(l.relato.quando)].filter(Boolean).join(" · ")}
                        </span>
                      )}
                    </p>
                  </div>
                )}
                {l.checklist && (
                  <div>
                    <button type="button" onClick={() => setAberto(checklistAberto ? null : l.vinculoId)} aria-expanded={checklistAberto} data-abrir-checklist={l.vinculoId}
                      className={cn("inline-flex items-start gap-1.5 text-left text-xs font-medium hover:underline", l.checklist.atencao.length ? "text-atencao-texto" : "text-ink-muted")}>
                      <ClipboardCheck className="w-3.5 h-3.5 shrink-0 mt-px" aria-hidden />
                      <span>Checklist: <span data-checklist-resumo>{l.checklist.texto}</span></span>
                      {checklistAberto ? <ChevronDown className="w-3.5 h-3.5 shrink-0 mt-px" aria-hidden /> : <ChevronRight className="w-3.5 h-3.5 shrink-0 mt-px" aria-hidden />}
                    </button>
                    {checklistAberto && (
                      <ul className="mt-1.5 divide-y divide-surface-linha border border-surface-linha rounded-lg text-xs" data-checklist-respostas>
                        {l.checklist.itens.map((i) => (
                          <li key={i.id} className="flex items-start justify-between gap-3 px-2.5 py-1.5" data-item-checklist={i.status ?? ""}>
                            <span className="text-ink min-w-0">{i.texto}{i.observacao && <span className="block text-ink-muted">{i.observacao}</span>}</span>
                            <span className={cn("shrink-0 font-semibold", i.status === "ATENCAO" ? "text-atencao-texto" : i.resposta ? "text-ink" : "text-ink-subtle")}>{i.resposta ?? "sem resposta"}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
                {daFoto.length > 0 && (
                  <div className="flex gap-1.5 overflow-x-auto" data-fotos-equipamento={daFoto.length}>
                    {daFoto.slice(0, FOTOS_NA_LINHA).map((f, i) => (
                      <button key={f.chave} type="button" onClick={() => abrirFotos(daFoto, i, l.sala)} className="relative shrink-0" aria-label={`Ampliar foto ${i + 1} de ${daFoto.length}`}>
                        <img src={f.src} alt="" loading="lazy" className="w-14 h-14 rounded object-cover border border-surface-border" />
                        {f.momento && <span className="absolute bottom-0.5 left-0.5 rounded bg-black/60 px-1 text-[10px] font-semibold text-white">{f.momento === "ANTES" ? "Antes" : "Depois"}</span>}
                      </button>
                    ))}
                    {daFoto.length > FOTOS_NA_LINHA && (
                      <button type="button" onClick={() => abrirFotos(daFoto, FOTOS_NA_LINHA, l.sala)} className="shrink-0 w-14 h-14 rounded border border-surface-border bg-surface-page text-xs font-semibold text-ink-muted">
                        +{daFoto.length - FOTOS_NA_LINHA}
                      </button>
                    )}
                  </div>
                )}
                {doEquip.length > 0 && <OsAdicionais osId={osId} adicionais={doEquip} embutido />}
              </li>
            );
          })}
        </ul>
      )}
      {soltos.length > 0 && <OsAdicionais osId={osId} adicionais={soltos} embutido />}
      {(concluida || (envio?.envios.length ?? 0) > 0) && (
        <div className="flex items-start justify-between gap-3 flex-wrap border-t border-surface-linha pt-3" data-relatorio-visita>
          <div className="min-w-0 flex-1">
            {envio && <EnvioRelatorioAtividade osId={osId} atividadeId={atividade.id} concluida={concluida} envios={envio.envios} onMudou={envio.onMudou} />}
          </div>
          <button type="button" onClick={onVerRelatorio} data-ver-relatorio-visita
            className="inline-flex items-center gap-1.5 text-xs font-medium text-acento hover:text-acento-hover">
            <FileText className="w-3.5 h-3.5" aria-hidden /> Ver relatório
          </button>
        </div>
      )}
      {foto && <Lightbox itens={foto.itens} indice={foto.indice} onIndice={(i) => setFoto((f) => (f ? { ...f, indice: i } : f))} onFechar={() => setFoto(null)} />}
    </div>
  );
}
