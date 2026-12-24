"use client";

import { useEffect, useRef, useState } from "react";
import { Paperclip, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { confirmar, toast } from "@/components/ui/avisos";
import { cn, formatarDataHora } from "@/lib/utils";
import {
  ANEXOS_MAX_COMENTARIO, PARA_TODOS, TEXTO_MAX_COMENTARIO, enderecoAnexoComentario, erroDoComentario, textoTamanho,
  type ComentarioExterno, type OpcaoDestinatario,
} from "@/lib/os/ficha/comentarios-externos";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

/**
 * OS IGUAL AO FIELD, PARTE 5: a COMUNICAÇÃO EXTERNA da aba Comentários (a conversa com o cliente). Em cima, os
 * comentários, do mais antigo ao mais novo, com os anexos; embaixo, como no Field: "Digite aqui", "Comentar para",
 * "Adicionar anexo" (até 10, de até 2 MB) e Responder. O cliente vê no Portal e recebe por e-mail.
 */
export function ComunicacaoExterna({ osId, podeResponder, inicial = null }: {
  osId: string;
  podeResponder: boolean;
  /** Para os testes: a lista já pronta (sem ir ao servidor) */
  inicial?: { comentarios: ComentarioExterno[]; destinatarios: OpcaoDestinatario[] } | null;
}) {
  const [comentarios, setComentarios] = useState<ComentarioExterno[]>(inicial?.comentarios ?? []);
  const [destinatarios, setDestinatarios] = useState<OpcaoDestinatario[]>(inicial?.destinatarios ?? []);
  const [carregando, setCarregando] = useState(!inicial);
  const [texto, setTexto] = useState("");
  const [para, setPara] = useState(PARA_TODOS);
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [enviando, setEnviando] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);
  const fim = useRef<HTMLDivElement>(null);
  const [falhou, setFalhou] = useState(false);
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    if (inicial) return;
    let vivo = true;
    fetch(`/api/ordens/${osId}/comentarios-externos`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : Promise.reject())).then((d) => {
      if (!vivo || !d) return;
      setComentarios(d.comentarios ?? []);
      setDestinatarios(d.destinatarios ?? []);
    }).catch(() => { if (vivo) setFalhou(true); }).finally(() => vivo && setCarregando(false));
    return () => { vivo = false; };
  }, [osId, inicial, tentativa]);
  useEffect(() => { fim.current?.scrollIntoView?.({ block: "end" }); }, [comentarios.length]);

  function escolher(lista: FileList | null) {
    const novos = [...arquivos, ...Array.from(lista ?? [])];
    const erro = erroDoComentario("x", novos.map((f) => ({ tamanho: f.size })));
    if (erro) { toast(erro, "erro"); return; }
    setArquivos(novos);
  }

  // CE-12: o comentário da equipe se exclui (some da OS e do portal); o e-mail que já saiu não volta
  async function excluir(c: ComentarioExterno) {
    const mensagem = c.destinatarios.length ? "Sai da OS e do portal do cliente. O e-mail já enviado não volta." : "Sai da OS e do portal do cliente.";
    if (!(await confirmar({ titulo: "Excluir o comentário?", mensagem, confirmarTexto: "Excluir", perigo: true }))) return;
    const r = await fetch(`/api/ordens/${osId}/comentarios-externos/${c.id}`, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) { toast((await r?.json().catch(() => null))?.erro ?? "Não foi possível excluir. Tente de novo.", "erro"); return; }
    setComentarios((l) => l.filter((x) => x.id !== c.id)); toast("Comentário excluído.");
  }

  async function responder() {
    const erro = erroDoComentario(texto, arquivos.map((f) => ({ tamanho: f.size })));
    if (erro) { toast(erro, "erro"); return; }
    setEnviando(true);
    try {
      const corpo = new FormData();
      corpo.set("texto", texto.trim());
      corpo.set("para", para);
      for (const f of arquivos) corpo.append("anexos", f, f.name);
      const r = await fetch(`/api/ordens/${osId}/comentarios-externos`, { method: "POST", body: corpo });
      const d = await r.json().catch(() => null);
      if (!r.ok) { toast(d?.erro ?? "Não foi possível enviar o comentário. Tente de novo.", "erro"); return; }
      if (d?.comentario) setComentarios((l) => [...l, d.comentario]);
      setTexto(""); setArquivos([]);
      if (d?.email?.enviado) toast("Comentário enviado ao cliente.");
      else toast(`Comentário gravado; o cliente vê no portal. O e-mail não saiu${d?.email?.erro ? `: ${d.email.erro}` : "."}`, "erro");
    } catch {
      toast("Sem conexão. Tente de novo.", "erro");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section className="rounded-card border border-surface-border bg-white flex flex-col min-h-[24rem]" data-comunicacao-externa>
      <div className="flex-1 overflow-y-auto p-4 space-y-3 max-h-[calc(100dvh-26rem)] min-h-[12rem]" data-lista-comentarios-externos>
        {carregando ? (
          <p className="text-sm text-ink-muted text-center py-8">Carregando…</p>
        ) : falhou && !comentarios.length ? (
          <ErroAoCarregar oque="os comentários" onTentar={() => { setFalhou(false); setCarregando(true); setTentativa((n) => n + 1); }} />
        ) : comentarios.length === 0 ? (
          <PrimeiraVez frase="Nenhum comentário." texto="O cliente vê e responde pelo portal." data-comentarios-externos-vazio />
        ) : comentarios.map((c) => (
          <article key={c.id} className="flex gap-3" data-comentario-externo={c.id} data-de={c.doCliente ? "cliente" : "equipe"}>
            <span className={cn("w-8 h-8 rounded-full text-sm font-semibold flex items-center justify-center shrink-0", c.doCliente ? "bg-atencao-claro text-atencao-texto" : "bg-acento-claro text-acento")} aria-hidden>{(c.autor.trim()[0] ?? "?").toUpperCase()}</span>
            <div className={cn("min-w-0 flex-1 rounded-lg border px-3 py-2", c.doCliente ? "border-atencao/30 bg-atencao-claro/40" : "border-surface-border bg-surface-page")}>
              <p className="text-xs text-ink-muted">
                <span className="font-semibold text-ink">{c.autor}</span>
                {/* Parte 16: a resposta que o cliente escreveu no portal */}
                {c.doCliente && <span className="ml-1.5 rounded bg-atencao-claro px-1.5 py-0.5 text-[11px] font-semibold text-atencao-texto" data-resposta-portal>Cliente, pelo portal</span>}
                {" "}· {formatarDataHora(c.criadoEm)}{c.editadoEm && <span title={`Corrigido em ${formatarDataHora(c.editadoEm)}. O texto anterior está no histórico da OS.`} data-comentario-corrigido> · Corrigido</span>}
              </p>
              {c.texto && <p className="mt-1 text-sm text-ink whitespace-pre-wrap break-words">{c.texto}</p>}
              {c.anexos.length > 0 && (
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {c.anexos.map((a) => (
                    <li key={a.id}>
                      <a href={enderecoAnexoComentario(osId, a.id)} target="_blank" rel="noopener noreferrer" data-anexo-comentario
                        className="inline-flex items-center gap-1 rounded-full border border-surface-border bg-white px-2 py-0.5 text-xs text-ink hover:text-acento">
                        <Paperclip className="w-3 h-3" aria-hidden /> {a.nome} <span className="text-ink-muted">{textoTamanho(a.tamanho)}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              )}
              {c.destinatarios.length > 0 && <p className="mt-1.5 text-[11px] text-ink-muted" data-destinatarios-comentario>Enviado para {c.destinatarios.join(", ")}</p>}
            </div>
            {podeResponder && !c.doCliente && (
              <button type="button" onClick={() => excluir(c)} aria-label={`Excluir o comentário de ${c.autor}`} title="Excluir" data-excluir-comentario={c.id}
                className="self-start p-2.5 sm:p-1.5 rounded text-ink-muted hover:text-atrasado hover:bg-atrasado-claro"><Trash2 className="w-4 h-4" aria-hidden /></button>
            )}
          </article>
        ))}
        <div ref={fim} />
      </div>

      {podeResponder && (
        <div className="border-t border-surface-linha p-3 space-y-2" data-escrever-comentario-externo>
          <textarea value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Digite aqui" aria-label="Comentário para o cliente" maxLength={TEXTO_MAX_COMENTARIO} rows={3}
            className="w-full resize-y rounded-lg border border-surface-border bg-white px-3 py-2 text-sm text-ink placeholder:text-ink-subtle focus:outline-none focus-visible:ring-2 focus-visible:ring-acento" data-texto-comentario-externo />
          {arquivos.length > 0 && (
            <ul className="flex flex-wrap gap-1.5" data-arquivos-escolhidos>
              {arquivos.map((f, i) => (
                <li key={`${f.name}-${i}`} className="inline-flex items-center gap-1 rounded-full border border-surface-border bg-surface-page pl-2 pr-1 py-0.5 text-xs text-ink">
                  {f.name} <span className="text-ink-muted">{textoTamanho(f.size)}</span>
                  <button type="button" onClick={() => setArquivos((l) => l.filter((_, j) => j !== i))} aria-label={`Tirar ${f.name}`} className="rounded-full p-0.5 hover:bg-surface-alt"><X className="w-3 h-3" /></button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm text-ink-muted min-w-0">
              <span className="shrink-0">Comentar para:</span>
              <select value={para} onChange={(e) => setPara(e.target.value)} aria-label="Comentar para" data-comentar-para disabled={!destinatarios.length}
                className="min-w-0 max-w-[16rem] truncate bg-transparent text-sm font-semibold text-acento rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-acento cursor-pointer disabled:text-ink-muted">
                {destinatarios.length ? (
                  <>
                    <option value={PARA_TODOS}>Cliente (todos os contatos)</option>
                    {destinatarios.map((d) => <option key={d.email} value={d.email}>{d.rotulo}</option>)}
                  </>
                ) : <option value={PARA_TODOS}>Cliente (sem e-mail; vê no portal)</option>}
              </select>
            </label>
            <input ref={entrada} type="file" multiple className="hidden" onChange={(e) => { escolher(e.target.files); e.target.value = ""; }} data-entrada-anexo-comentario />
            <Button type="button" variant="ghost" size="sm" onClick={() => entrada.current?.click()} data-adicionar-anexo-comentario>
              <Paperclip className="w-4 h-4" /> Adicionar anexo <span className="text-xs text-ink-muted">(até {ANEXOS_MAX_COMENTARIO}, 2 MB)</span>
            </Button>
            <Button type="button" size="sm" className="ml-auto" onClick={responder} disabled={enviando || (!texto.trim() && !arquivos.length)} data-responder-comentario-externo>
              {enviando ? "Enviando…" : "Responder"}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
