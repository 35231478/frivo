"use client";

import { useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { ACCEPT_ANEXO, podeVisualizarInline } from "@/lib/anexos";
import { LIMITE_ENVIO_JSON, prepararDataUrl } from "@/lib/anexos-enviar";
import { Upload, FileText, Image, File, Trash2, Eye } from "lucide-react";

export interface AnexoLocal {
  _tempId: string;
  nome: string;
  tipo: string;
  tamanho: number;
  conteudo: string;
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

/** Vão todos num pedido só, dentro do cadastro: o conjunto precisa caber num envio (em base64 cresce um terço) */
const TOTAL_MAX = LIMITE_ENVIO_JSON;

interface AnexosLocalProps {
  anexos: AnexoLocal[];
  onChange: (anexos: AnexoLocal[]) => void;
}

export function AnexosLocal({ anexos, onChange }: AnexosLocalProps) {
  const [erro, setErro] = useState("");
  const [lendo, setLendo] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivos = [...(e.target.files ?? [])];
    e.target.value = "";
    if (!arquivos.length) return;
    setErro(""); setLendo(true);
    const novos: AnexoLocal[] = [], recusados: string[] = [];
    let total = anexos.reduce((s, a) => s + a.tamanho, 0);
    for (const f of arquivos) {
      const p = await prepararDataUrl(f);
      if (!p.ok) { recusados.push(`“${f.name}”: ${p.erro}`); continue; }
      if ([...anexos, ...novos].some((a) => a.conteudo === p.dataUrl)) { recusados.push(`“${f.name}” já estava anexado.`); continue; }
      if (total + p.tamanho > TOTAL_MAX) { recusados.push(`“${f.name}”: os anexos do cadastro novo somam até 3 MB. Anexe depois de salvar.`); continue; }
      total += p.tamanho;
      novos.push({ _tempId: crypto.randomUUID(), nome: p.nome, tipo: p.tipo, tamanho: p.tamanho, conteudo: p.dataUrl });
    }
    if (novos.length) onChange([...anexos, ...novos]);
    setErro(recusados.join("\n")); setLendo(false);
  }

  function remover(id: string) {
    onChange(anexos.filter((a) => a._tempId !== id));
  }

  return (
    <div className="space-y-3">
      {erro && <div className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2 whitespace-pre-line" role="alert">{erro}</div>}

      <input ref={inputRef} type="file" multiple accept={ACCEPT_ANEXO} data-input-anexos onChange={handleFile} className="hidden" />

      {anexos.length > 0 && (
        <div className="space-y-2">
          {anexos.map((a) => (
            <div key={a._tempId} className="flex items-center gap-3 p-2.5 border border-surface-border rounded-lg group hover:border-surface-border">
              {iconeDoTipo(a.tipo)}
              <div className="flex-1 min-w-0">
                <p className="text-sm text-ink truncate">{a.nome}</p>
                <p className="text-xs text-ink-muted">{formatarTamanho(a.tamanho)}</p>
              </div>
              <div className="flex items-center gap-1 sm:opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                {podeVisualizarInline(a.tipo) && (
                  <button type="button" onClick={() => setPreviewUrl(a.conteudo)} className="p-1 text-ink-muted hover:text-frivo-600 rounded" title="Visualizar" aria-label={`Visualizar ${a.nome}`}>
                    <Eye className="w-3.5 h-3.5" />
                  </button>
                )}
                <button type="button" onClick={() => remover(a._tempId)} className="p-1 text-ink-muted hover:text-atrasado rounded" title="Excluir" aria-label={`Excluir ${a.nome}`}>
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Button type="button" variant="secondary" onClick={() => inputRef.current?.click()} loading={lendo} className="w-full justify-center border-dashed">
        <Upload className="w-4 h-4" /> Enviar anexos
      </Button>
      <p className="text-xs text-ink-muted text-center">PDF, DOC, XLS ou imagem, até 3 MB no total</p>

      {/* Modal da casa (Esc, X, foco); o PDF ocupa a largura do modal (cabe no celular) */}
      <Modal aberto={!!previewUrl} onFechar={() => setPreviewUrl(null)} titulo="Visualizar anexo" tamanho="xl">
        {previewUrl && (previewUrl.startsWith("data:image/") ? (
          <img src={previewUrl} alt="Anexo" className="max-w-full max-h-[75vh] mx-auto rounded-card" />
        ) : (
          <iframe src={previewUrl} title="Visualizar anexo" className="w-full h-[75vh] rounded-card" data-previa-anexo />
        ))}
      </Modal>
    </div>
  );
}
