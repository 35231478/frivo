"use client";

import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { AlertCircle, Check, Copy, Loader2, Send } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ListaIA } from "@/lib/ia/lista";
import { ListaRespostaIA } from "@/components/ia/lista-resposta-ia";

/**
 * A CONVERSA do Frivo IA: as mensagens, as listas com link e o campo de pergunta. A mesma no painel do topo
 * (components/ia/frivo-ia) e na página inteira (/frivo-ia, a opção de tela inicial). Só pergunta e mostra respostas:
 * a IA lê dados do sistema conforme o perfil e não altera nada.
 */

export interface Mensagem { papel: "usuario" | "assistente"; texto: string; erro?: boolean; listas?: ListaIA[] }
export interface EstadoIA { disponivel: boolean; ferramentas: string[] }
export interface Sugestao { texto: string; detalhe?: string }

/** Negrito **assim**, sem HTML: o texto da IA nunca vira marcação crua. */
function linhaFormatada(linha: string) {
  return linha.split(/(\*\*[^*]+\*\*)/g).map((parte, i) =>
    parte.startsWith("**") && parte.endsWith("**") && parte.length > 4
      ? <strong key={i} className="font-semibold">{parte.slice(2, -2)}</strong>
      : <Fragment key={i}>{parte}</Fragment>,
  );
}

function TextoIA({ texto }: { texto: string }) {
  return (
    <div className="space-y-1.5 text-sm leading-relaxed break-words">
      {texto.split("\n").map((l, i) => {
        const s = l.trimEnd();
        if (!s.trim()) return <div key={i} className="h-1" />;
        const titulo = /^#{1,4}\s+(.*)$/.exec(s);
        if (titulo) return <p key={i} className="font-semibold text-ink pt-1">{linhaFormatada(titulo[1])}</p>;
        const item = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/.exec(s);
        if (item) return <p key={i} className="pl-4 relative before:content-['•'] before:absolute before:left-1 before:text-ink-subtle">{linhaFormatada(item[1])}</p>;
        return <p key={i}>{linhaFormatada(s)}</p>;
      })}
    </div>
  );
}

function BotaoCopiar({ texto }: { texto: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button type="button" onClick={() => { navigator.clipboard?.writeText(texto).then(() => { setOk(true); setTimeout(() => setOk(false), 1500); }); }}
      className="inline-flex items-center gap-1 text-[11px] text-ink-subtle hover:text-ink" aria-label="Copiar resposta">
      {ok ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />} {ok ? "Copiado" : "Copiar"}
    </button>
  );
}

/** Lê a conversa guardada na aba (página inteira): volta da tela que a lista abriu e a conversa continua lá */
function lerGuardada(chave?: string): Mensagem[] {
  if (!chave || typeof window === "undefined") return [];
  try {
    const v = JSON.parse(window.sessionStorage.getItem(chave) ?? "[]");
    return Array.isArray(v) ? v.filter((m) => m && (m.papel === "usuario" || m.papel === "assistente") && typeof m.texto === "string").slice(-40) : [];
  } catch { return []; }
}

