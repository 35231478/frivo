"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle, ArrowLeft, ArrowRightLeft, Check, CheckCheck, Clock, FileText, Hand, Info, Loader2, MailOpen, MessageCircle, Paperclip,
  RotateCcw, Search, Send, Undo2, UserRound, X, XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { toast } from "@/components/ui/avisos";
import { cn, formatarData } from "@/lib/utils";
import { FILTROS, ROTULO_FILTRO, horaCurta, type Acao, type Filtro } from "@/lib/whatsapp/atendimento";
import { textoDoAlarme } from "@/lib/whatsapp/alarmes";
import { textoJanela, AVISO_JANELA_MS } from "@/lib/whatsapp/janela";
import type { Contagens, DetalheConversa, ItemLista, MensagemTela } from "@/lib/whatsapp/atendimento-server";
import { PainelDoCliente } from "./painel-cliente";
import { PainelOsDaConversa } from "./painel-os";
import { EnviarModeloModal } from "./enviar-modelo";
import { MandarParaImportacoes } from "./mandar-importacoes";
import { mensagemVaiParaFila } from "@/lib/importacoes/fila";
import { DivisoriaLista, useLarguraLista } from "@/components/chat/largura-lista";
import { PrimeiraVez, SemResultado, ErroAoCarregar } from "@/components/ui/sem-dado";

const LISTA_MS = 15_000;
/** Quantas conversas a lista traz de cada vez */
const LISTA_PASSO = 200;
const CONVERSA_MS = 5_000;
const MOTIVO_MAX = 200;
const LIMITE_ANEXO = 4 * 1024 * 1024;

const iniciais = (t: string) => t.replace(/[^\p{L}\p{N} ]/gu, "").trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("") || "?";
const tituloDe = (c: { nomePerfil: string | null; telefoneFormatado: string }) => c.nomePerfil?.trim() || c.telefoneFormatado;
/** As iniciais do nome; sem nome do perfil, o ícone de pessoa (nunca os dígitos do telefone) */
const avatarDe = (c: { nomePerfil: string | null }) => (c.nomePerfil?.trim() ? iniciais(c.nomePerfil) : <UserRound className="w-1/2 h-1/2" />);
/** O telefone embaixo do título só quando o título é o nome (sem nome, o título já é o telefone) */
const temNome = (c: { nomePerfil: string | null }) => !!c.nomePerfil?.trim();
const visivel = () => typeof document === "undefined" || document.visibilityState === "visible";

/**
 * ATENDIMENTO WHATSAPP — a tela em 3 colunas:
 *  1. as conversas (abertas, não lidas, minhas, sem dono, encerradas; busca por nome ou telefone);
 *  2. a conversa aberta (texto, foto, áudio, vídeo, documento), com resposta, anexo e o aviso da janela de 24 h;
 *  3. o contato, o cliente (identificado pelo telefone, ou vinculado ali mesmo; e as OS dele) e o atendimento.
 * No celular, uma coluna por vez (a lista; tocar abre; voltar); o painel do contato abre por cima.
 * Atualiza sozinha enquanto a aba está visível. A conversa aberta fica no endereço (?c=), para a caixa e o push.
 */
