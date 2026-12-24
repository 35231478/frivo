"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import type { LinhaHistorico } from "@/lib/financeiro/historico";
import { CartoesHistorico } from "@/components/historico/historico-view";

const PRIMEIROS = 5;

/** O histórico de preço, na ficha do produto ou serviço. Somente leitura. */
export function HistoricoPreco({ entidade, id, semTitulo = false }: { entidade: "produtos" | "servicos"; id: string; semTitulo?: boolean }) {
  const [linhas, setLinhas] = useState<LinhaHistorico[] | null>(null);
  const [erro, setErro] = useState(false);
  const [todas, setTodas] = useState(false);
  useEffect(() => {
    let vivo = true;
    fetch(`/api/cadastros/${entidade}/${id}/precos`).then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: { linhas: LinhaHistorico[] }) => { if (vivo) setLinhas(d.linhas); }).catch(() => { if (vivo) setErro(true); });
    return () => { vivo = false; };
  }, [entidade, id]);
  return (
    <section data-historico-preco={id}>
      {!semTitulo && <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-muted pt-2 pb-1 border-b border-surface-border">Histórico de preço</h4>}
      {erro ? <p className="text-sm text-atrasado-texto py-3">Não foi possível carregar o histórico de preço. Tente de novo.</p>
        : !linhas ? <p className="text-sm text-ink-muted inline-flex items-center gap-2 py-3"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando…</p>
        : !linhas.length ? <p className="text-sm text-ink-muted py-3" data-lista-vazia>Nenhuma mudança de preço registrada</p>
        : (
          <>
            <CartoesHistorico linhas={todas ? linhas : linhas.slice(0, PRIMEIROS)} semMargem />
            {!todas && linhas.length > PRIMEIROS && (
              <button type="button" onClick={() => setTodas(true)} className="text-sm font-medium text-primary-700 hover:underline py-2" data-ver-todos-precos>
                Ver todas ({linhas.length})
              </button>
            )}
          </>
        )}
    </section>
  );
}
