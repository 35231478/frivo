"use client";

import { useEffect, useState } from "react";
import { History, Pencil, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { formatarDataHora } from "@/lib/utils";
import { MAX_TEXTO_RELATORIO, textoDoTecnico } from "@/lib/relatorio-os/texto-atividade";

const SEM_RELATO = "Sem relato do técnico.";

interface Texto { observacao: string | null; relatorioTexto: string | null; relatorioTextoPor: string | null; relatorioTextoEm: string | null }

/**
 * R4 (teste de campo 05/12): no "Revisar e enviar", o TEXTO DO TÉCNICO que sai no relatório, com "Corrigir" antes do
 * envio. O original do técnico fica guardado e à vista ("Ver original"); "Voltar ao original" desfaz a correção. Grava
 * pela rota do conteúdo do relatório (a mesma da aba Relatórios), que pede OS › Editar.
 */
export function TextoTecnicoConferir({ osId, atividadeId, onSalvo }: { osId: string; atividadeId: string; onSalvo: () => void }) {
  const url = `/api/ordens/${osId}/atividades/${atividadeId}/relatorio-conteudo`;
  const podeCorrigir = usePermissoes().pode("ordens", "editar");
  const [dados, setDados] = useState<Texto | null>(null);
  const [editando, setEditando] = useState(false);
  const [rascunho, setRascunho] = useState("");
  const [verOriginal, setVerOriginal] = useState(false);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let vivo = true;
    fetch(url).then((r) => (r.ok ? r.json() : null)).then((d) => { if (vivo && d) setDados(d); }).catch(() => {});
    return () => { vivo = false; };
  }, [url]);

  async function salvar(texto: string | null) {
    setSalvando(true);
    try {
      const r = await fetch(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ relatorioTexto: texto }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível salvar. Tente de novo.", "erro"); return; }
      setDados(d);
      setEditando(false);
      toast(d.relatorioTexto ? "Texto corrigido. O original fica guardado." : "Voltou ao texto original do técnico.", "sucesso");
      onSalvo();
    } catch {
      toast("Sem conexão. Tente de novo.", "erro");
    } finally { setSalvando(false); }
  }

  if (!dados) return null;
  const atual = textoDoTecnico(dados);
  const corrigido = !!dados.relatorioTexto;

  return (
    <div className="space-y-2" data-texto-tecnico>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="section-title">Texto do técnico</h3>
        {podeCorrigir && !editando && (
          <button type="button" onClick={() => { setRascunho(atual ?? ""); setEditando(true); }} data-corrigir-texto
            className="inline-flex items-center gap-1 text-xs font-medium text-primary-600 hover:text-primary-700">
            <Pencil className="w-3 h-3" aria-hidden /> {atual ? "Corrigir" : "Escrever"}
          </button>
        )}
      </div>

      {editando ? (
        <div className="space-y-2">
          <Textarea value={rascunho} rows={6} maxLength={MAX_TEXTO_RELATORIO} onChange={(e) => setRascunho(e.target.value)}
            aria-label="Texto do técnico no relatório" data-texto-corrigido />
          <div className="flex flex-wrap justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setEditando(false)} disabled={salvando}>Cancelar</Button>
            <Button size="sm" onClick={() => salvar(rascunho)} loading={salvando} data-salvar-texto>Salvar</Button>
          </div>
        </div>
      ) : atual ? (
        <div className="rounded-lg border border-surface-border bg-surface-page p-3 text-sm text-ink whitespace-pre-wrap break-words" data-texto-atual>{atual}</div>
      ) : (
        <p className="text-sm text-ink-muted" data-sem-texto>{SEM_RELATO}</p>
      )}

      {corrigido && !editando && (
        <div className="space-y-1.5 text-xs text-ink-muted" data-texto-correcao>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>Corrigido{dados.relatorioTextoPor ? ` por ${dados.relatorioTextoPor}` : ""}{dados.relatorioTextoEm ? ` em ${formatarDataHora(dados.relatorioTextoEm)}` : ""}</span>
            <button type="button" onClick={() => setVerOriginal((v) => !v)} className="inline-flex items-center gap-1 font-medium text-primary-600 hover:text-primary-700" data-ver-original aria-expanded={verOriginal}>
              <History className="w-3 h-3" aria-hidden /> {verOriginal ? "Esconder original" : "Ver original"}
            </button>
            {podeCorrigir && (
              <button type="button" onClick={() => salvar(null)} disabled={salvando} className="inline-flex items-center gap-1 font-medium text-primary-600 hover:text-primary-700 disabled:opacity-50" data-voltar-original>
                <RotateCcw className="w-3 h-3" aria-hidden /> Voltar ao original
              </button>
            )}
          </p>
          {verOriginal && (
            <div className="rounded-lg border border-dashed border-surface-border p-2 whitespace-pre-wrap break-words" data-texto-original>
              {(dados.observacao ?? "").trim() || SEM_RELATO}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