export function AtendimentoTela({ conversaInicial, filtroInicial = "abertas" }: { conversaInicial: string | null; filtroInicial?: Filtro }) {
  // 17/12 (anotação do Edione em Conversas): a lista com a largura que quem usa arrasta, a mesma da aba Equipe
  const larguraLista = useLarguraLista();
  const router = useRouter();
  const [filtro, setFiltro] = useState<Filtro>(filtroInicial);
  const [busca, setBusca] = useState("");
  const [lista, setLista] = useState<ItemLista[] | null>(null);
  const [contagens, setContagens] = useState<Contagens | null>(null);
  const [erroLista, setErroLista] = useState<string | null>(null);
  const [abertaId, setAbertaId] = useState<string | null>(conversaInicial);
  const [detalhe, setDetalhe] = useState<DetalheConversa | null>(null);
  const [erroConversa, setErroConversa] = useState<string | null>(null);
  const [painelAberto, setPainelAberto] = useState(false);

  // As mais recentes primeiro, de 200 em 200
  const [quantas, setQuantas] = useState(LISTA_PASSO);
  const [temMais, setTemMais] = useState(false);
  useEffect(() => { setQuantas(LISTA_PASSO); }, [filtro, busca]);

  const pedidoLista = useRef(0);
  const carregarLista = useCallback(async () => {
    const n = ++pedidoLista.current;
    try {
      const q = new URLSearchParams({ filtro, ...(busca.trim() && { busca: busca.trim() }), ...(quantas > LISTA_PASSO && { quantas: String(quantas) }) });
      const r = await fetch(`/api/atendimento/conversas?${q}`, { cache: "no-store" });
      const j = await r.json().catch(() => null);
      if (n !== pedidoLista.current) return;
      if (!r.ok) { setErroLista(j?.erro ?? "Não foi possível carregar as conversas. Tente de novo."); return; }
      setLista(j.conversas); setTemMais(!!j.temMais); setContagens(j.contagens); setErroLista(null);
    } catch { if (n === pedidoLista.current) setErroLista("Sem conexão. Tentando de novo…"); }
  }, [filtro, busca, quantas]);

  // A lista: ao mudar o filtro ou a busca (com uma pausa na digitação) e a cada 15 s com a aba visível
  useEffect(() => {
    const t = setTimeout(carregarLista, busca ? 300 : 0);
    const i = setInterval(() => { if (visivel()) void carregarLista(); }, LISTA_MS);
    return () => { clearTimeout(t); clearInterval(i); };
  }, [carregarLista, busca]);

  const marcarLida = useCallback(async (id: string, lida: boolean) => {
    await fetch(`/api/atendimento/conversas/${encodeURIComponent(id)}/lida`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lida }),
    }).catch(() => null);
  }, []);

  const pedidoConversa = useRef(0);
  const carregarConversa = useCallback(async (id: string) => {
    const n = ++pedidoConversa.current;
    try {
      const r = await fetch(`/api/atendimento/conversas/${encodeURIComponent(id)}`, { cache: "no-store" });
      const j = await r.json().catch(() => null);
      if (n !== pedidoConversa.current) return;
      if (!r.ok) { setErroConversa(j?.erro ?? "Não foi possível abrir a conversa. Tente de novo."); setDetalhe(null); return; }
      setDetalhe(j); setErroConversa(null);
      // Aberta e à vista é lida: o que o cliente mandou deixa de ser "não lida" para quem está olhando
      if (j.conversa.naoLida && visivel()) {
        await marcarLida(id, true);
        setLista((l) => l?.map((c) => (c.id === id ? { ...c, naoLida: false } : c)) ?? l);
        setContagens((c) => (c ? { ...c, naoLidas: Math.max(0, c.naoLidas - 1) } : c));
      }
    } catch { if (n === pedidoConversa.current) setErroConversa("Sem conexão. Tentando de novo…"); }
  }, [marcarLida]);

  useEffect(() => {
    if (!abertaId) { setDetalhe(null); return; }
    setDetalhe(null); setErroConversa(null);
    void carregarConversa(abertaId);
    const i = setInterval(() => { if (visivel()) void carregarConversa(abertaId); }, CONVERSA_MS);
    return () => clearInterval(i);
  }, [abertaId, carregarConversa]);

  function abrir(id: string | null) {
    setAbertaId(id);
    setPainelAberto(false);
    router.replace(id ? `/atendimento?c=${encodeURIComponent(id)}` : "/atendimento", { scroll: false });
  }

  const recarregarTudo = useCallback(async () => {
    await Promise.all([carregarLista(), abertaId ? carregarConversa(abertaId) : Promise.resolve()]);
  }, [carregarLista, carregarConversa, abertaId]);

  return (
    <div className="card p-0 overflow-hidden grid grid-cols-1 lg:grid-cols-[var(--largura-lista)_minmax(0,1fr)] xl:grid-cols-[var(--largura-lista)_minmax(0,1fr)_19rem] h-[calc(100dvh-11rem-var(--altura-abas,0px))] min-h-[30rem]" data-atendimento data-cartao-conversa
      style={{ "--largura-lista": `${larguraLista.largura}px` } as React.CSSProperties} data-largura-lista={larguraLista.largura}>
      {/* 1. As conversas */}
      <aside className={cn("relative flex flex-col min-h-0 border-r border-surface-border", abertaId && "hidden lg:flex")} data-lista-conversas>
        <DivisoriaLista {...larguraLista} />
        <div className="p-3 space-y-2 border-b border-surface-border">
          <label className="relative block">
            <span className="sr-only">Pesquisar conversa</span>
            <Search className="w-4 h-4 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2" aria-hidden />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome ou telefone" data-busca
              className="w-full rounded-lg border border-surface-border bg-white pl-9 pr-8 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-200" />
            {busca && (
              <button type="button" onClick={() => setBusca("")} className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-ink-subtle" aria-label="Limpar a busca">
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </label>
          <div className="flex flex-wrap gap-1.5 max-lg:flex-nowrap max-lg:overflow-x-auto max-lg:[&>*]:shrink-0" role="tablist" aria-label="Filtro das conversas">
            {FILTROS.map((f) => {
              const n = contagens && f !== "encerradas" ? contagens[f as keyof Contagens] : null;
              // "Em alarme" (PR 5) só aparece quando há conversa em alarme (ou quando é o filtro escolhido)
              if (f === "alarmes" && !n && filtro !== "alarmes") return null;
              return (
                <button key={f} type="button" role="tab" aria-selected={filtro === f} onClick={() => setFiltro(f)} data-filtro={f}
                  className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold border",
                    filtro === f ? "bg-primary-600 border-primary-600 text-white" : "bg-white border-surface-border text-ink-muted hover:bg-surface-alt")}>
                  {ROTULO_FILTRO[f]}
                  {n !== null && n > 0 && <span className={cn("tabular-nums", filtro === f ? "text-white/90" : "text-ink-subtle")}>{n}</span>}
                </button>
              );
            })}
          </div>
        </div>
        <div className="flex-1 overflow-y-auto">
          {erroLista && (lista ? <p className="px-3 py-2 text-sm text-atrasado" role="alert">{erroLista}</p> : <ErroAoCarregar oque="as conversas" motivo={erroLista} onTentar={() => void carregarLista()} />)}
          {lista === null && !erroLista && <p className="flex items-center justify-center gap-2 py-10 text-sm text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" /> Carregando…</p>}
          {lista?.length === 0 && (
            busca || filtro !== "abertas"
              ? <SemResultado busca={busca} frase={busca ? undefined : `Nenhuma conversa em "${ROTULO_FILTRO[filtro]}".`} onLimpar={() => { setBusca(""); setFiltro("abertas"); }} />
              : <PrimeiraVez icone={MessageCircle} frase="Nenhuma conversa aberta." />
          )}
          <ul>
            {lista?.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => abrir(c.id)} data-conversa={c.id} data-nao-lida={c.naoLida || undefined}
                  className={cn("w-full text-left flex gap-3 px-3 py-2.5 border-b border-surface-linha hover:bg-surface-alt", abertaId === c.id && "bg-primary-50")}>
                  <span className="w-10 h-10 shrink-0 rounded-full bg-ok-claro text-ok-texto inline-flex items-center justify-center text-sm font-bold" aria-hidden>{avatarDe(c)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className={cn("truncate text-sm text-ink", c.naoLida ? "font-bold" : "font-semibold")} title={c.cliente ?? tituloDe(c)} data-nome-conversa>{c.cliente ?? tituloDe(c)}</span>
                      <span className={cn("shrink-0 text-[11px] tabular-nums", c.naoLida ? "text-primary-700 font-semibold" : "text-ink-subtle")}>{horaCurta(c.ultimaMensagemEm)}</span>
                    </span>
                    <span className="flex items-center justify-between gap-2">
                      <span className={cn("truncate text-xs", c.naoLida ? "text-ink" : "text-ink-muted")} title={c.ultimaPrevia ?? c.telefoneFormatado} data-ultima>{c.ultimaPrevia ?? c.telefoneFormatado}</span>
                      {c.naoLida && <span className="shrink-0 w-2.5 h-2.5 rounded-full bg-primary-600" aria-label="Não lida" />}
                    </span>
                    <span className="mt-0.5 flex items-center gap-1.5 text-[11px]">
                      <DonoEtiqueta c={c} />
                      {c.aguardandoResposta && c.situacao === "ABERTA" && !c.alarmes.some((x) => x.tipo === "SEM_RESPOSTA") && <span className="text-atencao-texto font-semibold" data-aguardando>aguardando resposta</span>}
                    </span>
                    {c.alarmes.length > 0 && (
                      <span className="mt-1 flex flex-wrap gap-1">
                        {c.alarmes.map((x) => (
                          <span key={x.tipo} data-alarme={x.tipo}
                            className={cn("inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] font-semibold",
                              x.tipo === "SEM_RESPOSTA" ? "bg-atrasado-claro text-atrasado-texto" : "bg-atencao-claro text-atencao-texto")}>
                            <Clock className="w-3 h-3" aria-hidden />{textoDoAlarme({ tipo: x.tipo, desde: new Date(x.desde) }, (d) => horaCurta(d))}
                          </span>
                        ))}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {temMais && (
            <div className="flex flex-wrap items-center justify-center gap-x-3 px-3 py-2 text-xs text-ink-muted" data-mais-conversas>
              <span role="status">Mostrando as {lista?.length} mais recentes.</span>
              <button type="button" onClick={() => setQuantas((n) => n + LISTA_PASSO)} className="min-h-11 font-medium text-primary-600 hover:underline">Mostrar mais</button>
            </div>
          )}
        </div>
      </aside>

      {/* 2. A conversa */}
      <section className={cn("flex-col min-h-0 bg-surface-alt/40", abertaId ? "flex" : "hidden lg:flex")} data-conversa-aberta={abertaId ?? undefined}>
        {!abertaId ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-2 text-ink-muted p-6 text-center" data-nenhuma-aberta>
            <MessageCircle className="w-10 h-10 text-ink-subtle" aria-hidden />
            <p className="text-sm">Escolha uma conversa à esquerda.</p>
          </div>
        ) : !detalhe ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-2 text-ink-muted p-6 text-center">
            {erroConversa
              ? <><AlertCircle className="w-8 h-8 text-atrasado" aria-hidden /><p className="text-sm" role="alert">{erroConversa}</p>
                  <Button variant="secondary" size="sm" onClick={() => abrir(null)}>Voltar às conversas</Button></>
              : <p className="flex items-center gap-2 text-sm"><Loader2 className="w-4 h-4 animate-spin" /> Abrindo…</p>}
          </div>
        ) : (
          <Conversa d={detalhe} aoVoltar={() => abrir(null)} aoMudar={recarregarTudo} aoMarcarNaoLida={async () => {
            await marcarLida(detalhe.conversa.id, false); toast("Marcada como não lida."); abrir(null); void carregarLista();
          }} aoAbrirPainel={() => setPainelAberto(true)} />
        )}
      </section>

      {/* 3. O contato: coluna no desktop largo; por cima no resto */}
      {detalhe && abertaId && (
        <>
          {painelAberto && <div className="xl:hidden fixed inset-0 z-40 bg-black/30" onClick={() => setPainelAberto(false)} aria-hidden />}
          <aside className={cn("min-h-0 overflow-y-auto border-l border-surface-border bg-white",
            painelAberto ? "fixed z-50 inset-y-0 right-0 w-[min(22rem,92vw)] pt-[var(--area-segura-topo)] pb-[var(--area-segura-baixo)] shadow-2xl xl:p-0 xl:static xl:w-auto xl:shadow-none xl:z-auto" : "hidden xl:block")} data-painel-contato>
            <PainelContato d={detalhe} aoFechar={() => setPainelAberto(false)} aoMudar={recarregarTudo} />
          </aside>
        </>
      )}
      {!abertaId && <div className="hidden xl:block border-l border-surface-border bg-white" aria-hidden />}
    </div>
  );
}

