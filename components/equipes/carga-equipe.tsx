"use client";

import { useEffect, useState } from "react";
import { MESES_PT, cn } from "@/lib/utils";
import { plural } from "@/lib/texto/plural";
import { Dica } from "@/components/ui/dica";
import { DICA_CARGA, DICA_COMO_FICA, ocupacao, textoHorasDoMes, textoOcupacao, textoSemDuracao, type MesDaCarga, type OcupacaoAntesDepois } from "@/lib/equipes/carga";

const nomeDoMes = (mes: string) => MESES_PT[Number(mes.slice(5, 7)) - 1];
const nomeEAno = (mes: string) => `${nomeDoMes(mes)} de ${mes.slice(0, 4)}`;
const acima = (n: number | null) => n !== null && n > 100;

/** O alto da aba Contratos: visitas, equipamentos e horas previstas contra a jornada, neste mês e nos dois seguintes */
export function CargaDaEquipe({ meses }: { meses: MesDaCarga[] }) {
  return (
    <section data-carga-equipe>
      <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-ink">Carga <Dica texto={DICA_CARGA} rotulo="Carga" /></h3>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {meses.map((m) => {
          const horas = textoHorasDoMes(m), n = ocupacao(m);
          return (
            <li key={m.mes} className="rounded-card border border-surface-border px-3 py-2" data-mes-carga={m.mes}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-semibold text-ink-muted" title={nomeEAno(m.mes)}>{nomeDoMes(m.mes)}</span>
                {n !== null && m.visitas > 0 && <span className={cn("text-sm font-semibold tabular-nums", acima(n) ? "text-atrasado-texto" : "text-ink")} data-ocupacao-mes>{textoOcupacao(n)}</span>}
              </div>
              {m.visitas === 0 ? <p className="text-sm text-ink-muted">Sem visitas</p> : (
                <>
                  <p className="text-sm text-ink tabular-nums">{plural(m.visitas, "visita", "visitas")}, {plural(m.equipamentos, "equipamento", "equipamentos")}</p>
                  {horas && <p className="text-xs text-ink-muted tabular-nums" data-horas-mes>{horas}</p>}
                  {m.semDuracao > 0 && <p className="text-xs text-ink-muted" data-sem-duracao>{textoSemDuracao(m.semDuracao)}</p>}
                </>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * Antes de passar: a ocupação de quem perde e de quem recebe, mês a mês, de quanto para quanto. `para` undefined = o destino
 * ainda não foi escolhido. É informação: se a conta falhar, a linha não aparece e a troca segue. Sem levar as visitas
 * futuras (`ligado` falso), nada muda na agenda das equipes, e o quadro some.
 */
export function ComoFica({ ids, de, para, ligado }: { ids: string[]; de: string | null; para: string | null | undefined; ligado: boolean }) {
  const pedido = ligado && ids.length && para !== undefined ? JSON.stringify({ contratoIds: ids, de, para }) : "";
  const [r, setR] = useState<{ pedido: string; ocupacao: OcupacaoAntesDepois[] }>({ pedido: "", ocupacao: [] });
  useEffect(() => {
    if (!pedido) return;
    let vivo = true;
    const espera = setTimeout(() => {
      fetch("/api/equipes/contratos/ocupacao", { method: "POST", headers: { "Content-Type": "application/json" }, body: pedido })
        .then((x) => (x.ok ? x.json() : null)).catch(() => null)
        .then((d) => { if (vivo) setR({ pedido, ocupacao: Array.isArray(d?.ocupacao) ? d.ocupacao : [] }); });
    }, 250);
    return () => { vivo = false; clearTimeout(espera); };
  }, [pedido]);
  // Só as linhas com conta: sem duração nem jornada não há o que comparar
  const linhas = pedido && r.pedido === pedido ? r.ocupacao.filter((l) => l.meses.some((m) => m.antes !== null && m.depois !== null)) : [];
  if (!linhas.length) return null;
  return (
    <table className="w-full text-sm" data-como-fica>
      <caption className="mb-1 text-left text-xs font-semibold text-ink-muted">Ocupação, antes e depois <Dica texto={DICA_COMO_FICA} rotulo="Ocupação" /></caption>
      <thead>
        <tr className="text-xs text-ink-muted">
          <th className="py-1 pr-2 text-left font-medium"><span className="sr-only">Equipe</span></th>
          {linhas[0].meses.map((m) => <th key={m.mes} className="px-2 py-1 text-right font-medium" title={nomeEAno(m.mes)}>{nomeDoMes(m.mes).slice(0, 3)}</th>)}
        </tr>
      </thead>
      <tbody className="divide-y divide-surface-border">
        {linhas.map((l) => (
          <tr key={l.nome} data-fica={l.nome}>
            <th scope="row" className="py-1.5 pr-2 text-left font-normal text-ink break-words">{l.nome}</th>
            {l.meses.map((m) => (
              <td key={m.mes} className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">
                {m.antes === m.depois ? <span className="text-ink-muted">{textoOcupacao(m.antes)}</span> : (
                  <><span className="text-ink-muted">{textoOcupacao(m.antes)} → </span><span className={cn("font-semibold", acima(m.depois) ? "text-atrasado-texto" : "text-ink")}>{textoOcupacao(m.depois)}</span></>
                )}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
