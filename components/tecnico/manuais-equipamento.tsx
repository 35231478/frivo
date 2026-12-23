"use client";

import { useRef, useState } from "react";
import { AlertTriangle, BookOpen, FileText, Loader2, Search, Upload } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "@/components/ui/avisos";
import { CARTAO, LEGENDA, TITULO_GRUPO } from "@/components/tecnico/grade";
import { MSG, rotuloDaFonte, type Fonte, type RespostaManual } from "@/lib/manuais/regras";

/**
 * Frivo IA › manuais, dentro da ficha do equipamento (app do técnico). O técnico digita o código ("E4") ou a dúvida;
 * a resposta é a linha da tabela ou o trecho literal da página do manual que a empresa enviou para esta marca e este
 * modelo, com o documento e a página (o toque abre o arquivo na página). Sem manual: diz que não tem e oferece enviar
 * (com Equipamentos › Editar) ou pedir ao escritório. Nada é gerado; precisa de sinal.
 */
export const MSG_SEM_SINAL_MANUAL = "Sem conexão. A consulta aos manuais precisa de sinal.";
export const MSG_PECA_ESCRITORIO = "Peça ao escritório o envio em Equipamentos › Manuais.";

export function ManuaisDoEquipamento({ equipamentoId, marca, modelo, podeEnviar, semTitulo = false }: {
  equipamentoId: string; marca?: string | null; modelo?: string | null; podeEnviar: boolean;
  /** Dentro da folha "Manual do equipamento" (o título já está na folha) */
  semTitulo?: boolean;
}) {
  const [pergunta, setPergunta] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [resp, setResp] = useState<RespostaManual | null>(null);
  const entrada = useRef<HTMLInputElement>(null);

  async function perguntar(texto = pergunta) {
    const p = texto.trim();
    if (!p) { setErro(MSG.perguntaVazia); return; }
    if (typeof navigator !== "undefined" && navigator.onLine === false) { setErro(MSG_SEM_SINAL_MANUAL); return; }
    setCarregando(true); setErro(null);
    try {
      const r = await fetch("/api/manuais/perguntar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ equipamentoId, pergunta: p }) });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d) { setResp(null); setErro(d?.erro ?? MSG_SEM_SINAL_MANUAL); return; }
      setResp(d as RespostaManual);
    } catch {
      setResp(null); setErro(MSG_SEM_SINAL_MANUAL);
    } finally { setCarregando(false); }
  }

  async function enviar(arquivo: File) {
    if (!marca) { setErro(MSG.semMarca); return; }
    setEnviando(true); setErro(null);
    const form = new FormData();
    form.set("marca", marca); form.set("modelo", modelo ?? ""); form.set("arquivo", arquivo);
    try {
      const r = await fetch("/api/manuais", { method: "POST", body: form });
      const d = await r.json().catch(() => null);
      if (!r.ok) { setErro(d?.erro ?? "Manual não gravado. Tente de novo."); return; }
      toast("Manual enviado.");
      if (pergunta.trim()) await perguntar();
      else setResp(null);
    } catch {
      setErro(MSG_SEM_SINAL_MANUAL);
    } finally {
      setEnviando(false);
      if (entrada.current) entrada.current.value = "";
    }
  }

  const semManual = resp?.tipo === "sem_manual";
  return (
    <section className="space-y-2" data-ficha-manuais>
      {!semTitulo && <h3 className={TITULO_GRUPO}>Manuais</h3>}
      {marca && <p className={cn("px-1", LEGENDA)} data-manual-marca>{[marca, modelo].filter(Boolean).join(" · ")}</p>}
      <form onSubmit={(ev) => { ev.preventDefault(); void perguntar(); }} className={cn(CARTAO, "p-2 flex gap-2")} data-manual-pergunta>
        <label className="sr-only" htmlFor={`manual-${equipamentoId}`}>Código do erro ou dúvida</label>
        <input id={`manual-${equipamentoId}`} value={pergunta} onChange={(e) => setPergunta(e.target.value)} maxLength={300}
          placeholder="Código do erro ou dúvida" enterKeyHint="search" autoComplete="off"
          className="min-w-0 flex-1 rounded-lg border border-surface-border px-3 py-2.5 text-base text-ink placeholder:text-ink-subtle focus:outline-none focus:border-acento" data-manual-campo />
        <button type="submit" disabled={carregando} aria-label="Pesquisar no manual"
          className="shrink-0 inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary-600 px-3 text-sm font-semibold text-white touch-target active:bg-primary-700 disabled:opacity-60" data-manual-buscar>
          {carregando ? <Loader2 className="w-5 h-5 animate-spin" aria-hidden /> : <Search className="w-5 h-5" aria-hidden />}
          <span className="hidden min-[360px]:inline">Pesquisar</span>
        </button>
      </form>
      {erro && <p className="px-1 text-sm text-atrasado" role="alert" data-manual-erro>{erro}</p>}

      {resp && (
        <div className="space-y-2" data-manual-resposta={resp.tipo}>
          {resp.codigos.map((c, i) => (
            <article key={`${c.fonte.manualId}-${c.codigo}-${i}`} className={cn(CARTAO, "p-3 space-y-1.5")} data-manual-codigo={c.codigo}>
              <p className="text-base text-ink break-words"><span className="font-bold">{c.codigo}</span> · {c.descricao}</p>
              {c.causa && <p className="text-sm text-ink break-words"><span className="text-ink-muted">Causa: </span>{c.causa}</p>}
              {c.solucao && <p className="text-sm text-ink break-words whitespace-pre-line"><span className="text-ink-muted">Solução: </span>{c.solucao}</p>}
              <LinkFonte f={c.fonte} />
            </article>
          ))}
          {resp.trechos.map((t, i) => (
            <article key={`${t.fonte.manualId}-${t.fonte.pagina}-${i}`} className={cn(CARTAO, "p-3 space-y-1.5")} data-manual-trecho={t.fonte.pagina ?? ""}>
              <blockquote className="border-l-2 border-surface-border pl-2 text-sm text-ink break-words whitespace-pre-line">{t.texto}</blockquote>
              <LinkFonte f={t.fonte} />
            </article>
          ))}
          {resp.mensagem && (
            <div className={cn(CARTAO, "p-3 space-y-2")} data-manual-sem={resp.tipo}>
              <p className="flex items-start gap-2 text-sm text-ink"><BookOpen className="w-5 h-5 shrink-0 text-ink-subtle" aria-hidden />{resp.mensagem}</p>
              {resp.tipo === "nao_achou" && resp.manuais.length > 0 && (
                <ul className="space-y-1 pl-7">
                  {resp.manuais.map((m) => (
                    <li key={m.id}><a href={m.href} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-primary-700 underline-offset-2 hover:underline" data-manual-abrir={m.id}>Abrir {m.nome}</a></li>
                  ))}
                </ul>
              )}
              {semManual && resp.mensagem !== MSG.semMarca && (podeEnviar ? (
                <>
                  <input ref={entrada} type="file" accept=".pdf,.csv,application/pdf,text/csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void enviar(f); }} data-manual-arquivo />
                  <button type="button" onClick={() => entrada.current?.click()} disabled={enviando} data-manual-enviar
                    className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-card border border-primary-300 bg-white text-primary-700 font-semibold touch-target active:bg-primary-50 disabled:opacity-60">
                    {enviando ? <Loader2 className="w-5 h-5 animate-spin" aria-hidden /> : <Upload className="w-5 h-5" aria-hidden />}
                    {enviando ? "Lendo o manual" : `Enviar manual${marca ? ` ${marca}` : ""}`}
                  </button>
                  <p className={cn("text-center", LEGENDA)}>PDF até 4 MB ou tabela CSV</p>
                </>
              ) : <p className={cn("pl-7", LEGENDA)} data-manual-pedir>{MSG_PECA_ESCRITORIO}</p>)}
            </div>
          )}
          {resp.perigoso && (
            <p className="flex items-start gap-2 px-1 text-sm text-atencao-texto" role="note" data-manual-perigoso>
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />{MSG.perigoso}
            </p>
          )}
          {(resp.codigos.length > 0 || resp.trechos.length > 0) && <p className={cn("px-1", LEGENDA)} data-manual-literal>Texto copiado do manual, sem alteração.</p>}
        </div>
      )}
    </section>
  );
}

function LinkFonte({ f }: { f: Fonte }) {
  return (
    <a href={f.href} target="_blank" rel="noopener noreferrer" data-manual-fonte={f.pagina ?? ""}
      className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-semibold text-primary-700 touch-target underline-offset-2 hover:underline">
      <FileText className="w-4 h-4 shrink-0" aria-hidden /><span className="break-words">{rotuloDaFonte(f)}</span>
    </a>
  );
}
