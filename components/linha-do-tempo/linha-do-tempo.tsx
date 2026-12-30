"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, GanttChartSquare, Minus, Plus, RefreshCw, Route, Search, TriangleAlert, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { semAcento } from "@/lib/listagem";
import { FiltrarAtividades, SEM_FILTRO_ATIVIDADES, type FiltrosAtividades } from "@/components/listagem/filtros-atividades";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Dica } from "@/components/ui/dica";
import { useFiltroQueContinua } from "@/components/listagem/usar-filtros-do-dia";
import { InputData } from "@/components/ui/input-data";
import { AvatarTecnico } from "@/components/ui/avatar-tecnico";
import { PontoPresenca } from "@/components/chat/situacao-tecnico";
import { toast } from "@/components/ui/avisos";
import { OtimizadorRotas } from "@/components/atividades/otimizador-rotas";
import { avisarAgendaOcupada, useAgendaViva } from "@/components/calendario/usar-agenda-viva";
import { CaixaAvisarCliente, avisarClienteRemarcada } from "@/components/os/avisar-remarcada";
import { EmpurrarSeguintes } from "@/components/linha-do-tempo/empurrar-seguintes";
import { deslocamentosApertados } from "@/lib/linha-do-tempo/despacho";
import { chaveDiaBR, instanteBR } from "@/lib/fuso";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { obrasDasVisitas, textoDaBarra, textoObraCompleto } from "@/lib/projetos/obra-da-visita";
import { ROTULO_SITUACAO, SITUACOES, estiloSituacao } from "@/lib/operacao/situacao";
import type { AtividadeDoDia, EquipeDaOperacao, TecnicoDaOperacao } from "@/lib/operacao/atividades-do-dia-server";
import {
  NIVEIS_ZOOM, conflitosNoHorario, encaixar, faixaDeHoras, faixasDaLinha, horaDe, intervaloDaBarra, intervaloDoDeslocamento,
  minutosNoDia, somarDia, textoDoConflito, type Intervalo, type VisitaMarcada,
} from "@/lib/linha-do-tempo/regras";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";
import { horaBR } from "@/lib/fuso";

/** A linha das atividades ainda sem quem execute */
const SEM_TECNICO = "__sem_tecnico__";
const ALTURA_FAIXA = 34;
const CHAVE_PREFS = "frivo:linha-do-tempo:prefs";

const AJUDA = "Cada barra é uma atividade, na cor da situação. A barra cinza é o deslocamento. Ponto verde: app aberto nos últimos 2 minutos. Triângulo: o deslocamento não cabe no intervalo. Clique para abrir a OS ou arraste para mudar o horário e o técnico. Com \"Aplicar horário\" desligado, a atividade sem hora marcada segue sem hora.";

interface Props {
  dia: string;
  hoje: string;
  agoraIso: string;
  /** A versão do dia (lib/calendario/versao-server) e o feriado nacional */
  versao?: string;
  feriado?: string | null;
  atividades: AtividadeDoDia[];
  tecnicos: TecnicoDaOperacao[];
  equipes: EquipeDaOperacao[];
  tiposOs: { id: string; nome: string }[];
  podeMover: boolean;
  podeCriar: boolean;
}


/** O arrasto em andamento: a barra, a linha de origem, onde está agora e o deslocamento do ponteiro dentro dela */
interface Arrasto { atividade: AtividadeDoDia; de: string; para: string; /** Minutos do dia; null = segue sem hora marcada (D-65) */ ini: number | null; offsetPx: number; x0: number; y0: number; movendo: boolean }
/** O que a confirmação mostra */
interface Pedido { atividade: AtividadeDoDia; de: string; para: string; ini: number | null; conflitos: string[]; erro: string; forcar: boolean; /** O e-mail "Visita remarcada" ao cliente, se marcado */ avisar?: boolean }

function dataBR(dia: string) {
  const [a, m, d] = dia.split("-");
  return `${d}/${m}/${a}`;
}
const DIAS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
function diaDaSemana(dia: string) {
  const [a, m, d] = dia.split("-").map(Number);
  const nome = DIAS[new Date(Date.UTC(a, m - 1, d)).getUTCDay()];
  return nome[0].toUpperCase() + nome.slice(1);
}

/**
 * OPERAÇÕES › LINHA DO TEMPO (padrão Field Control). Recebe o dia pronto do servidor; o filtro é na tela (nada é
 * buscado de novo), a data e o "Atualizar" buscam de novo. Técnico sem atividade também tem a linha dele.
 */
