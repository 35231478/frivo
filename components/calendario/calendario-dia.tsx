"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Plus, Repeat } from "lucide-react";
import { cn } from "@/lib/utils";
import { instanteBR, partesBR } from "@/lib/fuso";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { GavetaOsCalendario } from "@/components/calendario/gaveta-os";
import { ListaDoDia, Tooltip, type CardOs } from "@/components/calendario/calendario-grid";
import { avisarAgendaOcupada } from "@/components/calendario/usar-agenda-viva";
import { ESTILO_CARTAO, ESTILO_GRUPO, LARGURA_BARRA } from "@/lib/calendario/cores";
import { cartaoTravado } from "@/lib/calendario/travas";
import { textoDaHora } from "@/lib/calendario/grid";
import { SEM_EQUIPE, colunasDoDia, duracaoDoCartao, encaixarNoDia, grupoDaVisita, minutosDaHora, textoDaCarga, type EquipeDaAgenda } from "@/lib/calendario/dia";
import { MSG_JA_COMECOU, faixaDeHoras, faixasDaLinha, horaDe } from "@/lib/linha-do-tempo/regras";
import { rotuloDaOs } from "@/lib/os/rotulo";

export type { EquipeDaAgenda };

/** 1 px por minuto: a visita de uma hora tem 60 px */
const PX_MIN = 1;
const ALTURA_MINIMA = 22;
/** Um clique no vazio marca de meia em meia hora; o arrastar anda de 15 em 15 (lib/linha-do-tempo/regras) */
const PASSO_CLIQUE = 30;
const MSG_SEM_VISITA = "OS sem visita agendada. Abra a OS para agendar.";

/** O arrasto em curso: mover o cartão ou esticar a borda de baixo (a duração) */
interface Arrasto { card: CardOs; modo: "mover" | "esticar"; de: string; para: string; ini: number; dur: number; offsetY: number; x0: number; y0: number; movendo: boolean }
/** A mudança pedida ao servidor; `conflitos` preenchido = a pergunta do choque de horário */
interface Mudanca { card: CardOs; de: string; para: string; ini: number; dur: number; conflitos: string[] }

/**
 * AGENDA, VISÃO DIA (como a visualização por dia do Field, dividida por equipe): as horas na vertical e uma coluna por
 * equipe ativa, com ou sem visita. O cartão tem a altura da duração. Arrastar muda a hora e a equipe; puxar a borda de baixo
 * muda a duração; clicar num horário livre abre a Nova OS já com o dia, a hora e a equipe (o encaixe). No celular, a lista.
 */
