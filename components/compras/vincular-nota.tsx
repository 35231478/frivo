"use client";

import { useState } from "react";
import { Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/avisos";
import { formatarData, formatarMoeda } from "@/lib/utils";
import type { NotaDisponivel } from "@/lib/compras/notas-disponiveis-server";

/**
 * Vincular a nota pela compra: as notas do fornecedor já lançadas e sem pedido. O vínculo é o mesmo da tela da nota. Na
 * compra que ainda não foi salva (`fornecedorId` e `onEscolher`), a nota só fica escolhida: ela se liga ao salvar.
 */
export function VincularNota({ pedidoId, fornecedorId, onFeito, onEscolher, disabled }: {
  pedidoId?: string; fornecedorId?: string; onFeito?: () => void; onEscolher?: (n: NotaDisponivel) => void; disabled?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const [notas, setNotas] = useState<NotaDisponivel[] | null>(null);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState<string | null>(null);

  async function abrir() {
    setAberto(true); setNotas(null); setErro("");
    try {
      const r = await fetch(pedidoId ? `/api/pedidos-compra/${pedidoId}/notas-disponiveis` : `/api/compras/notas-disponiveis?fornecedorId=${encodeURIComponent(fornecedorId ?? "")}`, { cache: "no-store" });
      const d = await r.json().catch(() => null);
      if (r.ok && Array.isArray(d)) setNotas(d); else { setNotas([]); setErro(d?.erro ?? "Não foi possível carregar as notas. Tente de novo."); }
    } catch { setNotas([]); setErro("Sem conexão. Tente de novo."); }
  }
  async function vincular(n: NotaDisponivel) {
    if (onEscolher) { setAberto(false); onEscolher(n); return; }
    setOcupado(n.id); setErro("");
    try {
      const r = await fetch(`/api/compras/notas/${n.id}/vinculos`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pedidoId }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d?.erro ?? "Não foi possível vincular. Tente de novo."); return; }
      if (!d?.criados) { setErro("Nenhum item desta nota corresponde aos produtos da compra."); return; }
      setAberto(false);
      toast(`NF ${n.numero} vinculada.`);
      onFeito?.();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setOcupado(null); }
  }

  return (
    <>
      <Button type="button" variant="secondary" size="sm" onClick={abrir} disabled={disabled} data-vincular-nota><Link2 className="w-4 h-4" /> Vincular nota</Button>
      <Modal aberto={aberto} onFechar={() => setAberto(false)} titulo="Vincular nota" tamanho="md" folha>
        <div className="space-y-3" data-modal-vincular-nota>
          {erro && <p role="alert" className="text-sm text-atrasado-texto">{erro}</p>}
          {notas === null ? <p className="text-sm text-ink-muted">Carregando…</p> : notas.length === 0 ? (
            <p className="text-sm text-ink-muted" data-sem-nota-disponivel>Nenhuma nota lançada deste fornecedor sem pedido.</p>
          ) : (
            <ul className="divide-y divide-surface-border border border-surface-border rounded-lg">
              {notas.map((n) => (
                <li key={n.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm" data-nota-disponivel={n.id}>
                  <span className="min-w-0"><span className="font-medium text-ink">NF {n.numero}</span><span className="block text-xs text-ink-muted">{formatarData(n.dataEmissao)} · {formatarMoeda(n.valorTotal)}</span></span>
                  <Button type="button" size="sm" onClick={() => vincular(n)} loading={ocupado === n.id} disabled={!!ocupado}>Vincular</Button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex sm:justify-end"><Button type="button" variant="secondary" onClick={() => setAberto(false)}>Voltar</Button></div>
        </div>
      </Modal>
    </>
  );
}
