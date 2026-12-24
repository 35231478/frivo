"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRightLeft, Camera, CheckCheck, MessageCircle, Search, X } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { cn } from "@/lib/utils";
import { Dica } from "@/components/ui/dica";
import { ConversaEscritorio, type AlvoConversa, type ResumoConversa } from "@/components/chat/conversa-escritorio";
import { useNovidades } from "@/components/chat/use-novidades";
import { LinhaSituacao, PontoPresenca, useAgora } from "@/components/chat/situacao-tecnico";
import { aguardandoTecnico, LEGENDA_SITUACAO, type EstadoTecnico } from "@/lib/chat/presenca";
import { URL_NOVIDADES_ESCRITORIO } from "@/lib/chat/novidades-cliente";
import { DivisoriaLista, useLarguraLista } from "@/components/chat/largura-lista";
import {
  filtrarConversas, horaDaLista, iniciais, textoDaUltima, urlConversaEscritorio, urlConversaPessoa, urlConversaSetor, type ConversaResumo, type PessoaResumo,
} from "@/lib/chat/regras";
import { PrimeiraVez, SemResultado, ErroAoCarregar } from "@/components/ui/sem-dado";

type SemConversa = { osId: string; osNumero: string; cliente: string };
type Visao = "pessoas" | "os";
/** CHAT-2 (PR B): um setor que quem vê atende (os chips da lista) e para onde se transfere */
type SetorDaLista = { id: string; nome: string; ativo: boolean; naoLidas: number };
type Destino = { id: string; nome: string };
const MOTIVO_MAX = 200;
const NOME_PRINCIPAL = "Escritório";
const AJUDA_TRANSFERIR = "Passa a conversa para outro setor ou de volta ao escritório; as mensagens antigas ficam onde estão. Quem atende o setor de destino é avisado no celular.";
const AJUDA_SETORES = "Escritório: a conversa de sempre. Cada setor (Financeiro, RH…) é uma fila à parte, que só quem atende o setor e o administrador veem.";

const AJUDA = "Pessoas: a conversa com cada técnico, com e sem OS. OS: uma conversa por OS, com todos os envolvidos; o cliente não vê.";

/**
 * CHAT-1 — a tela Conversas do escritório (estilo WhatsApp Web), com a chave "Pessoas | OS":
 *  - Pessoas (padrão, para quem tem a permissão "Conversas"): à esquerda os técnicos (foto ou iniciais, nome, última
 *    mensagem, hora e não lidas; não lidas primeiro); à direita a conversa com a pessoa, com a etiqueta da OS de cada
 *    grupo de mensagens e o seletor de OS acima do campo de texto;
 *  - OS: uma conversa por OS (nº, cliente, técnicos), como antes.
 * No celular, uma coisa de cada vez (a lista; tocar abre; voltar). A conversa aberta fica no endereço (?pessoa= ou ?os=),
 * para o push e o sino.
 */