export function ConversaFrivoIA({ estado, sugestoes, introducao, aoNavegar, guardarEm, pagina = false, focar = false }: {
  /** null = ainda carregando (o painel só pergunta ao servidor quando abre) */
  estado: EstadoIA | null;
  sugestoes: Sugestao[];
  introducao?: ReactNode;
  /** Ao abrir um registro da lista (o painel fecha) */
  aoNavegar?: () => void;
  /** Chave da sessionStorage onde a conversa fica guardada (só na página inteira) */
  guardarEm?: string;
  pagina?: boolean;
  focar?: boolean;
}) {
  const [mensagens, setMensagens] = useState<Mensagem[]>([]);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const fimRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { setMensagens(lerGuardada(guardarEm)); }, [guardarEm]);
  useEffect(() => {
    if (!guardarEm) return;
    try { window.sessionStorage.setItem(guardarEm, JSON.stringify(mensagens.slice(-40))); } catch { /* aba sem storage: segue sem guardar */ }
  }, [guardarEm, mensagens]);
  useEffect(() => { if (mensagens.length || enviando) fimRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [mensagens, enviando]);
  useEffect(() => { if (focar) setTimeout(() => inputRef.current?.focus(), 50); }, [focar]);

  async function perguntar(p: string) {
    const pergunta = p.trim();
    if (!pergunta || enviando) return;
    const historico = mensagens.filter((m) => !m.erro).map(({ papel, texto }) => ({ papel, texto }));
    setMensagens((m) => [...m, { papel: "usuario", texto: pergunta }]);
    setTexto("");
    setEnviando(true);
    try {
      const res = await fetch("/api/ia/chat", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pergunta, historico }),
      });
      const d = await res.json().catch(() => ({}));
      setMensagens((m) => [...m, res.ok
        ? { papel: "assistente", texto: d.resposta ?? "", listas: Array.isArray(d.listas) ? d.listas : [] }
        : { papel: "assistente", texto: d.erro ?? "O Frivo IA está indisponível no momento.", erro: true }]);
    } catch {
      setMensagens((m) => [...m, { papel: "assistente", texto: "Erro de conexão. Tente de novo.", erro: true }]);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      <div className={cn("flex-1 overflow-y-auto", pagina ? "py-6" : "px-4 py-4 bg-surface-alt/50")} aria-live="polite">
        <div className={cn("space-y-3", pagina && "max-w-3xl mx-auto px-4")}>
          {!estado && (
            <p className="flex items-center gap-2 text-sm text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando…</p>
          )}
          {estado && !estado.disponivel && (
            <div className="flex gap-2 rounded-lg border border-atencao/20 bg-atencao-claro p-3 text-sm text-atencao-texto">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
              O Frivo IA está indisponível no momento. O resto do sistema funciona normalmente.
            </div>
          )}
          {mensagens.length === 0 && estado?.disponivel && (
            <div className="space-y-3">
              {introducao}
              {sugestoes.length > 0 && (pagina ? (
                <ul className="rounded-card border border-surface-border bg-white divide-y divide-surface-border" data-perguntas-prontas>
                  {sugestoes.map((s) => (
                    <li key={s.texto}>
                      <button type="button" onClick={() => perguntar(s.texto)} data-pergunta-pronta
                        className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-surface-alt">
                        <span className="text-sm text-ink">{s.texto}</span>
                        {s.detalhe && <span className="text-xs text-ink-muted tabular-nums shrink-0">{s.detalhe}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {sugestoes.map((s) => (
                    <button key={s.texto} type="button" onClick={() => perguntar(s.texto)}
                      className="text-xs rounded-full border border-surface-border bg-white px-3 py-1.5 text-ink hover:border-primary-300 hover:bg-primary-50">
                      {s.texto}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          )}
          {mensagens.map((m, i) => (
            <div key={i} className={cn("flex", m.papel === "usuario" ? "justify-end" : "justify-start")}>
              <div className={cn(
                "rounded-card px-3.5 py-2.5",
                pagina && m.papel === "assistente" ? "w-full max-w-2xl" : "max-w-[88%]",
                m.papel === "usuario" ? "bg-primary-600 text-white rounded-br-md text-sm whitespace-pre-wrap break-words"
                  : m.erro ? "bg-atrasado-claro border border-atrasado/20 text-atrasado-texto rounded-bl-md text-sm"
                    : "bg-white border border-surface-border text-ink rounded-bl-md",
              )}>
                {m.papel === "assistente" && !m.erro ? (
                  <>
                    <TextoIA texto={m.texto} />
                    {m.listas?.map((l, k) => <ListaRespostaIA key={k} lista={l} aoAbrir={aoNavegar} />)}
                    <div className="mt-2 flex justify-end"><BotaoCopiar texto={m.texto} /></div>
                  </>
                ) : m.texto}
              </div>
            </div>
          ))}
          {enviando && (
            <div className="flex items-center gap-2 text-sm text-ink-muted">
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Consultando o sistema…
            </div>
          )}
          <div ref={fimRef} />
        </div>
      </div>

      <form className={cn("border-t border-surface-border bg-white", pagina ? "py-3" : "p-3")} onSubmit={(e) => { e.preventDefault(); perguntar(texto); }}>
        <div className={cn("flex items-end gap-2", pagina && "max-w-3xl mx-auto px-4")}>
          <textarea ref={inputRef} value={texto} onChange={(e) => setTexto(e.target.value)} rows={1} maxLength={2000}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); perguntar(texto); } }}
            placeholder={estado?.disponivel === false ? "Indisponível no momento" : "Pergunte algo… (Enter envia)"}
            disabled={enviando || estado?.disponivel === false} aria-label="Pergunta para o Frivo IA"
            className="flex-1 resize-none max-h-32 rounded-card border border-surface-border px-3 py-2.5 text-sm focus:outline-none focus:border-primary-500 focus:ring-4 focus:ring-primary-500/10 disabled:bg-surface-alt" />
          <button type="submit" disabled={enviando || !texto.trim() || estado?.disponivel === false} aria-label="Enviar"
            className="p-2.5 rounded-card bg-primary-600 text-white hover:bg-primary-700 disabled:opacity-40">
            <Send className="w-4 h-4" />
          </button>
        </div>
      </form>
    </>
  );
}
