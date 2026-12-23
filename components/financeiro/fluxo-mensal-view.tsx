"use client";

import { Fragment, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, Download, Filter, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import { hrefFluxoDiario } from "@/lib/financeiro/fluxo-diario";
import { CONTA_EM_BRANCO } from "@/lib/financeiro/extrato";
import {
  LINHAS_MENSAL, ROTULO_VER, VER_MENSAL, hrefFluxoMensal, parDaLinha, parDoGrupo, rotuloMesCurto,
  type GrupoMensal, type MesFluxo, type Par, type VerMensal,
} from "@/lib/financeiro/fluxo-mensal";
import { Button } from "@/components/ui/button";
import { MenuAcoes, ItemMenu } from "@/components/ui/menu-acoes";
import { SeletorContas } from "@/components/financeiro/seletor-contas";
import { GraficoFluxoMensal } from "@/components/financeiro/grafico-fluxo-mensal";
import { AlternarVisaoFluxo } from "@/components/financeiro/alternar-visao-fluxo";
import { useQuadroRelatorio } from "@/components/relatorios/quadro-relatorio";

export interface FluxoMensalViewProps {
  ano: number;
  anos: number[];
  ver: VerMensal;
  meses: MesFluxo[];
  total: Omit<MesFluxo, "mes">;
  categoriasRecebimento: string[];
  categoriasPagamento: string[];
  /** As categorias nos grupos do plano (3.01…, 4.01…): o que abre embaixo de cada total */
  gruposRecebimento: GrupoMensal[];
  gruposPagamento: GrupoMensal[];
  contas: { id: string; nome: string }[];
  escolhidas: string[];
  contasParam: string;
  /** O mês que o Diário abre ("AAAA-MM"): o de hoje no ano de hoje; senão, janeiro */
  mesDoDiario: string;
}

type Grupo = "recebimentos" | "pagamentos";

/**
 * Fluxo de caixa mensal (docs/fluxo-extrato/proposta.md, Parte 4.2), como o do Conta Azul: o ano, o filtro de conta e
 * Previsto e Realizado; o gráfico dos doze meses e a tabela por categoria, com cada mês em duas colunas (previsto e
 * realizado). Os totais de recebimentos e pagamentos abrem as categorias.
 */
export function FluxoMensalView(p: FluxoMensalViewProps) {
  const router = useRouter();
  // Abertos: os totais ("recebimentos", "pagamentos") e os grupos do plano ("recebimentos:3.01 …")
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const lados: (keyof Par)[] = p.ver === "ambos" ? ["previsto", "realizado"] : [p.ver];
  // Como no Conta Azul: ano, conta e "Previsto e Realizado" ficam escolhidos e só valem no "Filtrar relatório"
  const [rascunho, setRascunho] = useState({ ano: p.ano, contas: p.contasParam || null as string | null, ver: p.ver });
  // As marcadas no seletor: as da tela até escolher outras; null = todas (com "(Em branco)"); "nenhuma" = nenhuma
  const escolhidasRascunho = (rascunho.contas ?? "") === (p.contasParam ?? "") ? p.escolhidas
    : !rascunho.contas ? [CONTA_EM_BRANCO, ...p.contas.map((c) => c.id)]
    : rascunho.contas === "nenhuma" ? [] : rascunho.contas.split(",").filter(Boolean);
  const mudouFiltro = rascunho.ano !== p.ano || (rascunho.contas ?? "") !== (p.contasParam ?? "") || rascunho.ver !== p.ver;
  const filtrar = () => router.push(hrefFluxoMensal(rascunho.ano, rascunho.contas, rascunho.ver));
  const navegar = (m: Record<string, string | null>) => { if (m.contas !== undefined) setRascunho((r) => ({ ...r, contas: m.contas })); };
  const gruposDe = (g: Grupo) => (g === "recebimentos" ? p.gruposRecebimento : p.gruposPagamento);
  const alternar = (k: string) => setAbertos((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const tudo = () => new Set<string>(["recebimentos", "pagamentos",
    ...p.gruposRecebimento.map((g) => `recebimentos:${g.rotulo}`), ...p.gruposPagamento.map((g) => `pagamentos:${g.rotulo}`)]);
  const quadro = useQuadroRelatorio({ titulo: `Fluxo de caixa mensal ${p.ano}`, niveis: { algumAberto: abertos.size > 0, expandir: () => setAbertos(tudo()), recolher: () => setAbertos(new Set()) } });
  const exportar = `/api/financeiro/fluxo-caixa/exportar?${new URLSearchParams({ visao: "mensal", ano: String(p.ano), ...(p.contasParam && { contas: p.contasParam }), ...(p.ver !== "ambos" && { ver: p.ver }) })}`;
  const botao = "inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-white border border-surface-border text-ink-muted hover:bg-surface-alt transition-colors";
  const campo = "h-9 rounded-lg border border-surface-border bg-white px-2 text-sm text-ink";
  const colunas: { chave: string; rotulo: string; dados: Omit<MesFluxo, "mes"> }[] = [
    ...p.meses.map((m) => ({ chave: m.mes, rotulo: rotuloMesCurto(m.mes), dados: m })),
    { chave: "total", rotulo: `Total ${p.ano}`, dados: p.total },
  ];
  const numero = (v: number, saida?: boolean) => (v ? (saida ? "-" : "") + valorSemMoeda(v) : "");
  // O Total fica preso à direita (globals.css): com Previsto e Realizado, as duas colunas dele, uma ao lado da outra
  const ladoPreso = (chave: string, lado: (typeof lados)[number]) => (chave !== "total" ? undefined : lados.length > 1 ? lado : "");
  const celulas = (par: Par, saida: boolean | undefined, chave: string, destaque?: boolean) => lados.map((lado) => (
    <td key={`${chave}-${lado}`} className={cn("px-3 py-2 text-right tabular-nums whitespace-nowrap", lado === "previsto" && p.ver === "ambos" ? "text-ink-muted" : "text-ink",
      destaque && par[lado] < 0 && "text-atrasado", chave === "total" && "bg-surface-alt/60")} data-mes={chave} data-lado={lado} data-total-preso={ladoPreso(chave, lado)}>
      {destaque ? valorSemMoeda(par[lado]) : numero(par[lado], saida)}
    </td>
  ));

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-surface-alt rounded-lg"><TrendingUp className="w-5 h-5 text-ink-muted" /></div>
          <h1 className="page-title">Fluxo de caixa mensal</h1>
        </div>
      </div>

      {/* A barra do Conta Azul (d02): Diário|Mensal, o ano, "Filtrar por conta", "Previsto e Realizado" ▾,
          "Filtrar relatório" e Exportar */}
      <div className="card px-4 py-3 flex flex-wrap items-end gap-3" data-barra-fluxo>
        <AlternarVisaoFluxo visao="mensal" hrefDiario={hrefFluxoDiario(p.mesDoDiario, p.contasParam || null)} hrefMensal={hrefFluxoMensal(p.ano, p.contasParam || null, p.ver)} />
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          Ano
          <select value={rascunho.ano} onChange={(e) => setRascunho((r) => ({ ...r, ano: Number(e.target.value) }))} className={campo} data-filtro-ano>
            {p.anos.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
        <SeletorContas contas={p.contas} escolhidas={escolhidasRascunho} navegar={navegar} titulo="Filtrar por conta" />
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          Mostrar
          <select value={rascunho.ver} onChange={(e) => setRascunho((r) => ({ ...r, ver: e.target.value as VerMensal }))} className={campo} data-filtro-ver>
            {VER_MENSAL.map((v) => <option key={v} value={v}>{ROTULO_VER[v]}</option>)}
          </select>
        </label>
        <Button onClick={filtrar} variant={mudouFiltro ? "primary" : "secondary"} data-filtrar-relatorio><Filter className="w-4 h-4" /> Filtrar relatório</Button>
        <a href={exportar} download className={cn(botao, "sm:ml-auto")} data-exportar-mensal><Download className="w-4 h-4" /> Exportar</a>
      </div>

      <div className="card-padded">
        <GraficoFluxoMensal meses={p.meses} ver={p.ver} contasParam={p.contasParam} />
      </div>

      <div {...quadro.cartao}>
        <div className="max-lg:hidden flex items-center justify-end px-3 py-2 border-b border-surface-border">
          <MenuAcoes rotulo="Expandir ou recolher" largura="min-w-48" dadosGatilho={{ "data-expandir": "menu" }} classeGatilho={botao}
            gatilho={<><ChevronsUpDown className="w-4 h-4" /> Expandir/Recolher <ChevronDown className="w-4 h-4" /></>}>
            {(fechar) => (
              <>
                <ItemMenu id="expandir-tudo" icone={ChevronsUpDown} onClick={() => { fechar(); setAbertos(tudo()); }}>Expandir tudo</ItemMenu>
                <ItemMenu id="recolher-tudo" icone={ChevronsDownUp} onClick={() => { fechar(); setAbertos(new Set()); }}>Recolher tudo</ItemMenu>
              </>
            )}
          </MenuAcoes>
        </div>
        {quadro.barra}
        <div {...quadro.rolagem}>
          <table className="min-w-full text-sm" data-tabela-mensal>
            <thead className="bg-surface-alt/60 text-xs text-ink-muted">
              <tr>
                <th rowSpan={lados.length > 1 ? 2 : 1} className="sticky left-0 z-10 bg-surface-alt text-left font-semibold px-3 py-2 w-36 sm:w-auto sm:min-w-[220px]">Categoria</th>
                {colunas.map((c) => (
                  <th key={c.chave} colSpan={lados.length} className="text-center font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap" data-coluna-mes={c.chave} data-total-preso={c.chave === "total" ? "" : undefined}>{c.rotulo}</th>
                ))}
              </tr>
              {lados.length > 1 && (
                <tr>
                  {colunas.map((c) => lados.map((lado) => (
                    <th key={`${c.chave}-${lado}`} className={cn("text-right font-medium px-3 py-1.5 whitespace-nowrap", lado === "previsto" && "border-l border-surface-border")} data-total-preso={ladoPreso(c.chave, lado)}>{ROTULO_VER[lado]}</th>
                  )))}
                </tr>
              )}
            </thead>
            <tbody className="divide-y divide-surface-border">
              {LINHAS_MENSAL.map((l) => {
                const grupo = l.grupo;
                const aberto = grupo ? abertos.has(grupo) : false;
                const porCat = (d: Omit<MesFluxo, "mes">) => (grupo === "recebimentos" ? d.recebimentosPorCategoria : d.pagamentosPorCategoria);
                const linhaCategoria = (nome: string, recuo: string) => (
                  <tr key={`${grupo}-${nome}`} data-categoria-mensal={nome} data-grupo={grupo}>
                    <th scope="row" className={cn("sticky left-0 z-10 bg-white text-left font-normal text-ink-muted pr-3 py-1.5 sm:whitespace-nowrap max-sm:text-xs", recuo)}>{nome}</th>
                    {colunas.map((c) => celulas(porCat(c.dados)[nome] ?? { previsto: 0, realizado: 0 }, l.saida, c.chave))}
                  </tr>
                );
                return (
                  <Fragment key={l.chave}>
                    <tr className={cn(l.destaque ? "bg-surface-alt/40 font-semibold" : grupo ? "font-semibold" : "")} data-linha-mensal={l.chave}>
                      <th scope="row" className={cn("sticky left-0 z-10 text-left px-3 py-2 font-[inherit] sm:whitespace-nowrap max-sm:text-xs", l.destaque ? "bg-surface-alt" : "bg-white")}>
                        {grupo ? (
                          <button type="button" onClick={() => alternar(grupo)} className="inline-flex items-center gap-1.5 text-left text-ink hover:text-acento" aria-expanded={aberto} data-abrir-grupo={grupo}>
                            {aberto ? <ChevronDown className="w-4 h-4 shrink-0" /> : <ChevronRight className="w-4 h-4 shrink-0" />} {l.rotulo}
                          </button>
                        ) : <span className="text-ink">{l.rotulo}</span>}
                      </th>
                      {colunas.map((c) => celulas(parDaLinha(c.dados, l.chave), l.saida, c.chave, l.destaque))}
                    </tr>
                    {/* Total › grupo do plano (3.01…, como o CA) › categoria. Plano sem grupos: as categorias direto */}
                    {grupo && aberto && gruposDe(grupo).map((g) => {
                      if (!g.rotulo) return g.categorias.map((nome) => linhaCategoria(nome, "pl-6 sm:pl-9"));
                      const chave = `${grupo}:${g.rotulo}`;
                      const gAberto = abertos.has(chave);
                      return (
                        <Fragment key={chave}>
                          <tr className="font-medium" data-grupo-mensal={g.rotulo} data-grupo={grupo}>
                            <th scope="row" className="sticky left-0 z-10 bg-white text-left font-[inherit] pl-5 sm:pl-7 pr-3 py-1.5 sm:whitespace-nowrap max-sm:text-xs">
                              <button type="button" onClick={() => alternar(chave)} className="inline-flex items-center gap-1.5 text-left text-ink hover:text-acento" aria-expanded={gAberto} data-abrir-grupo-plano={g.rotulo}>
                                {gAberto ? <ChevronDown className="w-4 h-4 shrink-0" /> : <ChevronRight className="w-4 h-4 shrink-0" />} {g.rotulo}
                              </button>
                            </th>
                            {colunas.map((c) => celulas(parDoGrupo(porCat(c.dados), g), l.saida, c.chave))}
                          </tr>
                          {gAberto && g.categorias.map((nome) => linhaCategoria(nome, "pl-8 sm:pl-[3.75rem]"))}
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
