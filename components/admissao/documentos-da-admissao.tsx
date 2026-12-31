"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, Check, Download, Loader2, X } from "lucide-react";
import { AssinaturaPorPartes, type EnvioDaAssinatura, type EnvioNaSequencia } from "@/components/assinatura/assinatura-por-partes";
import { lerResposta } from "@/components/assinatura/documento-para-assinar";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { ErroAoCarregar } from "@/components/ui/sem-dado";
import { Modal } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";
import { MSG_PRAZO_DA_FILA, RECUSA_MOTIVO_MAX, ROTULO_DOCUMENTO, type ItemDaFila } from "@/lib/admissao/fila";
import { baixarArquivo } from "@/lib/baixar-cliente";
import { cn, formatarData } from "@/lib/utils";
import type { AdmissaoPublica } from "@/lib/admissao/admissao-server";
import type { DocumentoDaAdmissao } from "@/lib/documentos/documentos-server";

const exigencia = (i: ItemDaFila) => (i.obrigatorio ? "Obrigatório" : "Voluntário");

/**
 * No link da admissão, depois do contrato: os documentos que vão junto, um a um. O próximo pendente abre sozinho; a foto, o
 * desenho e a localização já colhidos valem para os seguintes, e os vistos são de cada documento. Quem confere é o servidor.
 */
