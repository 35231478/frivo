"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2, ChevronLeft, ChevronRight, Filter, Maximize, Maximize2, MapPinOff, Minimize, Plus, RefreshCw, Route } from "lucide-react";
import { cn, iniciais } from "@/lib/utils";
import { BOTAO_SECUNDARIO, BotaoNovo, MaisAcoes } from "@/components/listagem/cabecalho-lista";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { InputData } from "@/components/ui/input-data";
import { OtimizadorRotas } from "@/components/atividades/otimizador-rotas";
import { AndamentoDoTecnico, LinhaOs } from "@/components/mapa/cartao-posicao";
import type { AtividadeNoMapa, EmpresaNoMapa, TecnicoComPosicao } from "@/components/mapa/mapa-leaflet";
import { horaBR, instanteBR } from "@/lib/fuso";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { frescor, ordenarParaLista, textoBateria, textoVisto, type Frescor, type RespostaMapa } from "@/lib/tecnico/posicao";
import { ROTULO_SITUACAO, SITUACOES, estiloSituacao } from "@/lib/operacao/situacao";
import type { AtividadeDoDia, EquipeDaOperacao, TecnicoDaOperacao } from "@/lib/operacao/atividades-do-dia-server";
import { ordenarPorDistancia, textoDistancia, type PontoDaOs } from "@/lib/operacao/mais-perto";

/**
 * De quanto em quanto tempo a tela busca as posições de novo. Hoje as posições chegam em momentos-chave
 * (app web), então 1 minuto sobra. Com o app nativo enviando em segundo plano, o "ao vivo" é só
 * baixar este número (ou trocar por um canal de eventos) — o resto da tela não muda.
 */
export const INTERVALO_ATUALIZACAO_MS = 60_000;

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
const AJUDA_SEM_LOCALIZACAO = "Ainda não enviaram posição: app fechado, localização bloqueada ou sem acesso ao app.";
const AJUDA_SEM_ENDERECO = "O local da OS não tem coordenadas. Preencha o endereço do local do cliente para a atividade aparecer no mapa.";

const LEGENDA: { idade: Frescor; texto: string }[] = [
  { idade: "atual", texto: "Até 15 min" },
  { idade: "recente", texto: "Até 3 h" },
  { idade: "antiga", texto: "Mais antiga" },
];

