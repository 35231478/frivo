"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2, ChevronLeft, ChevronRight, Maximize, Maximize2, MapPinOff, Minimize, Plus, RefreshCw, Route } from "lucide-react";
import { conferirConexao } from "@/lib/ui/conexao";
import { cn, iniciais } from "@/lib/utils";
import { FiltrarAtividades, SEM_FILTRO_ATIVIDADES, type FiltrosAtividades } from "@/components/listagem/filtros-atividades";
import { MaisAcoes } from "@/components/listagem/cabecalho-lista";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { useFiltroQueContinua } from "@/components/listagem/usar-filtros-do-dia";
import { InputData } from "@/components/ui/input-data";
import { OtimizadorRotas } from "@/components/atividades/otimizador-rotas";
import { AndamentoDoTecnico, LinhaOs } from "@/components/mapa/cartao-posicao";
import type { AtividadeNoMapa, RotaNoMapa, EmpresaNoMapa, TecnicoComPosicao } from "@/components/mapa/mapa-leaflet";
import { horaBR, instanteBR } from "@/lib/fuso";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { ROTULO_SEM_POSICAO, frescor, ordenarParaLista, textoBateria, textoVisto, type Frescor, type RespostaMapa } from "@/lib/tecnico/posicao";
import { ROTULO_SITUACAO, SITUACOES, estiloSituacao } from "@/lib/operacao/situacao";
import type { AtividadeDoDia, EquipeDaOperacao, TecnicoDaOperacao } from "@/lib/operacao/atividades-do-dia-server";
import { textoDistancia, type PontoDaOs } from "@/lib/operacao/mais-perto";
import { apto, ordenarCandidatos, type Candidato } from "@/lib/operacao/candidatos";
import { QuemPodeIr } from "@/components/mapa/quem-pode-ir";
import { ROTULO_ATRASO, SEM_ATRASO, hrefDoAtraso, type AtrasoDoDia } from "@/lib/operacao/atraso-do-dia";
import { BarraDaRota } from "@/components/mapa/barra-da-rota";
import { rotaDoColaborador } from "@/lib/operacao/rota-do-dia";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";

/**
 * De quanto em quanto tempo a tela busca as posições de novo. Hoje as posições chegam em momentos-chave
 * (app web), então 1 minuto sobra. Com o app nativo enviando em segundo plano, o "ao vivo" é só
 * baixar este número (ou trocar por um canal de eventos) — o resto da tela não muda.
 */
export const INTERVALO_ATUALIZACAO_MS = 60_000;
/** Sem mudança no dia, as atividades recarregam mesmo assim a cada 5 min: o atraso depende só do relógio */
export const RECARGA_DO_DIA_MS = 5 * 60_000;
/** Sem conexão, cada tentativa espera mais que a anterior, até 5 min */
export const esperaAposFalhas = (falhas: number) => Math.min(INTERVALO_ATUALIZACAO_MS * 2 ** falhas, 5 * 60_000);

const MapaLeaflet = dynamic(() => import("@/components/mapa/mapa-leaflet").then((m) => m.MapaLeaflet), {
  ssr: false,
  loading: () => <div className="h-full w-full flex items-center justify-center text-sm text-ink-muted" data-mapa-carregando>Carregando o mapa…</div>,
});

const PONTO: Record<Frescor, string> = {
  atual: "bg-acento text-white border-acento",
  recente: "bg-white text-acento-hover border-acento",
  antiga: "bg-surface-linha text-ink-muted border-ink-subtle",
};
/** MAP-02: a nota que ficava fixa no rodapé da lista */
const AJUDA_SEM_LOCALIZACAO = "No expediente, sem nenhuma posição guardada.";
const AJUDA_FORA = "Fora do expediente a localização não é guardada nem mostrada. O horário é o da jornada do colaborador; sem ela, o horário comercial da empresa. Visita em andamento conta como expediente.";
const AJUDA_SEM_ENDERECO = "O local da OS não tem coordenadas. Preencha o endereço do local do cliente para a atividade aparecer no mapa.";

const SEM_FORA_DA_CIDADE: Record<string, { cidade: string; km: number }> = {};
const AJUDA_FORA_DA_CIDADE = "O ponto está longe dos outros locais da mesma cidade. Conferir o endereço no cadastro do cliente.";

const LEGENDA: { idade: Frescor; texto: string }[] = [
  { idade: "atual", texto: "Até 15 min" },
  { idade: "recente", texto: "Até 3 h" },
  { idade: "antiga", texto: "Mais antiga" },
];


