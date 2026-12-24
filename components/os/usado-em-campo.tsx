"use client";

import { useCallback, useEffect, useState } from "react";
import { Smartphone } from "lucide-react";
import { formatarData } from "@/lib/utils";
import { horaBR } from "@/lib/fuso";
import { textoQuantidade } from "@/lib/tecnico/materiais";
import type { LinhaEscritorio } from "@/lib/execucao/materiais-campo";
import { ErroAoCarregar } from "@/components/ui/sem-dado";
import { Dica } from "@/components/ui/dica";

/** O material lançado pelo app nesta OS, sem os estornados. `linhas` nulo = ainda carregando (ou com falha) */
export function useUsadoEmCampo(osId: string, ligado: boolean) {
  const [linhas, setLinhas] = useState<LinhaEscritorio[] | null>(null);
  const [falhou, setFalhou] = useState(false);
  const carregar = useCallback(async () => {
    setFalhou(false);
    const r = await fetch(`/api/ordens/${osId}/materiais-campo`, { cache: "no-store" }).catch(() => null);
    const lidas = r?.ok ? ((await r.json().catch(() => null)) as { linhas?: LinhaEscritorio[] } | null)?.linhas : null;
    if (Array.isArray(lidas)) setLinhas(lidas.filter((l) => !l.removidoEm)); else setFalhou(true);
  }, [osId]);
  useEffect(() => { if (ligado) void carregar(); }, [ligado, carregar]);
  return { linhas, falhou, carregar };
}

/**
 * Aba Produtos: o que o colaborador usou, à parte do que é cobrado. Sem valores e só para ler: corrigir e estornar
 * continuam em Movimentações. O uso que virou item da cobrança (`cobrados`) aparece marcado, para não parecer outro.
 */
export function UsadoEmCampo({ linhas, falhou, onTentar, cobrados }: {
  linhas: LinhaEscritorio[] | null; falhou: boolean; onTentar: () => void; cobrados: ReadonlySet<string>;
}) {
  if (falhou) return <ErroAoCarregar compacto oque="o material usado em campo" onTentar={onTentar} data-erro-usado-campo />;
  if (!linhas?.length) return null;
  return (
    <section className="space-y-3" data-usado-em-campo>
      <h3 className="flex items-center gap-1.5 text-base font-semibold text-ink">
        <Smartphone className="w-4 h-4 text-ink-subtle" aria-hidden /> Usado em campo ({linhas.length})
        <Dica texto="Lançado no app pelo colaborador. Não entra no total cobrado. A correção fica em Movimentações." rotulo="Usado em campo" />
      </h3>
      <ul className="rounded-lg border border-surface-border divide-y divide-surface-linha">
        {linhas.map((l) => (
          <li key={l.id} className="px-3 py-2 flex items-start justify-between gap-3 text-sm" data-uso={l.id}>
            <div className="min-w-0">
              <p className="text-ink break-words">{l.descricao}
                {cobrados.has(l.id) && <span className="ml-1.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-surface-alt text-ink-muted whitespace-nowrap" data-uso-cobrado>Também na cobrança</span>}
              </p>
              <p className="text-xs text-ink-muted break-words">{[l.doCliente && "Material do cliente", l.atividade, l.equipamento, l.criadoPor, `${formatarData(l.criadoEm)} ${horaBR(l.criadoEm)}`].filter(Boolean).join(" · ")}</p>
            </div>
            <span className="shrink-0 font-medium tabular-nums text-ink" data-uso-quantidade>{textoQuantidade(l.quantidade, l.unidade)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
