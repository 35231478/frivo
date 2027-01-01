"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, ClipboardCheck, FileText, Quote, Search } from "lucide-react";
import { cn, formatarDataHora } from "@/lib/utils";
import { ChipEstado } from "@/components/tecnico/cartao-equipamento";
import { Lightbox, type ItemLightbox } from "@/components/ui/lightbox";
import { OsAdicionais, type AdicionalOs } from "@/components/os/os-adicionais";
import { EnvioRelatorioAtividade } from "@/components/os/envio-relatorio-atividade";
import type { EnvioTela } from "@/lib/relatorio-envio/server";
import type { FotoGaleria } from "@/lib/os/galeria";
import type { LinhaDaVisita } from "@/lib/os/ficha/atendimento";
import { FILTROS_EQUIPAMENTO, LIMITE_LISTA, aDecidirDaVisita, contarEquipamentos, filtrarEquipamentos, type FiltroEquipamento } from "@/lib/os/ficha/os-grande";
import { SemResultado, ErroAoCarregar } from "@/components/ui/sem-dado";

/**
 * FICHA DA OS (parte 2): o ATENDIMENTO da visita, dentro do cartão dela. Cada equipamento como no app do técnico
 * (a sala, a linha curta, o chip do estado), com o relato entre aspas (quem e quando), o checklist resumido que abre as
 * respostas, as fotos de antes e depois e os adicionais pedidos ali, com Cobrar e Não cobrar no próprio equipamento.
 * No rodapé, o relatório da visita (enviado, aberto, conferir e enviar, reenviar, ver).
 *
 * Só leitura do que o campo fez; as ações são as de sempre (adicionais e envio do relatório, com as permissões delas).
 */

const FOTOS_NA_LINHA = 6;

/** O atendimento de cada visita: null = carregando; "erro" = não carregou */
export type AtendimentosDasVisitas = Record<string, LinhaDaVisita[] | "erro" | null>;

/**
 * Parte 6: o atendimento das visitas que começaram, carregado no bloco do atendimento (e não em cada visita aberta),
 * para o "Precisa de você" e o "N de M feitos" das visitas recolhidas. Recarrega a visita quando o status dela muda,
 * como antes.
 */
