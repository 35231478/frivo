"use client";

import { registrarVoltar } from "@/components/ui/camadas";
import { CAMADA } from "@/lib/ui/camadas";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, Info, X, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { CLASSE_JANELA } from "@/lib/ui/janela";
import { textoDeErroParaTela } from "@/lib/ui/erro-generico";

/**
 * Toast e confirmação DA CASA (UX-3/Y1): um jeito só de avisar e de confirmar em todo o
 * sistema, no lugar dos alert()/confirm() nativos do navegador.
 *
 * Uso imperativo, de qualquer client component (sem provider):
 *   toast("Salvo.");                                  // sucesso (padrão)
 *   toast("Não foi possível salvar.", "erro");
 *
 * Texto do toast (manifesto, princípio 3; docs/componentes-base-despoluicao.md): frase curta com
 * ponto final, voz impessoal, sem "!", sem "com sucesso", sem emoji — "Orçamento criado.", não
 * "Pronto! Seu orçamento foi criado!". O ratchet (tests/unit/despoluicao-ratchet.test.ts) acusa "!".
 *   if (!(await confirmar({ mensagem: "Cancelar esta conta?" }))) return;
 *
 * O <Avisos /> é montado UMA vez por layout (dashboard — que também cobre o app do
 * técnico — e portal). Sem host montado, confirmar() cai no confirm() nativo para
 * nunca travar um fluxo.
 */

export type TipoToast = "sucesso" | "erro" | "info";
/** Um botão no toast (ex.: "Desfazer"): clicar roda a ação e fecha o toast */
export interface AcaoToast { rotulo: string; onClick: () => void }
interface ItemToast { id: number; mensagem: string; tipo: TipoToast; acao?: AcaoToast }
export interface OpcoesConfirmar {
  mensagem: string;
  titulo?: string;
  /** Texto do botão que confirma (padrão: "Confirmar"). */
  confirmarTexto?: string;
  cancelarTexto?: string;
  /** Ação destrutiva: botão vermelho. */
  perigo?: boolean;
  /** Só avisa (o motivo de não poder): um botão para fechar */
  soAviso?: boolean;
  /** D15: sem entrada própria no histórico (a pergunta do voltar de uma camada: quem a chamou trata o voltar) */
  semVoltar?: boolean;
}
interface PedidoConfirmar extends OpcoesConfirmar { resolver: (ok: boolean) => void; /** Quem tinha o foco: volta para ele */ antes: HTMLElement | null }

/** O que a ação faz quando apaga ou perde o que existe (o verbo do botão, ou da pergunta quando o botão é o padrão) */
const PERDE_DADO = /^(excluir|apagar|remover|descartar|sair sem salvar|cancelar|estornar|limpar|substituir|desfazer|zerar|sobrescrever|reverter|perder|jogar fora)\b/i;

/**
 * A confirmação pode apagar ou perder dado? Então o foco abre em "Continuar"/"Voltar"/"Cancelar", não na ação: um Enter
 * sem querer não perde nada (é o botão vermelho que se escolhe de propósito, com o clique ou o Tab).
 */
export function confirmacaoQuePerde(o: Pick<OpcoesConfirmar, "perigo" | "confirmarTexto" | "titulo" | "mensagem">): boolean {
  if (o.perigo) return true;
  if (o.confirmarTexto) return PERDE_DADO.test(o.confirmarTexto.trim());
  return PERDE_DADO.test((o.titulo ?? o.mensagem ?? "").trim());
}

let proximoId = 1;
const estado: { toasts: ItemToast[]; confirmacao: PedidoConfirmar | null; soltarVoltar: (() => void) | null } = { toasts: [], confirmacao: null, soltarVoltar: null };
const ouvintes = new Set<() => void>();
let hosts = 0;
const avisar = () => ouvintes.forEach((f) => f());

/** Mostra um toast no canto da tela (some sozinho; "erro" e o com ação ficam mais tempo; `tempoMs` para o texto maior). */
export function toast(mensagem: string, tipo: TipoToast = "sucesso", acao?: AcaoToast, tempoMs = tipo === "erro" || acao ? 7000 : 4000) {
  const id = proximoId++;
  // O erro genérico da API ("Não autorizado", "Dados inválidos") sai com a frase da casa e a ação
  estado.toasts = [...estado.toasts, { id, mensagem: tipo === "erro" ? textoDeErroParaTela(mensagem) : mensagem, tipo, acao }];
  avisar();
  setTimeout(() => {
    estado.toasts = estado.toasts.filter((t) => t.id !== id);
    avisar();
  }, tempoMs);
}

