"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/avisos";
import { formatarMoeda } from "@/lib/utils";
import { plural } from "@/lib/texto/plural";
import type { ContaDaFolha, LancadoDaFolha } from "@/lib/folha/financeiro";
import { ErroAoCarregar } from "@/components/ui/sem-dado";

const total = (cs: readonly ContaDaFolha[]) => cs.reduce((s, c) => s + Math.round(c.valor * 100), 0) / 100;

/** O que a folha do mês já tem no financeiro. null: não deu para ler (sem rede) */
export async function lerLancado(competencia: string): Promise<LancadoDaFolha | null> {
  try {
    const r = await fetch(`/api/folha/financeiro?competencia=${competencia}&resumo=1`);
    const d = r.ok ? await r.json() : null;
    return Array.isArray(d?.abertas) && Array.isArray(d?.pagas) ? d : null;
  } catch { return null; }
}
/** O aviso antes de refazer a foto: as contas que já nasceram dela não mudam. Vazio: nada lançado */
export const avisoDoLancado = (l: LancadoDaFolha | null) => {
  const n = l ? l.abertas.length + l.pagas.length : 0;
  return n ? ` ${plural(n, "conta já lançada", "contas já lançadas")} no financeiro (${formatarMoeda(total([...l!.abertas, ...l!.pagas]))}): ${n === 1 ? "não muda" : "não mudam"}.` : "";
};

function Lista({ titulo, contas }: { titulo: string; contas: ContaDaFolha[] }) {
  if (!contas.length) return null;
  return (
    <div>
      <p className="text-sm font-medium text-ink">{titulo}: {plural(contas.length, "conta", "contas")}, {formatarMoeda(total(contas))}</p>
      <ul className="mt-1 max-h-32 overflow-y-auto text-sm text-ink-muted">
        {contas.map((c) => (
          <li key={c.id} className="flex justify-between gap-3 py-0.5">
            <span className="min-w-0 truncate"><Link prefetch={false} href={`/financeiro/contas-pagar/${c.id}`} target="_blank" className="hover:text-primary-600 hover:underline">{c.numero}</Link>{c.nome && ` · ${c.nome}`}</span>
            <span className="tabular-nums whitespace-nowrap">{formatarMoeda(c.valor)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Reabrir a folha do mês: mostra o que já foi lançado; as contas sem pagamento podem ser canceladas junto */
export function ReabrirFolha({ competencia, rotulo, podeCancelar, aoFechar, aoFeito }: {
  competencia: string; rotulo: string; podeCancelar: boolean; aoFechar: () => void; aoFeito: () => void;
}) {
  const [lancado, setLancado] = useState<LancadoDaFolha | null>(null);
  const [lido, setLido] = useState(false);
  const [falhou, setFalhou] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const [cancelar, setCancelar] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    setLido(false); setFalhou(false);
    lerLancado(competencia).then((l) => { if (!vivo) return; setLancado(l); setLido(true); setFalhou(!l); });
    return () => { vivo = false; };
  }, [competencia, tentativa]);

  async function reabrir() {
    setEnviando(true); setErro(null);
    try {
      const r = await fetch("/api/folha/reabrir-mes", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ competencia, cancelarAbertas: cancelar }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d.erro ?? "Não foi possível reabrir o mês. Tente de novo."); return; }
      const n = d.canceladas?.length ?? 0;
      toast(`${rotulo} reaberto.${n ? ` ${plural(n, "conta cancelada", "contas canceladas")}.` : ""}`);
      aoFeito();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setEnviando(false); }
  }

  const tem = !!lancado && lancado.abertas.length + lancado.pagas.length > 0;
  return (
    <Modal aberto onFechar={aoFechar} titulo="Reabrir mês da folha" tamanho="sm">
      <div className="space-y-4" data-modal-reabrir-folha>
        <p className="text-sm text-ink">A foto de {rotulo} sai do histórico até o mês ser fechado de novo, com os dados do dia.</p>
        {!lido && <p className="text-sm text-ink-muted">Carregando…</p>}
        {lido && falhou && <ErroAoCarregar compacto oque="as contas lançadas" onTentar={() => setTentativa((n) => n + 1)} />}
        {lancado && !tem && <p className="text-sm text-ink-muted" data-nada-lancado>Nenhuma conta lançada no financeiro.</p>}
        {tem && (
          <div className="space-y-3 rounded-lg border border-surface-border px-3 py-2.5" data-ja-lancado>
            <p className="text-sm font-semibold text-atencao-texto">Este mês já foi lançado no financeiro.</p>
            <Lista titulo="Em aberto" contas={lancado!.abertas} />
            <Lista titulo="Com pagamento (não mudam)" contas={lancado!.pagas} />
          </div>
        )}
        {!!lancado?.abertas.length && podeCancelar && (
          <label className="flex items-start gap-2 text-sm text-ink cursor-pointer">
            <input type="checkbox" className="mt-0.5" checked={cancelar} onChange={(e) => setCancelar(e.target.checked)} data-cancelar-abertas />
            <span>Cancelar as contas em aberto, para lançar de novo</span>
          </label>
        )}
        {erro && <p className="text-sm text-atrasado" role="alert">{erro}</p>}
        <div className="flex justify-end gap-2 pt-2 border-t border-surface-border">
          <Button type="button" variant="secondary" onClick={aoFechar}>Cancelar</Button>
          <Button type="button" loading={enviando} disabled={!lancado} onClick={reabrir} data-confirmar-reabrir>Reabrir mês</Button>
        </div>
      </div>
    </Modal>
  );
}