function DonoEtiqueta({ c }: { c: Pick<ItemLista, "situacao" | "atendenteNome" | "atendenteId"> & { minha?: boolean } }) {
  if (c.situacao !== "ABERTA") return <span className="rounded bg-surface-alt px-1.5 py-0.5 text-ink-muted" data-dono="encerrada">Encerrada</span>;
  if (!c.atendenteNome) return <span className="rounded bg-atencao-claro px-1.5 py-0.5 font-semibold text-atencao-texto" data-dono="sem-dono">Sem atendente</span>;
  return (
    <span className="inline-flex items-center gap-1 rounded bg-primary-50 px-1.5 py-0.5 text-primary-700" data-dono="com-dono">
      <UserRound className="w-3 h-3" aria-hidden />{c.atendenteNome.split(" ")[0]}
    </span>
  );
}

/* ───────── a conversa aberta ───────── */

function Conversa({ d, aoVoltar, aoMudar, aoMarcarNaoLida, aoAbrirPainel }: {
  d: DetalheConversa; aoVoltar: () => void; aoMudar: () => Promise<void>; aoMarcarNaoLida: () => void; aoAbrirPainel: () => void;
}) {
  const c = d.conversa;
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [modal, setModal] = useState<"transferir" | "encerrar" | "modelo" | null>(null);
  const fim = useRef<HTMLDivElement>(null);
  const arquivo = useRef<HTMLInputElement>(null);
  const ultimaId = d.mensagens[d.mensagens.length - 1]?.id;

  // Rola para o fim quando chega mensagem nova (ou ao abrir)
  useEffect(() => { fim.current?.scrollIntoView({ block: "end" }); }, [ultimaId, c.id]);
  // Trocar de conversa limpa o rascunho
  useEffect(() => { setTexto(""); }, [c.id]);

  async function acao(a: Exclude<Acao, "responder">, extra?: { paraUsuarioId?: string; motivo?: string }) {
    setOcupado(true);
    try {
      const r = await fetch(`/api/atendimento/conversas/${encodeURIComponent(c.id)}/acao`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: a, donoVisto: c.atendenteId, ...extra }),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok) { toast(j?.erro ?? "Não foi possível concluir. Tente de novo.", "erro"); await aoMudar(); return false; }
      await aoMudar();
      return true;
    } catch { toast("Sem conexão: nada mudou. Tente de novo.", "erro"); return false; } finally { setOcupado(false); }
  }

  async function enviarTexto() {
    const t = texto.trim();
    if (!t || enviando) return;
    setEnviando(true);
    try {
      const r = await fetch(`/api/atendimento/conversas/${encodeURIComponent(c.id)}/mensagens`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ texto: t }),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok) toast(j?.erro ?? "Não foi possível enviar. Tente de novo.", "erro");
      else setTexto("");
      await aoMudar();
    } catch { toast("Sem conexão: a mensagem não saiu. Tente de novo.", "erro"); } finally { setEnviando(false); }
  }

  async function enviarArquivo(f: File) {
    if (f.size > LIMITE_ANEXO) { toast("O anexo passa de 4 MB. Mande um arquivo menor.", "erro"); return; }
    setEnviando(true);
    try {
      const fd = new FormData();
      fd.append("arquivo", f);
      if (texto.trim()) fd.append("legenda", texto.trim());
      const r = await fetch(`/api/atendimento/conversas/${encodeURIComponent(c.id)}/mensagens`, { method: "POST", body: fd });
      const j = await r.json().catch(() => null);
      if (!r.ok) toast(j?.erro ?? "Não foi possível enviar o anexo. Tente de novo.", "erro");
      else setTexto("");
      await aoMudar();
    } catch { toast("Sem conexão: o anexo não saiu. Tente de novo.", "erro"); } finally { setEnviando(false); if (arquivo.current) arquivo.current.value = ""; }
  }

  const pode = d.acoes;
  const janelaFechando = d.janela.aberta && d.janela.restanteMs <= AVISO_JANELA_MS;
  const bloqueio = !c.contaAtiva ? "O WhatsApp da empresa está desconectado (Configurações › WhatsApp)." : d.motivoSemResposta;
  const podeEscrever = !bloqueio && d.janela.aberta;

  return (
    <>
      <header className="flex items-center gap-2 px-3 py-2 border-b border-surface-border bg-white">
        <button type="button" onClick={aoVoltar} className="lg:hidden p-2 -ml-1 text-ink-muted touch-target" aria-label="Voltar às conversas" data-voltar>
          <ArrowLeft className="w-5 h-5" />
        </button>
        <span className="hidden sm:inline-flex w-9 h-9 shrink-0 rounded-full bg-ok-claro text-ok-texto items-center justify-center text-sm font-bold" aria-hidden>{avatarDe(c)}</span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-ink truncate" data-titulo-conversa>{c.cliente ?? tituloDe(c)}</p>
          <p className="text-xs text-ink-muted truncate" data-situacao-conversa>
            {temNome(c) && `${c.telefoneFormatado} · `}{c.situacao !== "ABERTA" ? "encerrada" : c.atendenteNome ? `em atendimento por ${c.atendenteNome}` : "sem atendente"}
          </p>
        </div>
        {/* No celular, Assumir e Reabrir ficam embaixo, com o nome escrito: o nome e o telefone precisam do espaço aqui */}
        {pode.assumir && <Button size="sm" className="max-lg:hidden" onClick={() => acao("assumir")} loading={ocupado} data-acao="assumir"><Hand className="w-4 h-4" aria-hidden />Assumir</Button>}
        {pode.reabrir && <Button size="sm" className="max-lg:hidden" onClick={() => acao("reabrir")} loading={ocupado} data-acao="reabrir"><RotateCcw className="w-4 h-4" aria-hidden />Reabrir</Button>}
        <button type="button" onClick={aoAbrirPainel} className="xl:hidden p-2 text-ink-muted touch-target" aria-label="Contato e atendimento" data-abrir-painel>
          <Info className="w-5 h-5" />
        </button>
        <MenuAcoes ocupado={ocupado} rotulo="Ações da conversa" dadosGatilho={{ "data-menu-conversa": "" }}>
          {(fechar) => (
            <>
              {pode.tomar && <ItemMenu id="tomar" icone={Hand} onClick={() => { fechar(); void acao("tomar"); }}>Assumir no lugar de {c.atendenteNome?.split(" ")[0]}</ItemMenu>}
              {pode.transferir && <ItemMenu id="transferir" icone={ArrowRightLeft} onClick={() => { fechar(); setModal("transferir"); }}>Transferir</ItemMenu>}
              {pode.soltar && <ItemMenu id="soltar" icone={Undo2} onClick={() => { fechar(); void acao("soltar"); }}>Devolver para a fila</ItemMenu>}
              <ItemMenu id="nao-lida" icone={MailOpen} onClick={() => { fechar(); aoMarcarNaoLida(); }}>Marcar como não lida</ItemMenu>
              {pode.encerrar && <ItemMenu id="encerrar" icone={XCircle} perigo onClick={() => { fechar(); setModal("encerrar"); }}>Encerrar</ItemMenu>}
            </>
          )}
        </MenuAcoes>
      </header>

      {/* O aviso da janela de 24 h */}
      {c.situacao === "ABERTA" && (
        <div data-janela={d.janela.aberta ? (janelaFechando ? "fechando" : "aberta") : "fechada"}
          className={cn("flex items-center gap-2 px-3 py-1.5 text-xs border-b",
            !d.janela.aberta ? "bg-atrasado-claro text-atrasado-texto border-atrasado/20"
              : janelaFechando ? "bg-atencao-claro text-atencao-texto border-atencao/20" : "bg-white text-ink-muted border-surface-border")}>
          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden />
          <span>{textoJanela({ aberta: d.janela.aberta, fechaEm: d.janela.fechaEm ? new Date(d.janela.fechaEm) : null, restanteMs: d.janela.restanteMs })}</span>
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-1.5" data-mensagens>
        {d.mensagens.length === 0 && <PrimeiraVez compacto frase="Nenhuma mensagem." />}
        {d.mensagens.map((m, i) => <Balao key={m.id} m={m} anterior={d.mensagens[i - 1]} importacoes={!!d.importacoes} />)}
        <div ref={fim} />
      </div>

      {/* Responder */}
      <footer className="border-t border-surface-border bg-white p-2">
        {(pode.assumir || pode.reabrir) && (
          <div className="lg:hidden flex items-center justify-between gap-2 px-2 pb-2" data-assumir-celular>
            <p className="text-xs text-ink-muted">{pode.reabrir ? "Conversa encerrada." : podeEscrever && !c.atendenteId ? "Responder assume a conversa." : "Sem atendente."}</p>
            {pode.assumir && <Button variant="outline" onClick={() => acao("assumir")} loading={ocupado} data-acao-celular="assumir"><Hand className="w-4 h-4" aria-hidden />Assumir</Button>}
            {pode.reabrir && <Button variant="outline" onClick={() => acao("reabrir")} loading={ocupado} data-acao-celular="reabrir"><RotateCcw className="w-4 h-4" aria-hidden />Reabrir</Button>}
          </div>
        )}
        {bloqueio || !d.janela.aberta ? (
          <div className="flex flex-wrap items-center gap-2 px-2 py-1">
            <p className="flex flex-1 min-w-[12rem] items-start gap-2 py-1 text-sm text-ink-muted" data-sem-resposta>
              <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
              <span>{bloqueio ?? "Fora da janela de 24 h, só um modelo aprovado pela Meta pode ser enviado."}</span>
            </p>
            {/* PR 5: com a janela fechada, o modelo é o único jeito de escrever */}
            {!bloqueio && (
              <Button size="sm" variant="outline" onClick={() => setModal("modelo")} data-abrir-modelo>
                <FileText className="w-4 h-4" aria-hidden /> Enviar modelo
              </Button>
            )}
          </div>
        ) : (
          <>
            {!c.atendenteId && <p className={cn("px-2 pb-1 text-xs text-ink-muted", pode.assumir && "max-lg:hidden")} data-dica-assumir>Responder assume a conversa.</p>}
            <div className="flex items-end gap-2">
              <input ref={arquivo} type="file" className="hidden" data-campo-arquivo
                accept="image/jpeg,image/png,audio/*,video/mp4,video/3gpp,application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,text/plain"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) void enviarArquivo(f); }} />
              <button type="button" onClick={() => arquivo.current?.click()} disabled={!podeEscrever || enviando} aria-label="Anexar arquivo" title="Anexar (até 4 MB)"
                className="p-2.5 rounded-lg text-ink-muted hover:bg-surface-alt disabled:opacity-50 touch-target" data-anexar>
                <Paperclip className="w-5 h-5" />
              </button>
              <button type="button" onClick={() => setModal("modelo")} disabled={!podeEscrever || enviando} aria-label="Enviar modelo" title="Enviar modelo"
                className="p-2.5 -ml-2 rounded-lg text-ink-muted hover:bg-surface-alt disabled:opacity-50 touch-target" data-abrir-modelo>
                <FileText className="w-5 h-5" />
              </button>
              <Textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={1} placeholder="Escreva a resposta" data-campo-resposta
                className="flex-1 min-h-[2.75rem] max-h-40 resize-none" disabled={!podeEscrever}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void enviarTexto(); } }} />
              <Button onClick={enviarTexto} loading={enviando} disabled={!podeEscrever || !texto.trim()} aria-label="Enviar" data-enviar>
                <Send className="w-4 h-4" aria-hidden />
              </Button>
            </div>
          </>
        )}
      </footer>

      <TransferirModal aberto={modal === "transferir"} onFechar={() => setModal(null)} atualId={c.atendenteId}
        aoConfirmar={async (para, motivo) => { if (await acao("transferir", { paraUsuarioId: para, motivo })) { setModal(null); toast("Conversa transferida."); } }} />
      <EnviarModeloModal aberto={modal === "modelo"} onFechar={() => setModal(null)} conversaId={c.id} aoEnviar={aoMudar} />
      <EncerrarModal aberto={modal === "encerrar"} onFechar={() => setModal(null)}
        aoConfirmar={async (motivo) => { if (await acao("encerrar", { motivo })) { setModal(null); toast("Conversa encerrada."); } }} />
    </>
  );
}

