"use client";

import { useRef, useState } from "react";
import { Download, FileUp } from "lucide-react";
import { ACEITA_PLANILHA } from "@/lib/folha/aceita";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import type { LocalContagem } from "@/lib/estoque/contagem";

export interface PreviaPlanilha {
  produtos: number; semQuantidade: number;
  contadas: { linha: number; nome: string; quantidade?: number; unidade?: string }[];
  erros: { linha: number; nome: string; erro?: string }[];
}
const AJUDA_PLANILHA = "Baixe a planilha, preencha a coluna quantidade_contada e envie. O saldo só muda ao concluir.";
const SEM_QUANTIDADE = "sem quantidade (ficam como não contados)";

/** As quantidades do inventário por planilha: a categoria (opcional), baixar o modelo com os produtos, enviar e conferir a prévia */
export function PlanilhaInventario({ local, categorias, categoriaId, onCategoria, arquivo, onArquivo, previa, onPrevia }: {
  local: { id: string; tipo: LocalContagem }; categorias: { id: string; nome: string }[]; categoriaId: string; onCategoria: (id: string) => void;
  arquivo: File | null; onArquivo: (f: File | null) => void; previa: PreviaPlanilha | null; onPrevia: (p: PreviaPlanilha | null) => void;
}) {
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState("");
  const entrada = useRef<HTMLInputElement>(null);
  const escopo = (categoria = categoriaId) => ({ local: local.tipo, veiculoId: local.id, categoriaProdutoId: categoria });

  async function ler(f: File | null, categoria = categoriaId) {
    onArquivo(f); onPrevia(null); setErro("");
    if (!f) return;
    setLendo(true);
    try {
      const corpo = new FormData();
      corpo.set("arquivo", f); corpo.set("etapa", "previa");
      for (const [k, v] of Object.entries(escopo(categoria))) corpo.set(k, v);
      const r = await fetch("/api/estoque/contagens/planilha", { method: "POST", body: corpo });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(j.erro ?? "Não foi possível ler a planilha. Tente de novo."); return; }
      onPrevia(j);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setLendo(false); }
  }

  return (
    <div className="space-y-4" data-inventario-planilha>
      <p className="text-sm text-ink-muted">{AJUDA_PLANILHA}</p>
      <FormField label="Categoria" hint="Vazio: todos os produtos." name="categoriaProdutoId" className="max-w-sm">
        <Select value={categoriaId} placeholder="Todas" onChange={(e) => { onCategoria(e.target.value); if (arquivo) void ler(arquivo, e.target.value); }}>
          {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </Select>
      </FormField>
      <div className="flex flex-wrap gap-2">
        <a href={`/api/estoque/contagens/planilha/modelo?${new URLSearchParams(escopo())}`} download data-baixar-inventario className="btn-secondary h-9 py-0 inline-flex items-center gap-1.5">
          <Download className="w-4 h-4" aria-hidden /> Baixar planilha
        </a>
        <Button type="button" variant="secondary" onClick={() => entrada.current?.click()} loading={lendo} data-escolher-planilha>
          <FileUp className="w-4 h-4" aria-hidden /> {arquivo ? "Trocar planilha" : "Enviar planilha"}
        </Button>
        <input ref={entrada} type="file" accept={ACEITA_PLANILHA} className="sr-only" data-arquivo-inventario aria-label="Planilha do inventário"
          onChange={(e) => { void ler(e.target.files?.[0] ?? null); e.target.value = ""; }} />
      </div>
      {arquivo && <p className="text-xs text-ink-muted truncate">{arquivo.name}</p>}
      {erro && <p role="alert" className="text-sm text-atrasado font-medium">{erro}</p>}
      {previa && <Previa previa={previa} />}
    </div>
  );
}

/** O que a planilha traz: contados, sem quantidade e as linhas com erro (que não entram) */
function Previa({ previa }: { previa: PreviaPlanilha }) {
  const n = previa.contadas.length;
  return (
    <div className="rounded-card border border-surface-border text-sm" data-previa-inventario>
      <p className="px-3 py-2 border-b border-surface-border" data-previa-resumo>
        <strong>{n}</strong> {n === 1 ? "produto com quantidade" : "produtos com quantidade"} · {previa.semQuantidade} {SEM_QUANTIDADE}
        {previa.erros.length > 0 && <> · <span className="text-atrasado font-semibold">{previa.erros.length} {previa.erros.length === 1 ? "linha com erro" : "linhas com erro"}</span></>}
      </p>
      {previa.erros.length > 0 && (
        <ul className="max-h-48 overflow-y-auto divide-y divide-surface-border" data-erros-inventario>
          {previa.erros.slice(0, 100).map((e) => (
            <li key={e.linha} className="px-3 py-1.5" data-erro-linha={e.linha}>
              <span className="text-ink-muted tabular-nums">Linha {e.linha}</span>{e.nome ? ` · ${e.nome}` : ""}: <span className="text-atrasado">{e.erro}</span>
            </li>
          ))}
        </ul>
      )}
      {previa.erros.length > 0 && <p className="px-3 py-2 text-atrasado border-t border-surface-border" role="alert" data-bloqueada>Nenhuma linha entra enquanto houver erro. Corrija a planilha e envie de novo.</p>}
      {n === 0 && previa.erros.length === 0 && <p className="px-3 py-2 text-atrasado" role="alert">Nenhuma linha com quantidade: preencha a coluna quantidade_contada.</p>}
    </div>
  );
}
