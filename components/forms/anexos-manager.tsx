"use client";

import { confirmar } from "@/components/ui/avisos";
import { useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { formatarData } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { Upload, FileText, Image, File, Trash2, Eye } from "lucide-react";
import { PrimeiraVez } from "@/components/ui/sem-dado";

interface Anexo {
  id: string;
  nome: string;
  tipo: string;
  tamanho: number;
  criadoEm: string | Date;
}

function formatarTamanho(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

function iconeDoTipo(tipo: string) {
  if (tipo.startsWith("image/")) return <Image className="w-4 h-4 text-acento" />;
  if (tipo.includes("pdf")) return <FileText className="w-4 h-4 text-atrasado" />;
  if (tipo.includes("word") || tipo.includes("document")) return <FileText className="w-4 h-4 text-acento" />;
  if (tipo.includes("excel") || tipo.includes("spreadsheet")) return <FileText className="w-4 h-4 text-ok-texto" />;
  return <File className="w-4 h-4 text-ink-muted" />;
}

interface AnexosManagerProps {
  /** Os anexos do cliente (/api/clientes/[id]/anexos) */
  clienteId?: string;
  /** Ou outra rota com o mesmo formato (GET lista, POST `arquivo`, GET/DELETE /[anexoId]): ex. a do fornecedor */
  base?: string;
  anexosIniciais: Anexo[];
  /** Ficha em consulta: lista e visualiza; enviar e excluir ficam na edição */
  somenteLeitura?: boolean;
}

export function AnexosManager({ clienteId, base: baseProp, anexosIniciais, somenteLeitura }: AnexosManagerProps) {
  const base = baseProp ?? `/api/clientes/${clienteId}/anexos`;
  const [anexos, setAnexos] = useState<Anexo[]>(anexosIniciais);
  const [uploading, setUploading] = useState(false);
  const [erro, setErro] = useState("");
  const [preview, setPreview] = useState<{ url: string; ehImagem: boolean } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErro("");
    setUploading(true);

    const formData = new FormData();
    formData.append("arquivo", file);

    try {
      const res = await fetch(base, {
        method: "POST",
        body: formData,
      });
      if (!res.ok) {
        const err = await res.json();
        setErro(err.erro ?? "Não foi possível enviar o arquivo. Tente de novo.");
        return;
      }
      const novo = await res.json();
      setAnexos((prev) => [novo, ...prev]);
    } catch {
      setErro("Sem conexão: o arquivo não foi enviado. Tente de novo.");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function remover(id: string) {
    if (!(await confirmar({ titulo: "Excluir o anexo?", mensagem: "O arquivo sai do cadastro. Esta ação não pode ser desfeita.", perigo: true, confirmarTexto: "Excluir" }))) return;
    try {
      const res = await fetch(`${base}/${id}`, { method: "DELETE" });
      if (!res.ok) { const e = await res.json(); setErro(e.erro ?? "Não foi possível remover. Tente de novo."); return; }
      setAnexos((prev) => prev.filter((a) => a.id !== id));
    } catch {
      setErro("Sem conexão. Tente de novo.");
    }
  }

  // A rota serve o binário com o tipo real (nosniff): imagem/PDF abrem no modal; o resto baixa direto.
  function visualizar(id: string, tipo: string) {
    const url = `${base}/${id}`;
    if (tipo.startsWith("image/") || tipo.includes("pdf")) {
      setPreview({ url: `${url}?inline=1`, ehImagem: tipo.startsWith("image/") });
    } else {
      window.location.assign(url); // Content-Disposition: attachment
    }
  }

  // Grava sozinho (cada anexo na hora): não arma o "Sair sem salvar?" do formulário em volta
  return (
    <div className="space-y-3" data-sem-aviso>
      {erro && (
        <div className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2">{erro}</div>
      )}

      {/* Só leitura (ex.: a visualização do fornecedor): nenhum campo de formulário */}
      {!somenteLeitura && (
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.webp"
          onChange={handleUpload}
          className="hidden"
        />
      )}

      {anexos.length > 0 && (
        <div className="space-y-2">
          {anexos.map((a) => (
            <div key={a.id} className="flex items-center gap-3 p-2.5 border border-surface-border rounded-lg group hover:border-surface-border">
              {iconeDoTipo(a.tipo)}
              <div className="flex-1 min-w-0">
                <p className="text-sm text-ink truncate">{a.nome}</p>
                <p className="text-xs text-ink-muted">{formatarTamanho(a.tamanho)} — {formatarData(a.criadoEm)}</p>
              </div>
              <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                <button type="button" onClick={() => visualizar(a.id, a.tipo)} className="p-1 text-ink-muted hover:text-frivo-600 rounded" title="Visualizar">
                  <Eye className="w-3.5 h-3.5" />
                </button>
                {!somenteLeitura && (
                  <button type="button" onClick={() => remover(a.id)} className="p-1 text-ink-muted hover:text-atrasado rounded" title="Excluir">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {somenteLeitura ? (
        anexos.length === 0 && <PrimeiraVez compacto frase="Nenhum anexo." data-sem-anexos />
      ) : (
        <>
          <Button
            type="button"
            variant="secondary"
            loading={uploading}
            onClick={() => inputRef.current?.click()}
            className="w-full justify-center border-dashed"
          >
            <Upload className="w-4 h-4" />
            {uploading ? "Enviando..." : "Enviar anexo"}
          </Button>
          <p className="text-xs text-ink-muted text-center">PDF, DOC, XLS ou imagens — máx. 5 MB</p>
        </>
      )}

      {/* Modal de preview */}
      {/* Modal da casa (Esc, X, foco); o PDF ocupa a largura do modal (cabe no celular) */}
      <Modal aberto={!!preview} onFechar={() => setPreview(null)} titulo="Visualizar anexo" tamanho="xl">
        {preview && (preview.ehImagem ? (
          <img src={preview.url} alt="Anexo" className="max-w-full max-h-[75vh] mx-auto rounded-card" />
        ) : (
          <iframe src={preview.url} title="Visualizar anexo" className="w-full h-[75vh] rounded-card" data-previa-anexo />
        ))}
      </Modal>
    </div>
  );
}
