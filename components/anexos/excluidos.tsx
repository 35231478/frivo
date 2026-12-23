"use client";

import { useCallback, useEffect, useState } from "react";
import { FileText, Image as ImageIcon, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/avisos";
import { DIAS_ANEXO_EXCLUIDO } from "@/lib/anexos";
import type { AnexoExcluidoTela, OrigemAnexo } from "@/lib/anexos-excluidos";
import { formatarDataHora } from "@/lib/utils";

/**
 * "Excluídos (n)": os anexos tirados deste cadastro nos últimos 30 dias, com o Recuperar. Só aparece quando há algum.
 * `versao`: muda quando a tela exclui, para reler. `aoRecuperar` recebe o que a rota devolve.
 */
export function AnexosExcluidos({ origem, donoId, versao, aoRecuperar, podeRecuperar = true }: {
  origem: OrigemAnexo; donoId: string; versao: number; aoRecuperar: (anexo: any) => void; podeRecuperar?: boolean;
}) {
  const [itens, setItens] = useState<AnexoExcluidoTela[]>([]);
  const [aberto, setAberto] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const url = `/api/anexos-excluidos?origem=${origem}&dono=${encodeURIComponent(donoId)}`;

  const ler = useCallback(async () => {
    const j = await fetch(url).then((r) => (r.ok ? r.json() : [])).catch(() => []);
    setItens(Array.isArray(j) ? j : []);
  }, [url]);
  useEffect(() => { if (podeRecuperar) void ler(); }, [ler, versao, podeRecuperar]);

  async function recuperar(a: AnexoExcluidoTela) {
    setOcupado(a.id); setErro("");
    try {
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: a.id }) });
      const j = await r.json().catch(() => null);
      if (!r.ok) { setErro(j?.erro ?? "Não foi possível recuperar. Tente de novo."); return; }
      setItens((xs) => xs.filter((x) => x.id !== a.id));
      if (itens.length === 1) setAberto(false);
      toast(`“${a.nome}” recuperado.`);
      aoRecuperar(j);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setOcupado(null); }
  }

  if (!podeRecuperar || (!itens.length && !aberto)) return null;
  return (
    <>
      <button type="button" onClick={() => { setErro(""); setAberto(true); }} className="text-sm text-acento hover:underline" data-anexos-excluidos>Excluídos ({itens.length})</button>
      <Modal aberto={aberto} onFechar={() => setAberto(false)} titulo="Anexos excluídos">
        <div className="space-y-3" data-modal-anexos-excluidos>
          <p className="text-sm text-ink-muted">Ficam guardados por {DIAS_ANEXO_EXCLUIDO} dias.</p>
          {erro && <p role="alert" className="rounded-lg bg-atrasado-claro px-3 py-2 text-sm text-atrasado-texto">{erro}</p>}
          <ul className="divide-y divide-surface-border rounded-lg border border-surface-border">
            {itens.map((a) => {
              const Icone = a.tipo.startsWith("image/") ? ImageIcon : FileText;
              return (
                <li key={a.id} className="flex items-center gap-3 px-3 py-2" data-anexo-excluido={a.id}>
                  <Icone className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-ink" title={a.nome}>{a.nome}</span>
                    <span className="block text-xs text-ink-muted">Excluído em {formatarDataHora(a.excluidoEm)}{a.excluidoPor ? ` por ${a.excluidoPor}` : ""}</span>
                  </span>
                  <Button type="button" variant="secondary" size="sm" loading={ocupado === a.id} disabled={!!ocupado} onClick={() => void recuperar(a)} aria-label={`Recuperar ${a.nome}`} data-recuperar-anexo>
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Recuperar
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
      </Modal>
    </>
  );
}
