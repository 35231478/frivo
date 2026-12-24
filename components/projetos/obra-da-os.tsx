"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useModulos } from "@/components/providers/modulos-provider";
import { numeroDigitado } from "@/lib/forms/erros";
import type { ObraDaOs } from "@/lib/projetos/os-server";

const numTexto = (v: number | null) => (v === null ? "" : String(v).replace(".", ","));

/**
 * A obra e a etapa da OS, na Central da OS (cartão "Cliente e local"): o link para a obra (para quem vê Projetos) e, quando a
 * etapa tem quantidade prevista, quanto ESTA OS executou — o que alimenta o avanço da obra, sem digitar duas vezes.
 */
export function ObraDaOsInfo({ osId, obra, fechada }: { osId: string; obra: ObraDaOs; fechada?: boolean }) {
  const router = useRouter();
  const { pode } = usePermissoes();
  const { tem } = useModulos();
  const [qtd, setQtd] = useState(numTexto(obra.quantidadeExecutada));
  const [salvando, setSalvando] = useState(false);
  const verObra = pode("projetos", "visualizar") && tem("projetos");
  const podeQtd = obra.ativo && tem("projetos") && (pode("projetos", "editar") || pode("ordens", "editar")) && obra.quantidadePrevista !== null;

  async function salvar() {
    const n = qtd.trim() ? numeroDigitado(qtd) : null;
    if (qtd.trim() && (n === null || n < 0)) { toast("Quantidade inválida. Confira o campo.", "erro"); return; }
    if (n === obra.quantidadeExecutada) return;
    setSalvando(true);
    try {
      const res = await fetch(`/api/projetos/os/${osId}/quantidade`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ quantidadeExecutada: n }) });
      const d = await res.json().catch(() => null);
      if (!res.ok) { toast(d?.erro ?? "Não foi possível salvar a quantidade. Tente de novo.", "erro"); return; }
      toast("Quantidade salva."); router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setSalvando(false); }
  }

  return (
    <div className="space-y-1" data-obra-da-os={obra.numero}>
      <p className="min-w-0 break-words">
        {verObra
          ? <Link href={`/projetos/${obra.projetoId}?aba=os`} className="text-acento hover:underline" data-link-obra>{obra.numero} {obra.titulo}</Link>
          : <span>{obra.numero} {obra.titulo}</span>}
      </p>
      {obra.etapa && <p className="text-xs text-ink-muted" data-etapa-da-os>Etapa: {obra.etapa}</p>}
      {obra.quantidadePrevista !== null && (
        podeQtd && !fechada ? (
          <label className="flex items-center gap-1.5 text-xs text-ink-muted">
            <span>Executado nesta OS</span>
            <Input inputMode="decimal" value={qtd} onChange={(e) => setQtd(e.target.value.replace(/[^\d.,]/g, ""))} onBlur={salvar} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
              disabled={salvando} aria-label="Quantidade executada nesta OS" className="w-20 h-8 text-right" placeholder="0" data-qtd-da-os />
            <span>{obra.unidadeQuantidade ?? ""}</span>
          </label>
        ) : <p className="text-xs text-ink-muted" data-qtd-da-os-texto>Executado nesta OS: {numTexto(obra.quantidadeExecutada) || "0"} {obra.unidadeQuantidade ?? ""}</p>
      )}
    </div>
  );
}