/** Confirmação no padrão da casa. Resolve true (confirmou) ou false (cancelou/fechou). */
export function confirmar(opcoes: OpcoesConfirmar | string): Promise<boolean> {
  const o = typeof opcoes === "string" ? { mensagem: opcoes } : opcoes;
  // Sem host (tela fora dos layouts): não trava o fluxo — usa o nativo
  if (hosts === 0) return Promise.resolve(window.confirm(o.mensagem));
  return new Promise((resolver) => {
    // Um pedido por vez: um novo cancela o anterior (não deveria acontecer)
    if (estado.confirmacao) responder(false);
    estado.confirmacao = { ...o, resolver, antes: typeof document !== "undefined" ? (document.activeElement as HTMLElement | null) : null };
    // D15: o voltar do aparelho com a confirmação na tela = "Cancelar" (e não sai da tela de trás)
    if (!o.semVoltar) estado.soltarVoltar = registrarVoltar({ fechar: () => responder(false) });
    avisar();
  });
}

function responder(ok: boolean) {
  const soltar = estado.soltarVoltar;
  estado.soltarVoltar = null;
  soltar?.();
  const c = estado.confirmacao;
  estado.confirmacao = null;
  c?.resolver(ok);
  avisar();
  // O foco volta para onde estava (o campo, o botão que perguntou), se ainda estiver na tela
  const antes = c?.antes;
  if (antes && typeof document !== "undefined") setTimeout(() => { if (document.contains(antes) && !document.querySelector("[data-confirmacao]")) antes.focus?.({ preventScroll: true }); }, 0);
}

/** Há uma confirmação na tela? (o Esc e o Tab são dela, e não da janela de trás) */
export const confirmacaoNaTela = () => !!estado.confirmacao;

/** Fecha a confirmação na tela como "Cancelar" (o voltar do aparelho durante a pergunta de uma camada) */
export function cancelarConfirmacao() { if (estado.confirmacao) responder(false); }

const ICONE: Record<TipoToast, typeof CheckCircle2> = { sucesso: CheckCircle2, erro: XCircle, info: Info };
/** Como no Conta Azul: cartão branco com a borda na cor do tipo, o título, o texto e o × */
const COR: Record<TipoToast, { borda: string; icone: string }> = {
  sucesso: { borda: "border-success-600", icone: "text-success-600" },
  erro: { borda: "border-atrasado", icone: "text-atrasado" },
  info: { borda: "border-acento", icone: "text-acento" },
};
const TITULO_TOAST: Record<TipoToast, string> = { sucesso: "Sucesso", erro: "Erro", info: "Aviso" };

/** O topo dos toasts: 1,25rem, ou a área segura do aparelho (--area-segura-topo, app/globals.css) mais 0,5rem */
export const TOPO_TOAST = "top-[max(1.25rem,calc(var(--area-segura-topo)+0.5rem))]";