export function useAtendimentoDasVisitas(osId: string, visitas: readonly { id: string; status: string }[], tentativa: number | string = 0): AtendimentosDasVisitas {
  const [dados, setDados] = useState<AtendimentosDasVisitas>({});
  const chave = visitas.map((a) => `${a.id}:${a.status}`).join("|");
  useEffect(() => {
    let vivo = true;
    for (const a of visitas) {
      setDados((d) => ({ ...d, [a.id]: d[a.id] === "erro" ? null : d[a.id] ?? null }));
      fetch(`/api/ordens/${osId}/atividades/${a.id}/atendimento`)
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((d) => { if (vivo) setDados((x) => ({ ...x, [a.id]: d.equipamentos ?? [] })); })
        .catch(() => { if (vivo) setDados((x) => ({ ...x, [a.id]: "erro" })); });
    }
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [osId, chave, tentativa]);
  return dados;
}

export function AtendimentoDaVisita({ osId, atividade, atendimento, onTentar, foco, adicionais, fotos, envio, onVerRelatorio }: {
  osId: string;
  atividade: { id: string; status: string };
  /** O atendimento desta visita (useAtendimentoDasVisitas) */
  atendimento: LinhaDaVisita[] | "erro" | null | undefined;
  /** Lê de novo o atendimento das visitas (o "Tentar de novo" da falha) */
  onTentar?: () => void;
  /** "Ver na visita" (Precisa de você): mostra a lista toda e rola até o equipamento */
  foco?: { equipamentoId: string; vez: number } | null;
  /** Os adicionais desta visita */
  adicionais: AdicionalOs[];
  /** As fotos da execução desta visita (galeria da OS) */
  fotos: FotoGaleria[];
  envio: { envios: EnvioTela[]; onMudou: () => void } | null;
  onVerRelatorio: () => void;
}) {
  const erro = atendimento === "erro";
  const linhas = atendimento && atendimento !== "erro" ? atendimento : null;
  const [aberto, setAberto] = useState<string | null>(null);
  const [foto, setFoto] = useState<{ itens: ItemLightbox[]; indice: number } | null>(null);
  // Parte 6: a visita com muitos equipamentos tem filtro, busca e a lista curta (com "Ver mais")
  const [filtro, setFiltro] = useState<FiltroEquipamento>("todos");
  const [busca, setBusca] = useState("");
  const [todos, setTodos] = useState(false);
  const grande = (linhas?.length ?? 0) > LIMITE_LISTA;
  const aDecidir = aDecidirDaVisita(adicionais);
  const contagem = linhas && grande ? contarEquipamentos(linhas, aDecidir) : null;
  const filtradas = linhas && grande ? filtrarEquipamentos(linhas, filtro, busca, aDecidir) : linhas ?? [];
  const visiveis = grande && !todos ? filtradas.slice(0, LIMITE_LISTA) : filtradas;
  const escondidos = filtradas.length - visiveis.length;

  useEffect(() => {
    if (!foco) return;
    setFiltro("todos"); setBusca(""); setTodos(true);
    const t = window.setTimeout(() => {
      const el = document.querySelector<HTMLElement>(`[data-atendimento-visita="${atividade.id}"] [data-equipamento-visita="${foco.equipamentoId}"]`);
      el?.scrollIntoView?.({ behavior: "smooth", block: "center" });
      el?.focus({ preventScroll: true });
    }, 50);
    return () => window.clearTimeout(t);
    // O pedido é a `vez` (o objeto do foco é novo a cada render)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [foco?.vez, foco?.equipamentoId, atividade.id]);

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
      {erro && <ErroAoCarregar compacto oque="o atendimento desta visita" onTentar={onTentar} data-erro-atendimento />}
      {!linhas && !erro && <p className="text-xs text-ink-muted" aria-live="polite">Carregando o atendimento…</p>}
      {contagem && (
        <div className="space-y-2" data-filtros-equipamentos>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Mostrar os equipamentos">
            {FILTROS_EQUIPAMENTO.map((f) => (
              <button key={f.id} type="button" onClick={() => { setFiltro(f.id); setTodos(false); }} aria-pressed={filtro === f.id} data-filtro-equipamento={f.id}
                className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                  filtro === f.id ? "border-acento bg-acento-claro text-acento-hover" : "border-surface-border bg-white text-ink-muted hover:text-ink")}>
                {f.rotulo}
                <span className={cn("tabular-nums", f.id === "precisa" && contagem.precisa > 0 && filtro !== f.id && "text-atencao-texto font-semibold")}>{contagem[f.id]}</span>
              </button>
            ))}
          </div>
          <label className="relative block">
            <span className="sr-only">Pesquisar equipamento da visita</span>
            <Search className="w-3.5 h-3.5 text-ink-subtle absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden />
            <input type="search" value={busca} onChange={(e) => { setBusca(e.target.value); setTodos(false); }} placeholder="Pesquisar sala, TAG ou QR" data-busca-equipamento
              className="w-full rounded-lg border border-surface-border bg-white pl-8 pr-3 py-2 text-sm text-ink placeholder:text-ink-subtle focus:outline-none focus:ring-2 focus:ring-acento/30 focus:border-acento" />
          </label>
          {filtradas.length === 0 && <SemResultado compacto busca={busca.trim()} onLimpar={() => { setBusca(""); setFiltro("todos"); }} data-equipamentos-vazio />}
        </div>
      )}
      {linhas && visiveis.length > 0 && (
        <ul className="space-y-2">
          {visiveis.map((l) => {
            const daFoto = fotos.filter((f) => f.equipamentoId === l.equipamentoId);
            const doEquip = adicionais.filter((a) => a.equipamentoId === l.equipamentoId);
            const checklistAberto = aberto === l.vinculoId;
            return (
              <li key={l.vinculoId} tabIndex={-1} className="rounded-lg bg-white border border-surface-border p-3 space-y-2 outline-none focus:ring-2 focus:ring-acento/40" data-equipamento-visita={l.equipamentoId} data-estado={l.estado}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink truncate" data-sala-equip>{l.sala}</p>
                    {l.linha && <p className="text-xs text-ink-muted truncate" data-ident-equip>{l.linha}</p>}
                    {l.inativo && <p className="text-xs text-atencao-texto" data-equip-inativo>Equipamento inativo no cadastro. Confirmar a visita.</p>}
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
                        <img src={f.mini ?? f.src} alt="" loading="lazy" className="w-14 h-14 rounded object-cover border border-surface-border" />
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
      {escondidos > 0 && (
        <button type="button" onClick={() => setTodos(true)} data-ver-mais-equipamentos={escondidos}
          className="w-full rounded-lg border border-dashed border-surface-border bg-white py-2 text-xs font-medium text-acento hover:text-acento-hover">
          Ver mais {escondidos} {escondidos === 1 ? "equipamento" : "equipamentos"}
        </button>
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