export function DocumentosDaAdmissao({ token, dados, aoMudar }: { token: string; dados: AdmissaoPublica; aoMudar: (d: AdmissaoPublica) => void }) {
  const { fila } = dados, proximo = dados.filaAberta ? fila.find((i) => i.id && i.situacao === "PENDENTE") ?? null : null;
  const [doc, setDoc] = useState<DocumentoDaAdmissao | null>(null);
  const [erro, setErro] = useState("");
  const [recusando, setRecusando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [baixando, setBaixando] = useState<string | null>(null);
  const id = proximo?.id ?? null, noDocumento = useRef<HTMLElement>(null), assinou = useRef(false);

  const url = useCallback((x: string) => `/api/publico/admissao/${token}/assinaturas/${x}`, [token]);
  const ler = useCallback(async (x: string) => {
    const r = await lerResposta<DocumentoDaAdmissao>(fetch(url(x)));
    if (r.ok) setDoc(r.dados); else setErro(r.erro);
  }, [url]);
  useEffect(() => { setDoc(null); setErro(""); if (id) void ler(id); }, [id, ler]);
  // Assinado um, o próximo vem para o alto da tela, já com o texto
  useEffect(() => { if (doc && assinou.current) { assinou.current = false; noDocumento.current?.scrollIntoView?.({ behavior: "smooth", block: "start" }); } }, [doc]);

  const enviar = <T,>(corpo: object) => lerResposta<T>(fetch(url(id!), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }));
  async function recusou(r: { erro: string; mudou: boolean }) {
    if (r.mudou) await ler(id!);
    setErro(r.erro);
  }
  async function visto(parte: { ordem: number; hash: string }) {
    setErro("");
    const r = await enviar<{ vistoEm: string }>({ acao: "visto", ...parte });
    if (!r.ok) { await recusou(r); return false; }
    setDoc((d) => d && { ...d, leitura: d.leitura && { ...d.leitura, partes: d.leitura.partes.map((p) => (p.ordem === parte.ordem ? { ...p, vistoEm: r.dados.vistoEm } : p)) } });
    return true;
  }
  async function concluir(corpo: object) {
    setErro("");
    const r = await enviar<AdmissaoPublica>(corpo);
    if (!r.ok) { await recusou(r); return; }
    assinou.current = true;
    aoMudar(r.dados);
  }
  const assinar = (envio: EnvioDaAssinatura | EnvioNaSequencia) => concluir({ acao: "assinar", ...envio });
  async function recusar() {
    setEnviando(true);
    await concluir({ acao: "recusar", motivo });
    setEnviando(false); setRecusando(false); setMotivo("");
  }
  async function baixar(i: ItemDaFila) {
    setErro(""); setBaixando(i.titulo);
    const r = await baixarArquivo(i.id ? `${url(i.id)}?via=1` : `/api/publico/admissao/${token}/contrato`, `${i.titulo}.pdf`);
    if (!r.ok) setErro(r.erro);
    setBaixando(null);
  }

  const feitos = fila.filter((i) => i.situacao !== "PENDENTE").length;
  const aviso = erro && (
    <p role="alert" className="flex items-start gap-2 bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-4 py-3" data-admissao-erro>
      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden /> {erro}
    </p>
  );

  return (
    <>
      <section className="bg-white rounded-card shadow-card p-4 sm:p-5 space-y-3" data-fila-assinaturas={`${feitos}/${fila.length}`}>
        <h2 className="font-display text-lg font-semibold text-ink">Documentos da admissão</h2>
        <ol className="divide-y divide-surface-linha border border-surface-border rounded-lg overflow-hidden">
          {fila.map((i) => (
            <li key={i.id ?? "contrato"} className={cn("flex items-center gap-2.5 px-3 py-2 min-h-[44px]", i.id !== null && i.id === id && "bg-surface-alt")} data-fila-item={i.id ?? "contrato"} data-fila-situacao={i.situacao}>
              <span className={cn("w-5 h-5 shrink-0 rounded-full border flex items-center justify-center", i.situacao === "ASSINADO" ? "bg-ok border-ok text-white" : "border-surface-border text-ink-muted")} aria-hidden>
                {i.situacao === "ASSINADO" ? <Check className="w-3.5 h-3.5" /> : i.situacao === "RECUSADO" ? <X className="w-3.5 h-3.5" /> : null}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-ink break-words">{i.titulo}</span>
                <span className="block text-xs text-ink-muted">{exigencia(i)} · {ROTULO_DOCUMENTO[i.situacao]}{i.em && ` em ${formatarData(i.em, "dd/MM/yyyy HH:mm")}`}</span>
              </span>
              {i.situacao === "ASSINADO" && (
                <button type="button" onClick={() => baixar(i)} disabled={!!baixando} aria-label={`Baixar ${i.titulo}`} className="p-2.5 rounded text-ink-muted hover:text-ink shrink-0" data-fila-baixar={i.id ?? "contrato"}>
                  {baixando === i.titulo ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Download className="w-4 h-4" aria-hidden />}
                </button>
              )}
            </li>
          ))}
        </ol>
        {!dados.filaAberta && feitos < fila.length && <p className="text-sm text-atencao-texto" data-fila-vencida>{MSG_PRAZO_DA_FILA}</p>}
        {!proximo && aviso}
      </section>

      {proximo && (
        <section ref={noDocumento} className="bg-white rounded-card shadow-card p-4 sm:p-5 space-y-4 scroll-mt-3" data-fila-aberto={proximo.id}>
          <div>
            <h3 className="font-semibold text-ink break-words">{proximo.titulo}</h3>
            <p className="text-xs text-ink-muted">{exigencia(proximo)}</p>
          </div>
          {doc?.leitura
            ? <AssinaturaPorPartes key={proximo.id} leitura={doc.leitura} aoDarVisto={visto} aoAssinar={assinar} erro={erro} rotuloAssinar="Assinar o documento" rotuloFoto="Foto de quem assina" sequencia={doc.sequencia && { nome: doc.sequencia.nome, aoAssinar: assinar }} />
            : erro ? <ErroAoCarregar compacto oque="o documento" motivo={erro} onTentar={() => { setErro(""); void ler(proximo.id); }} /> : <p className="text-sm text-ink-muted">Carregando…</p>}
          {!proximo.obrigatorio && doc?.leitura && (
            <Button type="button" variant="secondary" onClick={() => setRecusando(true)} className="w-full justify-center min-h-[44px]" data-recusar>
              <X className="w-4 h-4" aria-hidden /> Recusar o documento
            </Button>
          )}
        </section>
      )}

      <Modal aberto={recusando} onFechar={() => setRecusando(false)} titulo="Recusar o documento" tamanho="sm">
        <div className="p-5 space-y-4" data-recusar-documento>
          <p className="text-sm text-ink-muted">A recusa de <strong className="text-ink">{proximo?.titulo}</strong> fica registrada e não pode ser desfeita.</p>
          <FormField label="Motivo">
            <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} maxLength={RECUSA_MOTIVO_MAX} data-recusa-motivo />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setRecusando(false)}>Voltar</Button>
            <Button type="button" variant="danger" onClick={recusar} loading={enviando} data-recusar-confirmar>Recusar</Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
