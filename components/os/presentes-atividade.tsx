"use client";

import { useEffect, useState } from "react";
import { Check, Loader2, Pencil, UserCheck } from "lucide-react";
import { cn, formatarDataHora } from "@/lib/utils";
import { textoHoras } from "@/lib/colaborador/jornada";
import type { RetratoPresentes } from "@/lib/equipes/presentes";

/**
 * A9: "Quem estava" na atividade (o que o app informou em "Quem está com você hoje?") e as horas de cada um. O
 * escritório corrige com OS › Editar. Some quando a empresa não pergunta e nada foi informado, ou com uma pessoa só.
 */
export function PresentesAtividade({ osId, atividadeId, podeEditar }: { osId: string; atividadeId: string; podeEditar: boolean }) {
  const url = `/api/ordens/${osId}/atividades/${atividadeId}/presentes`;
  const [r, setR] = useState<RetratoPresentes | null>(null);
  const [editando, setEditando] = useState(false);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let vivo = true;
    fetch(url).then((x) => (x.ok ? x.json() : null)).then((d) => { if (vivo) setR(d); }).catch(() => {});
    return () => { vivo = false; };
  }, [url]);

  // resposta fora do formato (rota indisponível, erro): o bloco simplesmente não aparece
  if (!r || !Array.isArray(r.pessoas) || r.pessoas.length < 2 || (!r.perguntar && !r.informado)) return null;

  const abrir = () => { setMarcados(new Set(r.pessoas.filter((p) => p.presente).map((p) => p.id))); setErro(""); setEditando(true); };
  const alternar = (id: string) => setMarcados((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const salvar = async () => {
    setSalvando(true); setErro("");
    const res = await fetch(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tecnicoIds: [...marcados] }) }).catch(() => null);
    const d = await res?.json().catch(() => null);
    setSalvando(false);
    if (!res?.ok) { setErro(d?.erro ?? "Não foi possível salvar. Tente de novo."); return; }
    setR(d); setEditando(false);
  };

  return (
    <div className="bg-white rounded-lg border border-surface-linha p-3" data-presentes-atividade data-presentes-informado={r.informado ? "sim" : "nao"}>
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <p className="text-xs font-semibold text-ink-muted flex items-center gap-1.5"><UserCheck className="w-3.5 h-3.5" /> Quem estava</p>
        {podeEditar && !editando && (
          <button type="button" onClick={abrir} data-corrigir-presentes className="inline-flex items-center gap-1 text-xs font-medium text-acento hover:text-acento-hover">
            <Pencil className="w-3 h-3" /> Corrigir
          </button>
        )}
      </div>
      <p className="text-[11px] text-ink-muted mb-2" data-presentes-origem>
        {r.informado
          ? `Informado${r.informadoPor ? ` por ${r.informadoPor}` : ""}${r.informadoEm ? ` em ${formatarDataHora(r.informadoEm)}` : ""}.`
          : "Ainda não informado no app: contam todos os da atividade."}
      </p>
      <ul className="space-y-1">
        {r.pessoas.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-2 text-sm" data-pessoa-presente={p.id} data-presente={p.presente ? "sim" : "nao"}>
            {editando ? (
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={marcados.has(p.id)} onChange={() => alternar(p.id)} className="rounded border-surface-border" />
                <span className="text-ink">{p.nome}{p.responsavel && <span className="text-ink-muted"> (resp.)</span>}</span>
              </label>
            ) : (
              <span>
                <span className={cn("text-ink", !p.presente && "line-through text-ink-subtle")}>{p.nome}</span>
                {p.responsavel && <span className="text-ink-muted"> (resp.)</span>}
                {!p.presente && <span className="text-[11px] text-ink-muted"> · não estava</span>}
              </span>
            )}
            {!editando && p.horas !== null && <span className="text-xs tabular-nums text-ink-muted" data-horas-presente>{textoHoras(Math.round(p.horas * 60))}</span>}
          </li>
        ))}
      </ul>
      {editando && (
        <div className="flex items-center justify-end gap-2 mt-2">
          {erro && <span className="text-xs text-atrasado-texto mr-auto" data-erro-presentes>{erro}</span>}
          <button type="button" onClick={() => setEditando(false)} className="px-3 py-1.5 text-xs font-medium rounded-lg text-ink-muted hover:bg-surface-page">Voltar</button>
          <button type="button" onClick={salvar} disabled={salvando || !marcados.size} data-salvar-presentes
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-acento text-white disabled:opacity-60">
            {salvando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />} Salvar
          </button>
        </div>
      )}
    </div>
  );
}
