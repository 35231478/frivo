"use client";

import { Fragment, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, Bot, FileSpreadsheet, FileText, Loader2, Paperclip, Send, Trash2, X } from "lucide-react";
import { ListaDosDocumentos } from "@/components/orcamento/lista-dos-documentos";
import { AjustesDoOrcamento } from "@/components/orcamento/ajustes-do-orcamento";
import { cn } from "@/lib/utils";
import { CAMADA } from "@/lib/ui/camadas";
import { confirmar } from "@/components/ui/avisos";
import {
  DOCUMENTO_MAX_BYTES, MIME_PDF, conferirAnuncio, resumoDocumento, type DocumentoIA,
} from "@/lib/ia/orcamento/documentos";
import { ROTULO_RESUMO, rotuloCitacao, type CitacaoIA, type MensagemIA, type SegmentoIA } from "@/lib/ia/orcamento/conversa";
import { ErroAoCarregar } from "@/components/ui/sem-dado";

/**
 * FRIVO IA, FASE 3 (Entrega A) — "Elaborar com a IA" no orçamento: o botão no topo e o painel ao lado, preso a este
 * orçamento. A pessoa manda os documentos da obra (PDF ou planilha; DWG não), pede o resumo do escopo e dos riscos e
 * conversa. Cada ponto da resposta mostra de onde saiu (documento e página, vindos da API). A IA só lê: nada no
 * orçamento muda, e nada vai ao cliente.
 */

// Textos da tela sem falar de IA nem da chave (regra do Edione, a mesma do "Ler documento"): só o botão diz "IA"
const MSG_INDISPONIVEL_TELA = "Perguntas indisponíveis no momento. Os documentos e a conversa continuam aqui.";

interface EstadoPainel { disponivel: boolean; documentos: DocumentoIA[]; mensagens: MensagemIA[] }
type Envio = { nome: string; feitas: number; total: number };

/* ───────── O texto da IA com as citações no lugar ───────── */

const MARCA = /\uE000(\d+)\uE001/g;

/** Negrito **assim** e as marcas de citação viram o chip; nada de HTML cru */
function trechoFormatado(linha: string, citacoes: CitacaoIA[][], orcamentoId: string) {
  return linha.split(/(\*\*[^*]+\*\*|\uE000\d+\uE001)/g).map((parte, i) => {
    const marca = /^\uE000(\d+)\uE001$/.exec(parte);
    if (marca) return <Citacoes key={i} lista={citacoes[Number(marca[1])] ?? []} orcamentoId={orcamentoId} />;
    if (parte.startsWith("**") && parte.endsWith("**") && parte.length > 4) return <strong key={i} className="font-semibold">{parte.slice(2, -2)}</strong>;
    return <Fragment key={i}>{parte}</Fragment>;
  });
}

/** Os documentos que ainda abrem no navegador (sem o armazenamento ligado, o PDF sai do banco depois de enviado) */
const DocumentosQueAbrem = createContext<ReadonlySet<string>>(new Set());

