import { MapPin } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import type { LocalDaEmpresa, SaldoNoLocal } from "@/lib/estoque/locais";
import { formatarQtd } from "@/lib/estoque/regras";
import { StatusPill } from "@/components/ui/status-pill";
import { cn } from "@/lib/utils";

/** Quanto do produto está em cada local. Só com mais de um local: com um só, é o próprio Disponível. */
export function SaldoPorLocal({ locais, saldos, unidade }: { locais: LocalDaEmpresa[]; saldos: SaldoNoLocal[]; unidade: string }) {
  const de = new Map(saldos.map((s) => [s.localId, s]));
  // O veículo só entra na lista quando tem este produto; o local da empresa aparece sempre, mesmo com zero
  const linhas = locais.filter((l) => l.tipo === "LOCAL" || de.has(l.id));
  if (linhas.length < 2) return null;
  return (
    <div className="card p-4" data-saldo-por-local>
      <p className="text-sm font-semibold text-ink flex items-center gap-2 mb-2">
        <MapPin className="w-4 h-4 text-primary-600" aria-hidden /> Saldo por local
        <Dica texto="A soma dos locais é o disponível do produto. No veículo sem contagem, vale só o que foi registrado nele." rotulo="Saldo por local" />
      </p>
      <dl className="text-sm divide-y divide-surface-border">
        {linhas.map((l) => {
          const s = de.get(l.id), semContagem = s?.quantidade === null, q = semContagem ? s!.registrado || null : s?.quantidade ?? 0;
          return (
            <div key={l.id} className="flex justify-between gap-3 py-1.5" data-local-saldo={l.id}>
              <dt className="text-ink-muted min-w-0 truncate">{l.nome}</dt>
              <dd className={cn("font-semibold tabular-nums shrink-0", q == null ? "text-ink-subtle font-normal" : q < 0 ? "text-atrasado" : "text-ink")}>
                {q != null && <>{formatarQtd(q)} <span className="text-xs font-normal text-ink-muted">{unidade}</span></>}
                {semContagem && <span className="ml-2"><StatusPill tom="atencao" tamanho="sm">Sem contagem</StatusPill></span>}
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}
