"use client";

/**
 * "ARQUIVAR ATIVIDADES" do Mais opções, igual ao Field (parte 6): marcar as atividades e arquivar de uma vez. As já
 * arquivadas aparecem marcadas; desmarcar desarquiva. Arquivar só tira o cartão da lista da Geral (o filtro
 * "Arquivadas" mostra): o status, a execução, os relatórios e o desempenho não mudam (a mesma rota do cartão, parte 2).
 */
import { useState } from "react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/avisos";
import { ROTULO_ESTADO_ATIVIDADE } from "@/lib/os/estado-atividade";

/** O aviso para a lista de atividades da Geral acompanhar sem recarregar */
export const EVENTO_ATIVIDADE_ARQUIVADA = "frivo:atividade-arquivada";

interface AtividadeParaArquivar { id: string; titulo: string; status: string; arquivadaEm?: string | null }

/** O que muda: as marcadas que não estavam arquivadas e as desmarcadas que estavam */
export function mudancasDoArquivo(atividades: readonly AtividadeParaArquivar[], marcadas: ReadonlySet<string>): { id: string; arquivar: boolean }[] {
  return atividades.flatMap((a) => (marcadas.has(a.id) !== !!a.arquivadaEm ? [{ id: a.id, arquivar: marcadas.has(a.id) }] : []));
}

export function ArquivarAtividades({ osId, atividades, onFechar }: { osId: string; atividades: AtividadeParaArquivar[]; onFechar: () => void }) {
  const [marcadas, setMarcadas] = useState<Set<string>>(() => new Set(atividades.filter((a) => a.arquivadaEm).map((a) => a.id)));
  const [salvando, setSalvando] = useState(false);
  const mudancas = mudancasDoArquivo(atividades, marcadas);
  const alternar = (id: string) => setMarcadas((m) => { const n = new Set(m); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  async function salvar() {
    setSalvando(true);
    let feitas = 0;
    try {
      for (const m of mudancas) {
        const r = await fetch(`/api/ordens/${osId}/atividades/${m.id}/arquivar`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ arquivar: m.arquivar }) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) { toast(d.erro ?? "Não foi possível arquivar.", "erro"); break; }
        window.dispatchEvent(new CustomEvent(EVENTO_ATIVIDADE_ARQUIVADA, { detail: { osId, id: m.id, arquivadaEm: d.arquivadaEm ?? null } }));
        feitas++;
      }
      if (feitas === mudancas.length) { toast(feitas === 1 ? "Atividade atualizada." : `${feitas} atividades atualizadas.`); onFechar(); }
    } catch { toast("Erro de conexão.", "erro"); } finally { setSalvando(false); }
  }

  return (
    <Modal aberto onFechar={onFechar} titulo="Arquivar atividades" tamanho="md" folha>
      <div className="space-y-3" data-arquivar-atividades>
        <p className="text-sm text-ink-muted">Marque as atividades que saem da lista da OS. Elas continuam no filtro "Arquivadas", com tudo o que foi feito.</p>
        <ul className="divide-y divide-surface-linha rounded-lg border border-surface-border">
          {atividades.map((a) => (
            <li key={a.id}>
              <label className="flex items-center gap-3 px-3 py-2.5 cursor-pointer hover:bg-surface-page">
                <input type="checkbox" checked={marcadas.has(a.id)} onChange={() => alternar(a.id)} data-marcar-arquivar={a.id} className="h-4 w-4 accent-acento" />
                <span className="min-w-0 flex-1 text-sm text-ink truncate">{a.titulo}</span>
                <span className="shrink-0 text-xs text-ink-muted">{(ROTULO_ESTADO_ATIVIDADE as Record<string, string>)[a.status] ?? a.status}</span>
              </label>
            </li>
          ))}
        </ul>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onFechar}>Fechar</Button>
          <Button type="button" onClick={salvar} loading={salvando} disabled={!mudancas.length} data-salvar-arquivar>Salvar</Button>
        </div>
      </div>
    </Modal>
  );
}