/* ───────── um balão ───────── */

function Balao({ m, anterior, importacoes = false }: { m: MensagemTela; anterior?: MensagemTela; importacoes?: boolean }) {
  const novoDia = !anterior || formatarData(anterior.enviadaEm, "yyyy-MM-dd") !== formatarData(m.enviadaEm, "yyyy-MM-dd");
  const dia = novoDia ? <p className="text-center text-[11px] text-ink-subtle py-2" data-dia>{formatarData(m.enviadaEm, "dd/MM/yyyy")}</p> : null;
  if (m.direcao === "INTERNA") {
    return (
      <>
        {dia}
        <p className="flex justify-center" data-evento>
          <span className="rounded-full bg-white border border-surface-border px-3 py-1 text-[11px] text-ink-muted">{m.texto} · {formatarData(m.enviadaEm, "HH:mm")}</span>
        </p>
      </>
    );
  }
  const minha = m.direcao === "SAIDA";
  return (
    <>
      {dia}
      <div className={cn("flex", minha ? "justify-end" : "justify-start")} data-mensagem={m.id} data-direcao={m.direcao}>
        <div className={cn("max-w-[85%] sm:max-w-[70%] rounded-2xl px-3 py-2 shadow-sm text-sm",
          minha ? "bg-primary-50 text-ink rounded-br-md" : "bg-white text-ink rounded-bl-md border border-surface-border")}>
          {minha && m.autor && <p className="text-[11px] font-semibold text-primary-700 mb-0.5">{m.autor}</p>}
          {/* PR 5: a saída sem autor é do sistema (a resposta automática fora do expediente) */}
          {minha && !m.autor && !m.modeloNome && <p className="text-[11px] font-semibold text-ink-muted mb-0.5" data-resposta-automatica>Resposta automática</p>}
          {m.modeloNome && <p className="text-[11px] text-ink-subtle mb-0.5">Modelo: {m.modeloNome}</p>}
          {m.midia && <Midia m={m} />}
          {importacoes && mensagemVaiParaFila(m) && <MandarParaImportacoes mensagemId={m.id} />}
          {m.texto && <p className="whitespace-pre-wrap break-words">{m.texto}</p>}
          <p className="mt-0.5 flex items-center justify-end gap-1 text-[10px] text-ink-subtle">
            {formatarData(m.enviadaEm, "HH:mm")}
            {minha && <EstadoSaida status={m.status} />}
          </p>
          {minha && m.status === "FALHOU" && m.erro && <p className="mt-1 text-xs text-atrasado" data-erro-envio>Não enviada: {m.erro}</p>}
        </div>
      </div>
    </>
  );
}

