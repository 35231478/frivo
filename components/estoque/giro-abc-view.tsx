"use client";

import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import {
  AJUDA_ABC, AJUDA_COBERTURA, AJUDA_ENTRADAS, AJUDA_GIRO, AJUDA_VALOR_ESTOQUE, CLASSES_ABC, ROTULO_CLASSE, SUB_VISAO_GIRO, TITULO_VISAO_GIRO, URL_GIRO, hrefGiro,
  type ClasseAbc, type giroEAbc, type VisaoGiro,
} from "@/lib/estoque/relatorios-estoque";
import type { PeriodoTela } from "@/lib/periodo";
import { BarraPeriodo } from "@/components/listagem/periodo-cards";
import { useAosPoucos } from "@/components/listagem/mostrar-mais";
import { ExportarRelatorio } from "@/components/relatorios/exportar-relatorio";
import { CabecalhoRelatorio, CartaoResumo, paramsDoPeriodo, useNavegarRelatorio } from "@/components/relatorios/cabecalho-relatorio";
import { Dica } from "@/components/ui/dica";
import { SemResultado } from "@/components/ui/sem-dado";

type Giro = ReturnType<typeof giroEAbc>;
export interface GiroAbcViewProps extends Giro {
  visao: VisaoGiro;
  periodo: PeriodoTela;
  classe: ClasseAbc | null;
}