export function ConversasEscritorio({ pessoaInicial, osInicial, podeEscrever, podeConversas, podeEnviarConversas, setorInicial = null, podeVerOs = true, abas = null }: {
  pessoaInicial: string | null; osInicial: string | null; podeEscrever: boolean; podeConversas: boolean; podeEnviarConversas: boolean;
  /** Varredura do chat: vê OS? (sem isso, a visão por OS não aparece — ela pede "OS › Visualizar") */
  podeVerOs?: boolean;
  /** CHAT-2 (PR B): o setor aberto (o push de quem atende traz ?setor=) */
  setorInicial?: string | null;
  /** Junção de 16/12: a barra de abas Atendimento | Conversas, logo abaixo do título */
  abas?: React.ReactNode;
}) {
  const router = useRouter();
  const [visao, setVisao] = useState<Visao>(osInicial || !podeConversas ? "os" : "pessoas");
  const [setor, setSetor] = useState<string | null>(podeConversas && !osInicial ? setorInicial : null);
  const [setores, setSetores] = useState<SetorDaLista[]>([]);
  const [destinos, setDestinos] = useState<Destino[]>([]);
  // Varredura do chat: o nome da conversa principal que a empresa deu (o aviso de transferência já usava; o chip, não)
  const [nomePrincipal, setNomePrincipal] = useState(NOME_PRINCIPAL);
  const [transferindo, setTransferindo] = useState(false);
  // Muda depois de transferir: a conversa aberta relê (o aviso aparece)
  const [versao, setVersao] = useState(0);
  const [aberta, setAberta] = useState<AlvoConversa | null>(
    osInicial ? { tipo: "os", osId: osInicial } : pessoaInicial && podeConversas ? { tipo: "pessoa", usuarioId: pessoaInicial, setorId: setorInicial } : null);
  const [conversas, setConversas] = useState<ConversaResumo[] | null>(null);
  const [pessoas, setPessoas] = useState<PessoaResumo[] | null>(null);
  const [semConversa, setSemConversa] = useState<SemConversa[]>([]);
  const [busca, setBusca] = useState("");
  const [soNaoLidas, setSoNaoLidas] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [resumo, setResumo] = useState<ResumoConversa | null>(null);
  // CHAT-1.2: a situação e a presença que o tempo real traz (mais nova que a da lista)
  const [estados, setEstados] = useState<Map<string, EstadoTecnico>>(() => new Map());
  const agora = useAgora();
  // PR 7 da varredura: a largura da lista no computador, que quem usa arrasta e o navegador lembra
  const larguraLista = useLarguraLista();
  // A conversa aberta está sendo lida: o contador dela fica zerado mesmo quando a lista chega depois dela
  const abertaRef = useRef(aberta);
  abertaRef.current = aberta;
  const chaveAberta = (a: AlvoConversa | null) => (a ? (a.tipo === "os" ? `os:${a.osId}` : `p:${a.usuarioId}${a.setorId ? `:${a.setorId}` : ""}`) : "");
  // Varredura do chat: com a tela aberta, o sino e o ícone do topo trocam só o endereço (?os=, ?pessoa=) — a tela segue
  // o endereço novo (antes, ficava na conversa de antes)
  const pedidoDaUrl = `${osInicial ?? ""}|${pessoaInicial ?? ""}|${setorInicial ?? ""}`;
  const pedidoDaUrlRef = useRef(pedidoDaUrl);
  useEffect(() => {
    if (pedidoDaUrlRef.current === pedidoDaUrl) return;
    pedidoDaUrlRef.current = pedidoDaUrl;
    const alvo: AlvoConversa | null = osInicial ? { tipo: "os", osId: osInicial }
      : pessoaInicial && podeConversas ? { tipo: "pessoa", usuarioId: pessoaInicial, setorId: setorInicial } : null;
    // o próprio clique na tela já trocou o endereço para o que está aberto: nada a fazer
    if (chaveAberta(alvo) === chaveAberta(abertaRef.current) && (alvo || !abertaRef.current)) return;
    const v: Visao = osInicial || !podeConversas ? "os" : "pessoas";
    const s = v === "pessoas" ? setorInicial : null;
    setVisao(v); setSetor(s); setAberta(alvo); setResumo(null);
  }, [pedidoDaUrl, osInicial, pessoaInicial, setorInicial, podeConversas]);

  const carregar = useCallback(async (v: Visao, q: string, s: string | null = null) => {
    const ps = new URLSearchParams();
    if (q.trim()) ps.set("busca", q.trim());
    if (v === "pessoas" && s) ps.set("setor", s);
    const qs = ps.toString() ? `?${ps}` : "";
    try {
      const r = await fetch(v === "pessoas" ? `/api/conversas/pessoas${qs}` : `/api/conversas${qs}`, { cache: "no-store" });
      const j = await r.json().catch(() => null);
      const a = abertaRef.current;
      if (v === "pessoas") {
        if (!r.ok || !Array.isArray(j?.pessoas)) { setErro(j?.erro ?? "Não foi possível carregar as conversas. Tente de novo."); setPessoas((c) => c ?? []); return; }
        setPessoas((j.pessoas as PessoaResumo[]).map((p) => (a?.tipo === "pessoa" && a.usuarioId === p.usuarioId && (a.setorId ?? null) === s ? { ...p, naoLidas: 0 } : p)));
        setSetores(Array.isArray(j.setores) ? j.setores : []);
        setDestinos(Array.isArray(j.destinos) ? j.destinos : []);
        if (typeof j.principal === "string" && j.principal.trim()) setNomePrincipal(j.principal);
      } else {
        if (!r.ok || !Array.isArray(j?.conversas)) { setErro(j?.erro ?? "Não foi possível carregar as conversas. Tente de novo."); setConversas((c) => c ?? []); return; }
        setConversas((j.conversas as ConversaResumo[]).map((c) => (a?.tipo === "os" && a.osId === c.osId ? { ...c, naoLidas: 0 } : c)));
        setSemConversa(j.semConversa ?? []);
      }
      setErro(null);
    } catch {
      setErro("Sem conexão: a lista não foi atualizada. Tente de novo.");
    }
  }, []);

  // A busca vai ao servidor (nome, nº de OS e cliente), com uma pausa de digitação
  useEffect(() => {
    const t = setTimeout(() => void carregar(visao, busca, setor), busca ? 300 : 0);
    return () => clearTimeout(t);
  }, [busca, visao, setor, carregar]);
  useNovidades(URL_NOVIDADES_ESCRITORIO, (r) => {
    if (r.tecnicos) setEstados(new Map(r.tecnicos.map((e) => [e.usuarioId, e])));
    if (r.mudou) void carregar(visao, busca, setor);
  });
  const estadoDe = (usuarioId: string, daLista?: EstadoTecnico | null) => estados.get(usuarioId) ?? daLista ?? null;

  function abrir(a: AlvoConversa | null, s: string | null = setor) {
    setAberta(a);
    setResumo(null);
    router.replace(!a ? (s ? `/conversas?setor=${encodeURIComponent(s)}` : "/conversas") : a.tipo === "os" ? urlConversaEscritorio(a.osId)
      : a.setorId ? urlConversaSetor(a.usuarioId, a.setorId) : urlConversaPessoa(a.usuarioId), { scroll: false });
  }
  function trocarVisao(v: Visao) {
    if (v === visao) return;
    setVisao(v); setBusca(""); setSoNaoLidas(false); setSetor(null); abrir(null, null);
  }
  /** CHAT-2 (PR B): a lista de outra conversa (a principal ou um setor que atende) */
  function trocarSetor(s: string | null) {
    if (s === setor) return;
    setSetor(s); setPessoas(null); setSoNaoLidas(false); abrir(null, s);
  }
  /** O atalho do aviso de transferência: a mesma pessoa, na conversa de destino (só a que quem vê acessa) */
  const podeAbrirConversa = (chave: string) => chave === "principal" || setores.some((x) => `setor:${x.id}` === chave);
  function abrirConversa(chave: string) {
    if (aberta?.tipo !== "pessoa" || !podeAbrirConversa(chave)) return;
    const s = chave === "principal" ? null : chave.slice(6);
    setSetor(s);
    abrir({ tipo: "pessoa", usuarioId: aberta.usuarioId, setorId: s }, s);
  }
  // Para onde a conversa aberta pode ir: a principal (se está num setor) e os setores ativos, menos o de agora
  const opcoesTransferir: Destino[] = aberta?.tipo === "pessoa"
    ? [...(aberta.setorId ? [{ id: "", nome: nomePrincipal }] : []), ...destinos.filter((d) => d.id !== aberta.setorId)] : [];

  const aoCarregar = useCallback((r: ResumoConversa) => {
    setResumo(r);
    if (r.tipo === "os") setConversas((l) => l?.map((x) => (x.osId === r.conversa.osId ? { ...r.conversa, naoLidas: 0 } : x)) ?? l);
    else setPessoas((l) => l?.map((x) => (x.usuarioId === r.pessoa.usuarioId ? { ...x, naoLidas: 0 } : x)) ?? l);
  }, []);

  const conversasVisiveis = useMemo(() => filtrarConversas(conversas ?? [], "", soNaoLidas), [conversas, soNaoLidas]);
  const pessoasVisiveis = useMemo(() => (pessoas ?? []).filter((p) => !soNaoLidas || p.naoLidas > 0), [pessoas, soNaoLidas]);
  const lista = visao === "pessoas" ? pessoas : conversas;

  // O cabeçalho da conversa aberta
  const cabecalho = (() => {
    if (!aberta) return null;
    if (aberta.tipo === "pessoa") {
      const p = pessoas?.find((x) => x.usuarioId === aberta.usuarioId);
      const nome = p?.nome ?? (resumo?.tipo === "pessoa" ? resumo.pessoa.nome : "");
      const estado = estadoDe(aberta.usuarioId, p?.estado ?? (resumo?.tipo === "pessoa" ? resumo.pessoa.estado : null));
      const nomeSetor = aberta.setorId ? setores.find((s) => s.id === aberta.setorId)?.nome ?? "Setor" : null;
      return {
        titulo: nome || "Conversa", sub: nomeSetor ? `Conversa com ${nomeSetor}` : "A OS de cada mensagem aparece na conversa", avatar: p?.avatar ?? (resumo?.tipo === "pessoa" ? resumo.pessoa.avatar : null), linkOs: null as string | null,
        estado, aguardando: aguardandoTecnico(p?.ultima),
      };
    }
    const c = conversas?.find((x) => x.osId === aberta.osId) ?? (resumo?.tipo === "os" ? resumo.conversa : null);
    return { titulo: `${c?.osNumero ?? "OS"}${c?.cliente ? ` · ${c.cliente}` : ""}`, sub: c?.tecnicos.length ? c.tecnicos.join(", ") : "Sem técnico na OS", avatar: null, linkOs: aberta.osId, estado: null, aguardando: false };
  })();

  return (
    <div className="space-y-3" data-conversas data-visao={visao}>
      <div className={cn("flex items-center justify-between gap-3 flex-wrap", aberta && "hidden lg:flex")}>
        <h1 className="page-title flex items-center gap-1.5">Conversas <Dica texto={AJUDA} rotulo="Conversas" lado="direita" /></h1>
        {podeConversas && podeVerOs && (
          <div className="inline-flex rounded-full border border-surface-border bg-white p-0.5" role="tablist" aria-label="Ver as conversas por">
            {([["pessoas", "Pessoas"], ["os", "OS"]] as const).map(([v, r]) => (
              <button key={v} type="button" role="tab" aria-selected={visao === v} onClick={() => trocarVisao(v)} data-visao-chave={v}
                className={cn("rounded-full px-4 py-1.5 text-sm font-semibold", visao === v ? "bg-primary-600 text-white" : "text-ink-muted")}>{r}</button>
            ))}
          </div>
        )}
      </div>
      {abas && <div className={cn(aberta && "hidden lg:block")}>{abas}</div>}
      <div className="card p-0 overflow-hidden grid grid-cols-1 lg:grid-cols-[var(--largura-lista)_minmax(0,1fr)] h-[calc(100dvh-11rem-var(--altura-abas,0px))] min-h-[28rem]" data-cartao-conversa=""
        style={{ "--largura-lista": `${larguraLista.largura}px` } as React.CSSProperties} data-largura-lista={larguraLista.largura}>
        {/* Lista */}
        <aside className={cn("relative flex flex-col min-h-0 border-r border-surface-border", aberta && "hidden lg:flex")} data-lista-conversas>
          <DivisoriaLista {...larguraLista} />
          <div className="p-3 space-y-2 border-b border-surface-border">
            {visao === "pessoas" && setores.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto -mx-1 px-1 pb-0.5" role="tablist" aria-label="Conversa" data-setores-lista>
                {[{ id: null as string | null, nome: nomePrincipal, ativo: true, naoLidas: 0 }, ...setores].map((s) => (
                  <button key={s.id ?? "principal"} type="button" role="tab" aria-selected={setor === s.id} onClick={() => trocarSetor(s.id)} data-setor-chip={s.id ?? "principal"}
                    className={cn("shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold border",
                      setor === s.id ? "bg-primary-600 text-white border-primary-600" : "bg-white text-ink-muted border-surface-border")}>
                    {s.nome}{!s.ativo && " · inativo"}
                    {s.naoLidas > 0 && <span className={cn("min-w-4 h-4 px-1 rounded-full text-[10px] leading-4 text-center", setor === s.id ? "bg-white text-primary-700" : "bg-primary-600 text-white")}
                      aria-label={s.naoLidas === 1 ? "1 conversa por ler" : `${s.naoLidas} conversas por ler`} data-setor-nao-lidas={s.naoLidas}>{s.naoLidas}</span>}
                  </button>
                ))}
                <span className="shrink-0"><Dica texto={AJUDA_SETORES} rotulo="Setores" lado="esquerda" /></span>
              </div>
            )}
            <label className="relative block">
              <Search className="w-4 h-4 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2" aria-hidden />
              <input value={busca} onChange={(e) => setBusca(e.target.value)} data-busca-conversas
                placeholder={visao === "pessoas" ? "Pesquisar nome, nº da OS ou cliente" : "Pesquisar OS, cliente ou técnico"} aria-label="Pesquisar conversa"
                className="w-full rounded-full border border-surface-border bg-surface-page pl-9 pr-8 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/40" />
              {busca && <button type="button" onClick={() => setBusca("")} aria-label="Limpar a pesquisa" className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-subtle"><X className="w-4 h-4" /></button>}
            </label>
            <div className="flex items-center gap-2">
              {([[false, "Todas"], [true, "Não lidas"]] as const).map(([v, r]) => (
                <button key={r} type="button" onClick={() => setSoNaoLidas(v)} aria-pressed={soNaoLidas === v} data-filtro-conversas={v ? "nao-lidas" : "todas"}
                  className={cn("rounded-full px-3 py-1 max-lg:min-h-11 text-xs font-semibold border", soNaoLidas === v ? "bg-primary-600 text-white border-primary-600" : "bg-white text-ink-muted border-surface-border")}>
                  {r}
                </button>
              ))}
              {visao === "pessoas" && <span className="ml-auto" data-legenda-situacao><Dica texto={LEGENDA_SITUACAO} rotulo="Situação e presença" lado="esquerda" /></span>}
            </div>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto">
            {erro && (
              <ErroAoCarregar compacto oque="as conversas" motivo={erro} onTentar={() => void carregar(visao, busca, setor)} />
            )}
            {lista === null ? (erro ? null : <p className="text-sm text-ink-muted p-4">Carregando…</p>)
              : visao === "pessoas" ? (
                !pessoasVisiveis.length ? (
                  soNaoLidas || busca
                    ? <SemResultado busca={busca} frase={soNaoLidas ? "Nenhuma conversa com mensagem por ler." : undefined} onLimpar={() => { setBusca(""); setSoNaoLidas(false); }} data-sem-conversas />
                    : <PrimeiraVez frase="Nenhum colaborador com acesso ao app." data-sem-conversas />
                ) : (
                  <ul>
                    {pessoasVisiveis.map((p) => {
                      const ativa = aberta?.tipo === "pessoa" && aberta.usuarioId === p.usuarioId;
                      return (
                        <li key={p.usuarioId}>
                          <button type="button" onClick={() => abrir({ tipo: "pessoa", usuarioId: p.usuarioId, setorId: setor })} data-pessoa-item={p.usuarioId} aria-current={ativa || undefined}
                            className={cn("w-full text-left px-3 py-2.5 flex gap-3 border-b border-surface-linha hover:bg-surface-alt", ativa && "bg-primary-50")}>
                            <span className="relative shrink-0 self-start">
                              {p.avatar
                                // eslint-disable-next-line @next/next/no-img-element
                                ? <img src={p.avatar} alt="" className="w-10 h-10 rounded-full object-cover" />
                                : <span className="w-10 h-10 rounded-full bg-primary-100 text-primary-700 inline-flex items-center justify-center text-sm font-bold" aria-hidden>{iniciais(p.nome)}</span>}
                              <PontoPresenca estado={estadoDe(p.usuarioId, p.estado)} agora={agora} />
                            </span>
                            <span className="flex-1 min-w-0">
                              <span className="flex items-baseline justify-between gap-2">
                                <span className="text-sm font-semibold text-ink truncate" title={p.nome} data-nome-conversa>{p.nome}</span>
                                {p.ultima && <span className={cn("shrink-0 text-[11px]", p.naoLidas ? "text-primary-700 font-semibold" : "text-ink-subtle")}>{horaDaLista(p.ultima.criadoEm)}</span>}
                              </span>
                              <LinhaSituacao estado={estadoDe(p.usuarioId, p.estado)} agora={agora} aguardando={aguardandoTecnico(p.ultima)} />
                              <span className="flex items-center justify-between gap-2">
                                <span className="text-xs text-ink-muted truncate inline-flex items-center gap-1" data-ultima>
                                  {p.ultima?.minha && <CheckCheck className="w-3.5 h-3.5 shrink-0 text-ink-subtle" aria-label="Mensagem minha" />}
                                  {p.ultima?.foto && <Camera className="w-3.5 h-3.5 shrink-0" aria-hidden />}
                                  {p.ultima?.osNumero && <span className="shrink-0 text-[11px] font-semibold text-ink-subtle">{p.ultima.osNumero}</span>}
                                  <span className="truncate">{p.ultima ? textoDaUltima(p.ultima) : "Sem mensagens ainda."}</span>
                                </span>
                                {p.naoLidas > 0 && (
                                  <span className="shrink-0 min-w-5 h-5 px-1.5 rounded-full bg-primary-600 text-white text-[11px] font-bold inline-flex items-center justify-center" data-nao-lidas={p.naoLidas}
                                    aria-label={p.naoLidas === 1 ? "1 mensagem não lida" : `${p.naoLidas} mensagens não lidas`}>{p.naoLidas}</span>
                                )}
                              </span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )
              ) : !conversasVisiveis.length && !semConversa.length ? (
                soNaoLidas || busca
                  ? <SemResultado busca={busca} frase={soNaoLidas ? "Nenhuma conversa com mensagem por ler." : undefined} onLimpar={() => { setBusca(""); setSoNaoLidas(false); }} data-sem-conversas />
                  : <PrimeiraVez frase="Nenhuma conversa iniciada." data-sem-conversas />
              ) : (
                <ul>
                  {conversasVisiveis.map((c) => {
                    const ativa = aberta?.tipo === "os" && aberta.osId === c.osId;
                    return (
                      <li key={c.osId}>
                        <button type="button" onClick={() => abrir({ tipo: "os", osId: c.osId })} data-conversa-item={c.osId} aria-current={ativa || undefined}
                          className={cn("w-full text-left px-3 py-2.5 flex gap-3 border-b border-surface-linha hover:bg-surface-alt", ativa && "bg-primary-50")}>
                          <span className="shrink-0 w-10 h-10 rounded-full bg-primary-100 text-primary-700 inline-flex items-center justify-center" aria-hidden><MessageCircle className="w-5 h-5" /></span>
                          <span className="flex-1 min-w-0">
                            <span className="flex items-baseline justify-between gap-2">
                              <span className="text-sm font-semibold text-ink truncate" title={`${c.osNumero} · ${c.cliente}`} data-nome-conversa>{c.osNumero} · {c.cliente}</span>
                              {c.ultima && <span className={cn("shrink-0 text-[11px]", c.naoLidas ? "text-primary-700 font-semibold" : "text-ink-subtle")}>{horaDaLista(c.ultima.criadoEm)}</span>}
                            </span>
                            {c.tecnicos.length > 0 && <span className="block text-[11px] text-ink-subtle truncate" title={c.tecnicos.join(", ")}>{c.tecnicos.join(", ")}</span>}
                            <span className="flex items-center justify-between gap-2">
                              <span className="text-xs text-ink-muted truncate inline-flex items-center gap-1" data-ultima>
                                {c.ultima?.minha && <CheckCheck className="w-3.5 h-3.5 shrink-0 text-ink-subtle" aria-label="Mensagem minha" />}
                                {c.ultima?.foto && <Camera className="w-3.5 h-3.5 shrink-0" aria-hidden />}
                                {c.ultima && !c.ultima.minha && <span className="font-medium text-ink">{c.ultima.autor.split(" ")[0]}:</span>}
                                <span className="truncate">{textoDaUltima(c.ultima)}</span>
                              </span>
                              {c.naoLidas > 0 && (
                                <span className="shrink-0 min-w-5 h-5 px-1.5 rounded-full bg-primary-600 text-white text-[11px] font-bold inline-flex items-center justify-center" data-nao-lidas={c.naoLidas}
                                  aria-label={c.naoLidas === 1 ? "1 mensagem não lida" : `${c.naoLidas} mensagens não lidas`}>{c.naoLidas}</span>
                              )}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                  {semConversa.length > 0 && !soNaoLidas && (
                    <li className="px-3 pt-3 pb-1 text-[11px] font-semibold uppercase text-ink-subtle">Começar conversa</li>
                  )}
                  {!soNaoLidas && semConversa.map((o) => (
                    <li key={o.osId}>
                      <button type="button" onClick={() => abrir({ tipo: "os", osId: o.osId })} data-comecar-conversa={o.osId}
                        className="w-full text-left px-3 py-2 text-sm hover:bg-surface-alt border-b border-surface-linha">
                        <span className="block truncate" title={`${o.osNumero} · ${o.cliente}`}><span className="font-semibold text-ink">{o.osNumero}</span> · <span className="text-ink-muted">{o.cliente}</span></span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
          </div>
        </aside>

        {/* Conversa aberta */}
        <section className={cn("flex-col min-h-0", aberta ? "flex" : "hidden lg:flex")} data-conversa-aberta={aberta ? chaveAberta(aberta) : undefined}>
          {aberta && cabecalho ? (
            <>
              <header className="flex items-center gap-2 px-3 py-2 border-b border-surface-border bg-white">
                <button type="button" onClick={() => abrir(null)} className="lg:hidden p-2 -ml-1 text-ink-muted touch-target" aria-label="Voltar às conversas" data-voltar-conversas>
                  <ArrowLeft className="w-5 h-5" />
                </button>
                {aberta.tipo === "pessoa" && (
                  <span className="relative shrink-0">
                    {cabecalho.avatar
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={cabecalho.avatar} alt="" className="w-9 h-9 rounded-full object-cover" />
                      : <span className="w-9 h-9 rounded-full bg-primary-100 text-primary-700 inline-flex items-center justify-center text-sm font-bold" aria-hidden>{iniciais(cabecalho.titulo)}</span>}
                    <PontoPresenca estado={cabecalho.estado} agora={agora} />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-ink truncate" title={cabecalho.titulo} data-titulo-conversa>
                    {cabecalho.linkOs ? <Link href={`/ordens/${cabecalho.linkOs}`} className="hover:underline" data-link-os>{cabecalho.titulo}</Link> : cabecalho.titulo}
                  </p>
                  {cabecalho.estado ? (
                    <div className="flex items-center gap-1 min-w-0" data-situacao-cabecalho>
                      <LinhaSituacao estado={cabecalho.estado} agora={agora} aguardando={cabecalho.aguardando} linkOs />
                      <Dica texto={LEGENDA_SITUACAO} rotulo="Situação e presença" />
                    </div>
                  ) : <p className="text-xs text-ink-muted truncate">{cabecalho.sub}</p>}
                  {aberta.tipo === "pessoa" && aberta.setorId && cabecalho.estado && <p className="text-xs text-ink-muted truncate" data-conversa-setor>{cabecalho.sub}</p>}
                </div>
                {aberta.tipo === "pessoa" && podeEnviarConversas && opcoesTransferir.length > 0 && (
                  <button type="button" onClick={() => setTransferindo(true)} aria-label="Transferir a conversa" title="Transferir a conversa" data-transferir
                    className="shrink-0 inline-flex items-center gap-1.5 rounded-full border border-surface-border px-3 py-1.5 text-sm font-semibold text-ink-muted hover:bg-surface-alt touch-target">
                    <ArrowRightLeft className="w-4 h-4" aria-hidden /><span className="hidden sm:inline">Transferir</span>
                  </button>
                )}
              </header>
              {aberta.tipo === "pessoa" && (
                <TransferirConversa aberto={transferindo} onFechar={() => setTransferindo(false)} usuarioId={aberta.usuarioId} deSetorId={aberta.setorId ?? null} opcoes={opcoesTransferir}
                  aoTransferir={() => { setTransferindo(false); setVersao((v) => v + 1); void carregar(visao, busca, setor); }} />
              )}
              <ConversaEscritorio key={`${chaveAberta(aberta)}:${versao}`} alvo={aberta} className="flex-1" aoCarregar={aoCarregar} abrirOs={(id) => router.push(`/ordens/${id}`)}
                abrirConversa={abrirConversa} podeAbrirConversa={podeAbrirConversa} podeVerOs={podeVerOs}
                podeEscrever={aberta.tipo === "os" ? podeEscrever : podeEnviarConversas} podeCorrigirFoto={podeEscrever}
                semPermissao={aberta.tipo === "os" ? undefined : "Para escrever é preciso a permissão Conversas › Enviar."} />
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center gap-2 text-ink-muted p-6 text-center" data-nenhuma-aberta>
              <MessageCircle className="w-10 h-10 text-ink-subtle" aria-hidden />
              <p className="text-sm">Escolha uma conversa à esquerda.</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

/**
 * CHAT-2 (PR B) — transferir a conversa de uma pessoa: o destino (a principal ou um setor ativo) e o motivo, opcional.
 * Registra de/para/quem/quando; o aviso aparece nas duas conversas.
 */
function TransferirConversa({ aberto, onFechar, usuarioId, deSetorId, opcoes, aoTransferir }: {
  aberto: boolean; onFechar: () => void; usuarioId: string; deSetorId: string | null; opcoes: Destino[]; aoTransferir: () => void;
}) {
  const [destino, setDestino] = useState("");
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  // Só ao ABRIR (varredura do chat: as opções são refeitas a cada atualização da tela — a cada 30 s ou menos — e isso
  // voltava o destino para o 1º e apagava o motivo no meio da digitação)
  const opcoesRef = useRef(opcoes);
  opcoesRef.current = opcoes;
  useEffect(() => { if (aberto) { setDestino(opcoesRef.current[0]?.id ?? ""); setMotivo(""); setErro(null); } }, [aberto]);
  async function transferir() {
    setEnviando(true); setErro(null);
    try {
      const r = await fetch(`/api/conversas/pessoas/${encodeURIComponent(usuarioId)}/transferir`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deSetorId, paraSetorId: destino || null, ...(motivo.trim() && { motivo: motivo.trim() }) }),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok) { setErro(j?.erro ?? "Não foi possível transferir. Tente de novo."); return; }
      aoTransferir();
    } catch {
      setErro("Sem conexão: a conversa não foi transferida. Tente de novo.");
    } finally { setEnviando(false); }
  }
  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Transferir a conversa" tamanho="sm">
      <div className="space-y-4" data-transferir-conversa>
        <FormField label="Para" dica={AJUDA_TRANSFERIR}>
          <Select value={destino} onChange={(e) => setDestino(e.target.value)} data-transferir-destino>
            {opcoes.map((o) => <option key={o.id || "principal"} value={o.id}>{o.nome}</option>)}
          </Select>
        </FormField>
        <FormField label="Motivo" hint={`Opcional, até ${MOTIVO_MAX} caracteres.`}>
          <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value.slice(0, MOTIVO_MAX))} rows={2} maxLength={MOTIVO_MAX} data-transferir-motivo
            placeholder="Ex.: assunto de folha de pagamento" />
        </FormField>
        {erro && <p className="text-sm text-atrasado" role="alert" data-erro-transferir>{erro}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onFechar}>Cancelar</Button>
          <Button type="button" onClick={transferir} loading={enviando} disabled={!opcoes.length} data-transferir-confirmar>Transferir</Button>
        </div>
      </div>
    </Modal>
  );
}