function EstadoSaida({ status }: { status: string }) {
  if (status === "ENVIANDO") return <Clock className="w-3 h-3" aria-label="Enviando" />;
  if (status === "ENVIADA") return <Check className="w-3 h-3" aria-label="Enviada" />;
  if (status === "ENTREGUE") return <CheckCheck className="w-3 h-3" aria-label="Entregue" />;
  if (status === "LIDA") return <CheckCheck className="w-3 h-3 text-primary-600" aria-label="Lida" />;
  if (status === "FALHOU") return <AlertCircle className="w-3 h-3 text-atrasado" aria-label="Não enviada" />;
  return null;
}

function Midia({ m }: { m: MensagemTela }) {
  const md = m.midia!;
  if (md.situacao === "PENDENTE") return <p className="flex items-center gap-1.5 text-xs text-ink-muted py-1"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Baixando o arquivo…</p>;
  if (!md.url) return <p className="text-xs text-ink-muted py-1" data-midia-falhou>Arquivo indisponível: veja no celular.</p>;
  if (m.tipo === "imagem" || m.tipo === "figurinha") {
    return (
      <a href={md.url} target="_blank" rel="noopener noreferrer" className="block mb-1" data-midia="imagem">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={md.url} alt={md.nome ?? "Imagem"} loading="lazy" className={cn("rounded-lg object-cover", m.tipo === "figurinha" ? "w-28 h-28" : "max-h-72 w-full")} />
      </a>
    );
  }
  if (m.tipo === "audio") return <audio controls preload="none" src={md.url} className="w-64 max-w-full mb-1" data-midia="audio" />;
  if (m.tipo === "video") return <video controls preload="metadata" src={md.url} className="rounded-lg max-h-72 w-full mb-1" data-midia="video" />;
  return (
    <a href={md.url} className="flex items-center gap-2 rounded-lg bg-surface-alt px-2 py-2 mb-1 hover:underline" data-midia="documento">
      <FileText className="w-5 h-5 shrink-0 text-ink-muted" aria-hidden />
      <span className="min-w-0 truncate">{md.nome ?? "Documento"}</span>
    </a>
  );
}

