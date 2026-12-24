"use client";

import { Dica } from "@/components/ui/dica";
import { Fragment, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { cn, formatarMoeda } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import { CONTA_EM_BRANCO } from "@/lib/financeiro/extrato";
import { BASE_ANALISE, hrefDaCategoria, situacaoTotal, type ItemCategoria } from "@/lib/financeiro/analise-categorias";
import { AJUDA_BASE, ROTULO_SITUACAO_VALOR, SITUACOES, type ValoresSituacao } from "@/lib/financeiro/analise-base";
import type { Base } from "@/lib/relatorios/fontes";
import { ROTULO_BASE } from "@/lib/relatorios/modelos";
import { SEM, type FiltroMontado } from "@/lib/relatorios/montador";
import { BarraPeriodo, type PeriodoTela } from "@/components/listagem/periodo-cards";
import { ExportarRelatorio } from "@/components/relatorios/exportar-relatorio";
import { CabecalhoRelatorio, useNavegarRelatorio } from "@/components/relatorios/cabecalho-relatorio";
import { FaixaPilulas, FiltrarPeriodoPor } from "@/components/relatorios/pilulas-filtro";
import { useQuadroRelatorio } from "@/components/relatorios/quadro-relatorio";
import { AbrirNivel, BotaoNiveis } from "@/components/relatorios/abrir-nivel";
import { NumeroRegistros } from "@/components/relatorios/numero-registros";
import { hrefDaAnalise } from "@/lib/relatorios/registros";
import { SEM_CATEGORIA } from "@/lib/financeiro/fluxo-mensal";
import { SemResultado } from "@/components/ui/sem-dado";

export interface AnaliseCategoriasViewProps {
  periodo: PeriodoTela;
  dias: { de: string; ate: string };
  base: Base;
  filtros: FiltroMontado[];
  receitas: ItemCategoria[];
  despesas: ItemCategoria[];
  totalReceitas: number;
  totalDespesas: number;
  resultado: number;
}

/**
 * Análise por categorias (docs/fluxo-extrato/proposta.md, Parte 4.3; Conta Azul, linhas 155 a 161): o período, a data que
 * vale e as pílulas; as receitas e as despesas por categoria, a maior primeiro, com o em aberto, o vencido, o baixado e a
 * parte de cada uma no total. Cada categoria abre por centro de custo, e o nome leva à lista de onde o valor veio.
 */
export function AnaliseCategoriasView(p: AnaliseCategoriasViewProps) {
  const ir = useNavegarRelatorio("/financeiro/fluxo-caixa/categorias");
  // A escolha nova tira o parâmetro antigo do mesmo filtro (o Previsto e a lista de contas)
  const navegar = (m: Record<string, string | null>) => ir({ ...m, ...("base" in m && { lado: null }), ...("f_conta" in m && { contas: null }) });
  const consulta = useSearchParams();
  const exportar = (formato: string) => `/api/financeiro/fluxo-caixa/exportar?${new URLSearchParams({ ...Object.fromEntries(consulta ?? []), visao: "categorias", formato })}`;

  return (
    <div className="space-y-3">
      <CabecalhoRelatorio id="analise-categorias" titulo="Análise por categorias" acoes={<ExportarRelatorio href={exportar} />} />

      <div className="card px-4 py-3 flex flex-wrap items-end gap-3" data-barra-analise>
        <BarraPeriodo atualizar periodo={p.periodo} navegar={navegar} rotulo={ROTULO_BASE[p.base]} dica={AJUDA_BASE[p.base]} />
        <FiltrarPeriodoPor base={p.base} padrao={BASE_ANALISE} navegar={navegar} />
      </div>

      <FaixaPilulas filtros={p.filtros} navegar={navegar} />

      <div className="grid gap-3 md:grid-cols-3" data-resumo-analise>
        <Numero rotulo="Receitas" valor={p.totalReceitas} dado="receitas" />
        <Numero rotulo="Despesas" valor={-p.totalDespesas} dado="despesas" />
        <Numero rotulo="Resultado" valor={p.resultado} dado="resultado" destaque />
      </div>

      <Secao titulo="Receitas por categoria" itens={p.receitas} total={p.totalReceitas} tipo="ENTRADA" p={p} />
      <Secao titulo="Despesas por categoria" itens={p.despesas} total={p.totalDespesas} tipo="SAIDA" p={p} />
    </div>
  );
}

function Numero({ rotulo, valor, dado, destaque }: { rotulo: string; valor: number; dado: string; destaque?: boolean }) {
  return (
    <div className="card px-4 py-3" data-numero={dado}>
      <p className="text-xs text-ink-muted">{rotulo}</p>
      <p className={cn("text-lg font-semibold tabular-nums", destaque && valor < 0 ? "text-atrasado" : "text-ink")}>{formatarMoeda(valor)}</p>
    </div>
  );
}

const td = "px-3 py-2 text-right tabular-nums whitespace-nowrap border-l border-surface-border";
const nome = "sticky left-0 z-10 bg-white text-left py-2 max-sm:text-xs";

function Secao({ titulo, itens, total, tipo, p }: { titulo: string; itens: ItemCategoria[]; total: number; tipo: "ENTRADA" | "SAIDA"; p: AnaliseCategoriasViewProps }) {
  const [abertas, setAbertas] = useState<ReadonlySet<string>>(new Set());
  const alternar = (id: string) => setAbertas((a) => { const n = new Set(a); if (!n.delete(id)) n.add(id); return n; });
  const niveis = { algumAberto: abertas.size > 0, expandir: () => setAbertas(new Set(itens.map((i) => i.nome))), recolher: () => setAbertas(new Set()) };
  const quadro = useQuadroRelatorio({ titulo, niveis: itens.length ? niveis : undefined });
  const soma = situacaoTotal(itens), colunas = SITUACOES.filter((k) => k !== "perda" || soma.perda !== 0);
  // A lista de destino filtra uma conta e a categoria; com outra pílula marcada, o total dela seria outro
  const marcados = p.filtros.filter((f) => f.marcados), conta = marcados.find((f) => f.id === "conta")?.marcados;
  const abre = marcados.every((f) => f.id === "conta" || f.id === "categoria");
  const link = (i: ItemCategoria) => (abre ? hrefDaCategoria(i, tipo, { ...p.dias, base: p.base, conta: conta?.map((c) => (c === SEM && p.base === "baixa" ? CONTA_EM_BRANCO : c)).join(",") }) : null);
  /** Os lançamentos do Total: de uma categoria, de um centro de custo dela ou de todas. O nome repetido em duas categorias não abre */
  const lancamentos = (i?: ItemCategoria, centro?: { centroId: string | null }) => (i && !i.categoriaId && i.nome !== SEM_CATEGORIA ? null
    : hrefDaAnalise({ periodo: { ...p.periodo, dias: p.dias }, base: p.base, filtros: p.filtros, tipo: tipo === "ENTRADA" ? "receitas" : "despesas", ...(i && { categoria: i.categoriaId }), ...(centro && { centro: centro.centroId }) }));
  const celulas = (x: { valor: number; percentual: number; situacao: ValoresSituacao }, href: string | null) => (
    <>
      {colunas.map((k) => <td key={k} className={cn(td, k === "vencido" && x.situacao.vencido ? "text-atrasado" : "text-ink-muted")} data-valor={k}>{valorSemMoeda(x.situacao[k])}</td>)}
      <td className={cn(td, "bg-surface-alt/40 font-medium text-ink")} data-valor="total"><NumeroRegistros href={href} valor={x.valor} texto={valorSemMoeda(x.valor)} /></td>
      <td className={cn(td, "text-ink-muted")} data-valor="percentual">{x.percentual.toLocaleString("pt-BR")}%</td>
    </>
  );
  return (
    <section id={tipo === "ENTRADA" ? "receitas" : "despesas"} className="scroll-mt-4" data-secao-analise={tipo === "ENTRADA" ? "receitas" : "despesas"}>
      <div {...quadro.cartao}>
        <header className="flex items-center justify-between gap-3 px-3 py-2 border-b border-surface-border">
          <h2 className="text-sm font-semibold text-ink">{titulo}</h2>
          {itens.length > 0 && <BotaoNiveis {...niveis} />}
        </header>
        {itens.length === 0 ? (
          <SemResultado compacto periodo frase="Nenhum lançamento no período." data-secao-vazia />
        ) : (
          <>
            {quadro.barra}
            <div {...quadro.rolagem}>
              <table className="min-w-full text-sm">
                <thead className="bg-surface-alt/60 text-xs text-ink-muted">
                  <tr>
                    <th className="sticky left-0 z-10 bg-surface-alt text-left font-semibold px-3 py-2 w-40 sm:min-w-[280px]">Categoria e centro de custo</th>
                    {[...colunas.map((k) => ROTULO_SITUACAO_VALOR[k]), "Total", "%"].map((t) => (
                      <th key={t} className="text-right font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap">
                        {t}{t === ROTULO_SITUACAO_VALOR.aberto && p.base === "baixa" && <Dica rotulo="Em aberto" texto="O que ainda falta baixar. Não entra no Total, que soma o baixado no período." className="ml-1 font-normal" />}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {itens.map((i) => {
                    const href = link(i), aberta = abertas.has(i.nome);
                    return (
                      <Fragment key={i.nome}>
                        <tr className="hover:bg-surface-alt/40" data-categoria-analise={i.nome}>
                          <th scope="row" className={cn(nome, "px-3 font-medium text-ink")}>
                            <AbrirNivel aberto={aberta} nome={i.nome} aoAlternar={() => alternar(i.nome)}>
                              {href ? <Link href={href} className="hover:text-acento hover:underline" title={`${i.quantidade} ${i.quantidade === 1 ? "lançamento" : "lançamentos"}`}>{i.nome}</Link> : i.nome}
                            </AbrirNivel>
                          </th>
                          {celulas(i, lancamentos(i))}
                        </tr>
                        {aberta && i.centros.map((c) => (
                          <tr key={c.centroId ?? "sem"} className="hover:bg-surface-alt/40" data-centro-analise={c.nome}>
                            <th scope="row" className={cn(nome, "pl-9 pr-3 font-normal text-ink-muted")}>{c.nome}</th>
                            {celulas(c, lancamentos(i, c))}
                          </tr>
                        ))}
                      </Fragment>
                    );
                  })}
                  <tr className="bg-surface-alt/60 font-semibold" data-categoria-analise="total">
                    <th scope="row" className="sticky left-0 z-10 bg-surface-alt text-left px-3 py-2 max-sm:text-xs">Total</th>
                    {celulas({ valor: total, percentual: total ? 100 : 0, situacao: soma }, lancamentos())}
                  </tr>
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
