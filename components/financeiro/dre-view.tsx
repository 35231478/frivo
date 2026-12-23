"use client";

import { celulaCsv } from "@/lib/exportacao/arquivos";
import { Fragment, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, Download, Filter, FolderTree, ListTree, Scale } from "lucide-react";
import { cn } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import { URL_RELATORIOS } from "@/lib/financeiro/relatorios";
import {
  MESES_DRE, analiseHorizontal, analiseVertical, hrefDre,
  type BaseDre, type LinhaEstruturaDre, type ValoresDre,
} from "@/lib/financeiro/dre";
import { Button } from "@/components/ui/button";
import { MenuAcoes, ItemMenu } from "@/components/ui/menu-acoes";
import { Dica } from "@/components/ui/dica";
import type { CategoriaFinanceiraOpcao } from "@/lib/financeiro/categoria";
import { TITULO_LINHAS_DRE } from "@/lib/financeiro/linhas-dre";
import { LinhasDreModal } from "@/components/financeiro/linhas-dre-modal";
import { TITULO_GRUPOS_DRE, type GrupoDreProprio } from "@/lib/financeiro/grupos-dre";
import { GruposDreModal } from "@/components/financeiro/grupos-dre-modal";
import { TituloComEstrela } from "@/components/financeiro/estrela-relatorio";
import { useQuadroRelatorio } from "@/components/relatorios/quadro-relatorio";

export interface DreViewProps {
  base: BaseDre;
  ano: number;
  anos: number[];
  centro: string | null;
  centros: { id: string; nome: string }[];
  linhas: LinhaEstruturaDre[];
  receitaBruta: ValoresDre;
  quantidade: number;
  /** ?linhas=1: abre direto a janela Linhas da DRE (o atalho das categorias padrão) */
  abrirLinhas?: boolean;
  /** DRE configurável: o plano para a tela Linhas da DRE (só para quem edita o plano de categorias) */
  configurar?: { categorias: CategoriaFinanceiraOpcao[]; gruposDre: GrupoDreProprio[] } | null;
}

const TITULO: Record<BaseDre, { titulo: string; sub: string }> = {
  competencia: { titulo: "DRE", sub: "Demonstração do resultado do exercício, pela competência (a data do lançamento), mês a mês." },
  caixa: { titulo: "Visão de caixa", sub: "O resultado pelo que entrou e saiu das contas (o realizado), mês a mês." },
};

const pct = (v: number | null) => (v === null ? "—" : `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`);

/**
 * DRE e Visão de caixa (lib/financeiro/dre.ts), como as do Conta Azul: o ano e o centro de custo (valem no "Filtrar
 * relatório"), a análise vertical (% da receita bruta) e a horizontal (variação sobre o mês anterior), e a tabela
 * com as seções da DRE, que abrem os grupos do plano e as categorias.
 */