/* ───────── o painel do contato ───────── */

function PainelContato({ d, aoFechar, aoMudar }: { d: DetalheConversa; aoFechar: () => void; aoMudar: () => Promise<void> }) {
  const c = d.conversa;
  return (
    <div className="p-4 space-y-5">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-12 h-12 shrink-0 rounded-full bg-ok-claro text-ok-texto inline-flex items-center justify-center font-bold" aria-hidden>{avatarDe(c)}</span>
          <div className="min-w-0">
            <p className="font-semibold text-ink truncate">{tituloDe(c)}</p>
            {temNome(c) && <p className="text-sm text-ink-muted" data-telefone>{c.telefoneFormatado}</p>}
          </div>
        </div>
        <button type="button" onClick={aoFechar} className="xl:hidden p-1.5 text-ink-muted" aria-label="Fechar o painel"><X className="w-4 h-4" /></button>
      </div>

      <PainelDoCliente conversaId={c.id} clienteId={c.clienteId} aoMudar={aoMudar} />

      <PainelOsDaConversa conversaId={c.id} clienteId={c.clienteId} aoMudar={aoMudar} />

      <section className="space-y-1.5" data-secao-atendimento>
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">Atendimento</h3>
        <dl className="text-sm space-y-1">
          <Linha rotulo="Situação">{c.situacao === "ABERTA" ? "Aberta" : "Encerrada"}</Linha>
          <Linha rotulo="Com">{c.atendenteNome ?? (c.situacao === "ABERTA" ? "Sem atendente" : "Ninguém")}</Linha>
          <Linha rotulo="Chegou em">{formatarData(c.abertaEm, "dd/MM/yyyy 'às' HH:mm")}</Linha>
          {c.encerradaEm && <Linha rotulo="Encerrada">{formatarData(c.encerradaEm, "dd/MM/yyyy 'às' HH:mm")}{c.encerradaPor ? ` por ${c.encerradaPor}` : ""}</Linha>}
          {c.motivoEncerramento && <Linha rotulo="Motivo">{c.motivoEncerramento}</Linha>}
          {c.numeroDaEmpresa && <Linha rotulo="Número">{c.numeroDaEmpresa}</Linha>}
        </dl>
      </section>
    </div>
  );
}