/** Host dos toasts e da confirmação — montar UMA vez por layout. */
export function Avisos({ noCorpo = false }: {
  /**
   * 3ª rodada do app (celular ruim): os avisos vão para o <body>. Na área de rolagem do app do técnico (fixa na tela,
   * uma camada à parte), ficavam ATRÁS da câmera em tela cheia: com a memória cheia, a foto não era guardada e o técnico
   * não via o aviso
   */
  noCorpo?: boolean;
}) {
  const [, setTick] = useState(0);
  const [corpo, setCorpo] = useState<HTMLElement | null>(null);
  useEffect(() => { if (noCorpo) setCorpo(document.body); }, [noCorpo]);
  useEffect(() => {
    const f = () => setTick((n) => n + 1);
    ouvintes.add(f);
    hosts++;
    return () => { ouvintes.delete(f); hosts--; };
  }, []);

  const c = estado.confirmacao;
  const caixa = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!c) return;
    // Na captura, antes da janela de trás: o Esc é "Cancelar" só aqui, e o Tab não sai da confirmação
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); responder(false); return; }
      if (e.key !== "Tab") return;
      e.stopPropagation();
      const botoes = [...(caixa.current?.querySelectorAll<HTMLElement>("button") ?? [])];
      if (!botoes.length) return;
      const i = botoes.indexOf(document.activeElement as HTMLElement);
      const proximo = e.shiftKey ? (i <= 0 ? botoes.length - 1 : i - 1) : (i < 0 || i === botoes.length - 1 ? 0 : i + 1);
      e.preventDefault();
      botoes[proximo].focus();
    }
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [c]);

  const avisos = (
    <>
      {/* Toasts */}
      {/* G11 (teste de campo de 19/12): abaixo da área segura do celular (relógio e bateria do iPhone). No computador a
          área segura é 0 e o topo continua 1,25rem (o mesmo top-5 de antes) */}
      <div className={`fixed ${TOPO_TOAST} right-5 ${CAMADA.toast} flex flex-col gap-2 items-end pointer-events-none`} aria-live="polite" data-toasts>
        {estado.toasts.map((t) => {
          const Icone = ICONE[t.tipo];
          return (
            <div key={t.id} role="status" data-toast={t.tipo}
              className={cn("pointer-events-auto flex items-start gap-2.5 w-[22rem] max-w-[calc(100vw-2.5rem)] bg-white text-ink text-sm border rounded-card px-4 py-3 shadow-card-hover animate-in fade-in slide-in-from-top-2", COR[t.tipo].borda)}>
              <Icone className={cn("w-5 h-5 shrink-0", COR[t.tipo].icone)} aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="font-semibold" data-toast-titulo>{TITULO_TOAST[t.tipo]}</p>
                <p className="whitespace-pre-wrap break-words text-ink-muted" data-toast-texto>{t.mensagem}</p>
              </div>
              {t.acao && (
                <button type="button" data-toast-acao className="shrink-0 font-semibold text-acento underline underline-offset-2 hover:opacity-80"
                  onClick={() => { estado.toasts = estado.toasts.filter((x) => x.id !== t.id); avisar(); t.acao!.onClick(); }}>
                  {t.acao.rotulo}
                </button>
              )}
              <button type="button" aria-label="Fechar" className="text-ink-muted hover:text-ink shrink-0 relative before:absolute before:-inset-[14px] before:content-['']"
                onClick={() => { estado.toasts = estado.toasts.filter((x) => x.id !== t.id); avisar(); }}>
                <X className="w-4 h-4" />
              </button>
            </div>
          );
        })}
      </div>

      {/* Confirmação */}
      {c && (
        // O padrão das janelas (lib/ui/janela.ts), na largura pequena: o título com a linha embaixo, a mensagem, e o
        // rodapé com a linha em cima, o Cancelar à esquerda e a ação à direita. Como no Conta Azul, abre no alto da tela,
        // com o × no canto (o mesmo que Cancelar) e sem ícone no título. No celular, os dois na largura toda, a
        // ação em cima (app/globals.css, data-confirmacao)
        <div className={`fixed inset-0 ${CAMADA.confirmacao} flex items-start justify-center p-4 pt-[max(1rem,var(--area-segura-topo))] sm:pt-10`} role="dialog" aria-modal="true" aria-label={c.titulo ?? "Confirmar"} data-confirmacao>
          <div className="absolute inset-0 bg-ink/40" onClick={() => responder(false)} />
          <div ref={caixa} className={cn("relative bg-white border border-surface-border rounded-card shadow-elevated w-full text-left whitespace-normal", CLASSE_JANELA.pequena)}>
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-surface-border">
              <h3 className="min-w-0 font-display text-base font-semibold text-ink">{c.titulo ?? "Confirmar"}</h3>
              <button type="button" aria-label="Fechar" title="Fechar" onClick={() => responder(false)} data-confirmar-fechar
                className="shrink-0 relative text-ink-muted hover:text-ink before:absolute before:-inset-3 before:content-['']">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="px-5 py-4 text-sm text-ink-muted whitespace-pre-wrap">{c.mensagem}</p>
            <div className={cn("flex items-center gap-2 px-5 py-4 border-t border-surface-border", c.soAviso ? "justify-end" : "justify-between")} data-rodape-janela="">
              {!c.soAviso && <button type="button" autoFocus={confirmacaoQuePerde(c)} data-confirmar-nao data-cancelar-janela onClick={() => responder(false)}
                className="min-h-[44px] px-4 py-2.5 text-sm font-medium rounded-lg border border-surface-border text-ink hover:bg-surface-alt">
                {c.cancelarTexto ?? "Cancelar"}
              </button>}
              <button type="button" autoFocus={!confirmacaoQuePerde(c)} data-confirmar-sim onClick={() => responder(true)}
                className={cn("min-h-[44px] px-4 py-2.5 text-sm font-semibold rounded-lg text-white",
                  c.perigo ? "bg-atrasado hover:brightness-95" : "bg-primary-500 hover:bg-primary-600")}>
                {c.confirmarTexto ?? "Confirmar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
  return corpo ? createPortal(avisos, corpo) : avisos;
}
