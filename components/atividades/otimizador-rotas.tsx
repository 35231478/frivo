"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ExternalLink, Map as MapIcone, MapPinOff, Printer } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { Dica } from "@/components/ui/dica";
import { InputData } from "@/components/ui/input-data";
import { BuscaSelect, type OpcaoBusca } from "@/components/ui/busca-select";
import { chaveHojeBR } from "@/lib/fuso";
import { marcadasForaDaOrdem, type RotaColaborador } from "@/lib/atividades/otimizador";
import { horaDaParada, htmlDaRotaImpressa } from "@/lib/atividades/rota-impressa";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

const COMO_FUNCIONA = "As visitas por fazer, na ordem que anda menos, em linha reta. Sai da visita em andamento, da última feita ou da primeira do dia. Reagendar é na Agenda ou na OS.";

const km = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km`;

/**
 * O OTIMIZADOR (op01): o Mais ações das Atividades abre a gaveta com a rota do dia de cada colaborador — a ordem
 * de hoje (pelo horário), a ordem sugerida (a que anda menos, em linha reta) e quanto ela economiza — e abre a rota
 * sugerida no Google Maps. Só sugere: os horários das visitas não mudam por aqui (reagendar é no Calendário ou na OS).
 */
export function OtimizadorRotas({ colaboradores, aberto, onFechar, diaInicial, onVerNoMapa }: {
  /** No Mapa: desenha a rota da pessoa (só no dia que a tela mostra) */ onVerNoMapa?: (colaboradorId: string) => void;
  colaboradores: OpcaoBusca[]; aberto: boolean; onFechar: () => void;
  /** O dia que a tela mostra (Linha do tempo, Mapa, lista de um dia); sem ele, hoje */ diaInicial?: string;
}) {
  const [dia, setDia] = useState(() => diaInicial ?? chaveHojeBR());
  useEffect(() => { if (diaInicial) setDia(diaInicial); }, [diaInicial]);
  const [tecnicoId, setTecnicoId] = useState("");
  const [rotas, setRotas] = useState<RotaColaborador[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);

  const carregar = useCallback(async () => {
    setCarregando(true); setErro(null);
    try {
      const q = new URLSearchParams({ dia, ...(tecnicoId && { tecnicoId }) });
      const r = await fetch(`/api/atividades/otimizador?${q.toString()}`, { cache: "no-store" });
      const j = await r.json().catch(() => null);
      if (!r.ok) { setErro(j?.erro ?? "Não foi possível montar as rotas. Tente de novo."); setRotas(null); return; }
      setRotas(j.rotas as RotaColaborador[]);
    } catch {
      setErro("Sem conexão. Tente de novo.");
    } finally {
      setCarregando(false);
    }
  }, [dia, tecnicoId]);

  useEffect(() => { if (aberto) void carregar(); }, [aberto, carregar]);

  // Lote 7 (auditoria Field): a folha da rota do dia, na ordem sugerida, num clique
  const imprimir = () => {
    if (!rotas?.length) return;
    const janela = window.open("", "_blank");
    if (!janela) { setErro("O navegador bloqueou a janela da impressão. Libere as janelas deste site e tente de novo."); return; }
    janela.document.write(htmlDaRotaImpressa(rotas, dia));
    janela.document.close();
    janela.focus();
    janela.print();
  };

  return (
    <>
      <Drawer aberto={aberto} onFechar={onFechar} titulo="Otimizador de rotas" largura="w-full sm:max-w-xl">
        <div className="space-y-4" data-otimizador-gaveta>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-xs text-ink-muted">Dia<InputData value={dia} onChange={(v) => v && setDia(v)} aria-label="Dia da rota" /></label>
            <div className="flex flex-col gap-1 text-xs text-ink-muted">Colaborador
              <BuscaSelect value={tecnicoId} onChange={(v) => setTecnicoId(v || "")} options={colaboradores} placeholder="Todos" rotulo="Colaborador" />
            </div>
          </div>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <p className="text-xs text-ink-muted flex items-center gap-1.5">Só sugere: os horários não mudam por aqui. <Dica texto={COMO_FUNCIONA} rotulo="Otimizador de rotas" /></p>
            <button type="button" onClick={imprimir} disabled={carregando || !rotas?.length} data-imprimir-rotas
              className="inline-flex items-center gap-1.5 text-sm font-medium text-acento hover:underline disabled:opacity-50 disabled:no-underline">
              <Printer className="w-4 h-4" aria-hidden /> Imprimir
            </button>
          </div>

          {carregando && <p className="text-sm text-ink-muted" aria-live="polite">Montando as rotas…</p>}
          {erro && <ErroAoCarregar compacto oque="as rotas" motivo={erro} onTentar={() => void carregar()} />}
          {!carregando && !erro && rotas?.length === 0 && (
            <PrimeiraVez compacto frase="Nenhuma visita por fazer neste dia." texto="Escolha outro dia." data-otimizador-vazio />
          )}

          {!carregando && rotas?.map((r) => {
            const economia = Math.round((r.kmAtual - r.kmSugerida) * 10) / 10;
            const marcadas = marcadasForaDaOrdem(r);
            return (
              <section key={r.colaboradorId ?? "sem"} className="border border-surface-border rounded-card p-3 space-y-2" data-rota-colaborador={r.colaboradorId ?? ""}>
                <header className="flex items-center justify-between gap-2 flex-wrap">
                  <h3 className="text-sm font-semibold text-ink">{r.colaborador}</h3>
                  <span className="text-xs text-ink-muted tabular-nums" data-km>
                    Hoje {km(r.kmAtual)} · Sugerida <strong className="text-ink">{km(r.kmSugerida)}</strong>
                    {economia > 0 && <span className="ml-1 pill-ok text-[11px] px-2" data-economia>−{km(economia)}</span>}
                  </span>
                </header>
                {r.sugerida.length > 0 && (
                  <ol className="space-y-1" data-ordem-sugerida>
                    {r.sugerida.map((p, i) => {
                      const mudou = r.atual.filter((x) => x.lat != null && x.lng != null)[i]?.id !== p.id;
                      return (
                        <li key={p.id} className="flex items-center gap-2 text-sm" data-parada={p.id}>
                          <span className="w-5 h-5 rounded-full bg-acento-claro text-acento text-[11px] font-semibold inline-flex items-center justify-center shrink-0">{i + 1}</span>
                          <Link href={`/ordens/${p.osId}`} prefetch={false} className="font-display tabular-nums text-acento hover:underline" onClick={onFechar}>{p.identificador}</Link>
                          <span className="truncate text-ink">{p.cliente}{p.localizacao ? ` · ${p.localizacao}` : ""}</span>
                          <span className="ml-auto text-xs text-ink-muted tabular-nums shrink-0" title="Horário agendado">{p.fase === "AGORA" ? "em andamento" : horaDaParada(p)}</span>
                          {mudou && <span className="text-[11px] text-acento shrink-0" data-mudou>mudou</span>}
                        </li>
                      );
                    })}
                  </ol>
                )}
                {r.semPosicao.length > 0 && (
                  <p className="text-xs text-ink-muted flex items-start gap-1.5" data-sem-posicao={r.semPosicao.length}>
                    <MapPinOff className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden />
                    Sem posição no cadastro do local (fora da conta): {r.semPosicao.map((p) => p.identificador).join(", ")}
                  </p>
                )}
                {marcadas.length > 0 && (
                  <p className="text-xs text-atencao-texto flex items-start gap-1.5" data-marcadas-fora-da-ordem={marcadas.length}>
                    <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden />
                    Fora do horário marcado: {marcadas.map((p) => p.identificador).join(", ")}. Reagendar com o cliente antes de trocar a ordem.
                  </p>
                )}
                {onVerNoMapa && r.colaboradorId && dia === diaInicial && r.sugerida.length > 0 && (
                  <button type="button" onClick={() => onVerNoMapa(r.colaboradorId!)} className="mr-4 inline-flex items-center gap-1.5 text-sm font-medium text-acento hover:underline" data-ver-rota-no-mapa={r.colaboradorId}>
                    <MapIcone className="w-3.5 h-3.5" aria-hidden /> Ver no mapa
                  </button>
                )}
                {r.mapa && (
                  <a href={r.mapa} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm font-medium text-acento hover:underline" data-abrir-mapa>
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden /> Abrir a rota sugerida no Google Maps{r.foraDoMapa > 0 ? ` (sem as ${r.foraDoMapa} últimas)` : ""}
                  </a>
                )}
              </section>
            );
          })}
        </div>
      </Drawer>
    </>
  );
}