export function LinhaDoTempo({ dia, hoje, agoraIso, versao = "", feriado = null, atividades, tecnicos, equipes, tiposOs, podeMover, podeCriar }: Props) {
  const router = useRouter();
  const [atualizando, iniciar] = useTransition();
  const [agora, setAgora] = useState(() => new Date(agoraIso));
  const [zoom, setZoom] = useState(0);
  const [arrastar, setArrastar] = useState(true);
  const [periodico, setPeriodico] = useState(true);
  // D-65: ligada, a atividade sem hora marcada ganha a hora de onde é solta; desligada, só troca de linha
  const [aplicarHora, setAplicarHora] = useState(true);
  const [busca, setBusca] = useState("");
  const [filtros, setFiltros] = useState<FiltrosAtividades>(SEM_FILTRO_ATIVIDADES);
  const [otimizador, setOtimizador] = useState(false);
  const [arrasto, setArrasto] = useState<Arrasto | null>(null);
  const [pedido, setPedido] = useState<Pedido | null>(null);
  const [enviando, setEnviando] = useState(false);
  const trilhaRef = useRef<HTMLDivElement>(null);
  useFiltroQueContinua("linha-do-tempo", filtros, setFiltros);

  // As preferências da tela (arrastar, atualizar sozinho, zoom) ficam neste navegador
  useEffect(() => {
    try {
      const p = JSON.parse(window.localStorage.getItem(CHAVE_PREFS) ?? "{}");
      if (typeof p.arrastar === "boolean") setArrastar(p.arrastar);
      if (typeof p.periodico === "boolean") setPeriodico(p.periodico);
      if (typeof p.aplicarHora === "boolean") setAplicarHora(p.aplicarHora);
      if (Number.isInteger(p.zoom) && p.zoom >= 0 && p.zoom < NIVEIS_ZOOM.length) setZoom(p.zoom);
    } catch { /* modo privado */ }
  }, []);
  const lembrar = (p: Partial<{ arrastar: boolean; periodico: boolean; aplicarHora: boolean; zoom: number }>) => {
    try { window.localStorage.setItem(CHAVE_PREFS, JSON.stringify({ arrastar, periodico, aplicarHora, zoom, ...p })); } catch { /* modo privado */ }
  };

  const atualizar = useCallback(() => iniciar(() => { setAgora(new Date()); router.refresh(); }), [router]);
  useEffect(() => { setAgora(new Date(agoraIso)); }, [agoraIso]);
  // O "agora" anda (a linha vermelha e a barra que ainda corre)
  useEffect(() => {
    const relogio = setInterval(() => setAgora(new Date()), 30_000);
    return () => clearInterval(relogio);
  }, []);
  // Virou o dia com a tela aberta em Hoje (sem dia no endereço): passa para o dia novo sozinha
  useEffect(() => {
    if (dia === hoje && chaveDiaBR(agora) > hoje && !new URLSearchParams(window.location.search).get("dia") && !arrasto && !pedido) router.refresh();
  }, [agora, dia, hoje, arrasto, pedido, router]);
  // "Atualizar periodicamente": pergunta a versão do dia e só busca de novo quando algo mudou, como na Agenda. Com uma barra
  // na mão ou uma janela aberta, espera
  useAgendaViva({ de: dia, ate: dia, versao, atualizar, ligada: periodico });
  useEffect(() => { avisarAgendaOcupada(!!arrasto || !!pedido); return () => avisarAgendaOcupada(false); }, [arrasto, pedido]);

  const podeArrastar = podeMover && arrastar;

  // As atividades que passam no filtro de tipo e de situação
  const visiveis = useMemo(() => atividades.filter((a) =>
    (!filtros.tipo || a.tipoOs?.id === filtros.tipo) && (!filtros.situacao || a.situacao === filtros.situacao) && (!filtros.obra || a.obra?.id === filtros.obra)), [atividades, filtros.tipo, filtros.situacao, filtros.obra]);
  const obras = useMemo(() => obrasDasVisitas(atividades), [atividades]);

  // As linhas: os técnicos (todos, com ou sem atividade) que passam no filtro de técnico e de equipe; a linha
  // "Sem técnico" só quando há atividade sem ninguém e nenhum desses dois filtros
  const linhas = useMemo(() => {
    const procurado = semAcento(busca);
    const lista: { id: string; nome: string; foto: string | null; contatoEm?: string | null; ausencia?: string | null }[] = tecnicos
      .filter((t) => (!filtros.tecnico || t.id === filtros.tecnico) && (!filtros.equipe || t.equipeIds.includes(filtros.equipe)) && semAcento(t.nome).includes(procurado))
      .map((t) => ({ id: t.id, nome: t.nome, foto: t.foto, contatoEm: t.contatoEm, ausencia: t.ausencia }));
    const semNinguem = visiveis.some((a) => a.tecnicoIds.length === 0);
    if (semNinguem && !filtros.tecnico && !filtros.equipe && !procurado) lista.unshift({ id: SEM_TECNICO, nome: "Sem colaborador", foto: null });
    return lista;
  }, [tecnicos, visiveis, filtros.tecnico, filtros.equipe, busca]);

  const daLinha = useCallback((linha: string) => visiveis.filter((a) => (linha === SEM_TECNICO ? a.tecnicoIds.length === 0 : a.tecnicoIds.includes(linha))), [visiveis]);

  // O deslocamento que não cabe entre uma visita e a próxima, por técnico
  const apertados = useMemo(() => new Map(tecnicos.map((t) => [t.id, deslocamentosApertados(atividades.filter((a) => a.tecnicoIds.includes(t.id)), dia, agora)])), [tecnicos, atividades, dia, agora]);
  const ausentes = useMemo(() => tecnicos.filter((t) => t.ausencia && atividades.some((a) => a.movel && a.tecnicoIds.includes(t.id))), [tecnicos, atividades]);

  // VO-12: o total do topo conta as atividades que aparecem em alguma linha (uma vez cada, mesmo com dois técnicos).
  // Antes contava só o filtro de tipo e de situação: com Técnico ou Equipe, a tela mostrava 2 e o total dizia 4
  const naTela = useMemo(() => {
    const ids = new Set(linhas.map((l) => l.id));
    return visiveis.filter((a) => (a.tecnicoIds.length === 0 ? ids.has(SEM_TECNICO) : a.tecnicoIds.some((t) => ids.has(t))));
  }, [linhas, visiveis]);

  // O eixo cabe todas as barras do dia (não só as filtradas: o eixo não pula ao filtrar)
  const faixa = useMemo(() => {
    const ints: Intervalo[] = [];
    for (const a of atividades) {
      const b = intervaloDaBarra(a, dia, agora); if (b) ints.push(b);
      const d = intervaloDoDeslocamento(a, dia, agora); if (d) ints.push(d);
    }
    return faixaDeHoras(ints, dia, agora);
  }, [atividades, dia, agora]);
  const totalMin = (faixa.ate - faixa.de) * 60;
  const pct = (min: number) => `${((min - faixa.de * 60) / totalMin) * 100}%`;
  const larg = (i: Intervalo) => `${((i.fim - i.ini) / totalMin) * 100}%`;
  const horas = Array.from({ length: faixa.ate - faixa.de + 1 }, (_, i) => faixa.de + i);
  const minutosAgora = dia === hoje ? minutosNoDia(agora, dia) : null;

  /** Minutos do dia na posição x da tela (a trilha de todas as linhas tem o mesmo começo e a mesma largura) */
  const minutoEm = (clientX: number) => {
    const r = trilhaRef.current?.getBoundingClientRect();
    if (!r || !r.width) return faixa.de * 60;
    return faixa.de * 60 + ((clientX - r.left) / r.width) * totalMin;
  };

  function aoApertar(e: React.PointerEvent, a: AtividadeDoDia, linha: string, iniAtual: number | null) {
    if (e.button !== 0) return;
    const alvo = e.currentTarget as HTMLElement;
    const offsetPx = iniAtual == null ? 0 : e.clientX - alvo.getBoundingClientRect().left;
    if (podeArrastar && a.movel) alvo.setPointerCapture?.(e.pointerId);
    setArrasto({ atividade: a, de: linha, para: linha, ini: iniAtual, offsetPx, x0: e.clientX, y0: e.clientY, movendo: false });
  }
  function aoMover(e: React.PointerEvent) {
    if (!arrasto || !podeArrastar || !arrasto.atividade.movel) return;
    const andou = Math.abs(e.clientX - arrasto.x0) + Math.abs(e.clientY - arrasto.y0) > 5;
    if (!arrasto.movendo && !andou) return;
    const sob = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-linha-tecnico]");
    const para = sob?.dataset.linhaTecnico ?? arrasto.para;
    setArrasto({ ...arrasto, movendo: true, para, ini: arrasto.atividade.semHorario && !aplicarHora ? null : encaixar(minutoEm(e.clientX - arrasto.offsetPx)) });
  }
  function aoSoltar(e: React.PointerEvent) {
    const a = arrasto;
    setArrasto(null);
    if (!a) return;
    (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
    // Clique (sem arrastar): abre a OS
    if (!a.movendo) { if (Math.abs(e.clientX - a.x0) + Math.abs(e.clientY - a.y0) <= 5) router.push(`/ordens/${a.atividade.osId}`); return; }
    if (a.para === SEM_TECNICO) { toast("Solte a atividade na linha de um colaborador.", "erro"); return; }
    const iniAntes = a.atividade.inicio && !a.atividade.semHorario ? minutosNoDia(a.atividade.inicio, dia) : null;
    if (a.para === a.de && a.ini === iniAntes) {
      if (a.ini === null) toast("Ative \"Aplicar horário\" para marcar a hora ao arrastar.", "erro");
      return;
    }
    setPedido({ atividade: a.atividade, de: a.de, para: a.para, ini: a.ini, conflitos: conflitosNaTela(a.atividade, a.para, a.ini), erro: "", forcar: false });
  }

  /** O conflito que a tela já enxerga (o servidor confere de novo, com todas as visitas do técnico) */
  function conflitosNaTela(a: AtividadeDoDia, para: string, ini: number | null): string[] {
    if (ini === null) return [];
    const outras: VisitaMarcada[] = atividades
      .filter((o) => o.id !== a.id && o.tecnicoIds.includes(para) && o.inicio && !o.semHorario && o.situacao !== "CANCELADA")
      .map((o) => ({ id: o.id, inicioMin: minutosNoDia(o.inicio!, dia), duracaoMin: o.duracaoMin, rotulo: rotuloDaOs(o.numero) }));
    return conflitosNoHorario(outras, ini, a.duracaoMin).map(textoDoConflito);
  }

  async function confirmar() {
    if (!pedido) return;
    setEnviando(true);
    try {
      const r = await fetch("/api/linha-do-tempo/mover", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          atividadeId: pedido.atividade.id, de: pedido.de === SEM_TECNICO ? null : pedido.de, para: pedido.para,
          dia, hora: pedido.ini === null ? null : horaDe(pedido.ini),
          // A hora que a barra mostrava: outra pessoa mudou antes, o servidor recusa em vez de desfazer a mudança dela
          horaNaTela: pedido.atividade.semHorario || !pedido.atividade.inicio ? null : horaBR(pedido.atividade.inicio), confirmarConflito: pedido.forcar || pedido.conflitos.length > 0,
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.status === 409 && Array.isArray(d.conflitos)) { setPedido({ ...pedido, conflitos: d.conflitos, forcar: true, erro: "" }); return; }
      // VO-44: outra pessoa mudou a visita; a tela recarrega para mostrar onde ela está agora
      if (r.status === 409 && d.codigo === "MUDOU") { toast(d.erro, "erro"); setPedido(null); atualizar(); return; }
      if (!r.ok) { setPedido({ ...pedido, erro: typeof d.erro === "string" ? d.erro : "Não foi possível mover a atividade. Tente de novo." }); return; }
      const destino = pedido.ini === null ? nomeDaLinha(pedido.para) : horaDe(pedido.ini);
      toast(`${rotuloDaOs(pedido.atividade.numero)} movida para ${destino}.`);
      if (pedido.avisar) void avisarClienteRemarcada(pedido.atividade.id);
      setPedido(null);
      atualizar();
    } catch {
      setPedido({ ...pedido, erro: "Sem conexão. Tente de novo." });
    } finally {
      setEnviando(false);
    }
  }

  // Só o novo horário é assunto do cliente; a troca de técnico na mesma hora não
  const mudaAHora = (p: Pedido) => p.ini !== null && (p.atividade.semHorario || !p.atividade.inicio || minutosNoDia(p.atividade.inicio, dia) !== p.ini);
  const nomeDaLinha = (id: string) => (id === SEM_TECNICO ? "Sem colaborador" : tecnicos.find((t) => t.id === id)?.nome ?? "—");
  const novaOs = (tecnicoId?: string, hora = 8) => {
    const [a, m, d] = dia.split("-").map(Number);
    const p = new URLSearchParams({ agendarPara: instanteBR(a, m - 1, d, hora, 0).toISOString() });
    if (tecnicoId && tecnicoId !== SEM_TECNICO) p.set("tecnicoId", tecnicoId);
    return `/ordens/nova?${p}`;
  };
  const trocarZoom = (delta: number) => setZoom((z) => { const n = Math.min(NIVEIS_ZOOM.length - 1, Math.max(0, z + delta)); lembrar({ zoom: n }); return n; });

  return (
    <div className="card overflow-visible -mt-2 sm:-mt-3" data-linha-do-tempo data-dia={dia}>
      {/* Barra: título · dia · ferramentas */}
      <div className="px-3 py-2 sm:px-4 border-b border-surface-border flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex items-center gap-2 min-w-0">
          <GanttChartSquare className="w-5 h-5 text-ink-muted shrink-0" aria-hidden />
          <h1 className="page-title text-lg sm:text-xl flex items-center gap-1.5">Linha do tempo <Dica texto={AJUDA} rotulo="Linha do tempo" lado="direita" /></h1>
        </div>
        <div className="flex items-center gap-2 sm:pl-3 sm:border-l sm:border-surface-border">
          <Link href={`?dia=${somarDia(dia, -1)}`} aria-label="Dia anterior" title="Dia anterior" className="p-1.5 rounded-lg border border-surface-border hover:bg-surface-alt" data-dia-anterior><ChevronLeft className="w-4 h-4" aria-hidden /></Link>
          <InputData value={dia} aria-label="Dia" className="w-36" onChange={(iso) => { if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) router.push(`?dia=${iso}`); }} />
          <Link href={`?dia=${somarDia(dia, 1)}`} aria-label="Próximo dia" title="Próximo dia" className="p-1.5 rounded-lg border border-surface-border hover:bg-surface-alt" data-dia-seguinte><ChevronRight className="w-4 h-4" aria-hidden /></Link>
          <Link href="?" className="inline-flex items-center px-3 py-1 rounded-lg border border-primary-500 text-primary-600 text-xs font-semibold hover:bg-primary-50" data-hoje>Hoje</Link>
          <span className="hidden lg:inline text-sm text-ink-muted" data-dia-semana>{diaDaSemana(dia)}</span>
          {feriado && <span className="rounded bg-atencao-claro px-2 py-0.5 text-xs font-medium text-atencao-texto" data-feriado>Feriado: {feriado}</span>}
        </div>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          <div className="flex items-center rounded-lg border border-surface-border" role="group" aria-label="Zoom">
            <button type="button" className="p-1.5 hover:bg-surface-alt disabled:opacity-40" onClick={() => trocarZoom(-1)} disabled={zoom === 0} aria-label="Diminuir zoom" data-zoom-menos><Minus className="w-4 h-4" aria-hidden /></button>
            <span className="px-2 text-xs tabular-nums text-ink-muted" data-zoom>{zoom + 1}</span>
            <button type="button" className="p-1.5 hover:bg-surface-alt disabled:opacity-40" onClick={() => trocarZoom(1)} disabled={zoom === NIVEIS_ZOOM.length - 1} aria-label="Aumentar zoom" data-zoom-mais><Plus className="w-4 h-4" aria-hidden /></button>
          </div>
          <Button variant="outline" size="sm" onClick={() => setOtimizador(true)} aria-label="Otimizador de rotas" title="Otimizador de rotas" data-otimizador>
            <Route className="w-4 h-4" aria-hidden /> <span className="hidden xl:inline">Otimizador</span>
          </Button>
          <FiltrarAtividades tela="linha-do-tempo" filtros={filtros} onMudar={setFiltros} tecnicos={tecnicos} equipes={equipes} tiposOs={tiposOs} obras={obras} />
          <Button variant="outline" size="sm" onClick={atualizar} disabled={atualizando} aria-busy={atualizando} aria-label="Atualizar" title="Atualizar" data-atualizar>
            <RefreshCw className={cn("w-4 h-4", atualizando && "animate-spin")} />
          </Button>
          {podeCriar && (
            <Link href={novaOs()} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary-500 text-white text-sm font-semibold whitespace-nowrap hover:bg-primary-600" data-nova-os>
              <Plus className="w-4 h-4" aria-hidden /> Nova OS
            </Link>
          )}
        </div>
      </div>

      <OtimizadorRotas colaboradores={tecnicos.map((t) => ({ value: t.id, label: t.nome }))} aberto={otimizador} onFechar={() => setOtimizador(false)} diaInicial={dia} />

      {podeMover && dia === hoje && <EmpurrarSeguintes vez={`${versao}|${agoraIso}|${Math.floor(agora.getTime() / 300_000)}`} onMudou={atualizar} />}

      {/* Opções */}
      <div className="px-3 sm:px-4 py-2 border-b border-surface-border flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        <div className="relative w-full sm:w-56">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" aria-hidden />
          <input type="text" value={busca} onChange={(e) => setBusca(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") setBusca(""); }}
            placeholder="Pesquisar colaborador" aria-label="Pesquisar colaborador" data-pesquisar-colaborador
            className="h-9 w-full rounded-lg border border-surface-border bg-white pl-8 pr-8 text-sm text-ink" />
          {busca && (
            <button type="button" onClick={() => setBusca("")} aria-label="Limpar pesquisa" title="Limpar pesquisa" className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-ink-muted hover:bg-surface-alt" data-limpar-pesquisa>
              <X className="h-4 w-4" aria-hidden />
            </button>
          )}
        </div>
        {podeMover && (
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={arrastar} onChange={(e) => { setArrastar(e.target.checked); lembrar({ arrastar: e.target.checked }); }} data-permitir-arrastar /> Permitir arrastar atividades
          </label>
        )}
        <Chave ligada={periodico} onMudar={(v) => { setPeriodico(v); lembrar({ periodico: v }); }} texto="Atualizar periodicamente" data-atualizar-periodico />
        {podeMover && (
          <Chave ligada={aplicarHora} desativada={!arrastar} onMudar={(v) => { setAplicarHora(v); lembrar({ aplicarHora: v }); }} texto="Aplicar horário ao arrastar atividades sem hora marcada" data-aplicar-horario />
        )}
        <span className="ml-auto text-xs text-ink-muted" data-total-atividades>{naTela.length} {naTela.length === 1 ? "atividade" : "atividades"} em {dataBR(dia)}</span>
      </div>

      {ausentes.length > 0 && (
        <div className="px-3 sm:px-4 py-2 border-b border-surface-border bg-atencao-claro text-sm text-atencao-texto flex flex-wrap items-center gap-x-3 gap-y-1" role="status" data-ausentes>
          <span className="inline-flex items-center gap-2"><TriangleAlert className="w-4 h-4 shrink-0" aria-hidden />Ausentes com visita no dia:</span>
          {ausentes.map((t) => <span key={t.id} className="font-semibold" data-ausente={t.id}>{t.nome} ({t.ausencia})</span>)}
        </div>
      )}

      {/* A grade: a coluna dos técnicos fica parada; as horas rolam de lado com zoom */}
      <div className="overflow-x-auto overscroll-x-contain" data-grade>
        <div className="grid grid-cols-[9rem_minmax(0,1fr)] sm:grid-cols-[13rem_minmax(0,1fr)] min-w-[48rem] lg:min-w-full" style={{ width: `${NIVEIS_ZOOM[zoom] * 100}%` }}
          onPointerMove={aoMover} onPointerUp={aoSoltar} onPointerCancel={() => setArrasto(null)}>
          {/* Cabeçalho das horas */}
          <div className="sticky left-0 z-20 bg-surface-alt border-b border-r border-surface-border px-3 py-1.5 text-xs font-semibold text-ink-muted uppercase tracking-wider flex items-end">Colaborador</div>
          <div ref={trilhaRef} className="relative h-9 bg-surface-alt border-b border-surface-border" data-eixo>
            <span className="absolute top-0.5 left-1/2 -translate-x-1/2 text-[11px] text-ink-muted">{dataBR(dia)}</span>
            {horas.map((h) => (
              <span key={h} className={cn("absolute bottom-1 text-xs text-ink-muted tabular-nums", h === faixa.ate ? "-translate-x-full pr-1" : "-translate-x-1/2")} style={{ left: pct(h * 60) }}>{h === faixa.de ? "" : h}</span>
            ))}
          </div>

          {linhas.length === 0 && (
            <div className="col-span-2">
              {tecnicos.length === 0
                ? <PrimeiraVez frase="Nenhum colaborador com atividade." acao={<Link href="/colaboradores" className="btn-secondary">Ver colaboradores</Link>} data-sem-linhas />
                : <SemResultado frase="Nenhum colaborador com estes filtros." onLimpar={() => { setFiltros(SEM_FILTRO_ATIVIDADES); setBusca(""); }} data-sem-linhas />}
            </div>
          )}
          {linhas.map((l) => {
            const doTecnico = daLinha(l.id);
            const comHora = doTecnico.map((a) => ({ a, i: intervaloDaBarra(a, dia, agora) })).filter((x): x is { a: AtividadeDoDia; i: Intervalo } => !!x.i);
            const semHora = doTecnico.filter((a) => !intervaloDaBarra(a, dia, agora));
            const { faixa: faixaDe, total } = faixasDaLinha(comHora.map(({ a, i }) => ({ id: a.id, ini: Math.min(i.ini, intervaloDoDeslocamento(a, dia, agora)?.ini ?? i.ini), fim: i.fim })));
            const fantasma = arrasto?.movendo && arrasto.para === l.id ? arrasto : null;
            return (
              <div key={l.id} className="contents" data-linha={l.id}>
                <div className="group sticky left-0 z-10 bg-white border-b border-r border-surface-border px-3 py-1.5 flex items-center gap-2 min-w-0" style={{ minHeight: total * ALTURA_FAIXA + 10 }}>
                  {l.id === SEM_TECNICO
                    ? <span className="w-7 h-7 rounded-full border border-dashed border-ink-subtle shrink-0" aria-hidden />
                    : (
                      <span className="relative shrink-0 hidden sm:block">
                        <AvatarTecnico nome={l.nome} fotoUrl={l.foto} size={28} />
                        <PontoPresenca estado={{ contatoEm: l.contatoEm ?? null }} agora={agora} />
                      </span>
                    )}
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 break-words text-sm leading-tight text-ink" title={l.nome} data-nome-tecnico>{l.nome}</span>
                    {l.ausencia && <span className="block text-[11px] leading-tight font-medium text-atencao-texto first-letter:uppercase" data-ausencia>{l.ausencia}</span>}
                    {semHora.length > 0 && (
                      <span className="flex flex-wrap gap-1 mt-0.5" data-sem-horario>
                        {semHora.map((a) => (
                          <button key={a.id} type="button" title={`${rotuloDaOs(a.numero)} · ${a.cliente}${a.obra ? ` · ${textoObraCompleto(a.obra)}` : ""} · sem horário`}
                            className={cn("max-w-[9rem] truncate rounded px-1.5 text-[11px] leading-5 touch-none", podeArrastar && a.movel ? "cursor-grab" : "cursor-pointer")}
                            style={estiloSituacao(a.situacao)} data-atividade={a.id} data-sem-hora
                            onPointerDown={(e) => aoApertar(e, a, l.id, null)}>
                            {textoDaBarra(a)}
                          </button>
                        ))}
                      </span>
                    )}
                  </span>
                  {podeCriar && (
                    <Link href={novaOs(l.id)} aria-label={`Nova OS para ${l.nome}`} title={`Nova OS para ${l.nome}`}
                      className="hidden sm:block opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded hover:bg-surface-alt text-ink-muted" data-nova-os-tecnico={l.id}>
                      <Plus className="w-4 h-4" aria-hidden />
                    </Link>
                  )}
                </div>
                <div className={cn("relative border-b border-surface-border", fantasma && "bg-acento-claro/60")} data-linha-tecnico={l.id} style={{ minHeight: total * ALTURA_FAIXA + 10 }}>
                  {horas.map((h) => <span key={h} className="absolute inset-y-0 border-l border-surface-border/70" style={{ left: pct(h * 60) }} aria-hidden />)}
                  {minutosAgora != null && <span className="absolute inset-y-0 border-l-2 border-atrasado/70 z-[1]" style={{ left: pct(minutosAgora) }} aria-hidden data-agora />}
                  {comHora.map(({ a, i }) => {
                    const top = 5 + (faixaDe.get(a.id) ?? 0) * ALTURA_FAIXA;
                    const desloc = intervaloDoDeslocamento(a, dia, agora);
                    const aperto = apertados.get(l.id)?.get(a.id);
                    const arrastandoEsta = arrasto?.movendo && arrasto.atividade.id === a.id && arrasto.de === l.id;
                    return (
                      <div key={a.id}>
                        {desloc && (
                          <span className="absolute h-3 rounded-sm bg-surface-border" style={{ left: pct(desloc.ini), width: larg(desloc), top: top + 10 }}
                            title={`Deslocamento ${horaDe(Math.round(desloc.ini))}–${a.deslocamento?.ate ? horaDe(Math.round(desloc.fim)) : "agora"}`} data-deslocamento={a.id} />
                        )}
                        <button type="button"
                          className={cn("absolute h-7 rounded px-1.5 text-xs font-medium text-left truncate shadow-sm touch-none z-[2] focus-visible:ring-2 focus-visible:ring-acento",
                            podeArrastar && a.movel ? "cursor-grab" : "cursor-pointer", arrastandoEsta && "opacity-40", a.situacao === "CANCELADA" && "line-through")}
                          style={{ left: pct(i.ini), width: `max(${larg(i)}, 1.75rem)`, top, ...estiloSituacao(a.situacao) }}
                          title={`${rotuloDaOs(a.numero)} · ${a.cliente}${a.obra ? `\n${textoObraCompleto(a.obra)}` : ""}\n${a.titulo}${a.tipoOs ? ` · ${a.tipoOs.nome}` : ""}\n${ROTULO_SITUACAO[a.situacao]} · ${horaDe(Math.round(i.ini))}–${horaDe(Math.round(i.fim))}${aperto ? `\n${textoDoAperto(aperto)}` : ""}`}
                          aria-label={`${rotuloDaOs(a.numero)}, ${a.cliente}, ${a.obra ? `${textoObraCompleto(a.obra)}, ` : ""}${ROTULO_SITUACAO[a.situacao]}, ${horaDe(Math.round(i.ini))}${aperto ? `, ${textoDoAperto(aperto)}` : ""}`}
                          data-atividade={a.id} data-situacao={a.situacao} data-movel={a.movel ? "" : undefined}
                          onPointerDown={(e) => aoApertar(e, a, l.id, i.ini)}
                          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); router.push(`/ordens/${a.osId}`); } }}>
                          {aperto && <TriangleAlert className="mr-1 inline w-3 h-3 align-[-1px]" aria-hidden data-aperto={a.id} />}{textoDaBarra(a)}
                        </button>
                      </div>
                    );
                  })}
                  {fantasma && (() => {
                    const dur = fantasma.atividade.duracaoMin && fantasma.atividade.duracaoMin > 0 ? fantasma.atividade.duracaoMin : 60;
                    if (fantasma.ini === null) return (
                      <span className="absolute left-1 top-[5px] z-[3] flex h-7 items-center rounded border-2 border-dashed border-acento bg-white/80 px-1.5 text-xs font-semibold text-acento-hover pointer-events-none whitespace-nowrap" data-fantasma>Sem horário</span>
                    );
                    return (
                      <span className="absolute h-7 rounded border-2 border-dashed border-acento bg-white/80 text-xs font-semibold text-acento-hover px-1.5 flex items-center z-[3] pointer-events-none whitespace-nowrap"
                        style={{ left: pct(fantasma.ini), width: `max(${larg({ ini: fantasma.ini, fim: fantasma.ini + dur })}, 3.5rem)`, top: 5 }} data-fantasma>
                        {horaDe(fantasma.ini)}
                      </span>
                    );
                  })()}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Legenda: as mesmas cores do Mapa */}
      <div className="px-3 sm:px-4 py-2 border-t border-surface-border flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-muted" data-legenda-situacoes>
        {SITUACOES.map((s) => (
          <span key={s} className="inline-flex items-center gap-1.5"><span className="w-3.5 h-3 rounded-sm" style={estiloSituacao(s)} aria-hidden />{ROTULO_SITUACAO[s]}</span>
        ))}
        <span className="inline-flex items-center gap-1.5"><span className="w-5 h-2 rounded-sm bg-surface-border" aria-hidden />Deslocamento</span>
      </div>

      <Modal aberto={!!pedido} onFechar={() => !enviando && setPedido(null)} titulo="Mover atividade" tamanho="sm">
        {pedido && (
          <div className="space-y-3 text-sm" data-confirmar-mover>
            <p className="font-semibold text-ink">{rotuloDaOs(pedido.atividade.numero)} · {textoDaBarra(pedido.atividade)}</p>
            <dl className="grid grid-cols-[5rem_1fr] gap-y-1">
              <dt className="text-ink-muted">De</dt>
              <dd data-mover-de>{nomeDaLinha(pedido.de)}{pedido.atividade.inicio && !pedido.atividade.semHorario ? `, ${horaDe(minutosNoDia(pedido.atividade.inicio, dia))}` : ", sem horário"}</dd>
              <dt className="text-ink-muted">Para</dt>
              <dd className="font-semibold text-ink" data-mover-para>{nomeDaLinha(pedido.para)}, {pedido.ini === null ? "sem horário em" : `${horaDe(pedido.ini)} de`} {dataBR(dia)}</dd>
            </dl>
            {pedido.para !== pedido.de && pedido.atividade.tipoOs && (
              <p className="text-xs text-ink-muted">A competência em {pedido.atividade.tipoOs.nome} é conferida ao mover.</p>
            )}
            {tecnicos.find((t) => t.id === pedido.para)?.ausencia && pedido.para !== pedido.de && (
              <p className="flex items-start gap-2 rounded-lg bg-atencao-claro text-atencao-texto px-3 py-2" data-para-ausente>
                <TriangleAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
                <span>{nomeDaLinha(pedido.para)} está ausente no dia ({tecnicos.find((t) => t.id === pedido.para)?.ausencia}).</span>
              </p>
            )}
            {pedido.conflitos.length > 0 && (
              <p className="flex items-start gap-2 rounded-lg bg-atencao-claro text-atencao-texto px-3 py-2" data-conflito>
                <TriangleAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
                <span>Conflito de horário com {pedido.conflitos.join(", ")}.</span>
              </p>
            )}
            {mudaAHora(pedido) && <CaixaAvisarCliente marcada={!!pedido.avisar} onMudar={(avisar) => setPedido({ ...pedido, avisar })} desativada={enviando} />}
            {pedido.erro && <p className="rounded-lg bg-atrasado-claro text-atrasado-texto px-3 py-2" role="alert" data-erro-mover>{pedido.erro}</p>}
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="outline" size="sm" onClick={() => setPedido(null)} disabled={enviando}>Cancelar</Button>
              <Button size="sm" onClick={confirmar} disabled={enviando} data-confirmar>
                {enviando ? "Movendo…" : pedido.conflitos.length ? "Mover mesmo assim" : "Mover"}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

/** A chave da barra de opções: o interruptor antes do texto, como no Field */
function Chave({ ligada, onMudar, texto, desativada = false, ...dados }: { ligada: boolean; onMudar: (v: boolean) => void; texto: string; desativada?: boolean; [dado: `data-${string}`]: unknown }) {
  return (
    <label className={cn("inline-flex items-center gap-2", desativada ? "cursor-not-allowed opacity-50" : "cursor-pointer")}>
      <button type="button" role="switch" aria-checked={ligada} aria-label={texto} disabled={desativada} onClick={() => onMudar(!ligada)} {...dados}
        className={cn("relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-acento focus-visible:ring-offset-2", ligada ? "bg-acento" : "bg-surface-border")}>
        <span className={cn("inline-block h-4 w-4 rounded-full bg-white shadow transition-transform", ligada ? "translate-x-[18px]" : "translate-x-0.5")} />
      </button>
      <span>{texto}</span>
    </label>
  );
}

const textoDoAperto = (a: { precisa: number; tem: number }) => `Deslocamento estimado de ${a.precisa} min; o intervalo é de ${a.tem} min`;