const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
/** "15 de dezembro de 2026" */
function diaPorExtenso(dia: string) {
  const [a, m, d] = dia.split("-").map(Number);
  return `${d} de ${MESES[m - 1]} de ${a}`;
}
function somarDia(dia: string, delta: number) {
  const [a, m, d] = dia.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + delta)).toISOString().slice(0, 10);
}
const temCoordenada = (a: AtividadeDoDia) => {
  const u = a.unidade;
  return !!u && typeof u.lat === "number" && typeof u.lng === "number" && Number.isFinite(u.lat) && Number.isFinite(u.lng) && !(u.lat === 0 && u.lng === 0);
};

/**
 * Operações › Mapa: a ÚLTIMA POSIÇÃO CONHECIDA de cada técnico de campo — não é tempo real — e, no padrão do Field,
 * as ATIVIDADES do dia escolhido nos endereços dos clientes, na cor da situação (as mesmas da Linha do tempo).
 * Perto um do outro, os pinos viram um grupo com o número. Quem ainda não enviou posição fica na lista "Sem
 * localização"; a atividade sem coordenadas, em "Sem endereço no mapa". Rastreamento desligado: sem técnicos no mapa
 * (as atividades continuam: são endereços de clientes, não posição de pessoas).
 */
const SEM_CANDIDATOS: Record<string, Candidato> = {};
const AJUDA_QUEM_PODE_IR = "Primeiro quem faz o tipo da OS, está no expediente e tem posição recente. Distância em linha reta.";

