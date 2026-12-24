"use client";

import { confirmar } from "@/components/ui/avisos";
import { useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { formatarData, cn } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { SituacaoDoEnvio, useEnvioAnexos } from "@/components/anexos/envio";
import { AnexosExcluidos } from "@/components/anexos/excluidos";
import { ACCEPT_ANEXO, DIAS_ANEXO_EXCLUIDO, podeVisualizarInline, ROTULO_LIMITE_ANEXO } from "@/lib/anexos";
import { Upload, FileText, Image as ImageIcon, File, Trash2, Eye, FileCheck } from "lucide-react";
import { PrimeiraVez } from "@/components/ui/sem-dado";

interface Anexo {
  id: string;
  nome: string;
  tipo: string;
  tamanho: number;
  categoria?: string | null;
  criadoEm: string | Date;
}

function formatarTamanho(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

function iconeDoTipo(tipo: string) {
  if (tipo.startsWith("image/")) return <ImageIcon className="w-4 h-4 text-acento" />;
  if (tipo.includes("pdf")) return <FileText className="w-4 h-4 text-atrasado" />;
  if (tipo.includes("word") || tipo.includes("document")) return <FileText className="w-4 h-4 text-acento" />;
  if (tipo.includes("excel") || tipo.includes("spreadsheet")) return <FileText className="w-4 h-4 text-ok-texto" />;
  return <File className="w-4 h-4 text-ink-muted" />;
}

interface ContratoDocumentosProps {
  contratoId: string;
  anexosIniciais: Anexo[];
  /** Na visualização do contrato: só ver/baixar (anexar e excluir ficam na edição) */
  somenteLeitura?: boolean;
}

export function ContratoDocumentos({ contratoId, anexosIniciais, somenteLeitura = false }: ContratoDocumentosProps) {
  const [anexos, setAnexos] = useState<Anexo[]>(anexosIniciais);
  const [uploading, setUploading] = useState<"ASSINADO" | "ANEXO" | null>(null);
  const [erro, setErro] = useState("");
  const [excluidos, setExcluidos] = useState(0);
  const [preview, setPreview] = useState<{ url: string; ehImagem: boolean } | null>(null);
  const inputAssinado = useRef<HTMLInputElement>(null);
  const inputAnexo = useRef<HTMLInputElement>(null);

  const envio = useEnvioAnexos<Anexo>({ url: `/api/contratos/${contratoId}/anexos`, aoEnviar: (novo) => setAnexos((prev) => [novo, ...prev]) });

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>, categoria: "ASSINADO" | "ANEXO") {
    const arquivos = [...(e.target.files ?? [])];
    e.target.value = "";
    if (!arquivos.length) return;
    setErro(""); setUploading(categoria);
    await envio.enviar(arquivos, { categoria });
    setUploading(null);
  }

  async function recarregar() {
    const r = await fetch(`/api/contratos/${contratoId}/anexos`).catch(() => null);
    if (r?.ok) setAnexos(await r.json());
  }

  async function remover(id: string) {
    if (!(await confirmar({ titulo: "Excluir o anexo?", mensagem: `O arquivo pode ser recuperado por ${DIAS_ANEXO_EXCLUIDO} dias.`, perigo: true, confirmarTexto: "Excluir" }))) return;
    try {
      const res = await fetch(`/api/contratos/${contratoId}/anexos/${id}`, { method: "DELETE" });
      if (!res.ok) { const e = await res.json().catch(() => ({})); setErro(e.erro ?? "Não foi possível remover. Tente de novo."); return; }
      setErro(""); setAnexos((prev) => prev.filter((a) => a.id !== id)); setExcluidos((n) => n + 1);
    } catch { setErro("Sem conexão. Tente de novo."); }
  }

  // A rota serve o binário com o tipo real (nosniff): imagem/PDF abrem no modal; o resto baixa direto.
  function visualizar(id: string, tipo: string) {
    const url = `/api/contratos/${contratoId}/anexos/${id}`;
    if (podeVisualizarInline(tipo)) { // a HEIC não abre no navegador: baixa
      setPreview({ url: `${url}?inline=1`, ehImagem: tipo.startsWith("image/") });
    } else {
      window.location.assign(url); // Content-Disposition: attachment
    }
  }

  return (
    <div className="space-y-4">
      {erro && <div className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2">{erro}</div>}

      {!somenteLeitura && <>
      <input ref={inputAssinado} type="file" accept=".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp,.heic" onChange={(e) => handleUpload(e, "ASSINADO")} className="hidden" />
      <input ref={inputAnexo} type="file" multiple accept={ACCEPT_ANEXO} data-input-anexos onChange={(e) => handleUpload(e, "ANEXO")} className="hidden" />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Button type="button" variant="secondary" loading={uploading === "ASSINADO"} onClick={() => inputAssinado.current?.click()} className="justify-center border-dashed">
          <FileCheck className="w-4 h-4" /> {uploading === "ASSINADO" ? "Enviando…" : "Contrato assinado (PDF)"}
        </Button>
        <Button type="button" variant="secondary" loading={uploading === "ANEXO"} onClick={() => inputAnexo.current?.click()} className="justify-center border-dashed">
          <Upload className="w-4 h-4" /> {uploading === "ANEXO" ? "Enviando…" : "Outros anexos"}
        </Button>
      </div>
      <p className="text-xs text-ink-muted text-center -mt-1">PDF, DOC, XLS ou imagem, até {ROTULO_LIMITE_ANEXO} cada</p>
      <SituacaoDoEnvio envio={envio} />
      <AnexosExcluidos origem="CONTRATO" donoId={contratoId} versao={excluidos} aoRecuperar={() => void recarregar()} />
      </>}

      {anexos.length === 0 ? (
        <PrimeiraVez compacto frase="Nenhum documento anexado." />
      ) : (
        <div className="space-y-2">
          {anexos.map((a) => (
            <div key={a.id} className="flex items-center gap-3 p-2.5 border border-surface-border rounded-lg" data-anexo-contrato={a.id}>
              {iconeDoTipo(a.tipo)}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-sm text-ink truncate">{a.nome}</p>
                  {a.categoria === "ASSINADO" && (
                    <span className={cn("text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-ok-claro text-ok-texto")}>Assinado</span>
                  )}
                </div>
                <p className="text-xs text-ink-muted">{formatarTamanho(a.tamanho)} — {formatarData(a.criadoEm)}</p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button type="button" onClick={() => visualizar(a.id, a.tipo)} className="p-2.5 sm:p-1.5 text-ink-muted hover:text-frivo-600 rounded" title="Visualizar ou baixar" aria-label={`Visualizar ou baixar ${a.nome}`} data-ver-anexo={a.id}>
                  <Eye className="w-3.5 h-3.5" />
                </button>
                {!somenteLeitura && (
                  <button type="button" onClick={() => remover(a.id)} className="p-2.5 sm:p-1.5 text-ink-muted hover:text-atrasado rounded" title="Excluir" aria-label={`Excluir ${a.nome}`} data-excluir-anexo={a.id}>
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal da casa (Esc, X, foco); o PDF ocupa a largura do modal (cabe no celular) */}
      <Modal aberto={!!preview} onFechar={() => setPreview(null)} titulo="Visualizar documento" tamanho="xl">
        {preview && (preview.ehImagem ? (
          <img src={preview.url} alt="Documento" className="max-w-full max-h-[75vh] mx-auto rounded-card" />
        ) : (
          <iframe src={preview.url} title="Visualizar documento" className="w-full h-[75vh] rounded-card" data-previa-anexo />
        ))}
      </Modal>
    </div>
  );
}
