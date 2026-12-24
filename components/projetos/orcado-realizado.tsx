"use client";

import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";
import { reais } from "@/lib/projetos/planilha";
import type { MaterialSemBaixa, OrcadoRealizado } from "@/lib/projetos/orcado-realizado";

const margem = (m: number | null) => (m === null ? "—" : `${m.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`);
const pctTexto = (p: number | null) => (p === null ? "—" : `${p.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);

/** As três margens da obra: prevista (a planilha), real até agora e projetada */
function Margens({ c }: { c: OrcadoRealizado }) {
  const itens = [["prevista", "Margem prevista", c.margemPrevista], ["real", "Margem real até agora", c.margemReal], ["projetada", "Margem projetada", c.margemProjetada]] as const;
  return (
    <dl className="grid grid-cols-3 gap-3">
      {itens.map(([k, rotulo, v]) => (
        <div key={k} data-margem={k}>
          <dt className="text-xs text-ink-muted">{rotulo}</dt>
          <dd className={cn("text-base font-semibold tabular-nums", v !== null && v < 0 ? "text-atrasado-texto" : "text-ink")}>{margem(v)}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Orçado × realizado × comprometido da obra (O-3, PR C): por grupo no Resumo, por capítulo na aba de custo. O realizado
 * acima do orçado fica em vermelho. Só chega à tela de quem vê o custo da obra (o servidor não manda para os demais).
 */
export function OrcadoRealizadoCartao({ c, porCapitulo = false, className, onAbrirCusto }: { c: OrcadoRealizado; porCapitulo?: boolean; className?: string; onAbrirCusto?: () => void }) {
  const linhas = porCapitulo
    ? c.capitulos.map((l) => ({ chave: l.chave, rotulo: `${l.codigo ? `${l.codigo} ` : ""}${l.nome}`, orcado: l.orcado, realizado: l.realizado, comprometido: l.comprometido, projetado: l.projetado, acima: l.acima }))
    : c.grupos.filter((g) => g.orcado || g.realizado || g.comprometido).map((g) => ({ chave: g.grupo, rotulo: g.rotulo, orcado: g.orcado, realizado: g.realizado, comprometido: g.comprometido, projetado: g.projetado, acima: g.acima }));
  return (
    <section className={cn("card p-4 space-y-3", className)} data-orcado-realizado={porCapitulo ? "capitulo" : "grupo"}>
      <div className="flex items-baseline justify-between gap-2 flex-wrap">
        <h2 className="text-sm font-semibold text-ink">Orçado × realizado</h2>
        {onAbrirCusto && <button type="button" className="text-xs text-acento hover:underline" onClick={onAbrirCusto} data-abrir-custo-capitulos>Por capítulo</button>}
      </div>
      <Margens c={c} />
      {/* Computador: a tabela */}
      <div className="hidden sm:block overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-xs text-ink-muted">
            <tr className="border-b border-surface-border">
              <th className="text-left font-medium py-1.5 pr-2">{porCapitulo ? "Capítulo" : "Grupo"}</th>
              <th className="text-right font-medium py-1.5 px-2">Orçado</th>
              <th className="text-right font-medium py-1.5 px-2">Realizado</th>
              <th className="text-right font-medium py-1.5 px-2">Consumido</th>
              <th className="text-right font-medium py-1.5 px-2">Comprometido</th>
              <th className="text-right font-medium py-1.5 pl-2">Projetado</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.chave} className="border-b border-surface-border/60" data-linha-or={l.chave} data-acima={l.acima || undefined}>
                <td className="py-1.5 pr-2 text-ink break-words">{l.rotulo}</td>
                <td className="py-1.5 px-2 text-right tabular-nums">{reais(l.orcado)}</td>
                <td className={cn("py-1.5 px-2 text-right tabular-nums", l.acima ? "text-atrasado-texto font-semibold" : "text-ink")}>{reais(l.realizado)}</td>
                <td className={cn("py-1.5 px-2 text-right tabular-nums", l.acima ? "text-atrasado-texto" : "text-ink-muted")}>{pctTexto(l.orcado ? Math.round((l.realizado / l.orcado) * 1000) / 10 : null)}</td>
                <td className="py-1.5 px-2 text-right tabular-nums text-ink-muted">{reais(l.comprometido)}</td>
                <td className="py-1.5 pl-2 text-right tabular-nums">{reais(l.projetado)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-semibold" data-linha-or="total">
              <td className="py-1.5 pr-2">Total</td>
              <td className="py-1.5 px-2 text-right tabular-nums">{reais(c.total.orcado)}</td>
              <td className="py-1.5 px-2 text-right tabular-nums">{reais(c.total.realizado)}</td>
              <td className="py-1.5 px-2 text-right tabular-nums">{pctTexto(c.total.orcado ? Math.round((c.total.realizado / c.total.orcado) * 1000) / 10 : null)}</td>
              <td className="py-1.5 px-2 text-right tabular-nums">{reais(c.total.comprometido)}</td>
              <td className="py-1.5 pl-2 text-right tabular-nums">{reais(c.total.projetado)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      {/* Celular: os cartões */}
      <ul className="sm:hidden divide-y divide-surface-border" data-or-cartoes>
        {[...linhas, { chave: "total", rotulo: "Total", ...c.total, acima: false }].map((l) => (
          <li key={l.chave} className="py-2 text-xs space-y-0.5" data-or-cartao={l.chave}>
            <p className={cn("text-sm text-ink break-words", l.chave === "total" && "font-semibold")}>{l.rotulo}</p>
            <p className="flex justify-between gap-2"><span className="text-ink-muted">Orçado</span><span className="tabular-nums">{reais(l.orcado)}</span></p>
            <p className="flex justify-between gap-2"><span className="text-ink-muted">Realizado</span><span className={cn("tabular-nums", l.acima && "text-atrasado-texto font-semibold")}>{reais(l.realizado)}</span></p>
            <p className="flex justify-between gap-2"><span className="text-ink-muted">Comprometido</span><span className="tabular-nums">{reais(l.comprometido)}</span></p>
            <p className="flex justify-between gap-2"><span className="text-ink-muted">Projetado</span><span className="tabular-nums">{reais(l.projetado)}</span></p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export interface AvisosCustoObra {
  osSemMaterial: { osId: string; numero: string; etapa: string | null }[];
  /** Usado em campo e ainda no estoque: esse custo falta no realizado */
  semBaixa?: MaterialSemBaixa;
  notasSemObra: number;
  acima: OrcadoRealizado["acima"];
}

/** Os avisos de custo da obra (não bloqueiam nada): só aparece com algum */
export function AvisosCustoCartao({ avisos, className }: { avisos: AvisosCustoObra; className?: string }) {
  const semBaixa = avisos.semBaixa?.produtos ? avisos.semBaixa : null;
  const n = (semBaixa ? 1 : 0) + avisos.osSemMaterial.length + (avisos.notasSemObra ? 1 : 0) + avisos.acima.length;
  if (!n) return null;
  return (
    <section className={cn("card p-4 space-y-2 border-atencao/40", className)} data-avisos-custo-obra>
      <h2 className="text-sm font-semibold text-ink flex items-center gap-1.5"><AlertTriangle className="w-4 h-4 text-atencao" aria-hidden /> Avisos de custo</h2>
      <ul className="space-y-1 text-sm">
        {avisos.acima.map((a) => (
          <li key={a.chave} data-aviso="acima"><span className="text-atrasado-texto font-medium">{a.nome}</span>: realizado {reais(a.realizado)} de {reais(a.orcado)} orçados (+{reais(a.excesso)})</li>
        ))}
        {semBaixa && (
          <li data-aviso="sem-baixa">
            {`Material usado em campo sem baixa no estoque, fora do custo real: ${semBaixa.produtos === 1 ? "1 produto" : `${semBaixa.produtos} produtos`} em `}
            {semBaixa.os.slice(0, 5).map((o, k) => (
              <span key={o.osId}>{k > 0 && ", "}<Link href={`/ordens/${o.osId}?aba=movimentacoes`} className="text-acento hover:underline">{o.numero}</Link></span>
            ))}
            {semBaixa.os.length > 5 && ` e mais ${semBaixa.os.length - 5} OS`}
          </li>
        )}
        {avisos.osSemMaterial.length > 0 && (
          <li data-aviso="os-sem-material">
            {avisos.osSemMaterial.length === 1 ? "OS concluída sem material lançado: " : `${avisos.osSemMaterial.length} OS concluídas sem material lançado: `}
            {avisos.osSemMaterial.slice(0, 5).map((o, k) => (
              <span key={o.osId}>{k > 0 && ", "}<Link href={`/ordens/${o.osId}`} className="text-acento hover:underline">{o.numero}</Link>{o.etapa ? ` (${o.etapa})` : ""}</span>
            ))}
            {avisos.osSemMaterial.length > 5 && "…"}
          </li>
        )}
        {avisos.notasSemObra > 0 && (
          <li data-aviso="notas-sem-obra">
            <Link href="/estoque/notas?semObra=1" className="text-acento hover:underline">{avisos.notasSemObra === 1 ? "1 nota de compra" : `${avisos.notasSemObra} notas de compra`} dos últimos 30 dias sem obra</Link>
          </li>
        )}
      </ul>
    </section>
  );
}
