import { formatarDataHora } from "@/lib/utils";
import { ROTULO_DESTINO, type Destino } from "@/lib/encerramento/classificacao";
import type { LinhaDaLista } from "@/lib/encerramento/lista-server";

const ORDEM: Destino[] = ["APAGA", "DECIDIR", "GUARDA"];
const n = (q: number) => q.toLocaleString("pt-BR");
const conta = (q: number, um: string, varios: string) => `${n(q)} ${q === 1 ? um : varios}`;

/** O que seria apagado, o que a lei manda guardar e o que falta decidir: só contagem por tabela, nenhum dado da empresa */
export function ListaDoEncerramento({ lista, listadoEm }: { lista: LinhaDaLista[]; listadoEm: string }) {
  return (
    <div className="space-y-2" data-lista-encerramento>
      <p className="text-xs text-ink-muted">Lista gerada em {formatarDataHora(listadoEm)}. Nada foi apagado.</p>
      {ORDEM.map((d) => {
        const tabelas = lista.filter((l) => l.destino === d);
        if (!tabelas.length) return null;
        const motivos = [...new Set(tabelas.map((t) => t.motivo))];
        const arquivos = tabelas.reduce((s, t) => s + t.arquivos, 0);
        return (
          <details key={d} className="rounded-lg border border-surface-border" data-destino={d}>
            <summary className="cursor-pointer px-3 py-2.5 text-sm text-ink">
              <span className="font-medium">{ROTULO_DESTINO[d]}</span>
              <span className="text-ink-muted"> · {conta(tabelas.length, "tabela", "tabelas")}, {conta(tabelas.reduce((s, t) => s + t.linhas, 0), "registro", "registros")}{arquivos ? `, ${conta(arquivos, "arquivo", "arquivos")}` : ""}</span>
            </summary>
            <div className="space-y-3 border-t border-surface-linha px-3 py-3">
              {motivos.map((m) => (
                <div key={m}>
                  <p className="text-xs font-medium text-ink">{m}</p>
                  <ul className="mt-1 grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
                    {tabelas.filter((t) => t.motivo === m).map((t) => (
                      <li key={t.tabela} className="flex justify-between gap-3 py-0.5 text-xs text-ink-muted"><span className="truncate">{t.tabela}</span><span className="tabular-nums">{n(t.linhas)}</span></li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </details>
        );
      })}
    </div>
  );
}
