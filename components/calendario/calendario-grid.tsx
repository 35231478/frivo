"use client";

import { MSG_JA_COMECOU } from "@/lib/linha-do-tempo/regras";
import { cartaoTravado } from "@/lib/calendario/travas";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { acento } from "@/lib/ui/tokens";
import { useRouter } from "next/navigation";
import {
  DndContext, DragOverlay, useDraggable, useDroppable,
  MouseSensor, TouchSensor, useSensor, useSensors, pointerWithin,
  type DragStartEvent, type DragEndEvent,
} from "@dnd-kit/core";
import { cn, iniciais, MESES_PT, LABELS_STATUS_OS, LABELS_PRIORIDADE } from "@/lib/utils";
import { ESTILO_CARTAO, ESTILO_GRUPO, LARGURA_BARRA, grupoDoCard, type GrupoStatus } from "@/lib/calendario/cores";
import { AvatarTecnico } from "@/components/ui/avatar-tecnico";
import { type OpcaoBusca } from "@/components/ui/busca-select";
import { Repeat, MapPin, CalendarClock, Wrench, AlertTriangle, Plus, Maximize2, Minimize2, GripHorizontal, Car, ListChecks , Building2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { deLocalBR } from "@/lib/fuso";
import { GRUPO_A_DEFINIR_HORARIO, separarPorHorario } from "@/lib/calendario/hora-padrao";
import { useHoraPadraoAgenda } from "@/hooks/use-hora-padrao-agenda";
import { toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { LinkPeriodo } from "@/components/calendario/link-periodo";
import { avisarAgendaOcupada } from "@/components/calendario/usar-agenda-viva";
import { GavetaOsCalendario, diaDoCartao } from "@/components/calendario/gaveta-os";
import { ROTULO_SEM_HORARIO, pelaHora, textoDaHora } from "@/lib/calendario/grid";
import { rotuloEquipe } from "@/lib/atividade-equipe";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { PrimeiraVez } from "@/components/ui/sem-dado";

export interface CardOs {
  /** Chave única do card (OS + dia + visita): cada visita tem o seu card. */
  chave: string;
  id: string;
  numero: string;
  /** VO-37: o número do chamado (o filtro "Número" acha por ele também) */
  chamadoNumero?: string | null;
  /** VO-38: a situação da visita do cartão (null = OS pela data prevista, sem visita) */
  atividadeStatus?: string | null;
  origem: string;
  atividadeId: string | null;
  clienteId: string;
  tecnicoId: string | null;
  tipoOsId: string | null;
  clienteCurto: string;
  clienteCompleto: string;
  /** A unidade/local da OS: o id é o que o filtro usa; o nome é o que o cartão mostra. */
  unidadeId: string | null;
  unidade: string | null;
  tipoOs: string | null;
  /** "HH:mm" de Brasília; null = sem hora marcada (visita "sem horário", OS só pelo dia): a tela escreve "sem horário" */
  hora: string | null;
  /** A visita em curso que veio de outro dia ("31/12"): no lugar da hora, a tela escreve "desde 31/12" */
  desde?: string | null;
  dataFmt: string;
  tecnicoNome: string | null;
  tecnicoAvatar: string | null;
  /** Responsável + demais técnicos da atividade (para o filtro por técnico). */
  tecnicoIds?: string[];
  /** As equipes da visita (sem equipe: a de quem é responsável), para o filtro e as colunas do Dia */
  equipeIds?: string[];
  duracaoMin?: number | null;
  /** Demais técnicos (além do responsável) e a equipe usada, se houver. */
  membros?: { nome: string; avatar: string | null }[];
  equipeNome?: string | null;
  equipeCor?: string | null;
  /** Veículo desta atividade ("ABC1D23 — Strada"), se houver. */
  veiculo?: string | null;
  /** OS dividida em visitas diárias: "Visita 3 de 12" (a deste dia). */
  visita?: string | null;
  status: string;
  prioridade: string;
  /** Projetos (O-1, PR B): a obra da OS (o selo no cartão e o filtro "Obra") */
  projetoId?: string | null;
  obra?: string | null;
  atrasada: boolean;
  /** Alguma atividade da OS NESTE dia está "Em deslocamento" (técnico a caminho, ainda sem "Cheguei") */
  deslocamento?: boolean;
}

export interface CelulaDia {
  dateKey: string;
  dayNum: number;
  inMonth: boolean;
  isToday: boolean;
  rowIndex: number;
  /** O nome do feriado nacional do dia */
  feriado?: string | null;
}

/** O cartão depois de mudar de dia: a chave leva a OS, o dia e a visita */
const chaveNoDia = (card: CardOs, dia: string) => `${card.id}:${dia}${card.atividadeId ? `:${card.atividadeId}` : ""}`;

interface TecnicoOpc extends OpcaoBusca { avatar?: string | null }
/** O cadastro do tipo de OS (o que o "editar no contexto" mostra), além do par value/label. */
type TipoOsCadastro = { id: string; nome: string; ativo?: boolean; descricao?: string | null; cor?: string | null };
/** CAL-03: os tipos chegam prontos da página (com o cadastro), sem nova busca ao abrir a Nova OS */
interface Opcoes { clientes: OpcaoBusca[]; tiposOs: OpcaoBusca[]; tecnicos: TecnicoOpc[]; tiposCadastro?: TipoOsCadastro[] }

const DIAS_SEMANA = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"];
const DIAS_LONGO = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];
const FINALIZADAS = ["CONCLUIDA", "CANCELADA"];

// A cor é acento, não fundo (lib/calendario/cores.ts): cartão neutro, sem contorno, e uma barra fina
// à esquerda na cor do status. A prioridade alta/urgente é um ícone em tom neutro (o nome está no balão).
const PRIORIDADE_ALERTA = ["ALTA", "URGENTE", "CRITICO"];

const estilo = (c: CardOs) => ESTILO_GRUPO[grupoDoCard(c)];

/** A barra do status (o texto do status vai junto, só para o leitor de tela) */
function BarraStatus({ card }: { card: CardOs }) {
  return (
    <>
      <span className={cn(LARGURA_BARRA, "shrink-0 self-stretch", estilo(card).barra)} aria-hidden="true" data-barra-status />
      <span className="sr-only">{estilo(card).rotulo}:</span>
    </>
  );
}

/** Alerta de prioridade, só quando é alta ou urgente — em tom neutro */
function AlertaPrioridade({ card, grande }: { card: CardOs; grande?: boolean }) {
  if (!PRIORIDADE_ALERTA.includes(card.prioridade)) return null;
  return <AlertTriangle className={cn("shrink-0 text-ink-muted", grande ? "w-3.5 h-3.5" : "w-3 h-3")} aria-label={`Prioridade ${card.prioridade.toLowerCase()}`} data-alerta-prioridade />;
}
/** Os status presentes num dia, na ordem da legenda (para os pontos do dia no celular) */
const ORDEM_GRUPOS: GrupoStatus[] = ["atrasada", "deslocamento", "andamento", "aberta", "concluida", "neutra"];
const gruposDoDia = (cards: CardOs[]) => { const tem = new Set(cards.map(grupoDoCard)); return ORDEM_GRUPOS.filter((g) => tem.has(g)); };
const badgeStatus = (s: string) => `badge-status-${s.toLowerCase()}`;
const badgePrioridade = (p: string) => `badge-prioridade-${p.toLowerCase()}`;
// VO-38: OS encerrada ou visita que já começou (lib/calendario/travas)
const bloqueada = cartaoTravado;

function diaPorExtenso(dateKey: string) {
  const [y, m, d] = dateKey.split("-").map(Number);
  const data = new Date(y, m - 1, d);
  return `${DIAS_LONGO[data.getDay()]}, ${String(d).padStart(2, "0")} de ${MESES_PT[m - 1]} de ${y}`;
}
function dataCurta(dateKey: string) {
  const [y, m, d] = dateKey.split("-");
  return `${d}/${m}/${y}`;
}

/** Cards visíveis no dia recolhido (o resto vai para o "+N mais" — nada some). */
const MAX_CARDS_MES = 3;
const MAX_CARDS_SEMANA = 10;
/** Altura padrão do quadrado do dia (px) e limites da alça de redimensionar. Compacto (Edione, 07/12): o mês
 *  inteiro cabe numa tela de 1366x768 com 3 OS por dia. */
const ALTURA_MES = 92;
const ALTURA_SEMANA = 360;
const ALTURA_MAX = 900;
/** Tamanho "expandido rápido": cabe tudo (com rolagem se passar de 70% da tela). */
const AUTO = -1;
const CHAVE_TAMANHOS = "frivo:calendario:tamanhos-dia";
/** Um cartão de OS no dia (22 px) mais o espaço entre eles (2 px). */
const ALTURA_CARTAO = 24;
/** O topo do dia: o respiro (4 px em cima e embaixo), a linha do número (20 px) e o espaço até o 1º cartão. */
const TOPO_DIA = 32;
/** O que vem abaixo da grade dentro da tela: a legenda de status e as margens do painel e da página. */
const RESERVA_ABAIXO = 76;

/**
 * Agenda (anotação do Edione: "está perdendo muito espaço"): no computador, as semanas dividem a altura da tela em vez de
 * ficarem com a altura fixa de 1366x768. Em 1920x1080 sobravam ~340 px vazios abaixo do mês e o dia mostrava só 3 OS.
 * Devolve a altura de cada linha que enche a tela, ou null (celular, ou tela baixa: fica a altura padrão).
 */
function useAlturaQueEnche(gradeRef: React.RefObject<HTMLDivElement | null>, linhas: number, padrao: number): number | null {
  const [altura, setAltura] = useState<number | null>(null);
  useLayoutEffect(() => {
    function medir() {
      const grade = gradeRef.current;
      if (!grade || window.innerWidth < 768) { setAltura(null); return; }
      const topo = grade.getBoundingClientRect().top + window.scrollY;
      const cabecalho = (grade.firstElementChild as HTMLElement | null)?.getBoundingClientRect().height ?? 0;
      const livre = window.innerHeight - topo - cabecalho - RESERVA_ABAIXO - linhas; // 1 px de linha entre as semanas
      const porLinha = Math.floor(livre / linhas);
      setAltura(porLinha > padrao ? porLinha : null);
    }
    medir();
    window.addEventListener("resize", medir);
    return () => window.removeEventListener("resize", medir);
  }, [gradeRef, linhas, padrao]);
  return altura;
}

/** Quantos cartões cabem no dia recolhido com essa altura (nunca menos que o mínimo de sempre). */
export function cartoesQueCabem(altura: number, minimo: number): number {
  return Math.max(minimo, Math.floor((altura - TOPO_DIA) / ALTURA_CARTAO));
}

function lerTamanhos(): Record<string, number> {
  try { return JSON.parse(window.localStorage.getItem(CHAVE_TAMANHOS) ?? "{}") ?? {}; } catch { return {}; }
}
function gravarTamanhos(t: Record<string, number>) {
  try { window.localStorage.setItem(CHAVE_TAMANHOS, JSON.stringify(t)); } catch { /* modo privado */ }
}


export function CalendarioGrid({
  celulas, eventosPorDia, opcoes, dimmedIds,
}: { celulas: CelulaDia[]; eventosPorDia: Record<string, CardOs[]>; opcoes: Opcoes; dimmedIds?: Set<string> }) {
  const router = useRouter();
  const { pode } = usePermissoes();
  // Prioridade 1: quem não pode criar não vê "Nova OS neste dia"; quem não pode editar não arrasta
  const podeCriar = pode("ordens", "criar");
  const podeReagendar = pode("ordens", "editar");
  const [eventos, setEventos] = useState(eventosPorDia);
  const [hover, setHover] = useState<{ card: CardOs; rect: DOMRect } | null>(null);
  const [modalDia, setModalDia] = useState<string | null>(null);
  // OP M12 (18/12, Edione): uma tela só de Nova OS. O "+ no dia" abre a Nova OS completa (Local, Contrato, Prazo,
  // Equipamentos), com o dia e a hora padrão da agenda já em "Agendar para", como a Linha do tempo e o Mapa
  const horaPadraoNova = useHoraPadraoAgenda();
  const abrirNovaOs = (dia: string) => {
    const quando = deLocalBR(`${dia}T${horaPadraoNova}`) ?? deLocalBR(`${dia}T08:00`);
    router.push(`/ordens/nova${quando ? `?${new URLSearchParams({ agendarPara: quando.toISOString() })}` : ""}`);
  };
  // O cartão aberto na gaveta "Editar OS" (clique no cartão ou na lista do dia)
  const [gavetaCard, setGavetaCard] = useState<CardOs | null>(null);
  const [arrastando, setArrastando] = useState<{ card: CardOs; fromDay: string } | null>(null);
  // VO-39: o arrastar caiu em cima de outra visita de quem executa: pergunta antes de mover
  const [conflito, setConflito] = useState<{ card: CardOs; fromDay: string; destino: string; conflitos: string[] } | null>(null);
  const arrastouRef = useRef(false);
  const semanal = celulas.length === 7;
  const gradeRef = useRef<HTMLDivElement>(null);
  const alturaPadrao = semanal ? ALTURA_SEMANA : ALTURA_MES;
  const alturaBase = useAlturaQueEnche(gradeRef, Math.max(1, Math.ceil(celulas.length / 7)), alturaPadrao) ?? alturaPadrao;
  const maxCards = cartoesQueCabem(alturaBase, semanal ? MAX_CARDS_SEMANA : MAX_CARDS_MES);
  // Tamanho escolhido por dia (expandir/arrastar), lembrado neste navegador
  const [tamanhos, setTamanhos] = useState<Record<string, number>>({});
  useEffect(() => { setTamanhos(lerTamanhos()); }, []);
  function definirTamanho(dateKey: string, valor: number | null) {
    setTamanhos((prev) => {
      const novo = { ...prev };
      if (valor === null) delete novo[dateKey]; else novo[dateKey] = valor;
      gravarTamanhos(novo);
      return novo;
    });
  }

  // Com um cartão na mão ou a pergunta do conflito aberta, a atualização automática espera
  useEffect(() => { avisarAgendaOcupada(!!arrastando || !!conflito); return () => avisarAgendaOcupada(false); }, [arrastando, conflito]);
  // Reconcilia com os dados do servidor após refresh
  useEffect(() => { setEventos(eventosPorDia); }, [eventosPorDia]);

  const sensorMouse = useSensor(MouseSensor, { activationConstraint: { distance: 6 } });
  const sensorToque = useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }); // long press no mobile
  // Sem "ordens › editar" o arrasto nem começa (o servidor também recusa: PATCH /api/ordens/:id → 403)
  const sensors = useSensors(...(podeReagendar ? [sensorMouse, sensorToque] : []));

  // Clicar no cartão abre a gaveta "Editar OS" por cima do calendário (a página inteira da OS fica
  // a um clique, no rodapé da gaveta). Até esta leva o clique navegava para /ordens/[id].
  function navegar(card: CardOs) {
    if (arrastouRef.current) return;
    setHover(null);
    setGavetaCard(card);
  }

  /** Move um cartão de dia (e hora) só na tela — o mesmo passo otimista do arrastar e da gaveta. */
  function moverNaTela(card: CardOs, fromDay: string, destino: string, hora?: string) {
    setEventos((prev) => {
      const origem = (prev[fromDay] ?? []).filter((c) => c.chave !== card.chave);
      const movido = { ...card, chave: chaveNoDia(card, destino), dataFmt: dataCurta(destino), hora: hora ?? card.hora };
      const alvo = [...(prev[destino] ?? []).filter((c) => c.chave !== movido.chave), movido].sort(pelaHora);
      return { ...prev, [fromDay]: origem, [destino]: alvo };
    });
  }

  function aoIniciarArrasto(e: DragStartEvent) {
    arrastouRef.current = true;
    setHover(null);
    const data = e.active.data.current as { card: CardOs; fromDay: string } | undefined;
    if (data) setArrastando(data);
  }

  async function aoTerminarArrasto(e: DragEndEvent) {
    setArrastando(null);
    setTimeout(() => { arrastouRef.current = false; }, 0);
    const data = e.active.data.current as { card: CardOs; fromDay: string } | undefined;
    const destino = e.over?.id ? String(e.over.id) : null;
    if (!podeReagendar || !data || !destino || destino === data.fromDay) return;

    await reagendar(data.card, data.fromDay, destino, false);
  }

  /** O arrastar (e o "Mover mesmo assim" do conflito). VO-39: 409 com `conflitos` volta o cartão e pergunta. */
  async function reagendar(card: CardOs, fromDay: string, destino: string, confirmarConflito: boolean) {
    // Move otimista
    moverNaTela(card, fromDay, destino);

    try {
      const res = await fetch(`/api/ordens/${card.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        // `naTela`: outro despachante pode ter movido a visita depois que esta tela abriu
        body: JSON.stringify({ data: destino, atividadeId: card.atividadeId, ...(card.atividadeId ? { naTela: { dia: fromDay, hora: card.hora } } : {}), ...(confirmarConflito ? { confirmarConflito: true } : {}) }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        if (res.status === 409 && Array.isArray(err.conflitos) && err.conflitos.length) {
          voltarNaTela(card, fromDay, destino);
          setConflito({ card, fromDay, destino, conflitos: err.conflitos });
          return;
        }
        if (err.codigo === "MUDOU") router.refresh();
        throw new Error(err.erro ?? "Não foi possível reagendar a OS. Tente de novo.");
      }
      const feriado = celulas.find((c) => c.dateKey === destino)?.feriado;
      toast(`${rotuloDaOs(card.numero)} movida para ${dataCurta(destino)}${feriado ? `, feriado (${feriado})` : ""}.`);
      router.refresh();
    } catch (err: any) {
      voltarNaTela(card, fromDay, destino);
      toast(err.message ?? "Não foi possível reagendar a OS. Tente de novo.", "erro");
    }
  }

  /** O servidor recusou (ou o conflito não foi confirmado): o cartão volta ao dia de origem */
  function voltarNaTela(card: CardOs, fromDay: string, destino: string) {
    // Reverte
    setEventos((prev) => {
      const alvo = (prev[destino] ?? []).filter((c) => c.chave !== chaveNoDia(card, destino));
      const origem = [...(prev[fromDay] ?? []), card].sort(pelaHora);
      return { ...prev, [destino]: alvo, [fromDay]: origem };
    });
  }

  return (
    <div className="p-2" data-arrastando={arrastando ? "" : undefined}>
      {/* `id` fixo: sem ele o dnd-kit numera a descrição de acessibilidade (DndDescribedBy-N) por um contador que difere entre o
          servidor e o navegador, e a tela acusava "hydration mismatch" no console a cada abertura */}
      <DndContext id="agenda-dnd" sensors={sensors} collisionDetection={pointerWithin} onDragStart={aoIniciarArrasto} onDragEnd={aoTerminarArrasto}>
        {/* Sem overflow-hidden: o dia expandido cresce POR CIMA dos vizinhos sem mexer na grade */}
        <div ref={gradeRef} data-grade-agenda className="grid grid-cols-7 gap-px bg-surface-border rounded-lg md:min-w-[680px]">
          {DIAS_SEMANA.map((d, i) => (
            <div key={d} className={cn("bg-surface-alt text-center py-1 text-[10px] md:text-xs font-semibold text-ink-muted uppercase tracking-wider", i === 0 && "rounded-tl-lg", i === 6 && "rounded-tr-lg")}>{d}</div>
          ))}

          {celulas.map((cel) => (
            <Celula
              key={cel.dateKey}
              cel={cel}
              cards={eventos[cel.dateKey] ?? []}
              dimmedIds={dimmedIds}
              arrastando={arrastando}
              arrastouRef={arrastouRef}
              onNavegar={navegar}
              onHover={(card, rect) => setHover({ card, rect })}
              onSairHover={() => setHover(null)}
              onVerMais={() => setModalDia(cel.dateKey)}
              onCriar={podeCriar ? () => abrirNovaOs(cel.dateKey) : undefined}
              podeArrastar={podeReagendar}
              maxCards={maxCards}
              alturaBase={alturaBase}
              tamanho={tamanhos[cel.dateKey] ?? null}
              onTamanho={(v) => definirTamanho(cel.dateKey, v)}
            />
          ))}
        </div>

        <DragOverlay dropAnimation={{ duration: 200, easing: "cubic-bezier(0.18, 0.67, 0.6, 1.22)" }}>
          {arrastando ? <CardVisual card={arrastando.card} className="shadow-lg ring-1 ring-primary-300 cursor-grabbing" /> : null}
        </DragOverlay>
      </DndContext>

      {/* Tooltip flutuante (oculto durante o arrasto) */}
      {hover && !arrastando && !conflito && <Tooltip card={hover.card} rect={hover.rect} />}

      {/* VO-39: conflito de horário no arrastar (a mesma pergunta da Linha do tempo) */}
      {conflito && (
        <Modal aberto titulo="Conflito de horário" onFechar={() => setConflito(null)}>
          <div className="space-y-4" data-conflito-agenda>
            <p className="text-sm text-ink">
              {rotuloDaOs(conflito.card.numero)} em {dataCurta(conflito.destino)}: quem executa já tem {conflito.conflitos.join(", ")}.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary text-sm" onClick={() => setConflito(null)} data-conflito-cancelar>Não mover</button>
              <button type="button" className="btn-primary text-sm" data-conflito-confirmar
                onClick={() => { const c = conflito; setConflito(null); void reagendar(c.card, c.fromDay, c.destino, true); }}>
                Mover mesmo assim
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal "ver mais" do dia */}
      {modalDia && (
        <ModalDia
          dateKey={modalDia} feriado={celulas.find((c) => c.dateKey === modalDia)?.feriado} eventos={eventos[modalDia] ?? []} dimmedIds={dimmedIds}
          onClose={() => setModalDia(null)}
          onNavegar={(c) => { setModalDia(null); setGavetaCard(c); }}
          onCriar={podeCriar ? () => { const d = modalDia; setModalDia(null); if (d) abrirNovaOs(d); } : undefined}
        />
      )}

      {/* A gaveta "Editar OS" do cartão clicado (a mesma da central da OS) */}
      {gavetaCard && (
        <GavetaOsCalendario
          card={gavetaCard}
          onFechar={() => setGavetaCard(null)}
          onReagendado={(v) => moverNaTela(gavetaCard, diaDoCartao(gavetaCard), v.data, v.hora || undefined)}
        />
      )}


    </div>
  );
}

function Celula({
  cel, cards: cardsDia, dimmedIds, arrastando, arrastouRef, onNavegar, onHover, onSairHover, onVerMais, onCriar, podeArrastar,
  maxCards, alturaBase, tamanho, onTamanho,
}: {
  cel: CelulaDia; cards: CardOs[]; dimmedIds?: Set<string>; arrastando: { card: CardOs; fromDay: string } | null;
  arrastouRef: React.MutableRefObject<boolean>;
  onNavegar: (c: CardOs) => void; onHover: (c: CardOs, r: DOMRect) => void; onSairHover: () => void;
  onVerMais: () => void;
  /** Sem a permissão de criar OS, não vem: o dia não oferece "criar aqui". */
  onCriar?: () => void;
  /** Sem a permissão de editar OS, o cartão não é arrastável. */
  podeArrastar: boolean;
  maxCards: number; alturaBase: number; tamanho: number | null; onTamanho: (v: number | null) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: cel.dateKey, disabled: !cel.inMonth });
  const conteudoRef = useRef<HTMLDivElement>(null);
  const [redimensionando, setRedimensionando] = useState<number | null>(null);
  // Altura do dia recolhido: ao expandir, o quadrado continua ocupando esse espaço na grade
  // (a linha da semana não encolhe nem cresce — só o painel sobreposto muda).
  const [alturaRecolhida, setAlturaRecolhida] = useState<number | null>(null);
  const recolhido = (redimensionando ?? tamanho) === null;
  useLayoutEffect(() => {
    if (!recolhido || !conteudoRef.current) return;
    const h = Math.round(conteudoRef.current.getBoundingClientRect().height);
    if (h > 0 && h !== alturaRecolhida) setAlturaRecolhida(h);
  });

  if (!cel.inMonth) {
    return <div className="min-h-[56px] md:min-h-[92px] bg-surface-page" />;
  }

  // As OS que batem com o filtro vêm primeiro (as esmaecidas não "roubam" as vagas visíveis)
  const cards = dimmedIds ? [...cardsDia].sort((x, y) => Number(dimmedIds.has(x.chave)) - Number(dimmedIds.has(y.chave))) : cardsDia;
  const alturaAtual = redimensionando ?? tamanho;
  const expandido = alturaAtual !== null;
  const visiveis = expandido ? cards : cards.slice(0, maxCards);
  const extra = cards.length - visiveis.length;
  const ehOrigem = arrastando?.fromDay === cel.dateKey;

  function aoClicarCelula() {
    if (arrastouRef.current) return;
    onCriar?.();
  }

  // Alça: arrasta a base do dia para esticar/encolher só este dia (sobreposto aos vizinhos)
  function iniciarRedimensionar(e: React.PointerEvent) {
    e.preventDefault(); e.stopPropagation();
    const inicioY = e.clientY;
    const inicioH = conteudoRef.current?.getBoundingClientRect().height ?? alturaBase;
    let ultimo = inicioH;
    const mover = (ev: PointerEvent) => {
      ultimo = Math.round(Math.min(ALTURA_MAX, Math.max(alturaBase, inicioH + ev.clientY - inicioY)));
      setRedimensionando(ultimo);
    };
    const soltar = () => {
      window.removeEventListener("pointermove", mover);
      window.removeEventListener("pointerup", soltar);
      setRedimensionando(null);
      // Voltou ao tamanho padrão → esquece; senão lembra a altura
      onTamanho(ultimo <= alturaBase + 4 ? null : ultimo);
    };
    window.addEventListener("pointermove", mover);
    window.addEventListener("pointerup", soltar);
  }

  // Recolhido: ocupa a altura padrão (alça na base). Expandido: sobreposto, nunca menor que o padrão.
  const estiloConteudo: React.CSSProperties = !expandido ? { minHeight: alturaBase }
    : alturaAtual === AUTO ? { minHeight: alturaBase, maxHeight: "70vh" }
    : { minHeight: alturaBase, height: alturaAtual! };

  return (
    <>
      {/* ── Celular: dia compacto; tocar abre a lista completa ── */}
      <button
        type="button"
        data-dia-mobile={cel.dateKey}
        onClick={onVerMais}
        aria-label={`${cel.dayNum}${cel.feriado ? `, feriado: ${cel.feriado}` : ""}, ${cards.length} OS`}
        className={cn("md:hidden bg-white min-h-[56px] min-w-0 p-1 flex flex-col items-center gap-1 text-left", cel.isToday && "bg-primary-50/50")}
      >
        <span
          className={cn("text-[11px] font-semibold w-5 h-5 flex items-center justify-center rounded-full", cel.isToday ? "bg-primary-500 text-white anim-hoje-pulso" : "text-ink")}
          {...(cel.isToday ? { "data-hoje": "", "aria-current": "date" as const } : {})}
        >
          {cel.dayNum}
        </span>
        {cards.length > 0 && (
          <>
            <span className="text-[10px] font-semibold px-1.5 rounded-full tabular-nums bg-surface-alt text-ink" data-contagem-dia>
              {cards.length}
            </span>
            {/* O que tem no dia, de relance: um ponto por status presente */}
            <span className="flex items-center gap-0.5" aria-hidden="true" data-pontos-dia>
              {gruposDoDia(cards).map((g) => <span key={g} className={cn("w-1.5 h-1.5 rounded-full", ESTILO_GRUPO[g].barra)} />)}
            </span>
          </>
        )}
        {cel.feriado && <span className="max-w-full truncate text-[10px] leading-tight text-atencao-texto" data-feriado={cel.feriado}>Feriado</span>}
      </button>

      {/* ── Desktop: quadrado do dia (a grade mantém a altura padrão; o expandido é sobreposto) ── */}
      <div
        ref={setNodeRef}
        data-dia={cel.dateKey}
        onClick={aoClicarCelula}
        style={{ minHeight: Math.max(alturaBase, alturaRecolhida ?? 0) }}
        className={cn(
          "hidden md:block group/cel relative bg-white align-top cursor-pointer",
          expandido && "z-30",
        )}
      >
        <div
          ref={conteudoRef}
          data-conteudo-dia={cel.dateKey}
          style={estiloConteudo}
          className={cn(
            "p-1 flex flex-col transition-colors",
            expandido
              ? "absolute inset-x-0 top-0 bg-white shadow-2xl ring-1 ring-primary-300 rounded-b-md"
              : "relative",
            isOver && "ring-2 ring-inset ring-primary-500 bg-primary-50/60",
            ehOrigem && !isOver && "outline-dashed outline-2 -outline-offset-2 outline-primary-400 bg-primary-50/20",
          )}
        >
          <div className="flex items-center justify-between gap-1 shrink-0">
            <div
              className={cn(
                "text-xs font-semibold w-5 h-5 flex items-center justify-center rounded-full",
                cel.isToday ? "bg-primary-500 text-white anim-hoje-pulso" : "text-ink",
              )}
              {...(cel.isToday ? { "data-hoje": "", "aria-current": "date" as const } : {})}
            >
              {cel.dayNum}
            </div>
            {cel.feriado && <span className="flex-1 min-w-0 truncate text-[11px] font-medium text-atencao-texto" title={`Feriado: ${cel.feriado}`} data-feriado={cel.feriado}>{cel.feriado}</span>}
            <div className="flex items-center">
              {/* Rede de segurança: o que não coube fica SEMPRE indicado e a um clique (na linha do dia, sem ocupar uma linha) */}
              {extra > 0 && (
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onVerMais(); }}
                  data-ver-mais-dia
                  className="text-[11px] font-semibold text-primary-600 hover:text-primary-700 px-1 rounded hover:bg-primary-50 transition-colors"
                >
                  +{extra} mais
                </button>
              )}
              {(expandido || cards.length > maxCards) && (
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onTamanho(expandido ? null : AUTO); }}
                  title={expandido ? "Recolher o dia" : `Expandir o dia (mostrar as ${cards.length} OS)`}
                  className={cn("p-0.5 rounded-md text-ink-muted hover:text-primary-600 hover:bg-primary-50", !expandido && "opacity-60 group-hover/cel:opacity-100")}
                >
                  {expandido ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                </button>
              )}
              {onCriar && (
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onCriar(); }}
                  title="Nova OS neste dia" aria-label="Nova OS neste dia" data-criar-no-dia
                  className="opacity-0 group-hover/cel:opacity-100 transition-opacity p-0.5 rounded-md text-primary-600 hover:bg-primary-100"
                >
                  <Plus className="w-4 h-4" aria-hidden />
                </button>
              )}
            </div>
          </div>

          <div className={cn("space-y-0.5 mt-0.5 min-h-0", expandido && "flex-1 overflow-y-auto pr-0.5")}>
            {/* Agenda (anotação do Edione, 07/12): as OS sem hora marcada ficam no grupo "A definir horário", no fim */}
            {(() => {
              const { comHora, aDefinir } = separarPorHorario(visiveis);
              const cartao = (card: CardOs) => (
                <CardArrastavel key={card.chave} card={card} fromDay={cel.dateKey} dimmed={dimmedIds?.has(card.chave) ?? false} podeArrastar={podeArrastar} onNavegar={onNavegar} onHover={onHover} onSairHover={onSairHover} />
              );
              return (
                <>
                  {comHora.map(cartao)}
                  {aDefinir.length > 0 && (
                    <p className="pt-0.5 px-0.5 text-[10px] font-semibold uppercase tracking-wide text-ink-muted" data-grupo-a-definir>{GRUPO_A_DEFINIR_HORARIO}</p>
                  )}
                  {aDefinir.map(cartao)}
                </>
              );
            })()}
          </div>

          {/* Alça para esticar só este dia */}
          <div
            onPointerDown={iniciarRedimensionar}
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => { e.stopPropagation(); onTamanho(null); }}
            title="Arraste para ajustar a altura deste dia (duplo clique volta ao padrão)"
            className={cn(
              "absolute left-0 right-0 bottom-0 h-2.5 flex items-center justify-center cursor-ns-resize touch-none",
              "opacity-0 group-hover/cel:opacity-100 transition-opacity",
              expandido && "opacity-100",
            )}
          >
            <GripHorizontal className="w-4 h-3 text-ink-subtle" />
          </div>
        </div>
      </div>
    </>
  );
}

function CardArrastavel({
  card, fromDay, dimmed, podeArrastar, onNavegar, onHover, onSairHover,
}: {
  card: CardOs; fromDay: string; dimmed: boolean;
  /** Sem "ordens › editar" o cartão só abre a OS: nem arrasta nem parece arrastável. */
  podeArrastar: boolean;
  onNavegar: (c: CardOs) => void; onHover: (c: CardOs, r: DOMRect) => void; onSairHover: () => void;
}) {
  // "travada" é a OS concluída (a barra verde e o aviso ao passar o mouse dizem isso). Falta de permissão não trava:
  // o cartão fica normal, só não arrasta.
  const travada = bloqueada(card);
  const semArrasto = travada || !podeArrastar;
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: card.chave,
    data: { card, fromDay },
    disabled: semArrasto || dimmed,
  });

  // Fora do filtro: apenas contexto visual (esmaecido e não-interativo)
  if (dimmed) {
    return (
      <div className="opacity-30 pointer-events-none select-none">
        <CardVisual card={card} />
      </div>
    );
  }

  return (
    <div
      ref={setNodeRef}
      {...(semArrasto ? {} : listeners)}
      {...attributes}
      onClick={(e) => { e.stopPropagation(); onNavegar(card); }}
      onMouseEnter={(e) => onHover(card, e.currentTarget.getBoundingClientRect())}
      onMouseLeave={onSairHover}
      title={!podeArrastar ? undefined : travada ? (FINALIZADAS.includes(card.status) ? "Não é possível reagendar OS concluída" : MSG_JA_COMECOU) : undefined}
      className={cn(
        !podeArrastar ? "cursor-pointer" : travada ? "cursor-not-allowed" : "cursor-grab active:cursor-grabbing touch-none",
        isDragging && "opacity-40",
      )}
    >
      <CardVisual card={card} />
    </div>
  );
}

function CardVisual({ card, className }: { card: CardOs; className?: string }) {
  return (
    <div className={cn("flex items-stretch rounded-md overflow-hidden transition-colors", ESTILO_CARTAO, className)} data-cartao-os={grupoDoCard(card)}>
      <BarraStatus card={card} />
      <div className="flex items-center gap-1.5 flex-1 min-w-0 pl-1.5 pr-1.5 py-0.5">
        {/* A hora em destaque; sem hora marcada, "sem horário" (nunca o meio-dia do gerador nem "--:--") */}
        <span className={cn("text-xs font-semibold tabular-nums shrink-0", estilo(card).hora, !card.hora && "text-[10px] font-medium italic")} data-hora-card data-sem-horario={card.hora || card.desde ? undefined : ""}>{textoDaHora(card.hora, card.desde)}</span>
        <span className="text-[11px] text-ink truncate flex-1 min-w-0" data-cliente-card>{card.clienteCurto}</span>
        {/* Projetos (O-1, PR B): a OS de obra ganha o selo com o número da obra */}
        {card.obra && <span className="text-[10px] font-semibold px-1 rounded bg-surface-alt text-ink-muted shrink-0" title={card.obra} data-selo-obra-cal>{card.obra.split(" ")[0]}</span>}
        <AlertaPrioridade card={card} />
        {card.origem === "RECORRENTE" && <Repeat className="w-3 h-3 shrink-0 text-ink-muted" aria-label="OS recorrente" />}
        <SiglaTecnico card={card} />
      </div>
    </div>
  );
}

/**
 * O responsável no cartão: a FOTO dele, pequena, quando tem (anotação do Edione: a foto do colaborador não aparecia
 * na Agenda); sem foto, a sigla discreta (cinza, pequena, sem cor por técnico). "+N" quando a atividade tem mais técnicos.
 */
function SiglaTecnico({ card }: { card: CardOs }) {
  const extra = card.membros?.length ?? 0;
  const nomes = [card.tecnicoNome, ...(card.membros ?? []).map((m) => m.nome)].filter(Boolean).join(", ");
  return (
    <span className="inline-flex items-center gap-0.5 text-[9px] font-medium text-ink-muted tracking-wide shrink-0" data-sigla-tecnico title={nomes || "Sem técnico definido"}>
      {card.tecnicoNome && card.tecnicoAvatar
        ? <AvatarTecnico nome={card.tecnicoNome} fotoUrl={card.tecnicoAvatar} size={16} title="" className="border-0 shadow-none" />
        : card.tecnicoNome ? iniciais(card.tecnicoNome) : "—"}
      {extra > 0 ? `+${extra}` : ""}
    </span>
  );
}

/** Avatar do responsável + "+N" quando a atividade tem mais técnicos (equipe). */
function AvataresCard({ card, size }: { card: CardOs; size: number }) {
  const extra = card.membros?.length ?? 0;
  return (
    <span className="flex items-center shrink-0" data-avatares-card title={[card.tecnicoNome, ...(card.membros ?? []).map((m) => m.nome)].filter(Boolean).join(", ")}>
      <AvatarTecnico nome={card.tecnicoNome} fotoUrl={card.tecnicoAvatar} size={size} />
      {extra > 0 && (
        <span className="-ml-1.5 rounded-full bg-primary-600 text-white font-semibold border border-white flex items-center justify-center"
          style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.42)) }}>+{extra}</span>
      )}
    </span>
  );
}

/** "Equipe Alfa" + responsável e membros (tooltip / lista do dia). */
function EquipeCard({ card }: { card: CardOs }) {
  const membros = card.membros ?? [];
  if (!card.equipeNome && !membros.length) {
    return (
      <div className="flex items-center gap-2 pt-1.5 border-t border-surface-border">
        <AvatarTecnico nome={card.tecnicoNome} fotoUrl={card.tecnicoAvatar} size={28} />
        <span className="text-xs font-medium text-ink">{card.tecnicoNome ?? "Sem técnico definido"}</span>
      </div>
    );
  }
  return (
    <div className="pt-1.5 border-t border-surface-border space-y-1.5" data-equipe-card>
      {card.equipeNome && (
        <p className="flex items-center gap-1.5 text-xs font-semibold text-ink">
          <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: card.equipeCor ?? acento.DEFAULT }} />{rotuloEquipe(card.equipeNome)}
        </p>
      )}
      <ul className="space-y-1">
        {card.tecnicoNome && (
          <li className="flex items-center gap-2 text-xs text-ink"><AvatarTecnico nome={card.tecnicoNome} fotoUrl={card.tecnicoAvatar} size={20} />{card.tecnicoNome}<span className="text-[10px] text-ink-muted bg-surface-alt px-1.5 rounded" data-selo-responsavel>responsável</span></li>
        )}
        {membros.map((m) => (
          <li key={m.nome} className="flex items-center gap-2 text-xs text-ink-muted"><AvatarTecnico nome={m.nome} fotoUrl={m.avatar} size={20} />{m.nome}</li>
        ))}
      </ul>
    </div>
  );
}

export function Tooltip({ card, rect }: { card: CardOs; rect: DOMRect }) {
  const LARGURA = 264;
  const ALTURA_EST = 220;
  const abaixo = rect.bottom + ALTURA_EST + 12 < window.innerHeight;
  const left = Math.min(Math.max(rect.left, 8), window.innerWidth - LARGURA - 8);
  const estilo: React.CSSProperties = abaixo
    ? { position: "fixed", top: rect.bottom + 6, left, width: LARGURA }
    : { position: "fixed", top: rect.top - 6, left, width: LARGURA, transform: "translateY(-100%)" };

  return (
    <div style={estilo} className="z-50 pointer-events-none anim-tooltip">
      <div className="bg-white rounded-lg shadow-xl border border-surface-border p-4 space-y-2.5 text-left">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono font-bold text-primary-600 text-sm" data-numero-tooltip>{rotuloDaOs(card.numero)}</span>
          <span className={badgeStatus(card.status)}>{LABELS_STATUS_OS[card.status] ?? card.status}</span>
        </div>
        {/* O técnico está a caminho (lib/os/estado-atividade): numa linha própria, para o cabeçalho não apertar */}
        {card.deslocamento && <div><span className="pill-deslocamento" data-selo-deslocamento>{ESTILO_GRUPO.deslocamento.rotulo}</span></div>}
        <div className="text-sm font-semibold text-ink leading-snug">{card.clienteCompleto}</div>
        <div className="space-y-1.5 text-xs text-ink-muted">
          {card.unidade && (
            <div className="flex items-start gap-1.5"><MapPin className="w-3.5 h-3.5 mt-px shrink-0 text-ink-subtle" /><span>{card.unidade}</span></div>
          )}
          <div className="flex items-center gap-1.5"><CalendarClock className="w-3.5 h-3.5 shrink-0 text-ink-subtle" /><span data-quando-tooltip>{card.desde ? `Em curso desde ${card.desde}` : `${card.dataFmt}${card.hora ? ` às ${card.hora}` : ` · ${ROTULO_SEM_HORARIO}`}`}</span></div>
          {card.tipoOs && (
            <div className="flex items-center gap-1.5"><Wrench className="w-3.5 h-3.5 shrink-0 text-ink-subtle" /><span>{card.tipoOs}</span></div>
          )}
          {card.visita && (
            <div className="flex items-center gap-1.5" data-visita><ListChecks className="w-3.5 h-3.5 shrink-0 text-ink-subtle" /><span>{card.visita}</span></div>
          )}
          {card.obra && (
            <div className="flex items-start gap-1.5" data-obra-tooltip><Building2 className="w-3.5 h-3.5 mt-px shrink-0 text-ink-subtle" /><span>{card.obra}</span></div>
          )}
        </div>
        <EquipeCard card={card} />
        {card.veiculo && (
          <div className="flex items-center gap-1.5 text-xs text-ink-muted mt-1.5" data-veiculo-card><Car className="w-3.5 h-3.5 shrink-0 text-ink-subtle" />{card.veiculo}</div>
        )}
        <div className="flex items-center gap-2 flex-wrap">
          <span className={badgePrioridade(card.prioridade)}>{LABELS_PRIORIDADE[card.prioridade] ?? card.prioridade}</span>
          {card.atrasada && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold bg-atrasado-claro text-atrasado-texto border border-atrasado/20 px-2 py-0.5 rounded-full">
              <AlertTriangle className="w-3 h-3" /> Atrasada
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

/** A lista de cartões de um dia, com o grupo "A definir horário" no fim (o dia no celular e a visão Dia em 390) */
export function ListaDoDia({ eventos, dimmedIds, onNavegar }: { eventos: CardOs[]; dimmedIds?: Set<string>; onNavegar: (c: CardOs) => void }) {
  return (
    <div className="space-y-2" data-lista-dia>
      {eventos.length === 0 && <PrimeiraVez compacto frase="Nenhuma OS neste dia." />}
      {/* Agenda (anotação do Edione, 07/12): primeiro as com hora; depois o grupo "A definir horário" */}
      {(() => { const { comHora, aDefinir } = separarPorHorario(eventos); return [...comHora, ...aDefinir]; })().map((card, i, todos) => (
        <div key={card.chave} className="space-y-2">
        {!card.hora && !card.desde && (i === 0 || !!todos[i - 1].hora || !!todos[i - 1].desde) && (
          <p className="pt-1 text-[11px] font-semibold uppercase tracking-wide text-ink-muted" data-grupo-a-definir>{GRUPO_A_DEFINIR_HORARIO}</p>
        )}
        <button
          type="button"
          onClick={() => onNavegar(card)}
          className={cn("w-full flex items-stretch rounded-lg overflow-hidden text-left transition-colors", ESTILO_CARTAO, dimmedIds?.has(card.chave) && "opacity-40")}
          data-cartao-os={grupoDoCard(card)}
        >
          <BarraStatus card={card} />
          <span className="flex items-center gap-2.5 flex-1 min-w-0 px-3 py-2.5">
            <span className={cn("text-xs font-semibold tabular-nums shrink-0 w-12 leading-tight", estilo(card).hora, !card.hora && "text-[10px] font-medium italic")} data-hora-lista>{textoDaHora(card.hora, card.desde)}</span>
            <span className="flex-1 min-w-0">
              <span className="text-sm font-medium text-ink truncate flex items-center gap-1.5">
                <span className="truncate">{card.clienteCurto}</span>
                <AlertaPrioridade card={card} grande />
                {card.origem === "RECORRENTE" && <Repeat className="w-3 h-3 shrink-0 text-ink-muted" aria-label="OS recorrente" />}
              </span>
              <span className="block text-[11px] text-ink-muted truncate">
                <span className="font-mono">{card.numero}</span>
                {card.unidade ? ` · ${card.unidade}` : ""}
                {card.obra ? ` · ${card.obra}` : ""}
                {card.atrasada ? " · Atrasada" : ""}
                {card.equipeNome ? ` · ${rotuloEquipe(card.equipeNome)}` : ""}
              </span>
            </span>
            <AvataresCard card={card} size={28} />
          </span>
        </button>
        </div>
      ))}
    </div>
  );
}

function ModalDia({
  dateKey, feriado, eventos, dimmedIds, onClose, onNavegar, onCriar,
}: { dateKey: string; feriado?: string | null; eventos: CardOs[]; dimmedIds?: Set<string>; onClose: () => void; onNavegar: (c: CardOs) => void; onCriar?: () => void }) {
  // A OS com duas visitas no dia tem dois cartões e conta uma vez
  const totalOs = new Set(eventos.map((e) => e.id)).size;
  const [ano, mes, dia] = dateKey.split("-").map(Number);
  // CAL-05: o Modal comum (Esc, foco preso, voltar do aparelho e role="dialog")
  return (
    <Modal aberto onFechar={onClose} titulo={diaPorExtenso(dateKey)} tamanho="sm">
        <p className="-mt-2 mb-3 text-xs text-ink-muted" data-total-dia>{totalOs} {totalOs === 1 ? "ordem de serviço" : "ordens de serviço"}{feriado ? ` · Feriado: ${feriado}` : ""}</p>
        <LinkPeriodo prefetch={false} href={`?${new URLSearchParams({ view: "diaria", ano: String(ano), mes: String(mes), dia: String(dia) })}`} onClick={onClose} data-ver-por-equipe
          className="mb-3 inline-flex text-sm font-semibold text-primary-600 hover:underline">Ver o dia por equipe</LinkPeriodo>
        <ListaDoDia eventos={eventos} dimmedIds={dimmedIds} onNavegar={onNavegar} />
        {onCriar && (
          <div className="mt-4 pt-3 border-t border-surface-border">
            <button type="button" onClick={onCriar} data-criar-no-dia
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold text-primary-600 border border-dashed border-primary-300 hover:bg-primary-50">
              <Plus className="w-4 h-4" aria-hidden /> Nova OS neste dia
            </button>
          </div>
        )}
    </Modal>
  );
}
