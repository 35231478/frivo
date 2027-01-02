"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Inbox, X, Check, MapPin, Phone, CalendarClock, Wrench, Loader2, ExternalLink, AlertTriangle, Image as ImageIcon, QrCode, Headset, MessageCircle, UserRound } from "lucide-react";
import { cn, formatarData, LABELS_PRIORIDADE } from "@/lib/utils";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { OsInativarBotao } from "@/components/os/os-inativar";
import { URL_SOLICITACOES } from "@/lib/solicitacoes";
import { maisRecente } from "@/lib/solicitacoes-vigia";
import { gravarUltimoVisto, useVigiaDeSolicitacoes } from "@/components/calendario/vigia-solicitacoes";
import { AceitarNaGaveta } from "@/components/calendario/aceitar-na-gaveta";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

interface Solicitacao {
  id: string; numero: string; canal: string; prioridade: string; descricao: string; criadoEm: string;
  /** Atendimento WhatsApp (PR 4): a conversa de onde a Solicitação nasceu */
  conversaId?: string | null;
  /** Rodada 2 (C): "Urgente — Equipamento parado" (null nos chamados de antes) */
  urgenciaCliente?: string | null;
  cliente: string; endereco: string | null; equipamento: string | null;
  contato: string | null; fotos: number;
}

/** Atendimento WhatsApp (PR 2): a conversa aberta do WhatsApp, item da mesma caixa (GET /api/atendimento/caixa) */
interface ConversaCaixa {
  id: string; titulo: string; telefone: string; cliente: string | null; previa: string | null; ultimaMensagemEm: string | null;
  abertaEm: string; atendenteNome: string | null; minha: boolean; naoLida: boolean; aguardandoResposta: boolean;
}

type ItemDaCaixa = { tipo: "os"; quando: string; s: Solicitacao } | { tipo: "whatsapp"; quando: string; c: ConversaCaixa };

/**
 * Gaveta lateral de Solicitações (triagem rápida dos chamados de clientes) na tela de Calendário.
 * - Fonte: OS de origem PORTAL_CLIENTE ou WHATSAPP em AGUARDANDO_ATENDIMENTO (portal do cliente, QR Code e a
 *   Solicitação aberta de uma conversa do WhatsApp, com "Abrir conversa").
 * - Aceitar: resolve NA GAVETA (Portal rodada 2, PR D) — ela se alarga (no celular, tela cheia) e mostra o
 *   agendamento no padrão das outras gavetas (components/calendario/aceitar-na-gaveta.tsx) — exige `ordens.editar`.
 * - Recusar: mesmo fluxo de inativar da OS (vira Cancelada, motivo no histórico) — exige `ordens.excluir`.
 * Desktop: painel à direita (o calendário encolhe e continua visível). Celular: painel que sobe.
 * - O VIGIA: a cada minuto, só com a aba visível, confere o contador; chegou chamado NOVO e a pessoa
 *   está ociosa (sem filtro, sem diálogo, sem arrasto, sem mexer há ~20s), o painel abre sozinho — sem
 *   roubar o foco. A regra é pura (lib/solicitacoes-vigia.ts); abrir a gaveta marca tudo como visto.
 * - Atendimento WhatsApp (PR 2): com o módulo ligado, quem atende vê na MESMA caixa as conversas abertas do WhatsApp
 *   (canal "WhatsApp"), na ordem de chegada junto dos chamados; "Abrir conversa" leva à tela de Atendimento.
 */