export function CalendarioDia({ dia, feriado, hoje, cards, equipes, equipeId, dimmedIds }: {
  dia: string; feriado: string | null; hoje: string; cards: CardOs[]; equipes: EquipeDaAgenda[];
  /** O filtro Equipe: só a coluna dela */ equipeId: string; dimmedIds?: Set<string>;
}) {
  const router = useRouter();
  const { pode } = usePermissoes();
  const podeCriar = pode("ordens", "criar");
  const podeMover = pode("ordens", "editar");
  const [agora, setAgora] = useState<number | null>(null);
  const [arrasto, setArrasto] = useState<Arrasto | null>(null);
  const [mudanca, setMudanca] = useState<Mudanca | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [gaveta, setGaveta] = useState<CardOs | null>(null);
  const [hover, setHover] = useState<{ card: CardOs; rect: DOMRect } | null>(null);
  const [vazio, setVazio] = useState<{ coluna: string; min: number } | null>(null);
  const trilha = useRef<HTMLDivElement>(null);
  const rolagem = useRef<HTMLDivElement>(null);
  const arrastou = useRef(false);

  // O agora só depois de montar: o relógio do servidor e o do navegador não batem no mesmo minuto
  useEffect(() => {
    const medir = () => { const p = partesBR(new Date()); setAgora(p.hora * 60 + p.minuto); };
    medir();
    const id = setInterval(medir, 30_000);
    return () => clearInterval(id);
  }, []);
  // Com um cartão na mão, uma gravação ou uma pergunta aberta, a atualização automática espera
  useEffect(() => { avisarAgendaOcupada(!!arrasto || !!mudanca || enviando); return () => avisarAgendaOcupada(false); }, [arrasto, mudanca, enviando]);
  // Esc solta o cartão onde estava
  useEffect(() => {
    if (!arrasto) return;
    const aoTeclar = (e: KeyboardEvent) => { if (e.key === "Escape") setArrasto(null); };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [arrasto]);

  const colunas = useMemo(() => colunasDoDia(cards, equipes, equipeId), [cards, equipes, equipeId]);
  const temSemHorario = colunas.some((c) => c.semHorario.length > 0);
  const faixa = useMemo(() => faixaDeHoras(
    colunas.flatMap((c) => c.comHora.map((v) => ({ ini: minutosDaHora(v.hora!), fim: Math.min(24 * 60, minutosDaHora(v.hora!) + duracaoDoCartao(v)) }))),
    "", new Date(0),
  ), [colunas]);
  const horas = Array.from({ length: faixa.ate - faixa.de }, (_, i) => faixa.de + i);
  const topo = (min: number) => (min - faixa.de * 60) * PX_MIN;
  const naLista = dimmedIds ? cards.filter((c) => !dimmedIds.has(c.chave)) : cards;

  // Abre perto do que interessa: a hora de agora, quando é hoje; senão, a primeira visita. Só ao trocar de dia: a
  // atualização automática não tira a tela do lugar
  useEffect(() => {
    if (!rolagem.current) return;
    const p = partesBR(new Date());
    const primeira = Math.min(...colunas.flatMap((c) => c.comHora.map((v) => minutosDaHora(v.hora!))));
    const alvo = dia === hoje ? p.hora * 60 + p.minuto - 60 : Number.isFinite(primeira) ? primeira - 30 : faixa.de * 60 + 60;
    rolagem.current.scrollTop = Math.max(0, topo(alvo));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dia]);

  const minutoEm = (clientY: number) => {
    const r = trilha.current?.getBoundingClientRect();
    return faixa.de * 60 + (r ? (clientY - r.top) / PX_MIN : 0);
  };
  const novaOs = (coluna: string, min: number) => {
    const [a, m, d] = dia.split("-").map(Number);
    const p = new URLSearchParams({ agendarPara: instanteBR(a, m - 1, d, Math.floor(min / 60), min % 60).toISOString() });
    if (coluna !== SEM_EQUIPE) p.set("equipeId", coluna);
    router.push(`/ordens/nova?${p}`);
  };
  const motivoParado = (c: CardOs) => (!podeMover ? undefined : !c.atividadeId ? MSG_SEM_VISITA : cartaoTravado(c) ? (c.status === "CONCLUIDA" ? "Não é possível reagendar OS concluída" : MSG_JA_COMECOU) : undefined);
  const movel = (c: CardOs) => podeMover && !!c.atividadeId && !cartaoTravado(c) && !enviando;

  function aoApertar(e: React.PointerEvent<HTMLElement>, card: CardOs, coluna: string, modo: Arrasto["modo"]) {
    arrastou.current = false;
    // No toque, o dedo rola a tela: o cartão abre a gaveta, que muda o dia e a hora
    if (e.button !== 0 || e.pointerType === "touch" || !movel(card)) return;
    if (modo === "esticar") e.stopPropagation();
    const cartao = (e.currentTarget as HTMLElement).closest<HTMLElement>("[data-visita-dia]")!;
    cartao.setPointerCapture?.(e.pointerId);
    const ini = card.hora ? minutosDaHora(card.hora) : 8 * 60;
    setHover(null);
    setArrasto({ card, modo, de: coluna, para: coluna, ini, dur: duracaoDoCartao(card), offsetY: card.hora ? e.clientY - cartao.getBoundingClientRect().top : 8, x0: e.clientX, y0: e.clientY, movendo: false });
  }
  function aoMover(e: React.PointerEvent) {
    if (!arrasto) return;
    if (!arrasto.movendo && Math.abs(e.clientX - arrasto.x0) + Math.abs(e.clientY - arrasto.y0) <= 5) return;
    arrastou.current = true;
    // Perto da borda, a grade anda junto
    const caixa = rolagem.current?.getBoundingClientRect();
    if (caixa && rolagem.current) {
      if (e.clientY > caixa.bottom - 30) rolagem.current.scrollTop += 12; else if (e.clientY < caixa.top + 70) rolagem.current.scrollTop -= 12;
      if (e.clientX > caixa.right - 30) rolagem.current.scrollLeft += 12; else if (e.clientX < caixa.left + 70) rolagem.current.scrollLeft -= 12;
    }
    if (arrasto.modo === "esticar") {
      const fim = encaixarNoDia(minutoEm(e.clientY));
      setArrasto({ ...arrasto, movendo: true, dur: Math.max(15, Math.min(24 * 60, fim) - arrasto.ini) });
      return;
    }
    const sob = document.elementsFromPoint(e.clientX, e.clientY).map((x) => (x as HTMLElement).closest<HTMLElement>("[data-coluna-equipe]")).find(Boolean);
    setArrasto({ ...arrasto, movendo: true, para: sob?.dataset.colunaEquipe ?? arrasto.para, ini: Math.min(23 * 60 + 45, encaixarNoDia(minutoEm(e.clientY - arrasto.offsetY))) });
  }
  function aoSoltar() {
    const a = arrasto;
    setArrasto(null);
    if (!a?.movendo) return;
    if (a.para !== a.de && a.para === SEM_EQUIPE) { toast("Solte a visita na coluna de uma equipe.", "erro"); return; }
    const mesmaHora = a.card.hora === horaDe(a.ini);
    if (a.para === a.de && mesmaHora && a.dur === duracaoDoCartao(a.card)) return;
    void gravar({ card: a.card, de: a.de, para: a.para, ini: a.ini, dur: a.dur, conflitos: [] }, false);
  }

  async function gravar(m: Mudanca, confirmarConflito: boolean) {
    setEnviando(true);
    try {
      const r = await fetch("/api/calendario/mover", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          atividadeId: m.card.atividadeId, dia, hora: horaDe(m.ini), naTela: { dia, hora: m.card.hora },
          ...(m.para !== m.de && { equipe: { de: m.de === SEM_EQUIPE ? null : m.de, para: m.para } }),
          ...(m.dur !== duracaoDoCartao(m.card) && { duracaoMin: m.dur }),
          ...(confirmarConflito && { confirmarConflito: true }),
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.status === 409 && Array.isArray(d.conflitos)) { setMudanca({ ...m, conflitos: d.conflitos }); return; }
      setMudanca(null);
      if (!r.ok) { toast(typeof d.erro === "string" ? d.erro : "Não foi possível mover a visita.", "erro"); if (d.codigo === "MUDOU") router.refresh(); return; }
      const nome = m.para !== m.de ? `, ${equipes.find((x) => x.id === m.para)?.nome ?? ""}` : "";
      toast(m.dur !== duracaoDoCartao(m.card) ? `${rotuloDaOs(m.card.numero)}: duração de ${m.dur} min.` : `${rotuloDaOs(m.card.numero)} movida para ${horaDe(m.ini)}${nome}.`);
      router.refresh();
    } catch {
      setMudanca(null);
      toast("Sem conexão. Tente de novo.", "erro");
    } finally {
      setEnviando(false);
    }
  }

  function cartao(card: CardOs, coluna: string, estilo?: React.CSSProperties) {
    const esmaecido = dimmedIds?.has(card.chave) ?? false;
    const grupo = ESTILO_GRUPO[grupoDaVisita(card)];
    const dur = duracaoDoCartao(card);
    const naMao = arrasto?.movendo && arrasto.card.chave === card.chave;
    return (
      <button key={card.chave} type="button" data-visita-dia={card.atividadeId ?? card.id} data-cartao-os={grupoDaVisita(card)} data-movel={movel(card) || undefined}
        style={estilo} title={motivoParado(card)} tabIndex={esmaecido ? -1 : undefined}
        aria-label={`${rotuloDaOs(card.numero)}, ${card.clienteCurto}, ${textoDaHora(card.hora, card.desde)}, ${dur} min, ${grupo.rotulo}`}
        onPointerDown={(e) => aoApertar(e, card, coluna, "mover")}
        onClick={() => { if (arrastou.current) { arrastou.current = false; return; } setHover(null); setGaveta(card); }}
        onMouseEnter={(e) => { if (!arrasto) setHover({ card, rect: e.currentTarget.getBoundingClientRect() }); }} onMouseLeave={() => setHover(null)}
        className={cn("group/visita flex items-stretch overflow-hidden rounded-md text-left select-none", ESTILO_CARTAO, estilo ? "absolute shadow-sm" : "relative w-full",
          movel(card) ? "cursor-grab active:cursor-grabbing" : "cursor-pointer", esmaecido && "opacity-30 pointer-events-none", naMao && "opacity-40")}>
        <span className={cn(LARGURA_BARRA, "shrink-0", grupo.barra)} aria-hidden />
        <span className="min-w-0 flex-1 px-1.5 py-0.5 leading-tight">
          <span className="flex items-center gap-1">
            <span className={cn("text-[11px] font-semibold tabular-nums shrink-0", grupo.hora, !card.hora && "font-medium italic")}>{textoDaHora(card.hora, card.desde)}</span>
            {["ALTA", "URGENTE", "CRITICO"].includes(card.prioridade) && <AlertTriangle className="w-3 h-3 shrink-0 text-ink-muted" aria-label="Prioridade alta ou urgente" />}
            {card.origem === "RECORRENTE" && <Repeat className="w-3 h-3 shrink-0 text-ink-muted" aria-label="OS recorrente" />}
            {(!estilo || dur < 40) && <span className="truncate text-[11px] text-ink">{card.clienteCurto}</span>}
          </span>
          {estilo && dur >= 40 && <span className="block truncate text-[11px] font-medium text-ink">{card.clienteCurto}</span>}
          {estilo && dur >= 60 && <span className="block truncate text-[11px] text-ink-muted">{card.tipoOs ?? card.unidade ?? ""}</span>}
        </span>
        {estilo && movel(card) && (
          <span onPointerDown={(e) => aoApertar(e, card, coluna, "esticar")} title="Arraste para mudar a duração" data-esticar
            className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize opacity-0 group-hover/visita:opacity-100 bg-primary-200/60" />
        )}
      </button>
    );
  }

  const grade = { gridTemplateColumns: `3.25rem repeat(${Math.max(1, colunas.length)}, minmax(6.5rem, 1fr))` };
  return (
    <div className="p-2" data-agenda-dia={dia}>
      {feriado && <p className="mb-2 rounded-lg bg-atencao-claro px-3 py-1.5 text-sm text-atencao-texto" data-feriado={feriado}>Feriado nacional: {feriado}.</p>}

      {/* Celular: a lista do dia, por hora; tocar abre a OS, que muda o dia e a hora */}
      <div className="md:hidden" data-dia-lista>
        <ListaDoDia eventos={naLista} onNavegar={setGaveta} />
      </div>

      <div ref={rolagem} className="hidden md:block overflow-auto rounded-lg border border-surface-border max-h-[calc(100vh-17.5rem)] min-h-[20rem]" data-grade-dia>
        <div className="min-w-max lg:min-w-full" onPointerMove={aoMover} onPointerUp={aoSoltar} onPointerCancel={() => setArrasto(null)}>
          <div className="sticky top-0 z-30 bg-surface-alt border-b border-surface-border">
            <div className="grid" style={grade}>
              <div className="sticky left-0 z-10 bg-surface-alt border-r border-surface-border" />
              {colunas.map((c) => (
                <div key={c.id} className="group/coluna min-w-0 px-2 py-1.5 border-r border-surface-border last:border-r-0" title={c.membros.length ? c.membros.join(", ") : undefined} data-cabecalho-equipe={c.id}>
                  <div className="flex items-center gap-1">
                    <span className="truncate text-xs font-semibold text-ink">{c.nome}</span>
                    {podeCriar && (
                      <button type="button" onClick={() => novaOs(c.id, 8 * 60)} aria-label={`Nova OS: ${c.nome}`} title={`Nova OS: ${c.nome}`} data-nova-na-equipe
                        className="ml-auto shrink-0 rounded p-0.5 text-primary-600 opacity-60 hover:bg-primary-100 hover:opacity-100 focus-visible:opacity-100"><Plus className="w-3.5 h-3.5" aria-hidden /></button>
                    )}
                  </div>
                  <p className="truncate text-[11px] text-ink-muted" data-carga-equipe>{textoDaCarga(c)}</p>
                  {c.ausentes.length > 0 && <p className="truncate text-[11px] font-medium text-atencao-texto" title={c.ausentes.join("\n")} data-ausentes-equipe>{c.ausentes.length === 1 ? c.ausentes[0] : `${c.ausentes.length} ausentes`}</p>}
                </div>
              ))}
            </div>
            {temSemHorario && (
              <div className="grid border-t border-surface-border bg-white" style={grade} data-faixa-sem-horario>
                <div className="sticky left-0 z-10 bg-white border-r border-surface-border px-1 py-1 text-[10px] leading-tight text-ink-muted">sem horário</div>
                {colunas.map((c) => (
                  <div key={c.id} data-coluna-equipe={c.id} className="min-w-0 max-h-24 overflow-y-auto space-y-0.5 p-1 border-r border-surface-border last:border-r-0">{c.semHorario.map((v) => cartao(v, c.id))}</div>
                ))}
              </div>
            )}
          </div>

          <div ref={trilha} className="relative grid" style={{ ...grade, height: (faixa.ate - faixa.de) * 60 * PX_MIN }}>
            <div className="sticky left-0 z-20 bg-white border-r border-surface-border">
              {horas.map((h) => <span key={h} className={cn("absolute right-1.5 text-[11px] tabular-nums text-ink-muted", h > faixa.de && "-translate-y-1/2")} style={{ top: topo(h * 60) }}>{String(h).padStart(2, "0")}:00</span>)}
            </div>
            {colunas.map((c) => {
              const barras = c.comHora.map((v) => ({ id: v.chave, ini: minutosDaHora(v.hora!), fim: minutosDaHora(v.hora!) + Math.max(ALTURA_MINIMA, duracaoDoCartao(v)) }));
              const { faixa: lado } = faixasDaLinha(barras);
              // Só divide a largura com quem cruza de verdade
              const lados = (id: string) => { const b = barras.find((x) => x.id === id)!; return 1 + Math.max(...barras.filter((x) => x.ini < b.fim && b.ini < x.fim).map((x) => lado.get(x.id) ?? 0)); };
              const alvo = arrasto?.movendo && arrasto.para === c.id;
              return (
                <div key={c.id} data-coluna-equipe={c.id} className={cn("relative min-w-0 border-r border-surface-border last:border-r-0", alvo && "bg-primary-50/60", podeCriar && "cursor-pointer")}
                  onClick={(e) => { if (podeCriar && !arrastou.current && e.target === e.currentTarget) novaOs(c.id, encaixarNoDia(minutoEm(e.clientY) - PASSO_CLIQUE / 2, PASSO_CLIQUE)); arrastou.current = false; }}
                  onMouseMove={(e) => { if (!podeCriar || arrasto) return; const min = e.target === e.currentTarget ? encaixarNoDia(minutoEm(e.clientY) - PASSO_CLIQUE / 2, PASSO_CLIQUE) : null; setVazio((v) => (min === null ? null : v?.coluna === c.id && v.min === min ? v : { coluna: c.id, min })); }}
                  onMouseLeave={() => setVazio(null)}>
                  {horas.map((h) => <span key={h} className="pointer-events-none absolute inset-x-0 border-t border-surface-linha" style={{ top: topo(h * 60) }} aria-hidden />)}
                  {vazio?.coluna === c.id && !arrasto && (
                    <span className="pointer-events-none absolute inset-x-0.5 flex items-center gap-1 rounded border border-dashed border-primary-300 bg-primary-50/70 px-1.5 text-[11px] font-semibold text-primary-600" style={{ top: topo(vazio.min), height: PASSO_CLIQUE * PX_MIN }} data-encaixe>
                      <Plus className="w-3 h-3" aria-hidden /> {horaDe(vazio.min)}
                    </span>
                  )}
                  {c.comHora.map((v) => {
                    const i = lado.get(v.chave) ?? 0, n = Math.max(i + 1, lados(v.chave));
                    return cartao(v, c.id, { top: topo(minutosDaHora(v.hora!)), height: Math.max(ALTURA_MINIMA, duracaoDoCartao(v) * PX_MIN) - 1, left: `calc(${(i / n) * 100}% + 2px)`, width: `calc(${100 / n}% - 4px)` });
                  })}
                  {alvo && (
                    <span className="pointer-events-none absolute inset-x-0.5 z-20 rounded-md border-2 border-primary-500 bg-primary-100/70 px-1.5 text-[11px] font-semibold text-primary-700" style={{ top: topo(arrasto.ini), height: Math.max(ALTURA_MINIMA, arrasto.dur * PX_MIN) }} data-sombra-arrasto>
                      {horaDe(arrasto.ini)} – {horaDe(Math.min(24 * 60 - 1, arrasto.ini + arrasto.dur))}
                    </span>
                  )}
                </div>
              );
            })}
            {dia === hoje && agora !== null && agora >= faixa.de * 60 && agora <= faixa.ate * 60 && (
              <span className="pointer-events-none absolute left-[3.25rem] right-0 z-10 border-t-2 border-atrasado" style={{ top: topo(agora) }} data-linha-agora aria-hidden />
            )}
          </div>
        </div>
      </div>

      {hover && !arrasto && !mudanca && !gaveta && <Tooltip card={hover.card} rect={hover.rect} />}

      {mudanca && mudanca.conflitos.length > 0 && (
        <Modal aberto titulo="Conflito de horário" onFechar={() => setMudanca(null)}>
          <div className="space-y-4" data-conflito-agenda>
            <p className="text-sm text-ink">{rotuloDaOs(mudanca.card.numero)} às {horaDe(mudanca.ini)}: quem executa já tem {mudanca.conflitos.join(", ")}.</p>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary text-sm" onClick={() => setMudanca(null)} data-conflito-cancelar>Não mover</button>
              <button type="button" className="btn-primary text-sm" disabled={enviando} onClick={() => void gravar(mudanca, true)} data-conflito-confirmar>Mover mesmo assim</button>
            </div>
          </div>
        </Modal>
      )}

      {gaveta && <GavetaOsCalendario card={gaveta} onFechar={() => setGaveta(null)} onReagendado={() => router.refresh()} />}
    </div>
  );
}