export function MapaClient({ inicial, podeConfigurar, podeCriar = false, dia, hoje, atividades = [], tecnicos = [], equipes = [], tiposOs = [], perto = null, empresa = null, atraso = SEM_ATRASO, candidatos = SEM_CANDIDATOS, foraDaCidade = SEM_FORA_DA_CIDADE }: {
  /** As atividades em atraso, pela regra da lista de Atividades (lib/operacao/atraso-do-dia-server) */ atraso?: AtrasoDoDia;
  /** Com `perto`: a habilidade e o horário de cada um (lib/operacao/candidatos-server) */ candidatos?: Record<string, Candidato>;
  /** O ponto está longe da cidade do cadastro (lib/operacao/posicao-suspeita-server) */ foraDaCidade?: Record<string, { cidade: string; km: number }>;
  inicial: RespostaMapa;
  /** Pode abrir Equipes › App do colaborador */ podeConfigurar: boolean;
  /** Pode abrir uma OS nova (o "+ Nova atividade") */ podeCriar?: boolean;
  /** O dia das atividades ("AAAA-MM-DD"); sem ele, o de hoje do relógio da tela */ dia?: string;
  hoje?: string;
  atividades?: AtividadeDoDia[];
  tecnicos?: TecnicoDaOperacao[];
  equipes?: EquipeDaOperacao[];
  tiposOs?: { id: string; nome: string }[];
  /** Lote 7 (auditoria Field): aberto pelo "Técnicos mais perto" da OS — a lista vai do mais perto ao mais longe */
  /** O endereço da empresa no mapa (sem coordenadas no cadastro, não aparece) */ empresa?: EmpresaNoMapa | null;
  perto?: PontoDaOs | { osId: string; rotulo: string; semPosicao: true } | null;
}) {
  const router = useRouter();
  const [dados, setDados] = useState(inicial);
  // O relógio da tela começa no horário do servidor (o mesmo texto no HTML e no navegador) e depois anda
  const [agora, setAgora] = useState(() => Date.parse(inicial.geradoEm));
  const [atualizando, setAtualizando] = useState(false);
  const [falhou, setFalhou] = useState(false);
  const [selecionado, setSelecionado] = useState<string | null>(null);
  const [enquadrar, setEnquadrar] = useState(0);
  const [filtros, setFiltros] = useState<FiltrosAtividades>(SEM_FILTRO_ATIVIDADES);
  const [otimizador, setOtimizador] = useState(false);
  const [soAtraso, setSoAtraso] = useState(false);
  const [rotaDe, setRotaDe] = useState<string | null>(null);
  const [ordemRota, setOrdemRota] = useState<"sugerida" | "atual">("sugerida");
  const [telaCheia, setTelaCheia] = useState(false);
  const [tamanho, setTamanho] = useState(0);
  const areaMapa = useRef<HTMLDivElement>(null);
  useFiltroQueContinua("mapa", filtros, setFiltros);
  const diaAtual = dia ?? hoje ?? inicial.geradoEm.slice(0, 10);
  /** Escolher na lista leva o mapa ao técnico — e, no celular (lista abaixo do mapa), traz o mapa para a tela */
  const escolher = useCallback((id: string) => {
    setSelecionado(id);
    areaMapa.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, []);

  const versao = useRef<string | null>(null), recarregadoEm = useRef(Date.now()), buscadoEm = useRef(Date.now()), falhas = useRef(0);
  /** `tudo`: o botão Atualizar recarrega as atividades mesmo sem mudança */
  const atualizar = useCallback(async (tudo = false) => {
    setAtualizando(true);
    buscadoEm.current = Date.now();
    // Sem internet, nada é relido: a página inteira virava uma cópia antiga ou a tela "Sem conexão"
    const conectado = await conferirConexao();
    try {
      if (!conectado) throw new Error("sem conexão");
      const r = await fetch(dia ? `/api/mapa/posicoes?dia=${dia}` : "/api/mapa/posicoes", { cache: "no-store" });
      if (!r.ok) throw new Error(String(r.status));
      const novo: RespostaMapa & { versao?: string | null } = await r.json();
      setDados(novo);
      setFalhou(false);
      falhas.current = 0;
      // As atividades vêm com a página. Só depois da resposta: sem conexão, recarregar trocaria o mapa pela página de erro
      if (dia && (tudo || (novo.versao ?? null) !== versao.current || Date.now() - recarregadoEm.current >= RECARGA_DO_DIA_MS)) {
        versao.current = novo.versao ?? null;
        recarregadoEm.current = Date.now();
        router.refresh();
      }
    } catch {
      falhas.current += 1;
      setFalhou(true); // fica o que já estava na tela, com o horário de quando foi buscado
    } finally {
      setAgora(Date.now());
      setAtualizando(false);
    }
  }, [dia, router]);

  useEffect(() => {
    const visivel = () => document.visibilityState === "visible";
    // Aba escondida não consulta nada; a troca de aba só busca o que já passou da hora
    const naHora = () => Date.now() - buscadoEm.current >= esperaAposFalhas(falhas.current) - 5_000; // folga do relógio do navegador
    const busca = setInterval(() => { if (visivel() && naHora()) void atualizar(); }, INTERVALO_ATUALIZACAO_MS);
    const relogio = setInterval(() => { if (visivel()) setAgora(Date.now()); }, 30_000);
    const aoVoltar = () => { if (!visivel()) return; setAgora(Date.now()); if (naHora()) void atualizar(); };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => { clearInterval(busca); clearInterval(relogio); document.removeEventListener("visibilitychange", aoVoltar); };
  }, [atualizar]);

  // Tela cheia: a área do mapa ocupa a tela; o Leaflet recalcula o tamanho ao entrar e ao sair
  useEffect(() => {
    const aoMudar = () => { setTelaCheia(document.fullscreenElement === areaMapa.current); setTamanho((n) => n + 1); };
    document.addEventListener("fullscreenchange", aoMudar);
    return () => document.removeEventListener("fullscreenchange", aoMudar);
  }, []);
  const alternarTelaCheia = () => {
    if (document.fullscreenElement) void document.exitFullscreen?.();
    else void areaMapa.current?.requestFullscreen?.();
  };

  // O filtro: técnico e equipe valem para técnicos e atividades; tipo e situação, só para as atividades
  const equipeDe = useMemo(() => new Map(tecnicos.map((t) => [t.id, t.equipeIds])), [tecnicos]);
  const tecnicoPassa = useCallback((id: string) => (!filtros.tecnico || id === filtros.tecnico) && (!filtros.equipe || (equipeDe.get(id) ?? []).includes(filtros.equipe)), [filtros.tecnico, filtros.equipe, equipeDe]);
  const atividadesDoFiltro = useMemo(() => atividades.filter((a) =>
    (!filtros.tecnico && !filtros.equipe ? true : a.tecnicoIds.some(tecnicoPassa))
    && (!filtros.tipo || a.tipoOs?.id === filtros.tipo) && (!filtros.situacao || a.situacao === filtros.situacao)), [atividades, filtros, tecnicoPassa]);
  const emAtraso = useMemo(() => atividadesDoFiltro.filter((a) => atraso.doDia[a.id]), [atividadesDoFiltro, atraso]);
  // Sem nenhuma em atraso, o recorte se desfaz: a tela não fica vazia depois que a última começa
  const recorte = soAtraso && emAtraso.length > 0;
  const atividadesFiltradas = recorte ? emAtraso : atividadesDoFiltro;
  // A rota de uma pessoa: o mapa mostra só ela e as visitas dela, com a ordem no pino e as linhas entre os pontos
  const rota = useMemo(() => (rotaDe ? rotaDoColaborador(atividades, rotaDe) : null), [rotaDe, atividades]);
  const paradas = useMemo(() => (rota ? (ordemRota === "sugerida" ? rota.sugerida : rota.atual.filter((p) => p.lat != null && p.lng != null)) : []), [rota, ordemRota]);
  const pinos = useMemo(() => {
    const ordem = new Map(paradas.map((p, i) => [p.id, i + 1]));
    const quais = rota ? atividades.filter((a) => ordem.has(a.id) || rota.feitas.some((f) => f.id === a.id)) : atividadesFiltradas;
    return quais.filter(temCoordenada).map((a): AtividadeNoMapa => ({ ...a, lat: a.unidade!.lat!, lng: a.unidade!.lng!, atraso: atraso.doDia[a.id] ?? null, ordem: ordem.get(a.id) ?? null }));
  }, [atividadesFiltradas, atividades, rota, paradas, atraso]);
  const linhas = useMemo((): RotaNoMapa | null => {
    if (!rota) return null;
    const p = (l: { lat: number | null; lng: number | null }[]) => l.map((x) => [x.lat!, x.lng!] as [number, number]);
    const feitas = p(rota.feitas), saida = rota.atual[0]?.fase === "AGORA" ? [] : feitas.slice(-1);
    return { colaboradorId: rota.colaboradorId!, feitas, faltam: [...saida, ...p(paradas)] };
  }, [rota, paradas]);
  const verRota = (id: string | null) => { setRotaDe(id); setOrdemRota("sugerida"); setSelecionado(null); setOtimizador(false); setTamanho((n) => n + 1); setEnquadrar((n) => n + 1); };
  const comRota = useMemo(() => new Set(atividades.filter((a) => !["CONCLUIDA", "CANCELADA"].includes(a.situacao)).flatMap((a) => a.tecnicoIds)), [atividades]);
  const botaoRota = (id: string) => comRota.has(id) && (
    <button type="button" onClick={() => { verRota(id); areaMapa.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" }); }} data-rota-do-dia={id}
      className="alvo-44 text-xs font-semibold text-acento-hover hover:underline">Rota do dia</button>
  );
  const semEndereco = useMemo(() => atividadesFiltradas.filter((a) => !temCoordenada(a)), [atividadesFiltradas]);
  const cidadeErrada = useMemo(() => atividadesFiltradas.filter((a) => foraDaCidade[a.id]), [atividadesFiltradas, foraDaCidade]);

  const lista = useMemo(() => ordenarParaLista(dados.tecnicos).filter((t) => tecnicoPassa(t.id)), [dados.tecnicos, tecnicoPassa]);
  const ponto = perto && !("semPosicao" in perto) ? perto : null;
  const noMapa = useMemo(() => {
    const com = lista.filter((t): t is TecnicoComPosicao => !!t.posicao);
    return ponto ? ordenarCandidatos(com, ponto, candidatos, agora) : com;
  }, [lista, ponto, candidatos, agora]);
  // Onde a lista passa dos aptos para os demais (só com a OS escolhida)
  const primeiroDosDemais = ponto ? noMapa.find((t) => !apto(candidatos[t.id], t.posicao.registradoEm, agora))?.id : undefined;
  const semPosicao = useMemo(() => lista.filter((t) => !t.posicao && !t.fora), [lista]);
  const foraDoExpediente = useMemo(() => lista.filter((t) => !t.posicao && t.fora), [lista]);
  const fotos = useMemo(() => Object.fromEntries(tecnicos.map((t) => [t.id, t.foto])), [tecnicos]);
  const nomes = useMemo(() => Object.fromEntries(tecnicos.map((t) => [t.id, t.nome])), [tecnicos]);
  const temPino = noMapa.length > 0 || pinos.length > 0;
  const enquadrarTodos = () => { setSelecionado(null); setEnquadrar((n) => n + 1); };
  const novaAtividade = () => {
    const [a, m, d] = diaAtual.split("-").map(Number);
    return `/ordens/nova?${new URLSearchParams({ agendarPara: instanteBR(a, m - 1, d, 8, 0).toISOString() })}`;
  };

  return (
    <div className="space-y-4" data-mapa-tecnicos data-rastreio={dados.rastreio ? "ligado" : "desligado"} data-dia={diaAtual}>
      {/* No celular (docs/padrao-celular.md, 1 e 2): título, Filtros, três pontos e Nova numa linha; os textos vêm embaixo */}
      <header className="flex flex-wrap items-start justify-between gap-3 max-md:items-center max-md:gap-2">
        <div className="min-w-0 max-md:contents">
          <h1 className="font-display text-2xl font-bold text-ink tracking-tight max-md:mr-auto">Mapa</h1>
          <p className="text-sm text-ink-muted mt-1 max-md:order-1 max-md:basis-full max-md:mt-0">Última posição conhecida de cada colaborador. Não é tempo real.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 whitespace-nowrap max-md:contents">
          <span className="text-xs text-ink-muted max-md:order-2 max-md:basis-full" data-atualizado-as>{falhou ? "Sem conexão · " : ""}Atualizado às {horaBR(dados.geradoEm)}</span>
          {dia && <Button variant="outline" size="sm" className="max-md:hidden" onClick={() => setOtimizador(true)} title="Otimizador de rotas" data-otimizador><Route className="w-4 h-4" aria-hidden /> Otimizador</Button>}
          <FiltrarAtividades tela="mapa" filtros={filtros} onMudar={setFiltros} tecnicos={tecnicos} equipes={equipes} tiposOs={tiposOs} />
          {temPino && <Button variant="outline" size="sm" className="max-md:hidden" onClick={enquadrarTodos} data-enquadrar><Maximize2 className="w-4 h-4" /> Enquadrar todos</Button>}
          <Button variant="outline" size="sm" className="max-md:hidden" onClick={() => void atualizar(true)} disabled={atualizando} data-atualizar-mapa><RefreshCw className={cn("w-4 h-4", atualizando && "animate-spin")} /> Atualizar</Button>
          <MaisAcoes acoes={[]} soCelular={[
            ...(dia ? [{ id: "otimizador", rotulo: "Otimizador de rotas", icone: Route, onClick: () => setOtimizador(true) }] : []),
            ...(temPino ? [{ id: "enquadrar", rotulo: "Enquadrar todos", icone: Maximize2, onClick: enquadrarTodos }] : []),
            { id: "atualizar", rotulo: "Atualizar", icone: RefreshCw, onClick: () => void atualizar(true), desabilitado: atualizando ? "Atualizando as posições" : null },
          ]} />
          {podeCriar && (
            <Link href={novaAtividade()} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary-500 text-white text-sm font-semibold hover:bg-primary-600 max-md:h-9 max-md:py-0" title="Nova atividade" data-nova-atividade>
              <Plus className="w-4 h-4" aria-hidden /> <span>Nova<span className="max-md:sr-only"> atividade</span></span>
            </Link>
          )}
        </div>
      </header>

      {dia && <OtimizadorRotas colaboradores={tecnicos.map((t) => ({ value: t.id, label: t.nome }))} aberto={otimizador} onFechar={() => setOtimizador(false)} diaInicial={dia} onVerNoMapa={verRota} />}

      {!dados.rastreio && (
        <div className="rounded-card bg-white border border-surface-border p-4 flex items-start gap-3" data-rastreio-desligado>
          <MapPinOff className="w-5 h-5 text-ink-subtle shrink-0 mt-0.5" aria-hidden />
          <div className="text-sm">
            <p className="font-semibold text-ink">O rastreamento está desligado</p>
            <p className="text-ink-muted mt-0.5">Nenhuma posição é capturada.</p>
            {/* MAP-02: o aviso de dado pessoal é para quem pode ligar o rastreamento */}
            {podeConfigurar && (
              <>
                <p className="text-ink-muted mt-0.5" data-aviso-lgpd-mapa>Localização é dado pessoal: ligue só com o consentimento dos colaboradores.</p>
                <Link href="/equipes/app-colaborador" className="inline-block mt-2 font-semibold text-acento-hover hover:underline" data-ir-app-colaborador>Abrir Configurações › Equipe de campo › App do colaborador</Link>
              </>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section className="min-w-0 rounded-card overflow-hidden border border-surface-border bg-white flex flex-col" aria-label="Mapa">
          {/* O dia das atividades (padrão Field): ‹ dia › e Hoje */}
          {dia && (
            <div className="px-3 py-2 border-b border-surface-border flex flex-wrap items-center gap-2" data-barra-dia>
              <InputData value={dia} aria-label="Dia das atividades" className="w-36" onChange={(iso) => { if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) router.push(`?dia=${iso}`); }} />
              <span className="text-sm font-semibold text-ink hidden sm:inline" data-dia-extenso>{diaPorExtenso(dia)}</span>
              {emAtraso.length > 0 && (
                <button type="button" onClick={() => setSoAtraso(!recorte)} aria-pressed={recorte} data-so-atraso
                  title={recorte ? "Voltar a ver todas as atividades" : "Ver no mapa só as atividades em atraso"}
                  className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold", recorte ? "bg-atrasado text-white" : "bg-atrasado-claro text-atrasado-texto hover:ring-1 hover:ring-atrasado/40")}>
                  {ROTULO_ATRASO[dia === hoje ? "PASSOU_HORARIO" : "ATRASADA"]} · {emAtraso.length}
                </button>
              )}
              <span className="ml-auto flex items-center gap-1.5">
                <Link href={`?dia=${somarDia(dia, -1)}`} aria-label="Dia anterior" title="Dia anterior" className="alvo-44 max-lg:p-2.5 p-1.5 rounded-lg border border-surface-border hover:bg-surface-alt" data-dia-anterior><ChevronLeft className="w-4 h-4" aria-hidden /></Link>
                <Link href={`?dia=${somarDia(dia, 1)}`} aria-label="Próximo dia" title="Próximo dia" className="alvo-44 max-lg:p-2.5 p-1.5 rounded-lg border border-surface-border hover:bg-surface-alt" data-dia-seguinte><ChevronRight className="w-4 h-4" aria-hidden /></Link>
                <Link href="?" className="inline-flex items-center px-3 py-1 rounded-lg border border-surface-border text-sm font-semibold text-ink hover:bg-surface-alt" data-hoje>Hoje</Link>
              </span>
            </div>
          )}
          {/* `isolate`: as camadas do Leaflet (z-index alto) não passam por cima do menu e dos avisos do sistema */}
          <div ref={areaMapa} className={cn("isolate flex flex-col min-w-0 scroll-mt-4 bg-white", telaCheia ? "h-screen" : "h-[55vh] min-h-[20rem] max-h-[34rem] lg:max-h-none lg:h-[calc(100vh-17rem)]")} data-area-mapa>
            {rota && <BarraDaRota nome={nomes[rotaDe!] ?? ""} rota={rota} ordem={ordemRota} onOrdem={setOrdemRota} onFechar={() => verRota(null)} />}
            <div className="relative flex-1 min-h-0">
              <MapaLeaflet foraDaCidade={foraDaCidade} rota={linhas} tecnicos={rota ? noMapa.filter((t) => t.id === rotaDe) : noMapa} atividades={pinos} empresa={empresa} fotos={fotos} nomes={nomes} agora={agora} selecionado={selecionado} enquadrar={enquadrar} tamanho={tamanho} onSelecionar={setSelecionado} />
              <button type="button" onClick={alternarTelaCheia} className="absolute top-2.5 right-2.5 z-[1000] inline-flex items-center gap-1.5 rounded-lg bg-white/95 border border-surface-border px-2.5 py-1.5 text-xs font-semibold text-ink shadow-sm hover:bg-white" data-mapa-tela-cheia aria-pressed={telaCheia}>
                {telaCheia ? <Minimize className="w-4 h-4" aria-hidden /> : <Maximize className="w-4 h-4" aria-hidden />} {telaCheia ? "Sair da tela cheia" : "Tela cheia"}
              </button>
            </div>
          </div>
          {/* A legenda das situações: as mesmas cores da Linha do tempo */}
          <p className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 px-3 py-2 border-t border-surface-border text-xs text-ink-muted" data-legenda-situacoes>
            {empresa && <span className="inline-flex items-center gap-1.5" data-legenda-empresa><Building2 className="w-3.5 h-3.5 text-ink" aria-hidden />Empresa</span>}
            {SITUACOES.map((s) => (
              <span key={s} className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-full" style={estiloSituacao(s)} aria-hidden />{ROTULO_SITUACAO[s]}</span>
            ))}
            {emAtraso.length > 0 && <span className="inline-flex items-center gap-1.5" data-legenda-atraso><span className="w-3 h-3 rounded-full bg-white ring-2 ring-atrasado" aria-hidden />Em atraso</span>}
          </p>
        </section>

        <aside className="min-w-0 space-y-4 lg:max-h-[calc(100vh-13rem)] lg:overflow-y-auto" aria-label="Colaboradores" data-lista-tecnicos>
          <section className="bg-white rounded-card border border-surface-border">
            <h2 className="px-4 pt-3 pb-2 text-sm font-bold text-ink">No mapa <span className="font-medium text-ink-muted" data-total-no-mapa>· {noMapa.length}</span></h2>
            {perto && (
              <p className={cn("px-4 pb-2 text-xs flex flex-wrap items-center gap-x-2", ponto ? "text-ink-muted" : "text-atrasado-texto")} data-perto-da-os={perto.osId} role={ponto ? undefined : "alert"}>
                {ponto ? <>Quem pode ir à {perto.rotulo}, do mais perto ao mais longe. <Dica texto={AJUDA_QUEM_PODE_IR} rotulo="Quem pode ir" lado="esquerda" /></> : <>A {perto.rotulo} não tem posição no cadastro do local. Preencha o endereço do local.</>}
                <Link href={`/ordens/${perto.osId}`} prefetch={false} className="text-acento hover:underline">Voltar para a OS</Link>
                <Link href="/mapa" prefetch={false} className="text-acento hover:underline">Limpar</Link>
              </p>
            )}
            {dados.rastreio && noMapa.length === 0 && (
              <PrimeiraVez compacto frase="Nenhuma posição recebida." texto="Ela chega quando o colaborador abre o app." data-sem-posicoes />
            )}
            <ul className="divide-y divide-surface-border">
              {noMapa.map((t) => {
                const idade = frescor(t.posicao.registradoEm, agora);
                const foto = fotos[t.id];
                return (
                  <li key={t.id}>
                    {t.id === primeiroDosDemais && <p className="px-4 py-1.5 bg-surface-alt text-xs font-semibold text-ink-muted" data-demais-tecnicos>Demais colaboradores</p>}
                    <button type="button" onClick={() => escolher(t.id)} aria-pressed={selecionado === t.id} data-tecnico-no-mapa={t.id} data-frescor={idade}
                      className={cn("w-full text-left px-4 py-3 flex gap-3 touch-target hover:bg-surface-alt", selecionado === t.id && "bg-acento-claro", idade === "antiga" && "opacity-70")}>
                      <span className={cn("flex items-center justify-center w-9 h-9 rounded-full border-2 text-xs font-bold shrink-0 overflow-hidden", PONTO[idade])} aria-hidden>
                        {foto ? <img src={foto} alt="" className="w-full h-full object-cover" /> : iniciais(t.nome)}
                      </span>
                      <span className="min-w-0 flex-1 text-sm">
                        <span className="block font-semibold text-ink truncate">{t.nome}</span>
                        <span className="block text-xs text-ink-muted" data-visto>{textoVisto(t.posicao.registradoEm, agora)}</span>
                        {ponto && <span className="block text-xs font-semibold text-ink" data-distancia-da-os>{textoDistancia(ponto, t.posicao)}</span>}
                        {ponto && <QuemPodeIr candidato={candidatos[t.id]} tipo={ponto.tipoOs?.nome} />}
                        <span className="block text-xs truncate"><LinhaOs os={t.os} semLink /></span>
                        <AndamentoDoTecnico os={t.os} className="flex" />
                      </span>
                      <span className="text-xs text-ink-muted shrink-0" title="Bateria" data-bateria>{textoBateria(t.posicao.bateria)}</span>
                    </button>
                    {selecionado === t.id && <div className="pl-16 pr-4 pb-3 bg-acento-claro">{botaoRota(t.id)}</div>}
                  </li>
                );
              })}
            </ul>
            {noMapa.length > 0 && (
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 border-t border-surface-border text-xs text-ink-muted" data-legenda-frescor>
                {LEGENDA.map(({ idade, texto }) => (
                  <span key={idade} className="inline-flex items-center gap-1.5"><span className={cn("w-3 h-3 rounded-full border-2", PONTO[idade])} aria-hidden /> {texto}</span>
                ))}
              </p>
            )}
          </section>

          {dados.rastreio && semPosicao.length > 0 && (
            <section className="bg-white rounded-card border border-surface-border" data-sem-localizacao>
              <h2 className="px-4 pt-3 pb-2 text-sm font-bold text-ink">
                Sem localização <span className="font-medium text-ink-muted" data-total-sem-localizacao>· {semPosicao.length}</span>{" "}
                <Dica texto={AJUDA_SEM_LOCALIZACAO} rotulo="Sem localização" lado="esquerda" />
              </h2>
              <ul className="divide-y divide-surface-border">
                {semPosicao.map((t) => (
                  <li key={t.id} className="px-4 py-2.5 text-sm" data-tecnico-sem-posicao={t.id}>
                    <span className="block font-medium text-ink truncate">{t.nome}</span>
                    {t.semPosicao && <span className="block text-xs text-ink-muted" data-motivo-sem-posicao={t.semPosicao}>{ROTULO_SEM_POSICAO[t.semPosicao]}</span>}
                    {ponto && <QuemPodeIr candidato={candidatos[t.id]} tipo={ponto.tipoOs?.nome} />}
                    {t.os && <span className="block text-xs truncate"><LinhaOs os={t.os} /></span>}
                    <AndamentoDoTecnico os={t.os} className="flex" />
                    {botaoRota(t.id)}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {foraDoExpediente.length > 0 && (
            <section className="bg-white rounded-card border border-surface-border" data-fora-do-expediente>
              <h2 className="px-4 pt-3 pb-2 text-sm font-bold text-ink">
                Fora do expediente <span className="font-medium text-ink-muted" data-total-fora>· {foraDoExpediente.length}</span>{" "}
                <Dica texto={AJUDA_FORA} rotulo="Fora do expediente" lado="esquerda" />
              </h2>
              <ul className="divide-y divide-surface-border">
                {foraDoExpediente.map((t) => (
                  <li key={t.id} className="px-4 py-2.5 text-sm" data-tecnico-fora={t.id}>
                    <span className="block font-medium text-ink truncate">{t.nome}</span>
                    <span className="block text-xs text-ink-muted first-letter:uppercase">{t.fora}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {dia && (
            <section className="bg-white rounded-card border border-surface-border" data-atividades-do-dia>
              <h2 className="px-4 pt-3 pb-2 text-sm font-bold text-ink">
                Atividades do dia <span className="font-medium text-ink-muted" data-total-atividades>· {atividadesFiltradas.length}</span>
                {pinos.length !== atividadesFiltradas.length && <span className="font-medium text-ink-muted"> ({pinos.length} no mapa)</span>}
              </h2>
              {(emAtraso.length > 0 || atraso.outrosDias > 0) && (
                <p className="px-4 pb-2 text-xs flex flex-wrap items-center gap-x-3 gap-y-1" data-atraso-do-dia>
                  {emAtraso.length > 0 && <Link href={hrefDoAtraso(dia === hoje ? "PASSOU_HORARIO" : "ATRASADA", dia)} prefetch={false} className="font-semibold text-atrasado-texto hover:underline" data-ver-atraso>{ROTULO_ATRASO[dia === hoje ? "PASSOU_HORARIO" : "ATRASADA"]}: {emAtraso.length}</Link>}
                  {atraso.outrosDias > 0 && <Link href={hrefDoAtraso("ATRASADA")} prefetch={false} className="font-semibold text-atrasado-texto hover:underline" data-atrasadas-outros-dias>Atrasadas de outros dias: {atraso.outrosDias}</Link>}
                </p>
              )}
              {atividadesFiltradas.length === 0 && <SemResultado compacto periodo frase="Nenhuma atividade neste dia." texto="Escolha outro dia." data-sem-atividades />}
              {cidadeErrada.length > 0 && (
                <div data-fora-da-cidade>
                  <h3 className="px-4 pb-1 text-xs font-semibold text-atrasado-texto uppercase tracking-wider flex items-center gap-1">Ponto fora da cidade · {cidadeErrada.length} <Dica texto={AJUDA_FORA_DA_CIDADE} rotulo="Ponto fora da cidade" lado="esquerda" /></h3>
                  <ul className="divide-y divide-surface-border">
                    {cidadeErrada.map((a) => (
                      <li key={a.id} data-atividade-fora-da-cidade={a.id}>
                        <Link href={`/ordens/${a.osId}`} className="block px-4 py-2 text-sm hover:bg-surface-alt">
                          <span className="block truncate">{rotuloDaOs(a.numero)} · {a.cliente}</span>
                          <span className="block text-xs text-ink-muted">Cadastro em {foraDaCidade[a.id].cidade}, ponto a {foraDaCidade[a.id].km} km</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {semEndereco.length > 0 && (
                <>
                  <h3 className="px-4 pb-1 text-xs font-semibold text-ink-muted uppercase tracking-wider flex items-center gap-1">Sem endereço no mapa · {semEndereco.length} <Dica texto={AJUDA_SEM_ENDERECO} rotulo="Sem endereço no mapa" lado="esquerda" /></h3>
                  <ul className="divide-y divide-surface-border">
                    {semEndereco.map((a) => (
                      <li key={a.id} data-atividade-sem-endereco={a.id}>
                        <Link href={`/ordens/${a.osId}`} className="px-4 py-2 flex items-center gap-2 text-sm hover:bg-surface-alt">
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={estiloSituacao(a.situacao)} aria-hidden />
                          <span className="min-w-0 flex-1 truncate">{rotuloDaOs(a.numero)} · {a.cliente}</span>
                          <span className="text-xs text-ink-muted shrink-0">{a.desde ? `desde ${a.desde}` : a.inicio && !a.semHorario ? horaBR(a.inicio) : "sem horário"}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}