export function SolicitacoesGaveta({ totalInicial, canalWhatsapp = false, tiposOs, children }: {
  totalInicial: number; canalWhatsapp?: boolean;
  /** CAL-03: os tipos de OS ativos que a página já leu (o Aceitar não busca de novo) */
  tiposOs: { id: string; nome: string }[];
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { pode } = usePermissoes();
  const podeAceitar = pode("ordens", "editar");
  const podeRecusar = pode("ordens", "excluir");
  const veOs = podeAceitar || podeRecusar;
  const permitido = veOs || canalWhatsapp;

  const [aberta, setAberta] = useState(false);
  const [total, setTotal] = useState(totalInicial);
  const [lista, setLista] = useState<Solicitacao[] | null>(null);
  const [conversas, setConversas] = useState<ConversaCaixa[] | null>(null);
  const [erro, setErro] = useState("");
  // A solicitação sendo aceita na própria gaveta (null = a lista)
  const [aceitando, setAceitando] = useState<string | null>(null);

  useEffect(() => { setTotal(totalInicial); }, [totalInicial]);

  const carregar = useCallback(async () => {
    setErro("");
    try {
      const ler = async (url: string) => {
        const res = await fetch(url, { cache: "no-store" });
        const data = await res.json().catch(() => null);
        if (!res.ok || !Array.isArray(data)) throw new Error(data?.erro ?? "Não foi possível carregar as solicitações. Tente de novo.");
        return data;
      };
      const [os, wa] = await Promise.all([
        veOs ? ler("/api/solicitacoes") as Promise<Solicitacao[]> : Promise.resolve([] as Solicitacao[]),
        canalWhatsapp ? ler("/api/atendimento/caixa") as Promise<ConversaCaixa[]> : Promise.resolve([] as ConversaCaixa[]),
      ]);
      setLista(os); setConversas(wa); setTotal(os.length + wa.length);
      // Ver a gaveta é ver os chamados: o mais recente da lista vira o "último visto" do vigia
      gravarUltimoVisto(maisRecente(...os.map((s) => s.criadoEm), ...wa.map((c) => c.abertaEm)));
    } catch (e) { setErro(e instanceof Error && e.message !== "Failed to fetch" ? e.message : "Sem conexão. Tente de novo."); }
  }, [veOs, canalWhatsapp]);

  // Os dois canais numa fila só, na ordem de chegada (o chamado pela criação; a conversa pela abertura)
  const itens: ItemDaCaixa[] | null = lista === null || conversas === null ? null : [
    ...lista.map((s) => ({ tipo: "os" as const, quando: s.criadoEm, s })),
    ...conversas.map((c) => ({ tipo: "whatsapp" as const, quando: c.abertaEm, c })),
  ].sort((a, b) => new Date(a.quando).getTime() - new Date(b.quando).getTime());
  const canais = canalWhatsapp ? (veOs ? "portal, QR Code e WhatsApp" : "WhatsApp") : "portal do cliente e QR Code";

  useEffect(() => { if (aberta) carregar(); }, [aberta, carregar]);

  // Chamado novo + pessoa ociosa → o painel abre sozinho (o foco fica onde está; Esc fecha como sempre)
  useVigiaDeSolicitacoes({
    ativo: permitido,
    // Outro despachante aceitou, recusou ou chegou outra: a lista aberta acompanha (sem mexer no aceite em preenchimento)
    aoContar: (n) => { setTotal(n); if (aberta && !aceitando && itens && n !== itens.length) void carregar(); },
    aoNovo: () => setAberta(true),
  });

  useEffect(() => {
    if (!aberta) { setAceitando(null); return; }
    // Esc no aceite volta para a lista (não perde o que foi preenchido fechando a gaveta inteira)
    const aoTeclar = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector('[role="dialog"]')) { if (aceitando) setAceitando(null); else setAberta(false); } };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [aberta, aceitando]);

  function removida(id: string) {
    setLista((l) => l?.filter((s) => s.id !== id) ?? l);
    setTotal((t) => Math.max(0, t - 1));
    router.refresh();
  }

  // O cartão do chamado (portal / QR): Aceitar e Recusar, como sempre
  const cartaoOs = (s: Solicitacao) => (
    <article key={s.id} data-solicitacao={s.id} className="bg-white border border-surface-border rounded-card p-3 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-xs font-semibold text-primary-600">{s.numero}</span>
        <span className={cn("inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded",
          s.canal === "WhatsApp" ? "bg-ok-claro text-ok-texto" : "bg-acento-claro text-acento-hover")} data-canal={s.canal}>
          {s.canal === "QR Code" ? <QrCode className="w-3 h-3" /> : s.canal === "WhatsApp" ? <MessageCircle className="w-3 h-3" /> : <Headset className="w-3 h-3" />} {s.canal}
        </span>
      </div>
      <p className="mt-1 font-semibold text-ink leading-snug">{s.cliente}</p>
      <p className="mt-1 text-sm text-ink whitespace-pre-line line-clamp-4">{s.descricao}</p>

      <dl className="mt-2 space-y-1 text-xs text-ink-muted">
        <div className="flex items-start gap-1.5">
          <CalendarClock className="w-3.5 h-3.5 shrink-0 mt-px" />
          <span>Enviada em {formatarData(s.criadoEm, "dd/MM/yyyy 'às' HH:mm")}</span>
        </div>
        {s.endereco && <div className="flex items-start gap-1.5"><MapPin className="w-3.5 h-3.5 shrink-0 mt-px" /> <span>{s.endereco}</span></div>}
        {s.equipamento && <div className="flex items-start gap-1.5"><Wrench className="w-3.5 h-3.5 shrink-0 mt-px" /> <span>{s.equipamento}</span></div>}
        {s.contato && <div className="flex items-start gap-1.5"><Phone className="w-3.5 h-3.5 shrink-0 mt-px" /> <span className="break-all">{s.contato}</span></div>}
        {s.urgenciaCliente && (
          <div className="flex items-start gap-1.5 text-ink" data-urgencia-cliente>
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px text-atencao" />
            <span>Urgência informada pelo cliente: <span className="font-medium">{s.urgenciaCliente}</span></span>
          </div>
        )}
        <div className="flex items-center gap-2 pt-0.5">
          <span className="font-medium">Prioridade: {LABELS_PRIORIDADE[s.prioridade] ?? s.prioridade}</span>
          {s.fotos > 0 && <span className="inline-flex items-center gap-1"><ImageIcon className="w-3 h-3" /> {s.fotos} foto{s.fotos === 1 ? "" : "s"}</span>}
        </div>
      </dl>

      <div className="mt-3 flex items-center gap-2">
        {podeAceitar && (
          <button
            type="button" onClick={() => setAceitando(s.id)} data-aceitar-solicitacao={s.id}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-primary-500 hover:bg-primary-600 text-white text-sm font-semibold"
          >
            <Check className="w-4 h-4" /> Aceitar
          </button>
        )}
        <OsInativarBotao
          osId={s.id} numero={s.numero} status="AGUARDANDO_ATENDIMENTO" modo="recusar"
          className="flex-1 justify-center py-2"
          onAlterado={() => removida(s.id)}
        />
      </div>
      {s.conversaId && canalWhatsapp && (
        <Link href={`/atendimento?c=${encodeURIComponent(s.conversaId)}`} data-abrir-conversa-os={s.conversaId}
          className="mt-2 w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium text-primary-600 hover:bg-primary-50">
          <MessageCircle className="w-4 h-4" /> Abrir conversa
        </Link>
      )}
    </article>
  );

  if (!permitido) return <>{children}</>;

  return (
    <>
      {/* No desktop largo o calendário abre espaço para a gaveta e continua visível ao lado */}
      {/* No celular, o fim da tela deixa livre o lugar do botão Solicitações: ele cobria duas linhas da legenda */}
      <div className={cn("transition-[padding] duration-200 max-md:pb-14", aberta && "xl:pr-[24rem]")} data-agenda-com-solicitacoes>{children}</div>

      {/* ── Aba fixa (desktop/tablet): lateral direita ── */}
      {!aberta && (
        <button
          type="button"
          onClick={() => setAberta(true)}
          data-gaveta-aba
          title={`Solicitações de clientes (${total} pendente${total === 1 ? "" : "s"})`}
          className={cn(
            "hidden md:flex fixed right-0 top-1/2 -translate-y-1/2 z-40 flex-col items-center gap-2 py-3 px-2",
            "rounded-l-xl bg-primary-600 hover:bg-primary-700 text-white shadow-lg shadow-primary-900/20 transition-colors",
            total > 0 && "anim-gaveta-acena",
          )}
        >
          <Inbox className="w-4 h-4" />
          <span className="text-xs font-semibold tracking-wide [writing-mode:vertical-rl] rotate-180">Solicitações</span>
          <ContadorBolha total={total} />
        </button>
      )}

      {/* ── Botão flutuante (celular): acima do menu inferior ── */}
      {!aberta && (
        <button
          type="button"
          onClick={() => setAberta(true)}
          data-gaveta-aba-mobile
          className={cn(
            // abaixo do painel do sino (z-30), que abre por cima da tela inteira
            "md:hidden fixed right-4 bottom-24 z-20 inline-flex items-center gap-2 pl-3 pr-2 min-h-11 rounded-full",
            "bg-primary-600 text-white text-sm font-semibold shadow-lg shadow-primary-900/25",
            total > 0 && "anim-gaveta-acena",
          )}
        >
          <Inbox className="w-4 h-4" /> Solicitações <ContadorBolha total={total} />
        </button>
      )}

      {aberta && (
        <>
          {/* Fundo só no celular/tablet (no desktop o calendário segue utilizável) */}
          <div className="xl:hidden fixed inset-0 z-40 bg-black/30" onClick={() => setAberta(false)} aria-hidden />
          <aside
            data-gaveta
            data-gaveta-aceitando={aceitando ?? undefined}
            aria-label="Solicitações de clientes"
            aria-live="polite"
            className={cn(
              // App instalado no iPhone: o fim acima da barra de início e, em tela cheia, o topo abaixo do relógio
              "fixed z-50 bg-white flex flex-col shadow-2xl pb-[var(--area-segura-baixo)]",
              // celular: painel que sobe (quase tela cheia)
              aceitando ? "inset-0 h-[100dvh] rounded-none pt-[var(--area-segura-topo)]" : "inset-x-0 bottom-0 h-[92dvh] rounded-t-card anim-gaveta-sobe",
              // tablet/desktop: barra lateral à direita
              "md:inset-x-auto md:right-0 md:top-0 md:bottom-0 md:h-auto md:w-[24rem] md:rounded-none md:border-l md:border-surface-border md:anim-gaveta-entra",
              // Aceitando: a gaveta se alarga (animação suave; sem animação para quem pede menos movimento)
              "md:max-w-[100vw] md:transition-[width] md:duration-300 md:ease-out motion-reduce:transition-none",
              aceitando && "md:w-[42rem]",
            )}
          >
            <div className="md:hidden mx-auto mt-2 h-1.5 w-10 rounded-full bg-surface-border" aria-hidden />
            <header className="flex items-center justify-between gap-3 px-4 py-3 border-b border-surface-border">
              <div className="flex items-center gap-2 min-w-0">
                <div className="p-1.5 rounded-lg bg-primary-50 text-primary-600"><Inbox className="w-4 h-4" /></div>
                <div className="min-w-0">
                  <h2 className="font-semibold text-ink leading-tight">Solicitações</h2>
                  <p className="text-xs text-ink-muted" data-gaveta-total>
                    {total} pendente{total === 1 ? "" : "s"} · {canais}
                  </p>
                </div>
              </div>
              <button type="button" onClick={() => setAberta(false)} title="Fechar solicitações" className="p-1.5 rounded-lg text-ink-muted hover:bg-surface-alt max-md:min-w-11 max-md:min-h-11 max-md:inline-flex max-md:items-center max-md:justify-center">
                <X className="w-4 h-4" />
              </button>
            </header>

            {aceitando ? (
              <AceitarNaGaveta id={aceitando} tiposOs={tiposOs} onVoltar={() => { setAceitando(null); void carregar(); }} onAceito={(id) => { setAceitando(null); removida(id); }} />
            ) : (<>
            <div className="flex-1 overflow-y-auto p-3 space-y-3 bg-surface-alt/40">
              {erro && (
                itens?.length ? <p role="alert" className="text-sm text-atrasado-texto">{erro}</p> : <ErroAoCarregar oque="as solicitações" motivo={erro} onTentar={() => void carregar()} />
              )}
              {itens === null && !erro && (
                <p className="flex items-center justify-center gap-2 text-sm text-ink-muted py-10"><Loader2 className="w-4 h-4 animate-spin" /> Carregando…</p>
              )}
              {itens?.length === 0 && (
                <PrimeiraVez icone={Check} frase="Nenhuma solicitação pendente." texto={`O que os clientes mandam pelo ${canais} aparece aqui.`} />
              )}
              {itens?.map((item) => item.tipo === "whatsapp" ? <CartaoWhatsapp key={`wa:${item.c.id}`} c={item.c} /> : cartaoOs(item.s))}
            </div>

            <footer className="p-3 border-t border-surface-border">
              {veOs && <Link href={URL_SOLICITACOES} className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border border-surface-border text-sm font-medium text-ink hover:bg-surface-alt">
                <ExternalLink className="w-4 h-4" /> Abrir solicitações (tela completa)
              </Link>}
              {canalWhatsapp && (
                <Link href="/atendimento" data-abrir-atendimento className="mt-2 w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border border-surface-border text-sm font-medium text-ink hover:bg-surface-alt">
                  <MessageCircle className="w-4 h-4" /> Abrir o Atendimento (WhatsApp)
                </Link>
              )}
            </footer>
            </>)}
          </aside>
        </>
      )}
    </>
  );
}

