import Link from "next/link";
import { Package } from "lucide-react";
import { formatarMoeda } from "@/lib/utils";
import { rotuloDaOs } from "@/lib/os/aceite";
import { agruparPorOs, totalDosMateriais, type MaterialConferido } from "@/lib/contratos/materiais-campo";

/**
 * PJ4.2 (item 17) — a prévia dos materiais de campo que a medição cobra, por OS (produto, quantidade, valor unitário
 * da tabela do cliente e total), e o que ainda espera a conferência e por isso ficou de fora. Aparece antes de enviar
 * ou aprovar: nada fatura sozinho.
 */
export function MateriaisCampoMedicao({ materiais, aConferir = 0 }: { materiais: MaterialConferido[]; aConferir?: number }) {
  if (!materiais.length && !aConferir) return null;
  const grupos = agruparPorOs(materiais);
  return (
    <div className="card-padded" data-secao-materiais-campo>
      <h2 className="card-title mb-1 flex items-center gap-2">
        <Package className="w-4 h-4 text-primary-600" aria-hidden /> Materiais de campo
      </h2>
      <p className="text-xs text-ink-muted mb-3">O material usado pelos técnicos, já conferido pelo escritório, em linhas próprias da fatura.</p>
      {aConferir > 0 && (
        <p className="mb-3 rounded-lg border border-atencao/30 bg-atencao-claro px-3 py-2 text-sm text-atencao-texto" data-materiais-a-conferir={aConferir}>
          {aConferir === 1 ? "1 material de campo ainda espera" : `${aConferir} materiais de campo ainda esperam`} a conferência e não {aConferir === 1 ? "entrou" : "entraram"} nesta medição.{" "}
          <Link href="/ordens?material=conferir&periodo=todos" className="underline font-medium">Conferir na lista de OS</Link>
        </p>
      )}
      {grupos.map((g) => (
        <div key={g.osId} className="mb-3 last:mb-0" data-materiais-da-os={g.osNumero}>
          <div className="flex items-center justify-between gap-2 text-sm font-medium text-ink mb-1">
            <Link href={`/ordens/${g.osId}`} className="hover:underline">{rotuloDaOs(g.osNumero)}</Link>
            <span className="tabular-nums">{formatarMoeda(g.total)}</span>
          </div>
          <ul className="divide-y divide-surface-linha text-sm">
            {g.itens.map((m) => (
              <li key={m.itemId} className="py-1.5 flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-ink">{m.descricao}</span>
                <span className="text-ink-muted tabular-nums">{m.quantidade.toLocaleString("pt-BR")} × {formatarMoeda(m.valorUnitario)} = <span className="text-ink font-medium">{formatarMoeda(m.valorTotal)}</span></span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {grupos.length > 1 && (
        <p className="mt-2 pt-2 border-t border-surface-linha text-sm flex justify-between font-medium" data-total-materiais>
          <span>Total dos materiais</span><span className="tabular-nums">{formatarMoeda(totalDosMateriais(materiais))}</span>
        </p>
      )}
    </div>
  );
}
