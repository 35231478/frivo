"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ChevronRight, Loader2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { ErroAoCarregar } from "@/components/ui/sem-dado";
import { AvisosImpacto } from "@/components/ui/inativar-registro";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { toast } from "@/components/ui/avisos";
import type { Obstaculo } from "@/lib/orcamentos/obstaculos-cancelar-server";

interface Impacto { bloqueio: string | null; avisos: string[]; obstaculos?: Obstaculo[] }

/** Cancelar o orçamento ou a venda: a janela já abre com tudo que impede, cada item com o atalho para resolver */
export function CancelarOrcamento({ id, codigo, venda, aprovado, aberto, onFechar, onCancelado }: {
  id: string; codigo: string; venda: boolean; aprovado: boolean; aberto: boolean; onFechar: () => void; onCancelado: () => void;
}) {
  const { pode } = usePermissoes();
  const [impacto, setImpacto] = useState<Impacto | null>(null);
  const [falha, setFalha] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [vez, setVez] = useState(0);

  useEffect(() => {
    if (!aberto) return;
    let vivo = true;
    setImpacto(null); setFalha(null); setErro(null);
    fetch(`/api/orcamentos/${id}/impacto`, { cache: "no-store" }).then(async (r) => {
      const d = await r.json().catch(() => null);
      if (!vivo) return;
      if (r.ok && d) setImpacto(d); else setFalha(d?.erro ?? "Não foi possível carregar. Tente de novo.");
    }).catch(() => { if (vivo) setFalha("Sem conexão."); });
    return () => { vivo = false; };
  }, [aberto, id, vez]);

  async function cancelar() {
    setEnviando(true); setErro(null);
    try {
      const r = await fetch(`/api/orcamentos/${id}`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: "{}" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d.erro ?? "Não foi possível cancelar. Tente de novo."); return; }
      toast(venda ? "Venda cancelada." : "Orçamento cancelado.");
      onFechar(); onCancelado();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setEnviando(false); }
  }

  const bloqueado = !!impacto?.bloqueio;
  const obstaculos = impacto?.obstaculos ?? [];
  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo={`Cancelar ${venda ? "a venda" : "o"} ${codigo}?`} tamanho="sm">
      <div className="space-y-4" data-janela-cancelar>
        {!impacto && !falha && <p className="flex items-center gap-2 text-sm text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Verificando vínculos…</p>}
        {falha && <ErroAoCarregar compacto oque="os vínculos" motivo={falha} onTentar={() => setVez((v) => v + 1)} />}
        {bloqueado && (
          <div className="rounded-lg border border-atrasado/20 bg-atrasado-claro px-3 py-2 text-sm text-atrasado-texto" role="alert" data-bloqueio>
            <p className="flex items-start gap-2 font-medium"><AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
              <span>{obstaculos.length ? "Resolva antes de cancelar, nesta ordem:" : impacto!.bloqueio}</span></p>
          </div>
        )}
        {bloqueado && obstaculos.length > 0 && (
          <ol className="divide-y divide-surface-border rounded-lg border border-surface-border" data-obstaculos>
            {obstaculos.map((o, i) => (
              <li key={`${o.texto}-${i}`} className="flex items-center justify-between gap-3 pl-3 pr-1 min-h-11 text-sm text-ink">
                <span className="min-w-0 py-2">{i + 1}. {o.texto}</span>
                {pode(o.modulo, "visualizar") && (
                  <Link href={o.href} className="shrink-0 inline-flex items-center gap-0.5 min-h-11 px-2 text-xs font-semibold text-primary-700 hover:underline">{o.acao}<ChevronRight className="w-3.5 h-3.5" aria-hidden /></Link>
                )}
              </li>
            ))}
          </ol>
        )}
        {impacto && !bloqueado && (
          <>
            <p className="text-sm text-ink">{aprovado ? "Sai da lista padrão e nada é apagado. O Reabrir traz de volta em rascunho, sem a aprovação." : "Sai da lista padrão, mas nada é apagado. O Reabrir desfaz."}</p>
            <AvisosImpacto avisos={impacto.avisos} />
          </>
        )}
        {erro && <p className="rounded-lg bg-atrasado-claro px-3 py-2 text-sm text-atrasado-texto" role="alert">{erro}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onFechar}>Voltar</Button>
          {!bloqueado && <Button type="button" variant="danger" onClick={cancelar} loading={enviando} disabled={!impacto} data-confirmar-cancelar>{venda ? "Cancelar venda" : "Cancelar orçamento"}</Button>}
        </div>
      </div>
    </Modal>
  );
}