const valor = valorSemMoeda;
const qtd = (v: number) => (v ? v.toLocaleString("pt-BR", { maximumFractionDigits: 3 }) : "–");
const pct = (v: number) => `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
const vezes = (v: number | null) => (v == null ? "–" : `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}×`);
const celula = "px-3 py-2 text-right tabular-nums whitespace-nowrap border-l border-surface-border";
const th = "text-right font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap";

/** Giro de estoque e curva ABC (lib/estoque/relatorios-estoque.ts): o período (padrão: o ano), um produto por linha */
export function GiroAbcView(p: GiroAbcViewProps) {
  const navegar = useNavegarRelatorio(URL_GIRO);
  const abc = p.visao === "abc";
  const params = { ...paramsDoPeriodo(p.periodo), classe: p.classe, visao: abc ? "abc" : null };
  const linhas = p.classe ? p.linhas.filter((l) => l.classe === p.classe) : p.linhas;
  const { visiveis, rodape } = useAosPoucos(linhas, `${p.classe ?? ""}|${p.periodo.rotulo}`);
  const filtrar = (c: ClasseAbc) => navegar({ classe: p.classe === c ? null : c });

  return (
    <div className="space-y-3" data-relatorio-giro-abc>
      <CabecalhoRelatorio id={abc ? "curva-abc" : "giro-abc"} icone={<RefreshCw className="w-5 h-5 text-ink-muted" />} titulo={TITULO_VISAO_GIRO[p.visao]} sub={SUB_VISAO_GIRO[p.visao]} />

      <div className="card px-4 py-3 flex flex-wrap items-end gap-3" data-barra-giro>
        <BarraPeriodo atualizar periodo={p.periodo} navegar={(m) => navegar({ ...m, classe: p.classe })} permitirTodos dica="Pela data de cada movimento do estoque. O estoque médio e a cobertura contam até hoje." />
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          Classe
          <select className="h-9 w-44 rounded-lg border border-surface-border bg-white px-2 text-sm text-ink" value={p.classe ?? ""} onChange={(e) => navegar({ classe: e.target.value || null })} data-filtro-classe>
            <option value="">Todas as classes</option>
            {CLASSES_ABC.map((c) => <option key={c} value={c}>{ROTULO_CLASSE[c]}</option>)}
          </select>
        </label>
        <div className="sm:ml-auto"><ExportarRelatorio href={(f) => hrefGiro(params, f)} /></div>
      </div>

      <div className="grid gap-3 grid-cols-2 md:grid-cols-3 xl:grid-cols-6" data-resumo-giro>
        <CartaoResumo rotulo="Valor consumido" valor={valorSemMoeda(p.total.valorConsumo)} sub={`${p.dias} ${p.dias === 1 ? "dia" : "dias"} no período`} forte data-cartao-giro="consumo" />
        <CartaoResumo rotulo="Giro do estoque" valor={vezes(p.total.giro)} sub={`${valorSemMoeda(p.total.valorEstoque)} em estoque`} data-cartao-giro="giro" />
        {CLASSES_ABC.map((c) => (
          <CartaoResumo key={c} rotulo={ROTULO_CLASSE[c]} valor={String(p.classes[c].produtos)}
            sub={c === "sem" ? `${valor(p.classes[c].valorEstoque)} parado` : `${valor(p.classes[c].valorConsumo)} consumido`}
            ativo={p.classe === c} onClick={() => filtrar(c)} data-cartao-giro={c} />
        ))}
      </div>

      {linhas.length === 0 ? (
        <div className="card"><SemResultado periodo frase="Nenhum produto com saldo ou movimento no período." data-vazio /></div>
      ) : (
        <section className="card overflow-hidden" data-tabela-giro>
          <div className="px-3 py-2 border-b border-surface-border flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
              {p.classe ? ROTULO_CLASSE[p.classe] : "Produtos"}
              <Dica rotulo="Como a curva é feita" texto={AJUDA_ABC} />
            </h2>
            <span className="text-xs text-ink-muted">{linhas.length} {linhas.length === 1 ? "produto" : "produtos"}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-surface-alt/60 text-xs text-ink-muted">
                <tr>
                  <th className="sticky left-0 z-10 bg-surface-alt text-left font-semibold px-3 py-2 w-40 sm:min-w-[15rem]">Produto</th>
                  <th className="text-center font-semibold px-3 py-2 border-l border-surface-border">Classe</th>
                  {!abc && <th className={th}>Saldo inicial</th>}
                  {!abc && <th className={th}><span className="inline-flex items-center gap-1">Entradas <Dica rotulo="As entradas" texto={AJUDA_ENTRADAS} /></span></th>}
                  <th className={th}>Consumo</th>
                  {!abc && <th className={th}>Ajustes</th>}
                  {!abc && <th className={th}>Saldo final</th>}
                  {!abc && <th className={th}><span className="inline-flex items-center gap-1">Giro <Dica rotulo="O giro" texto={AJUDA_GIRO} /></span></th>}
                  {!abc && <th className={th}><span className="inline-flex items-center gap-1">Cobertura <Dica rotulo="A cobertura" texto={AJUDA_COBERTURA} /></span></th>}
                  <th className={th}>Custo médio</th>
                  <th className={th}>Valor consumido</th>
                  {abc && <th className={th}>% do consumo</th>}
                  {abc && <th className={th}>% acumulado</th>}
                  <th className={th}><span className="inline-flex items-center gap-1">Valor em estoque <Dica rotulo="O valor em estoque" texto={AJUDA_VALOR_ESTOQUE} /></span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {visiveis.map((l) => (
                  <tr key={l.produtoId} className="hover:bg-surface-alt/40" data-produto-giro={l.produtoId}>
                    <th scope="row" className="sticky left-0 z-10 bg-white text-left px-3 py-2 font-normal">
                      <Link href={`/estoque/${l.produtoId}`} title={`${l.codigo != null ? `${l.codigo} · ` : ""}${l.nome}`} className="block font-medium text-ink hover:underline truncate max-w-[9rem] sm:max-w-[18rem] max-sm:text-xs">
                        {l.codigo != null ? `${l.codigo} · ` : ""}{l.nome}
                      </Link>
                      <span className="block text-xs text-ink-muted truncate max-w-[9rem] sm:max-w-[18rem]">{[l.unidade, l.categoria].filter(Boolean).join(" · ")}</span>
                    </th>
                    <td className="px-3 py-2 text-center border-l border-surface-border">
                      <span className={cn("inline-block min-w-[2rem] px-1.5 py-0.5 rounded text-xs font-semibold", l.classe === "sem" ? "text-ink-muted bg-surface-alt" : "text-ink bg-surface-alt border border-surface-border")} data-classe={l.classe}>
                        {l.classe === "sem" ? "Sem saída" : l.classe}
                      </span>
                    </td>
                    {!abc && <td className={cn(celula, "text-ink-muted")}>{qtd(l.saldoInicial)}</td>}
                    {!abc && <td className={cn(celula, "text-ink-muted")}>{qtd(l.entradas)}</td>}
                    <td className={cn(celula, "text-ink font-medium")}>{qtd(l.consumo)}</td>
                    {!abc && <td className={cn(celula, "text-ink-muted")}>{l.ajustes > 0 ? "+" : ""}{qtd(l.ajustes)}</td>}
                    {!abc && <td className={cn(celula, "text-ink-muted")}>{qtd(l.saldoFinal)}</td>}
                    {!abc && <td className={cn(celula, "text-ink")}>{vezes(l.giro)}</td>}
                    {!abc && <td className={cn(celula, "text-ink-muted")}>{l.cobertura == null ? "–" : `${l.cobertura.toLocaleString("pt-BR")} d`}</td>}
                    <td className={cn(celula, "text-ink-muted")}>{l.custoMedio == null ? "–" : valorSemMoeda(l.custoMedio)}</td>
                    <td className={cn(celula, "text-ink font-medium")}>{valor(l.valorConsumo)}</td>
                    {abc && <td className={cn(celula, "text-ink-muted")}>{l.classe === "sem" ? "–" : pct(l.percentual)}</td>}
                    {abc && <td className={cn(celula, "text-ink-muted")}>{l.classe === "sem" ? "–" : pct(l.acumulado)}</td>}
                    <td className={cn(celula, "text-ink-muted")}>{valor(l.valorEstoque)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rodape}
        </section>
      )}
    </div>
  );
}
