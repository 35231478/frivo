"use client";

import { PaginacaoRelatorio } from "@/components/relatorios/paginacao-relatorio";
import { useState } from "react";
import { Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import {
  AJUDA_POSICAO, AJUDA_VALOR_POSICAO, LADOS_POSICAO, ROTULO_LADO_POSICAO, ROTULO_VALOR_POSICAO, VALORES_POSICAO, SUB_POSICAO, TITULO_POSICAO, URL_POSICAO, dataCurta, hrefPosicao, rotuloBaixado, rotuloPessoa,
  type LadoPosicao, type LinhaPosicao, type ValoresPosicao, type ValorPosicao,
} from "@/lib/financeiro/posicao-contas";
import type { PeriodoTela } from "@/lib/periodo";
import { BarraPeriodo } from "@/components/listagem/periodo-cards";
import { useAosPoucos } from "@/components/listagem/mostrar-mais";
import { ExportarRelatorio } from "@/components/relatorios/exportar-relatorio";
import { CabecalhoRelatorio, CartaoResumo, paramsDoPeriodo, useNavegarRelatorio } from "@/components/relatorios/cabecalho-relatorio";
import { FaixaPilulas, FiltrarPeriodoPor } from "@/components/relatorios/pilulas-filtro";
import type { Base } from "@/lib/relatorios/fontes";
import { ROTULO_BASE } from "@/lib/relatorios/modelos";
import { filtrosParaUrl, type FiltroMontado } from "@/lib/relatorios/montador";
import { Dica } from "@/components/ui/dica";
import { useQuadroRelatorio } from "@/components/relatorios/quadro-relatorio";
import { NumeroRegistros } from "@/components/relatorios/numero-registros";
import { hrefDosRegistros } from "@/lib/relatorios/registros";
import { SemResultado } from "@/components/ui/sem-dado";

export interface PosicaoContasViewProps {
  periodo: PeriodoTela;
  lado: LadoPosicao;
  lados: LadoPosicao[];
  busca: string | null;
  linhas: LinhaPosicao[];
  /** A página da lista (lib/relatorios/pagina.ts): as linhas acima são só as dela; os totais são de todas */
  pagina?: { pagina: number; porPagina: number; total: number };
  total: ValoresPosicao;
  base?: Base;
  valor?: ValorPosicao;
  filtros?: FiltroMontado[];
}

const valor = valorSemMoeda;
const celula = "px-3 py-2 text-right tabular-nums whitespace-nowrap border-l border-surface-border";

/**
 * Posição de contas por cliente/fornecedor (lib/financeiro/posicao-contas.ts): o período pelo vencimento (padrão: todo
 * o período), Clientes ou Fornecedores e a busca pelo nome; o resumo e uma linha por cliente ou fornecedor.
 */
export function PosicaoContasView(p: PosicaoContasViewProps) {
  const navegar = useNavegarRelatorio(URL_POSICAO);
  const qtd = p.pagina?.total ?? p.linhas.length;
  const [busca, setBusca] = useState(p.busca ?? "");
  const quadro = useQuadroRelatorio({ titulo: TITULO_POSICAO });
  const receber = p.lado === "receber";
  const base = p.base ?? "vencimento", filtros = p.filtros ?? [], escolha = p.valor ?? "liquido";
  const params = { lado: p.lado === p.lados[0] ? null : p.lado, busca: p.busca, base, valor: escolha, filtros: filtrosParaUrl(filtros), ...paramsDoPeriodo(p.periodo) };
  const pessoa = rotuloPessoa(p.lado);
  const { visiveis, rodape } = useAosPoucos(p.linhas, `${p.lado}|${p.busca ?? ""}|${p.periodo.rotulo}`);
  /** As contas de um cliente ou fornecedor (sem ele, as de todos). A busca pelo nome e o valor bruto não existem na lista */
  const contas = (l: LinhaPosicao | null, medida: string | undefined, v: number, texto: string) => (
    <NumeroRegistros valor={v} texto={texto} href={(!l && p.busca) || (medida === "baixado" && escolha === "bruto") ? null
      : hrefDosRegistros({ fonte: "lancamentos", periodo: p.periodo, base, filtros, medida, valor: receber ? v : -v, campos: { lado: p.lado, ...(l && { pessoa: l.chave }) } })} />
  );
  const cards = [
    { k: "emAberto", rotulo: "Em aberto", v: valor(p.total.emAberto), sub: `${p.total.emAbertoQtd} ${p.total.emAbertoQtd === 1 ? "conta" : "contas"}`, forte: true },
    { k: "vencido", rotulo: "Vencido", v: valor(p.total.vencido) },
    { k: "aVencer", rotulo: "A vencer", v: valor(p.total.aVencer) },
    { k: "baixado", rotulo: rotuloBaixado(p.lado), v: valor(p.total.baixado) },
  ];

  return (
    <div className="space-y-3" data-relatorio-posicao={p.lado}>
      <CabecalhoRelatorio id="posicao-contas" icone={<Users className="w-5 h-5 text-ink-muted" />} titulo={TITULO_POSICAO} sub={SUB_POSICAO} />

      <div className="card px-4 py-3 flex flex-wrap items-end gap-3" data-barra-posicao>
        <BarraPeriodo atualizar periodo={p.periodo} navegar={navegar} permitirTodos rotulo={ROTULO_BASE[base]} />
        {p.lados.length > 1 && (
          <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-surface-alt border border-surface-border h-9" role="group" aria-label="Clientes ou fornecedores" data-lado-posicao>
            {LADOS_POSICAO.filter((l) => p.lados.includes(l)).map((l) => (
              <button key={l} type="button" onClick={() => navegar({ lado: l === p.lados[0] ? null : l, busca: null })} aria-pressed={p.lado === l} data-lado={l}
                className={cn("px-3 py-1 text-sm font-medium rounded-md transition-colors", p.lado === l ? "bg-white text-ink shadow-sm" : "text-ink-muted hover:text-ink")}>
                {ROTULO_LADO_POSICAO[l]}
              </button>
            ))}
          </div>
        )}
        <form className="flex flex-col gap-1 text-xs text-ink-muted" onSubmit={(e) => { e.preventDefault(); navegar({ busca: busca.trim() || null }); }}>
          <label htmlFor="busca-posicao">{pessoa}</label>
          <input id="busca-posicao" type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar pelo nome" data-busca-posicao
            className="h-9 w-56 rounded-lg border border-surface-border bg-white px-2 text-sm text-ink" />
        </form>
        <FiltrarPeriodoPor base={base} padrao="vencimento" navegar={navegar} />
        {receber && (
          <label className="flex flex-col gap-1 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-1">Recebido <Dica rotulo="Valor líquido e valor bruto" texto={AJUDA_VALOR_POSICAO} /></span>
            <select className="h-9 w-36 rounded-lg border border-surface-border bg-white px-2 text-sm text-ink" value={escolha} data-valor-posicao aria-label="Recebido pelo valor líquido ou bruto"
              onChange={(e) => navegar({ valor: e.target.value === "bruto" ? "bruto" : null })}>
              {VALORES_POSICAO.map((v) => <option key={v} value={v}>{ROTULO_VALOR_POSICAO[v]}</option>)}
            </select>
          </label>
        )}
        <div className="sm:ml-auto"><ExportarRelatorio href={(f) => hrefPosicao(params, f)} /></div>
      </div>

      <FaixaPilulas filtros={filtros} navegar={navegar} />

      <div className="grid gap-3 grid-cols-2 md:grid-cols-4" data-resumo-posicao>
        {cards.map((c) => <CartaoResumo key={c.k} rotulo={c.rotulo} valor={c.v} sub={c.sub} forte={c.forte} data-total-posicao={c.k} />)}
      </div>

      {p.linhas.length === 0 ? (
        <div className="card" data-vazio>
          {p.busca
            ? <SemResultado periodo busca={p.busca} rotulo="Limpar pesquisa" onLimpar={() => { setBusca(""); navegar({ busca: null }); }} />
            : <SemResultado periodo frase={`Nenhuma conta a ${receber ? "receber" : "pagar"} no período.`} />}
        </div>
      ) : (
        <div {...quadro.cartao} data-tabela-posicao>
          <div className="px-3 py-2 border-b border-surface-border flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
              Por {pessoa.toLowerCase()}
              <Dica rotulo="Como cada valor é calculado" texto={AJUDA_POSICAO} />
            </h2>
            <span className="text-xs text-ink-muted">{qtd} {receber ? (qtd === 1 ? "cliente" : "clientes") : (qtd === 1 ? "fornecedor" : "fornecedores")}</span>
          </div>
          {quadro.barra}
          <div {...quadro.rolagem}>
            <table className="min-w-full text-sm">
              <thead className="bg-surface-alt/60 text-xs text-ink-muted">
                <tr>
                  <th className="sticky left-0 z-10 bg-surface-alt text-left font-semibold px-3 py-2 w-36 sm:min-w-[240px]">{pessoa}</th>
                  <th className="text-right font-semibold px-3 py-2 border-l border-surface-border">Contas</th>
                  <th className="text-right font-semibold px-3 py-2 border-l border-surface-border">Vencido</th>
                  <th className="text-right font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap">A vencer</th>
                  <th className="text-right font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap">Em aberto</th>
                  <th className="text-right font-semibold px-3 py-2 border-l border-surface-border">{rotuloBaixado(p.lado)}</th>
                  {receber && <th className="text-right font-semibold px-3 py-2 border-l border-surface-border">Perda</th>}
                  <th className="text-right font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap">Maior atraso</th>
                  <th className="text-right font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap">Próximo vencimento</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {(p.pagina ? p.linhas : visiveis).map((l) => (
                  <tr key={l.chave || "sem"} className="hover:bg-surface-alt/40" data-pessoa-posicao={l.chave || "sem"}>
                    <th scope="row" className={cn("sticky left-0 z-10 bg-white text-left px-3 py-2 font-medium max-sm:text-xs", l.chave ? "text-ink" : "text-ink-muted italic")}>{l.nome}</th>
                    <td className={cn(celula, "text-ink-muted")}>{contas(l, undefined, l.contas, String(l.contas))}</td>
                    <td className={cn(celula, l.vencido ? "text-atrasado font-medium" : "text-ink-muted")}>{contas(l, "vencido", l.vencido, valor(l.vencido))}</td>
                    <td className={cn(celula, "text-ink-muted")}>{valor(l.aVencer)}</td>
                    <td className={cn(celula, "bg-surface-alt/40 font-medium text-ink")}>{contas(l, "aberto", l.emAberto, valor(l.emAberto))}</td>
                    <td className={cn(celula, "text-ink-muted")}>{contas(l, "baixado", l.baixado, valor(l.baixado))}</td>
                    {receber && <td className={cn(celula, "text-ink-muted")}>{contas(l, "perda", l.perda, valor(l.perda))}</td>}
                    <td className={cn(celula, "text-ink-muted")}>{l.maiorAtraso == null ? "–" : `${l.maiorAtraso} ${l.maiorAtraso === 1 ? "dia" : "dias"}`}</td>
                    <td className={cn(celula, "text-ink-muted")}>{dataCurta(l.proximo) ?? "–"}</td>
                  </tr>
                ))}
                <tr className="bg-surface-alt/40 font-semibold" data-pessoa-posicao="total">
                  <th scope="row" className="sticky left-0 z-10 bg-surface-alt text-left px-3 py-2 text-ink max-sm:text-xs">Total</th>
                  <td className={celula}>{contas(null, undefined, p.total.contas, String(p.total.contas))}</td>
                  <td className={celula}>{contas(null, "vencido", p.total.vencido, valor(p.total.vencido))}</td>
                  <td className={celula}>{valor(p.total.aVencer)}</td>
                  <td className={celula}>{contas(null, "aberto", p.total.emAberto, valor(p.total.emAberto))}</td>
                  <td className={celula}>{contas(null, "baixado", p.total.baixado, valor(p.total.baixado))}</td>
                  {receber && <td className={celula}>{contas(null, "perda", p.total.perda, valor(p.total.perda))}</td>}
                  <td className={celula} />
                  <td className={celula} />
                </tr>
              </tbody>
            </table>
          </div>
          {p.pagina ? <PaginacaoRelatorio {...p.pagina} rotulo={receber ? "clientes" : "fornecedores"} /> : rodape}
        </div>
      )}
    </div>
  );
}