function Citacoes({ lista, orcamentoId }: { lista: CitacaoIA[]; orcamentoId: string }) {
  const abrem = useContext(DocumentosQueAbrem);
  // Mesma página do mesmo documento citada duas vezes no trecho: um chip só
  const unicas = lista.filter((c, i) => lista.findIndex((o) => o.documentoId === c.documentoId && rotuloCitacao(o) === rotuloCitacao(c)) === i);
  const chip = "inline-flex items-center gap-1 mx-0.5 px-1.5 py-px rounded-md bg-primary-50 text-primary-700 text-[11px] font-medium align-baseline whitespace-nowrap";
  return (
    <>
      {unicas.map((c, i) => {
        const conteudo = <>{rotuloCitacao(c)}<span className="text-ink-muted font-normal max-w-[9rem] truncate">· {c.nome}</span></>;
        return abrem.has(c.documentoId) ? (
          <a key={i} href={`/api/orcamentos/${orcamentoId}/ia/documentos/${c.documentoId}${c.pagina ? `#page=${c.pagina}` : ""}`} target="_blank" rel="noreferrer"
            title={`${c.nome}: “${c.trecho}”`} data-citacao className={cn(chip, "hover:bg-primary-100")}>{conteudo}</a>
        ) : (
          <span key={i} title={`${c.nome}: “${c.trecho}”`} data-citacao className={chip}>{conteudo}</span>
        );
      })}
    </>
  );
}

function RespostaIA({ m, orcamentoId }: { m: MensagemIA; orcamentoId: string }) {
  const segmentos: SegmentoIA[] = m.segmentos?.length ? m.segmentos : [{ texto: m.texto, citacoes: [] }];
  const citacoes: CitacaoIA[][] = [];
  const texto = segmentos.map((s) => {
    if (!s.citacoes.length) return s.texto;
    citacoes.push(s.citacoes);
    // a marca vai antes da quebra de linha final do trecho, para o chip ficar na mesma linha
    const fim = /\s*$/.exec(s.texto)![0];
    return `${s.texto.slice(0, s.texto.length - fim.length)}\uE000${citacoes.length - 1}\uE001${fim}`;
  }).join("").trim();
  return (
    <div className="space-y-1.5 text-sm leading-relaxed break-words" data-resposta-ia>
      {texto.split("\n").map((l, i) => {
        const s = l.trimEnd();
        if (!s.replace(MARCA, "").trim()) return s.trim() ? <p key={i}>{trechoFormatado(s, citacoes, orcamentoId)}</p> : <div key={i} className="h-1" />;
        const titulo = /^#{1,4}\s+(.*)$/.exec(s);
        if (titulo) return <p key={i} className="font-semibold text-ink pt-1">{trechoFormatado(titulo[1], citacoes, orcamentoId)}</p>;
        const item = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/.exec(s);
        if (item) return <p key={i} className="pl-4 relative before:content-['•'] before:absolute before:left-1 before:text-ink-muted">{trechoFormatado(item[1], citacoes, orcamentoId)}</p>;
        return <p key={i}>{trechoFormatado(s, citacoes, orcamentoId)}</p>;
      })}
    </div>
  );
}

/* ───────── O painel ───────── */

async function lerJson(r: Response) {
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(typeof d?.erro === "string" ? d.erro : "Não foi possível concluir agora. Tente de novo.");
  return d;
}

export function ElaborarComIA({ orcamentoId, codigo, podeEditar, aviso, podeLevar = false, avisoLevar }: {
  orcamentoId: string; codigo: string; podeEditar: boolean;
  /** Por que está só para ler (ex.: orçamento cancelado) */
  aviso?: string;
  /** Entrega B: o orçamento recebe as linhas da lista (está em rascunho) */
  podeLevar?: boolean;
  /** Por que não recebe (ex.: já enviado) */
  avisoLevar?: string;
}) {
  const [aba, setAba] = useState<"perguntas" | "lista" | "ajustes">("perguntas");
  const [aberto, setAberto] = useState(false);
  const [montado, setMontado] = useState(false);
  const [estado, setEstado] = useState<EstadoPainel | null>(null);
  const [erroCarga, setErroCarga] = useState<string | null>(null);
  const [envios, setEnvios] = useState<Record<string, Envio>>({});
  const [avisoArquivo, setAvisoArquivo] = useState<string | null>(null);
  const [pergunta, setPergunta] = useState("");
  const [pensando, setPensando] = useState<string | null>(null);
  const [erroPergunta, setErroPergunta] = useState<string | null>(null);
  const arquivoRef = useRef<HTMLInputElement>(null);
  const fimRef = useRef<HTMLDivElement>(null);

  useEffect(() => setMontado(true), []);

  const carregar = useCallback(async () => {
    try {
      const d = await lerJson(await fetch(`/api/orcamentos/${orcamentoId}/ia`));
      setEstado({ disponivel: !!d.disponivel, documentos: d.documentos ?? [], mensagens: d.mensagens ?? [] });
      setErroCarga(null);
    } catch (e) {
      setErroCarga(e instanceof Error ? e.message : "Não foi possível abrir. Tente de novo.");
    }
  }, [orcamentoId]);

  useEffect(() => { if (aberto && !estado) carregar(); }, [aberto, estado, carregar]);
  useEffect(() => {
    if (!aberto) return;
    const fechar = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented) { e.preventDefault(); setAberto(false); } };
    window.addEventListener("keydown", fechar);
    return () => window.removeEventListener("keydown", fechar);
  }, [aberto]);
  useEffect(() => { fimRef.current?.scrollIntoView?.({ block: "end" }); }, [estado?.mensagens.length, pensando]);

  const documentos = estado?.documentos ?? [];
  const prontos = documentos.filter((d) => d.status === "PRONTO");
  const abrem = useMemo(() => new Set(documentos.filter((d) => d.guardado).map((d) => d.id)), [documentos]);
  const enviando = Object.keys(envios).length > 0;

  async function enviarArquivo(file: File) {
    const erro = conferirAnuncio(file.name, file.size);
    if (erro) { setAvisoArquivo(`${file.name}: ${erro}`); return; }
    let docId: string | null = null;
    try {
      const ini = await lerJson(await fetch(`/api/orcamentos/${orcamentoId}/ia/documentos`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nome: file.name, tamanho: file.size }),
      }));
      const doc: DocumentoIA = ini.documento;
      docId = doc.id;
      setEstado((e) => (e ? { ...e, documentos: [...e.documentos, doc] } : e));
      setEnvios((v) => ({ ...v, [doc.id]: { nome: doc.nome, feitas: 0, total: ini.partes } }));
      for (let i = 0; i < ini.partes; i++) {
        const parte = file.slice(i * ini.parteMaxBytes, (i + 1) * ini.parteMaxBytes);
        await lerJson(await fetch(`/api/orcamentos/${orcamentoId}/ia/documentos/${doc.id}?parte=${i}`, {
          method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: parte,
        }));
        setEnvios((v) => ({ ...v, [doc.id]: { ...v[doc.id], feitas: i + 1 } }));
      }
      await lerJson(await fetch(`/api/orcamentos/${orcamentoId}/ia/documentos/${doc.id}`, { method: "POST" }));
    } catch (e) {
      setAvisoArquivo(`${file.name}: ${e instanceof Error ? e.message : "não foi possível enviar."}`);
    } finally {
      if (docId) setEnvios((v) => { const n = { ...v }; delete n[docId!]; return n; });
      await carregar();
    }
  }

  async function aoEscolher(files: FileList | null) {
    setAvisoArquivo(null);
    for (const f of Array.from(files ?? [])) await enviarArquivo(f);
    if (arquivoRef.current) arquivoRef.current.value = "";
  }

  async function excluir(d: DocumentoIA) {
    const sim = await confirmar({
      titulo: `Excluir ${d.nome}?`, perigo: true, confirmarTexto: "Excluir", cancelarTexto: "Cancelar",
      mensagem: "O documento sai da conversa. O que já foi respondido continua salvo.",
    });
    if (!sim) return;
    try {
      await lerJson(await fetch(`/api/orcamentos/${orcamentoId}/ia/documentos/${d.id}`, { method: "DELETE" }));
    } catch (e) {
      setAvisoArquivo(e instanceof Error ? e.message : "Não foi possível excluir. Tente de novo.");
    }
    await carregar();
  }

  async function perguntar(corpo: { resumo: true } | { pergunta: string }, rotulo: string) {
    setErroPergunta(null);
    setPensando(rotulo);
    try {
      const d = await lerJson(await fetch(`/api/orcamentos/${orcamentoId}/ia`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo),
      }));
      setEstado((e) => (e ? { ...e, mensagens: [...e.mensagens, d.pergunta, d.resposta] } : e));
      if ("pergunta" in corpo) setPergunta("");
    } catch (e) {
      setErroPergunta(e instanceof Error ? e.message : "Não foi possível responder agora. Tente de novo.");
    } finally {
      setPensando(null);
    }
  }

  const podePerguntar = !!estado?.disponivel && podeEditar && !pensando && !enviando;

  return (
    <>
      <button type="button" onClick={() => setAberto(true)} data-elaborar-ia aria-haspopup="dialog" aria-expanded={aberto}
        title="Elaborar com a IA" aria-label="Elaborar com a IA"
        className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-sm font-semibold border bg-white border-surface-border text-ink hover:bg-surface-alt">
        <Bot className="w-4 h-4 text-primary-600" aria-hidden /> <span className="hidden md:inline">Elaborar com a IA</span>
      </button>

      {montado && aberto && createPortal(
        <div className={cn("fixed inset-0 flex justify-end", CAMADA.gaveta)} role="dialog" aria-modal="true" aria-label={`Elaborar com a IA, ${codigo}`} data-painel-elaborar-ia>
          <div className="absolute inset-0 bg-black/30 hidden sm:block" onClick={() => setAberto(false)} aria-hidden />
          <section className="relative flex flex-col bg-white w-full sm:w-[480px] h-full sm:shadow-2xl pb-[var(--area-segura-baixo)]" data-painel-ia-corpo>
            <header className="flex items-center justify-between gap-3 px-4 py-3 border-b border-surface-border">
              <div className="flex items-center gap-2 min-w-0">
                <span className="p-1.5 rounded-lg bg-acento-claro"><Bot className="w-4 h-4 text-acento" aria-hidden /></span>
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-ink">Elaborar com a IA · {codigo}</h2>
                  <p className="text-xs text-ink-muted truncate">Lê os documentos da obra · o orçamento só muda ao aplicar</p>
                </div>
              </div>
              <button type="button" onClick={() => setAberto(false)} className="p-1.5 rounded-md text-ink-muted hover:bg-surface-alt" aria-label="Fechar">
                <X className="w-5 h-5" />
              </button>
            </header>

            {!estado && !erroCarga && (
              <div className="flex-1 flex items-center justify-center text-sm text-ink-muted gap-2"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Abrindo</div>
            )}
            {erroCarga && <ErroAoCarregar oque="a conversa" motivo={erroCarga} onTentar={() => { setErroCarga(null); void carregar(); }} />}

            {estado && (
              <>
                <section className="px-4 py-3 border-b border-surface-border space-y-2" data-documentos-ia>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-ink-muted uppercase tracking-wide">Documentos ({documentos.length})</h3>
                    {podeEditar && (
                      <button type="button" onClick={() => arquivoRef.current?.click()} disabled={enviando}
                        className="inline-flex items-center gap-1 text-sm font-semibold text-primary-700 hover:underline disabled:opacity-60" data-anexar-documento-ia>
                        <Paperclip className="w-4 h-4" aria-hidden /> Anexar documento
                      </button>
                    )}
                    <input ref={arquivoRef} type="file" multiple accept=".pdf,.xlsx,.csv,.dwg,application/pdf" className="hidden"
                      onChange={(e) => aoEscolher(e.target.files)} data-arquivo-ia aria-label="Escolher documento" />
                  </div>
                  {documentos.length === 0 ? (
                    <p className="text-sm text-ink-muted">Projeto, memorial, termo de referência, planilha ou edital. PDF ou planilha, até {DOCUMENTO_MAX_BYTES / 1024 / 1024} MB.</p>
                  ) : (
                    <ul className="space-y-1.5 max-h-44 overflow-y-auto">
                      {documentos.map((d) => {
                        const env = envios[d.id];
                        const Icone = d.mime === MIME_PDF || /\.pdf$/i.test(d.nome) ? FileText : FileSpreadsheet;
                        return (
                          <li key={d.id} className="flex items-center gap-2 text-sm" data-documento-ia={d.status}>
                            <Icone className={cn("w-4 h-4 shrink-0", d.status === "ERRO" ? "text-atrasado" : "text-ink-muted")} aria-hidden />
                            <div className="min-w-0 flex-1">
                              {d.status === "PRONTO" && d.guardado ? (
                                <a href={`/api/orcamentos/${orcamentoId}/ia/documentos/${d.id}`} target="_blank" rel="noreferrer" className="block truncate text-ink hover:underline" title={d.nome}>{d.nome}</a>
                              ) : <span className="block truncate text-ink" title={d.nome}>{d.nome}</span>}
                              <span className={cn("block text-xs", d.status === "ERRO" ? "text-atrasado" : "text-ink-muted")}>
                                {d.status === "PRONTO" ? resumoDocumento(d)
                                  : d.status === "ERRO" ? d.erro ?? "Não foi possível enviar. Tente de novo."
                                    : env ? `Enviando ${env.feitas} de ${env.total}` : "Conferindo"}
                              </span>
                            </div>
                            {d.status === "ENVIANDO" && <Loader2 className="w-4 h-4 animate-spin text-ink-muted" aria-hidden />}
                            {podeEditar && d.status !== "ENVIANDO" && (
                              <button type="button" onClick={() => excluir(d)} className="p-1 rounded text-ink-muted hover:text-atrasado hover:bg-atrasado-claro" aria-label={`Excluir ${d.nome}`} data-excluir-documento-ia>
                                <Trash2 className="w-4 h-4" aria-hidden />
                              </button>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  {avisoArquivo && (
                    <p className="flex items-start gap-1.5 text-sm text-atrasado" role="alert" data-aviso-arquivo-ia>
                      <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden /> {avisoArquivo}
                    </p>
                  )}
                </section>

                <div className="flex gap-1 px-4 pt-2 border-b border-surface-border" role="tablist" aria-label="O que fazer com os documentos">
                  {([["perguntas", "Perguntas"], ["lista", "Materiais e serviços"], ["ajustes", "Ajustes"]] as const).map(([k, rotulo]) => (
                    <button key={k} type="button" role="tab" aria-selected={aba === k} onClick={() => setAba(k)} data-aba-ia={k}
                      className={cn("px-3 py-2 -mb-px text-sm font-semibold border-b-2", aba === k ? "border-primary-600 text-primary-700" : "border-transparent text-ink-muted hover:text-ink")}>
                      {rotulo}
                    </button>
                  ))}
                </div>

                {aba === "ajustes" ? (
                  <div className="flex-1 overflow-y-auto px-4 py-4" role="tabpanel" data-aba-ajustes-ia>
                    <AjustesDoOrcamento orcamentoId={orcamentoId} podeEditar={podeEditar} />
                  </div>
                ) : aba === "lista" ? (
                  <div className="flex-1 overflow-y-auto px-4 py-4" role="tabpanel" data-aba-lista-ia>
                    <ListaDosDocumentos orcamentoId={orcamentoId} podeEditar={podeEditar} podeLevar={podeLevar} avisoLevar={avisoLevar}
                      disponivel={estado.disponivel} temDocumento={prontos.length > 0} />
                  </div>
                ) : (<>
                <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4" data-conversa-ia>
                  {aviso && <p className="text-sm text-ink-muted" role="status" data-aviso-somente-leitura-ia>{aviso}</p>}
                  {!estado.disponivel && (
                    <p className="text-sm text-ink-muted" role="status" data-indisponivel-ia>{MSG_INDISPONIVEL_TELA}</p>
                  )}
                  {estado.mensagens.length === 0 && !pensando && (
                    <div className="space-y-3" data-inicio-ia>
                      <p className="text-sm text-ink-muted">
                        Envie os documentos e peça o resumo. Cada ponto vem com a página de onde saiu, para conferir.
                      </p>
                      <button type="button" onClick={() => perguntar({ resumo: true }, ROTULO_RESUMO)} disabled={!podePerguntar || prontos.length === 0}
                        title={prontos.length === 0 ? "Envie um documento primeiro" : undefined}
                        className="w-full text-left px-3 py-2.5 rounded-lg border border-surface-border hover:bg-surface-alt disabled:opacity-60 disabled:hover:bg-white" data-resumo-ia>
                        <span className="block text-sm font-semibold text-ink">{ROTULO_RESUMO}</span>
                        <span className="block text-xs text-ink-muted">O que é, local, prazo, exigências e o que pode virar prejuízo</span>
                      </button>
                    </div>
                  )}
                  {estado.mensagens.map((m) => m.papel === "usuario" ? (
                    <div key={m.id} className="flex justify-end">
                      <p className="max-w-[85%] rounded-2xl rounded-br-md bg-primary-600 text-white px-3.5 py-2 text-sm whitespace-pre-line break-words" data-pergunta-ia>{m.texto}</p>
                    </div>
                  ) : (
                    <div key={m.id} className="max-w-full">
                      <DocumentosQueAbrem.Provider value={abrem}>
                        <RespostaIA m={m} orcamentoId={orcamentoId} />
                      </DocumentosQueAbrem.Provider>
                    </div>
                  ))}
                  {pensando && (
                    <>
                      <div className="flex justify-end">
                        <p className="max-w-[85%] rounded-2xl rounded-br-md bg-primary-600 text-white px-3.5 py-2 text-sm whitespace-pre-line break-words">{pensando}</p>
                      </div>
                      <p className="flex items-center gap-2 text-sm text-ink-muted" role="status" data-pensando-ia>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Lendo os documentos. A primeira pergunta leva até um minuto.
                      </p>
                    </>
                  )}
                  {erroPergunta && (
                    <p className="flex items-start gap-1.5 text-sm text-atrasado" role="alert" data-erro-ia>
                      <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden /> {erroPergunta}
                    </p>
                  )}
                  <div ref={fimRef} />
                </div>

                {podeEditar && (
                  <form className="border-t border-surface-border px-3 py-3 space-y-2" onSubmit={(e) => {
                    e.preventDefault();
                    const t = pergunta.trim();
                    if (t && podePerguntar) perguntar({ pergunta: t }, t);
                  }}>
                    <div className="flex items-end gap-2">
                      <textarea value={pergunta} onChange={(e) => setPergunta(e.target.value)} rows={1} maxLength={2000}
                        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }}
                        placeholder="Pergunte sobre os documentos" aria-label="Pergunta sobre os documentos" data-pergunta-campo-ia
                        className="flex-1 min-w-0 max-h-32 rounded-2xl border border-surface-border px-3.5 py-2.5 text-[15px] resize-none placeholder:text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/40" />
                      <button type="submit" disabled={!podePerguntar || !pergunta.trim()} aria-label="Enviar pergunta"
                        className="h-11 w-11 shrink-0 inline-flex items-center justify-center rounded-full bg-primary-600 text-white hover:bg-primary-700 disabled:opacity-50" data-enviar-ia>
                        <Send className="w-4 h-4" aria-hidden />
                      </button>
                    </div>
                    <p className="text-xs text-ink-muted">Confira na página citada antes de usar no orçamento.</p>
                  </form>
                )}
                </>)}
              </>
            )}
          </section>
        </div>,
        document.body,
      )}
    </>
  );
}