function Linha({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-2">
      <dt className="w-24 shrink-0 text-ink-muted">{rotulo}</dt>
      <dd className="min-w-0 text-ink">{children}</dd>
    </div>
  );
}

/* ───────── transferir e encerrar ───────── */

function TransferirModal({ aberto, onFechar, atualId, aoConfirmar }: {
  aberto: boolean; onFechar: () => void; atualId: string | null; aoConfirmar: (para: string, motivo: string) => Promise<void>;
}) {
  const [pessoas, setPessoas] = useState<{ id: string; nome: string }[] | null>(null);
  const [para, setPara] = useState("");
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);
  useEffect(() => {
    if (!aberto) return;
    setPara(""); setMotivo(""); setPessoas(null);
    fetch("/api/atendimento/atendentes", { cache: "no-store" }).then((r) => r.json()).then((j) => setPessoas(Array.isArray(j) ? j : [])).catch(() => setPessoas([]));
  }, [aberto]);
  const opcoes = useMemo(() => (pessoas ?? []).filter((p) => p.id !== atualId), [pessoas, atualId]);
  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Transferir a conversa" tamanho="sm">
      <div className="space-y-4" data-modal-transferir>
        <FormField label="Para quem">
          <Select value={para} onChange={(e) => setPara(e.target.value)} data-campo="para" disabled={!pessoas}>
            <option value="">{pessoas ? "Escolha a pessoa" : "Carregando…"}</option>
            {opcoes.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </Select>
        </FormField>
        <FormField label="Motivo" hint={`Opcional, até ${MOTIVO_MAX} caracteres. Fica na conversa.`}>
          <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value.slice(0, MOTIVO_MAX))} rows={2} data-campo="motivo" />
        </FormField>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
          <Button disabled={!para} loading={enviando} data-confirmar-transferir
            onClick={async () => { setEnviando(true); try { await aoConfirmar(para, motivo.trim()); } finally { setEnviando(false); } }}>Transferir</Button>
        </div>
      </div>
    </Modal>
  );
}

function EncerrarModal({ aberto, onFechar, aoConfirmar }: { aberto: boolean; onFechar: () => void; aoConfirmar: (motivo: string) => Promise<void> }) {
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);
  useEffect(() => { if (aberto) setMotivo(""); }, [aberto]);
  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Encerrar a conversa" tamanho="sm">
      <div className="space-y-4" data-modal-encerrar>
        <p className="text-sm text-ink-muted">Sai da caixa. Se o cliente escrever de novo, ela volta sem atendente.</p>
        <FormField label="Motivo" hint="Opcional. Ex.: resolvido, engano, propaganda.">
          <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value.slice(0, MOTIVO_MAX))} rows={2} data-campo="motivo-encerrar" />
        </FormField>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
          <Button variant="danger" loading={enviando} data-confirmar-encerrar
            onClick={async () => { setEnviando(true); try { await aoConfirmar(motivo.trim()); } finally { setEnviando(false); } }}>Encerrar</Button>
        </div>
      </div>
    </Modal>
  );
}