export function DreView(p: DreViewProps) {
  const router = useRouter();
  const [rascunho, setRascunho] = useState({ ano: p.ano, centro: p.centro ?? "" });
  const [av, setAv] = useState(false);
  const [ah, setAh] = useState(false);
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const [linhasDre, setLinhasDre] = useState(!!p.abrirLinhas);
  const [gruposDre, setGruposDre] = useState(false);
  const mudouFiltro = rascunho.ano !== p.ano || rascunho.centro !== (p.centro ?? "");
  const alternar = (k: string) => setAbertos((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const secoes = p.linhas.flatMap((l) => (l.tipo === "secao" ? [l.secao] : []));
  // Período sem lançamentos: nenhuma seção tem grupo para abrir, e o menu Expandir/Recolher não faria nada
  const temOQueAbrir = secoes.some((s) => s.grupos.length > 0);
  const tudo = () => new Set<string>([...secoes.map((s) => s.id), ...secoes.flatMap((s) => s.grupos.map((g) => g.id))]);
  const botao = "inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-white border border-surface-border text-ink-muted hover:bg-surface-alt transition-colors";
  const campo = "h-9 rounded-lg border border-surface-border bg-white px-2 text-sm text-ink";
  const t = TITULO[p.base];
  const quadro = useQuadroRelatorio({ titulo: `${t.titulo} ${p.ano}`, niveis: { algumAberto: abertos.size > 0, expandir: () => setAbertos(tudo()), recolher: () => setAbertos(new Set()) } });
  const colunas = [...MESES_DRE.map((m, i) => ({ i, rotulo: `${m}/${p.ano}` })), { i: 12, rotulo: `Total ${p.ano}` }];

  const celulas = (valores: ValoresDre, chave: string, destaque?: boolean) => colunas.map((c) => (
    <Fragment key={`${chave}-${c.i}`}>
      <td className={cn("px-3 py-1.5 text-right tabular-nums whitespace-nowrap border-l border-surface-border", destaque && valores[c.i] < 0 && "text-atrasado", c.i === 12 && "bg-surface-alt/60")}
        data-mes={c.i} data-valor-dre data-total-preso={c.i === 12 ? "" : undefined}>
        {valores[c.i] ? valorSemMoeda(valores[c.i]) : "–"}
      </td>
      {av && <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap text-xs text-ink-muted" data-av>{pct(analiseVertical(valores[c.i], p.receitaBruta[c.i]))}</td>}
      {ah && <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap text-xs text-ink-muted" data-ah>{c.i > 0 && c.i < 12 ? pct(analiseHorizontal(valores[c.i], valores[c.i - 1])) : "—"}</td>}
    </Fragment>
  ));

  function exportar() {
    const sep = ";";
    const num = (v: number) => v.toFixed(2).replace(".", ",");
    const cab = ["Linha", ...colunas.map((c) => c.rotulo)];
    const linhas: string[][] = [];
    for (const l of p.linhas) {
      if (l.tipo === "resultado") { linhas.push([l.rotulo, ...l.valores.map(num)]); continue; }
      linhas.push([l.secao.rotulo, ...l.secao.valores.map(num)]);
      for (const g of l.secao.grupos) {
        linhas.push([`  ${g.rotulo}`, ...g.valores.map(num)]);
        for (const c of g.categorias) linhas.push([`    ${c.rotulo}`, ...c.valores.map(num)]);
      }
    }
    const csv = "﻿" + [cab, ...linhas].map((r) => r.map(celulaCsv).join(sep)).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = `${p.base === "competencia" ? "dre" : "visao-de-caixa"}-${p.ano}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="space-y-3" data-relatorio-dre={p.base}>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-surface-alt rounded-lg"><Scale className="w-5 h-5 text-ink-muted" /></div>
          <div>
            <TituloComEstrela id={p.base === "competencia" ? "dre" : "visao-de-caixa"} nome={t.titulo}>
              <h1 className="page-title">{t.titulo}</h1>
            </TituloComEstrela>
            <p className="text-sm text-ink-muted">{t.sub}</p>
          </div>
        </div>
        <Link href={URL_RELATORIOS} className={botao} data-voltar-relatorios><ArrowLeft className="w-4 h-4" /> Relatórios</Link>
      </div>

      <div className="card px-4 py-3 flex flex-wrap items-end gap-3" data-barra-dre>
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          Ano
          <select value={rascunho.ano} onChange={(e) => setRascunho((r) => ({ ...r, ano: Number(e.target.value) }))} className={campo} data-filtro-ano>
            {p.anos.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          Centro de custo
          <select value={rascunho.centro} onChange={(e) => setRascunho((r) => ({ ...r, centro: e.target.value }))} className={cn(campo, "min-w-44")} data-filtro-centro>
            <option value="">Todos</option>
            {p.centros.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </label>
        <Button onClick={() => router.push(hrefDre(p.base, rascunho.ano, rascunho.centro || null))} variant={mudouFiltro ? "primary" : "secondary"} data-filtrar-relatorio>
          <Filter className="w-4 h-4" /> Filtrar relatório
        </Button>
        <label className="inline-flex items-center gap-2 text-sm text-ink h-9">
          <input type="checkbox" checked={av} onChange={(e) => setAv(e.target.checked)} data-analise-vertical /> Análise vertical
        </label>
        <label className="inline-flex items-center gap-2 text-sm text-ink h-9">
          <input type="checkbox" checked={ah} onChange={(e) => setAh(e.target.checked)} data-analise-horizontal /> Análise horizontal
        </label>
        <div className="flex flex-wrap gap-2 sm:ml-auto">
          {p.configurar && (
            <button type="button" onClick={() => setLinhasDre(true)} className={botao} data-abrir-linhas-dre><ListTree className="w-4 h-4" /> {TITULO_LINHAS_DRE}</button>
          )}
          {p.configurar && (
            <button type="button" onClick={() => setGruposDre(true)} className={botao} data-abrir-grupos-dre><FolderTree className="w-4 h-4" /> {TITULO_GRUPOS_DRE}</button>
          )}
          <button type="button" onClick={exportar} className={botao} data-exportar-dre><Download className="w-4 h-4" /> Exportar</button>
        </div>
      </div>
      {p.configurar && <LinhasDreModal aberto={linhasDre} onFechar={() => setLinhasDre(false)} categorias={p.configurar.categorias} gruposDre={p.configurar.gruposDre} />}
      {p.configurar && <GruposDreModal aberto={gruposDre} onFechar={() => setGruposDre(false)} categorias={p.configurar.categorias} grupos={p.configurar.gruposDre} />}

      <div {...quadro.cartao}>
        <div className="flex items-center justify-between gap-3 px-3 py-2 border-b border-surface-border">
          <p className="flex items-center gap-1.5 text-xs text-ink-muted" data-legenda-dre>
            {p.quantidade === 0 ? "Nenhum lançamento neste ano." : "Seções pelo plano de categorias"}
            <Dica rotulo="De onde vem cada seção" texto="A seção de cada valor vem da linha escolhida em Linhas da DRE (na categoria ou no grupo); sem escolha, do código do grupo no plano (3.01, 4.01…). Categoria sem grupo entra em Outras receitas ou Outras despesas. A categoria num grupo de Grupos da DRE aparece nele, na linha do grupo." />
          </p>
          {temOQueAbrir && (
            <MenuAcoes rotulo="Expandir ou recolher" largura="min-w-48" dadosGatilho={{ "data-expandir": "menu" }} classeGatilho={cn(botao, "max-lg:hidden")}
              gatilho={<><ChevronsUpDown className="w-4 h-4" /> Expandir/Recolher <ChevronDown className="w-4 h-4" /></>}>
              {(fechar) => (
                <>
                  <ItemMenu id="expandir-tudo" icone={ChevronsUpDown} onClick={() => { fechar(); setAbertos(tudo()); }}>Expandir tudo</ItemMenu>
                  <ItemMenu id="recolher-tudo" icone={ChevronsDownUp} onClick={() => { fechar(); setAbertos(new Set()); }}>Recolher tudo</ItemMenu>
                </>
              )}
            </MenuAcoes>
          )}
        </div>
        {/* Celular: a Descrição estreita e quebrando linha (como no DRE por centro de custo), para os meses aparecerem */}
        {quadro.barra}
        <div {...quadro.rolagem}>
          <table className="min-w-full text-sm" data-tabela-dre>
            <thead className="bg-surface-alt/60 text-xs text-ink-muted">
              <tr>
                <th className="sticky left-0 z-10 bg-surface-alt text-left font-semibold px-3 max-sm:px-2 py-2 max-sm:!min-w-40 sm:min-w-[260px]">Descrição</th>
                {colunas.map((c) => (
                  <Fragment key={c.i}>
                    <th className="text-right font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap" data-coluna-mes={c.i} data-total-preso={c.i === 12 ? "" : undefined}>{c.rotulo}</th>
                    {av && <th className="text-right font-medium px-2 py-2 whitespace-nowrap">AV%</th>}
                    {ah && <th className="text-right font-medium px-2 py-2 whitespace-nowrap">AH%</th>}
                  </Fragment>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {p.linhas.map((l) => {
                if (l.tipo === "resultado") {
                  return (
                    <tr key={l.id} className="bg-surface-alt/40 font-semibold" data-resultado-dre={l.resultado}>
                      <th scope="row" className="sticky left-0 z-10 bg-surface-alt text-left px-3 max-sm:px-2 py-2 font-[inherit] sm:whitespace-nowrap max-sm:text-xs text-ink">{l.rotulo}</th>
                      {celulas(l.valores, l.id, true)}
                    </tr>
                  );
                }
                const s = l.secao;
                const aberto = abertos.has(s.id);
                return (
                  <Fragment key={s.id}>
                    <tr className={cn("font-semibold", s.secao === "FORA" && "text-ink-muted")} data-secao-dre={s.secao}>
                      <th scope="row" className="sticky left-0 z-10 bg-white text-left px-3 max-sm:px-2 py-2 font-[inherit] sm:whitespace-nowrap max-sm:text-xs">
                        {s.grupos.length ? (
                          <button type="button" onClick={() => alternar(s.id)} className="inline-flex items-center gap-1.5 max-sm:gap-0.5 text-left text-ink hover:text-acento" aria-expanded={aberto} data-abrir-secao={s.secao}>
                            {aberto ? <ChevronDown className="w-4 h-4 shrink-0" /> : <ChevronRight className="w-4 h-4 shrink-0" />} {s.rotulo}
                          </button>
                        ) : <span className="text-ink max-sm:block max-sm:pl-4 sm:pl-[1.375rem]">{s.rotulo}</span>}
                      </th>
                      {celulas(s.valores, s.id)}
                    </tr>
                    {aberto && s.grupos.map((g) => {
                      const gAberto = abertos.has(g.id);
                      return (
                        <Fragment key={g.id}>
                          <tr className="font-medium" data-grupo-dre={g.rotulo}>
                            <th scope="row" className="sticky left-0 z-10 bg-white text-left font-[inherit] max-sm:pl-4 max-sm:pr-2 sm:pl-8 sm:pr-3 py-1.5 sm:whitespace-nowrap max-sm:text-xs">
                              <button type="button" onClick={() => alternar(g.id)} className="inline-flex items-center gap-1.5 max-sm:gap-0.5 text-left text-ink hover:text-acento" aria-expanded={gAberto} data-abrir-grupo-dre={g.rotulo}>
                                {gAberto ? <ChevronDown className="w-4 h-4 shrink-0" /> : <ChevronRight className="w-4 h-4 shrink-0" />} {g.rotulo}
                              </button>
                            </th>
                            {celulas(g.valores, g.id)}
                          </tr>
                          {gAberto && g.categorias.map((c) => (
                            <tr key={c.id} data-categoria-dre={c.rotulo}>
                              <th scope="row" className="sticky left-0 z-10 bg-white text-left font-normal text-ink-muted max-sm:pl-8 max-sm:pr-2 sm:pl-[4.25rem] sm:pr-3 py-1.5 sm:whitespace-nowrap max-sm:text-xs">{c.rotulo}</th>
                              {celulas(c.valores, c.id)}
                            </tr>
                          ))}
                        </Fragment>
                      );
                    })}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
