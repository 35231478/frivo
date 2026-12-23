"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { formatarQtd } from "@/lib/estoque/regras";
import { ErroAoCarregar } from "@/components/ui/sem-dado";
import type { SituacaoKit as Situacao } from "@/lib/produtos/kit-server";

/** "Ver situação do estoque" do kit, como no Conta Azul: o saldo dos itens e quantos kits dá para montar */
export function SituacaoKit({ produto, onFechar }: { produto: { id: string; nome: string }; onFechar: () => void }) {
  const [s, setS] = useState<Situacao | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    let vivo = true;
    setErro(null);
    fetch(`/api/produtos/${produto.id}/situacao-kit`, { cache: "no-store" })
      .then(async (r) => { const j = await r.json().catch(() => null); if (!vivo) return; if (r.ok) setS(j); else setErro(j?.erro ?? ""); })
      .catch(() => vivo && setErro("Sem conexão. Tente de novo."));
    return () => { vivo = false; };
  }, [produto.id, tentativa]);
  return (
    <Modal aberto onFechar={onFechar} titulo={`Situação do estoque · ${produto.nome}`} tamanho="media">
      <div className="space-y-4" data-situacao-kit>
        {erro != null ? <ErroAoCarregar compacto oque="o estoque do kit" motivo={erro || undefined} onTentar={() => setTentativa((n) => n + 1)} /> : !s ? <p className="text-sm text-ink-muted">Carregando…</p> : (
          <>
            <p className="text-sm text-ink-muted">Quantidade potencial de kits: <strong className="text-ink tabular-nums" data-kits-possiveis={s.kits ?? ""}>{s.kits == null ? "sem limite de estoque" : s.kits.toLocaleString("pt-BR")}</strong></p>
            <div className="border border-surface-border rounded-lg overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-surface-page text-xs text-ink-muted border-b border-surface-border">
                  <tr><th className="px-3 py-2 text-left font-semibold">Produto</th><th className="px-3 py-2 text-right font-semibold">Por kit</th><th className="px-3 py-2 text-right font-semibold">Saldo</th><th className="px-3 py-2 text-right font-semibold">Kits</th></tr>
                </thead>
                <tbody className="divide-y divide-surface-linha">
                  {s.itens.map((i) => (
                    <tr key={i.produtoId} data-item-situacao={i.produtoId}>
                      <td className="px-3 py-2 text-ink">{i.nome}</td>
                      <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{formatarQtd(i.porKit)} {i.unidade}</td>
                      <td className={`px-3 py-2 text-right tabular-nums whitespace-nowrap ${i.saldo != null && i.saldo < 0 ? "text-atrasado" : ""}`}>{i.saldo == null ? "Não controla" : `${formatarQtd(i.saldo)} ${i.unidade}`}</td>
                      <td className={`px-3 py-2 text-right tabular-nums ${i.kits === s.kits && s.kits != null ? "font-semibold text-ink" : "text-ink-muted"}`}>{i.kits == null ? "—" : i.kits.toLocaleString("pt-BR")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        <div className="flex justify-end"><Button type="button" variant="secondary" onClick={onFechar}>Fechar</Button></div>
      </div>
    </Modal>
  );
}
