"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { Dica } from "@/components/ui/dica";
import type { CampoMedida } from "@/lib/relatorios/montador";
import { CASAS, CORES_DESTAQUE, type CorDestaque, type FormatoColuna, type Formatos, type OperadorDestaque } from "@/lib/relatorios/formato";

const SELECT = "h-9 rounded-lg border border-surface-border bg-white px-2 text-sm text-ink max-w-full";
const ROTULO_COR: Record<CorDestaque, string> = { vermelho: "Vermelho", verde: "Verde", amarelo: "Amarelo" };
const numeroDigitado = (t: string) => { const s = t.trim(), n = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s); return s && Number.isFinite(n) ? n : null; };
const texto = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });

/** O valor do destaque: vale ao sair do campo ou no Enter, para a tabela não recarregar a cada dígito */
function ValorDoDestaque({ valor, titulo, aoMudar }: { valor: number; titulo: string; aoMudar: (v: number) => void }) {
  const [t, setT] = useState(texto(valor));
  useEffect(() => setT(texto(valor)), [valor]);
  const confirmar = () => { const n = numeroDigitado(t); if (n === null || Math.abs(n) >= 1e12) setT(texto(valor)); else if (n !== valor) aoMudar(Math.round(n * 1000) / 1000); };
  return (
    <input value={t} inputMode="decimal" onChange={(e) => setT(e.target.value)} onBlur={confirmar} onKeyDown={(e) => { if (e.key === "Enter") confirmar(); }}
      aria-label={`Valor do destaque de ${titulo}`} className={cn(SELECT, "w-28 text-right tabular-nums")} data-destaque-valor />
  );
}

/**
 * O Formatar da edição (diferenças do Conta Azul, linha 180): por coluna de valor, as casas decimais, o R$, o separador
 * de milhar e o destaque em cor. Vale na tela, no PDF e na planilha.
 */
export function FormatarColunas({ medidas, formatos, aoMudar }: { medidas: CampoMedida[]; formatos: Formatos | undefined; aoMudar: (f: Record<string, FormatoColuna>) => void }) {
  return (
    <div data-formatar-colunas>
      <p className="text-sm font-medium text-ink flex items-center gap-1">Formatar<Dica rotulo="Formatar" texto="Muda só como o número aparece: a soma continua com o valor inteiro. O CSV sai sem formato." /></p>
      <ul className="mt-1.5 divide-y divide-surface-border rounded-lg border border-surface-border">
        {medidas.map((m) => {
          const f = formatos?.[m.id] ?? {}, d = f.destaque;
          const mudar = (n: Partial<FormatoColuna>) => aoMudar({ ...formatos, [m.id]: { ...f, ...n } });
          return (
            <li key={m.id} className="px-3 py-2 flex flex-wrap items-center gap-x-4 gap-y-2" data-formatar-coluna={m.id}>
              <span className="text-sm text-ink w-full sm:w-44 sm:truncate" title={m.titulo}>{m.titulo}</span>
              <label className="inline-flex items-center gap-1.5 text-xs text-ink-muted">Casas decimais
                <select className={SELECT} value={f.casas ?? ""} onChange={(e) => mudar({ casas: e.target.value === "" ? undefined : Number(e.target.value) })} data-casas>
                  <option value="">Padrão</option>
                  {CASAS.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              {m.tipo === "valor" && <label className="inline-flex items-center gap-1.5 text-sm text-ink min-h-9"><input type="checkbox" checked={!!f.moeda} onChange={(e) => mudar({ moeda: e.target.checked || undefined })} data-com-moeda /> R$</label>}
              {m.tipo !== "percentual" && <label className="inline-flex items-center gap-1.5 text-sm text-ink min-h-9"><input type="checkbox" checked={!f.semMilhar} onChange={(e) => mudar({ semMilhar: e.target.checked ? undefined : true })} data-com-milhar /> Ponto de milhar</label>}
              <span className="inline-flex flex-wrap items-center gap-1.5">
                <select className={SELECT} aria-label={`Destaque de ${m.titulo}`} value={d?.op ?? ""} data-destaque-op
                  onChange={(e) => mudar({ destaque: e.target.value ? { valor: 0, cor: e.target.value === "menor" ? "vermelho" : "verde", ...d, op: e.target.value as OperadorDestaque } : undefined })}>
                  <option value="">Sem destaque</option>
                  <option value="maior">Destacar maior que</option>
                  <option value="menor">Destacar menor que</option>
                </select>
                {d && (
                  <>
                    <ValorDoDestaque valor={d.valor} titulo={m.titulo} aoMudar={(valor) => mudar({ destaque: { ...d, valor } })} />
                    <select className={SELECT} aria-label={`Cor do destaque de ${m.titulo}`} value={d.cor} onChange={(e) => mudar({ destaque: { ...d, cor: e.target.value as CorDestaque } })} data-destaque-cor>
                      {CORES_DESTAQUE.map((c) => <option key={c} value={c}>{ROTULO_COR[c]}</option>)}
                    </select>
                  </>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