function ContadorBolha({ total }: { total: number }) {
  return (
    <span className="relative inline-flex" data-gaveta-contador>
      {total > 0 && <span className="absolute inset-0 rounded-full bg-atencao/40 animate-ping opacity-60 motion-reduce:hidden" />}
      <span className={cn("relative min-w-[1.25rem] h-5 px-1 rounded-full text-[11px] font-bold flex items-center justify-center tabular-nums",
        total > 0 ? "bg-atencao text-white" : "bg-white/25 text-white")}>
        {total}
      </span>
    </span>
  );
}

/** A conversa aberta do WhatsApp na caixa: quem é, a última mensagem, quem está atendendo, e o atalho para a conversa */
function CartaoWhatsapp({ c }: { c: ConversaCaixa }) {
  return (
    <article data-solicitacao-whatsapp={c.id} className="bg-white border border-surface-border rounded-card p-3 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
          {c.naoLida && <span className="w-2 h-2 rounded-full bg-primary-600" aria-label="Não lida" data-nao-lida />}
          {(c.cliente ?? c.titulo) !== c.telefone && c.telefone}
        </span>
        <span className="inline-flex items-center gap-1 text-[10px] font-semibold bg-ok-claro text-ok-texto px-1.5 py-0.5 rounded">
          <MessageCircle className="w-3 h-3" /> WhatsApp
        </span>
      </div>
      <p className="mt-1 font-semibold text-ink leading-snug">{c.cliente ?? c.titulo}</p>
      {c.cliente && c.titulo !== c.telefone && <p className="text-xs text-ink-muted">{c.titulo}</p>}
      {c.previa && <p className="mt-1 text-sm text-ink line-clamp-3">{c.previa}</p>}
      <dl className="mt-2 space-y-1 text-xs text-ink-muted">
        <div className="flex items-start gap-1.5">
          <CalendarClock className="w-3.5 h-3.5 shrink-0 mt-px" />
          <span>Chegou em {formatarData(c.abertaEm, "dd/MM/yyyy 'às' HH:mm")}</span>
        </div>
        <div className="flex items-start gap-1.5" data-dono>
          <UserRound className="w-3.5 h-3.5 shrink-0 mt-px" />
          <span>{c.atendenteNome ? (c.minha ? "Comigo" : `Com ${c.atendenteNome}`) : "Sem atendente"}</span>
        </div>
      </dl>
      <div className="mt-3">
        <Link href={`/atendimento?c=${encodeURIComponent(c.id)}`} data-abrir-conversa
          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-primary-500 hover:bg-primary-600 text-white text-sm font-semibold">
          <MessageCircle className="w-4 h-4" /> Abrir conversa
        </Link>
      </div>
    </article>
  );
}