interface Filtros { tecnico: string; equipe: string; tipo: string; situacao: string }
const SEM_FILTRO: Filtros = { tecnico: "", equipe: "", tipo: "", situacao: "" };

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
export function MapaClient({ inicial, podeConfigurar, podeCriar = false, dia, hoje, atividades = [], tecnicos = [], equipes = [], tiposOs = [], perto = null, empresa = null }: {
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
  const [filtros, setFiltros] = useState<Filtros>(SEM_FILTRO);
  const [verFiltros, setVerFiltros] = useState(false);
  const [otimizador, setOtimizador] = useState(false);
  const [telaCheia, setTelaCheia] = useState(false);
  const [tamanho, setTamanho] = useState(0);
  const areaMapa = useRef<HTMLDivElement>(null);
  const diaAtual = dia ?? hoje ?? inicial.geradoEm.slice(0, 10);
  /** Escolher na lista leva o mapa ao técnico — e, no celular (lista abaixo do mapa), traz o mapa para a tela */
  const escolher = useCallback((id: string) => {
    setSelecionado(id);
    areaMapa.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, []);

  const atualizar = useCallback(async () => {
    setAtualizando(true);
    // As atividades do dia vêm com a página: buscar de novo é o mesmo que recarregar os dados dela
    if (dia) router.refresh();
    try {
      const r = await fetch("/api/mapa/posicoes", { cache: "no-store" });
      if (!r.ok) throw new Error(String(r.status));
      setDados(await r.json());
      setFalhou(false);
    } catch {
      setFalhou(true); // fica o que já estava na tela, com o horário de quando foi buscado
    } finally {
      setAgora(Date.now());
      setAtualizando(false);
    }
  }, [dia, router]);

  useEffect(() => {
    const visivel = () => document.visibilityState === "visible";
    const busca = setInterval(() => { if (visivel()) void atualizar(); }, INTERVALO_ATUALIZACAO_MS);
    const relogio = setInterval(() => setAgora(Date.now()), 30_000);
    const aoVoltar = () => { if (visivel()) void atualizar(); };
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
  const atividadesFiltradas = useMemo(() => atividades.filter((a) =>
    (!filtros.tecnico && !filtros.equipe ? true : a.tecnicoIds.some(tecnicoPassa))
    && (!filtros.tipo || a.tipoOs?.id === filtros.tipo) && (!filtros.situacao || a.situacao === filtros.situacao)), [atividades, filtros, tecnicoPassa]);
  const pinos = useMemo(() => atividadesFiltradas.filter(temCoordenada).map((a): AtividadeNoMapa => ({ ...a, lat: a.unidade!.lat!, lng: a.unidade!.lng! })), [atividadesFiltradas]);
  const semEndereco = useMemo(() => atividadesFiltradas.filter((a) => !temCoordenada(a)), [atividadesFiltradas]);

  const lista = useMemo(() => ordenarParaLista(dados.tecnicos).filter((t) => tecnicoPassa(t.id)), [dados.tecnicos, tecnicoPassa]);
  const ponto = perto && !("semPosicao" in perto) ? perto : null;
  const noMapa = useMemo(() => {
    const com = lista.filter((t): t is TecnicoComPosicao => !!t.posicao);
    return ponto ? ordenarPorDistancia(com, ponto) : com;
  }, [lista, ponto]);
  const semPosicao = useMemo(() => lista.filter((t) => !t.posicao), [lista]);
  const fotos = useMemo(() => Object.fromEntries(tecnicos.map((t) => [t.id, t.foto])), [tecnicos]);
  const nomes = useMemo(() => Object.fromEntries(tecnicos.map((t) => [t.id, t.nome])), [tecnicos]);
  const filtrosAtivos = Object.values(filtros).filter(Boolean).length;
  const novaAtividade = () => {
    const [a, m, d] = diaAtual.split("-").map(Number);
    return `/ordens/nova?${new URLSearchParams({ agendarPara: instanteBR(a, m - 1, d, 8, 0).toISOString() })}`;
  };

  return (
    <div className="space-y-4" data-mapa-tecnicos data-rastreio={dados.rastreio ? "ligado" : "desligado"} data-dia={diaAtual}>
      {/* No celular: o título e os três botões numa linha (Filtros, três pontos e Nova), como em docs/padrao-celular.md */}
      <header className="lg:hidden space-y-1" data-topo-mapa-celular>
        <div className="flex items-center gap-2">
          <h1 className="page-title min-w-0 truncate">Mapa</h1>
          <div className="ml-auto flex items-center gap-2">
            <button type="button" onClick={() => setVerFiltros((v) => !v)} aria-expanded={verFiltros} className={BOTAO_SECUNDARIO} data-filtros-celular>
              <Filter className="w-4 h-4" aria-hidden /> Filtros{filtrosAtivos ? ` (${filtrosAtivos})` : ""}
            </button>
            <MaisAcoes acoes={[
              ...(noMapa.length > 0 || pinos.length > 0 ? [{ id: "enquadrar", rotulo: "Enquadrar todos", icone: Maximize2, onClick: () => { setSelecionado(null); setEnquadrar((n) => n + 1); } }] : []),
              { id: "atualizar", rotulo: "Atualizar", icone: RefreshCw, onClick: atualizar, desabilitado: atualizando ? "Atualizando" : null },
              ...(dia ? [{ id: "otimizador", rotulo: "Otimizador de rotas", icone: Route, onClick: () => setOtimizador(true) }] : []),
            ]} />
            {podeCriar && <BotaoNovo rotulo="Nova atividade" curto="Nova" href={novaAtividade()} dados={{ "data-nova-celular": "" }} />}
          </div>
        </div>
        <p className="text-xs text-ink-muted">{falhou ? "Sem conexão · " : ""}Última posição conhecida, atualizada às {horaBR(dados.geradoEm)}.</p>
      </header>
      <header className="max-lg:hidden lg:!mt-0 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold text-ink tracking-tight">Mapa</h1>
          <p className="text-sm text-ink-muted mt-1">Última posição conhecida de cada técnico. Não é tempo real.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 whitespace-nowrap">
          <span className="text-xs text-ink-muted w-full sm:w-auto" data-atualizado-as>{falhou ? "Sem conexão · " : ""}Atualizado às {horaBR(dados.geradoEm)}</span>
          {dia && <Button variant="outline" size="sm" onClick={() => setOtimizador(true)} title="Otimizador de rotas" data-otimizador><Route className="w-4 h-4" aria-hidden /> Otimizador</Button>}
          <Button variant="outline" size="sm" onClick={() => setVerFiltros((v) => !v)} aria-expanded={verFiltros} data-abrir-filtros>
            <Filter className="w-4 h-4" /> Filtros{filtrosAtivos ? ` (${filtrosAtivos})` : ""}
          </Button>
          {(noMapa.length > 0 || pinos.length > 0) && <Button variant="outline" size="sm" onClick={() => { setSelecionado(null); setEnquadrar((n) => n + 1); }} data-enquadrar><Maximize2 className="w-4 h-4" /> Enquadrar todos</Button>}
          <Button variant="outline" size="sm" onClick={atualizar} disabled={atualizando} data-atualizar-mapa><RefreshCw className={cn("w-4 h-4", atualizando && "animate-spin")} /> Atualizar</Button>
          {podeCriar && (
            <Link href={novaAtividade()} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary-500 text-white text-sm font-semibold hover:bg-primary-600" data-nova-atividade>
              <Plus className="w-4 h-4" aria-hidden /> Nova atividade
            </Link>
          )}
        </div>
      </header>

      {dia && <OtimizadorRotas colaboradores={tecnicos.map((t) => ({ value: t.id, label: t.nome }))} aberto={otimizador} onFechar={() => setOtimizador(false)} diaInicial={dia} />}

      {!dados.rastreio && (
        <div className="rounded-card bg-white border border-surface-border p-4 flex items-start gap-3" data-rastreio-desligado>
          <MapPinOff className="w-5 h-5 text-ink-subtle shrink-0 mt-0.5" aria-hidden />
          <div className="text-sm">
            <p className="font-semibold text-ink">O rastreamento está desligado</p>
            <p className="text-ink-muted mt-0.5">Nenhuma posição é capturada.</p>
            {/* MAP-02: o aviso de dado pessoal é para quem pode ligar o rastreamento */}
            {podeConfigurar && (
              <>
                <p className="text-ink-muted mt-0.5" data-aviso-lgpd-mapa>Localização é dado pessoal: ligue só com o consentimento dos técnicos.</p>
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
              <span className="ml-auto flex items-center gap-1.5">
                <Link href={`?dia=${somarDia(dia, -1)}`} aria-label="Dia anterior" title="Dia anterior" className="alvo-44 max-lg:p-2.5 p-1.5 rounded-lg border border-surface-border hover:bg-surface-alt" data-dia-anterior><ChevronLeft className="w-4 h-4" aria-hidden /></Link>
                <Link href={`?dia=${somarDia(dia, 1)}`} aria-label="Próximo dia" title="Próximo dia" className="alvo-44 max-lg:p-2.5 p-1.5 rounded-lg border border-surface-border hover:bg-surface-alt" data-dia-seguinte><ChevronRight className="w-4 h-4" aria-hidden /></Link>
                <Link href={`?dia=${hoje ?? dia}`} className="inline-flex items-center px-3 py-1 rounded-lg border border-surface-border text-sm font-semibold text-ink hover:bg-surface-alt" data-hoje>Hoje</Link>
              </span>
            </div>
          )}
          {verFiltros && (
            <div className="px-3 py-2 border-b border-surface-border flex flex-wrap items-center gap-2" data-filtros>
              <FiltroSelect rotulo="Técnico" valor={filtros.tecnico} onChange={(v) => setFiltros((f) => ({ ...f, tecnico: v }))} opcoes={tecnicos.map((t) => ({ value: t.id, label: t.nome }))} />
              <FiltroSelect rotulo="Equipe" valor={filtros.equipe} onChange={(v) => setFiltros((f) => ({ ...f, equipe: v }))} opcoes={equipes.map((e) => ({ value: e.id, label: e.nome }))} />
              <FiltroSelect rotulo="Tipo de OS" valor={filtros.tipo} onChange={(v) => setFiltros((f) => ({ ...f, tipo: v }))} opcoes={tiposOs.map((t) => ({ value: t.id, label: t.nome }))} />
              <FiltroSelect rotulo="Situação" valor={filtros.situacao} onChange={(v) => setFiltros((f) => ({ ...f, situacao: v }))} opcoes={SITUACOES.map((s) => ({ value: s, label: ROTULO_SITUACAO[s] }))} />
              {filtrosAtivos > 0 && <button type="button" className="text-sm font-semibold text-acento-hover hover:underline" onClick={() => setFiltros(SEM_FILTRO)} data-limpar-filtros>Limpar filtros</button>}
            </div>
          )}
          {/* `isolate`: as camadas do Leaflet (z-index alto) não passam por cima do menu e dos avisos do sistema */}
          <div ref={areaMapa} className={cn("relative isolate min-w-0 scroll-mt-4 bg-white", telaCheia ? "h-screen" : "h-[55vh] min-h-[20rem] max-h-[34rem] lg:max-h-none lg:h-[calc(100vh-17rem)]")} data-area-mapa>
            <MapaLeaflet tecnicos={noMapa} atividades={pinos} empresa={empresa} fotos={fotos} nomes={nomes} agora={agora} selecionado={selecionado} enquadrar={enquadrar} tamanho={tamanho} onSelecionar={setSelecionado} />
            <button type="button" onClick={alternarTelaCheia} className="absolute top-2.5 right-2.5 z-[1000] inline-flex items-center gap-1.5 rounded-lg bg-white/95 border border-surface-border px-2.5 py-1.5 text-xs font-semibold text-ink shadow-sm hover:bg-white" data-tela-cheia aria-pressed={telaCheia}>
              {telaCheia ? <Minimize className="w-4 h-4" aria-hidden /> : <Maximize className="w-4 h-4" aria-hidden />} {telaCheia ? "Sair da tela cheia" : "Tela cheia"}
            </button>
          </div>
          {/* A legenda das situações: as mesmas cores da Linha do tempo */}
          <p className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 px-3 py-2 border-t border-surface-border text-xs text-ink-muted" data-legenda-situacoes>
            {empresa && <span className="inline-flex items-center gap-1.5" data-legenda-empresa><Building2 className="w-3.5 h-3.5 text-ink" aria-hidden />Empresa</span>}
            {SITUACOES.map((s) => (
              <span key={s} className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-full" style={estiloSituacao(s)} aria-hidden />{ROTULO_SITUACAO[s]}</span>
            ))}
          </p>
        </section>

        <aside className="min-w-0 space-y-4 lg:max-h-[calc(100vh-13rem)] lg:overflow-y-auto" aria-label="Técnicos" data-lista-tecnicos>
          <section className="bg-white rounded-card border border-surface-border">
            <h2 className="px-4 pt-3 pb-2 text-sm font-bold text-ink">No mapa <span className="font-medium text-ink-muted" data-total-no-mapa>· {noMapa.length}</span></h2>
            {perto && (
              <p className={cn("px-4 pb-2 text-xs flex flex-wrap items-center gap-x-2", ponto ? "text-ink-muted" : "text-atrasado-texto")} data-perto-da-os={perto.osId} role={ponto ? undefined : "alert"}>
                {ponto ? <>Do mais perto ao mais longe da {perto.rotulo}.</> : <>A {perto.rotulo} não tem posição no cadastro do local. Preencha o endereço do local.</>}
                <Link href={`/ordens/${perto.osId}`} prefetch={false} className="text-acento hover:underline">Voltar para a OS</Link>
                <Link href="/mapa" prefetch={false} className="text-acento hover:underline">Limpar</Link>
              </p>
            )}
            {dados.rastreio && noMapa.length === 0 && (
              <p className="px-4 pb-4 text-sm text-ink-muted" data-sem-posicoes>Nenhuma posição recebida ainda. Ela chega quando o técnico abre o app.</p>
            )}
            <ul className="divide-y divide-surface-border">
              {noMapa.map((t) => {
                const idade = frescor(t.posicao.registradoEm, agora);
                const foto = fotos[t.id];
                return (
                  <li key={t.id}>
                    <button type="button" onClick={() => escolher(t.id)} aria-pressed={selecionado === t.id} data-tecnico-no-mapa={t.id} data-frescor={idade}
                      className={cn("w-full text-left px-4 py-3 flex gap-3 touch-target hover:bg-surface-alt", selecionado === t.id && "bg-acento-claro", idade === "antiga" && "opacity-70")}>
                      <span className={cn("flex items-center justify-center w-9 h-9 rounded-full border-2 text-xs font-bold shrink-0 overflow-hidden", PONTO[idade])} aria-hidden>
                        {foto ? <img src={foto} alt="" className="w-full h-full object-cover" /> : iniciais(t.nome)}
                      </span>
                      <span className="min-w-0 flex-1 text-sm">
                        <span className="block font-semibold text-ink truncate">{t.nome}</span>
                        <span className="block text-xs text-ink-muted" data-visto>{textoVisto(t.posicao.registradoEm, agora)}</span>
                        {ponto && <span className="block text-xs font-semibold text-ink" data-distancia-da-os>{textoDistancia(ponto, t.posicao)}</span>}
                        <span className="block text-xs truncate"><LinhaOs os={t.os} semLink /></span>
                        <AndamentoDoTecnico os={t.os} className="flex" />
                      </span>
                      <span className="text-xs text-ink-muted shrink-0" title="Bateria" data-bateria>{textoBateria(t.posicao.bateria)}</span>
                    </button>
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
                    {t.os && <span className="block text-xs truncate"><LinhaOs os={t.os} /></span>}
                    <AndamentoDoTecnico os={t.os} className="flex" />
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
              {atividadesFiltradas.length === 0 && <p className="px-4 pb-3 text-sm text-ink-muted" data-sem-atividades>Nenhuma atividade neste dia.</p>}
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

function FiltroSelect({ rotulo, valor, onChange, opcoes }: { rotulo: string; valor: string; onChange: (v: string) => void; opcoes: { value: string; label: string }[] }) {
  return (
    <select aria-label={rotulo} value={valor} onChange={(e) => onChange(e.target.value)} data-filtro={rotulo}
      className={cn("h-8 rounded-lg border border-surface-border bg-white px-2 text-sm max-w-[13rem]", valor ? "text-ink font-medium" : "text-ink-muted")}>
      <option value="">{rotulo}</option>
      {opcoes.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}
