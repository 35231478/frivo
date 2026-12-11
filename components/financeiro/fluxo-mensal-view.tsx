"use client";

import { Fragment, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, Download, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import { hrefFluxoDiario } from "@/lib/financeiro/fluxo-diario";
import {
  LINHAS_MENSAL, ROTULO_VER, VER_MENSAL, hrefFluxoMensal, parDaLinha, rotuloMesCurto,
  type MesFluxo, type Par, type VerMensal,
} from "@/lib/financeiro/fluxo-mensal";
import { MenuAcoes, ItemMenu } from "@/components/ui/menu-acoes";
import { SeletorContas } from "@/components/financeiro/seletor-contas";
import { GraficoFluxoMensal } from "@/components/financeiro/grafico-fluxo-mensal";
import { AlternarVisaoFluxo } from "@/components/financeiro/alternar-visao-fluxo";

export interface FluxoMensalViewProps {
  ano: number;
  anos: number[];
  ver: VerMensal;
  meses: MesFluxo[];
  total: Omit<MesFluxo, "mes">;
  categoriasRecebimento: string[];
  categoriasPagamento: string[];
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
  const [abertos, setAbertos] = useState<Set<Grupo>>(new Set());
  const lados: (keyof Par)[] = p.ver === "ambos" ? ["previsto", "realizado"] : [p.ver];
  const ir = (m: { ano?: number; contas?: string | null; ver?: VerMensal }) =>
    router.push(hrefFluxoMensal(m.ano ?? p.ano, m.contas !== undefined ? m.contas : p.contasParam || null, m.ver ?? p.ver));
  const navegar = (m: Record<string, string | null>) => { if (m.contas !== undefined) ir({ contas: m.contas }); };
  const alternar = (g: Grupo) => setAbertos((s) => { const n = new Set(s); if (n.has(g)) n.delete(g); else n.add(g); return n; });
  const exportar = `/api/financeiro/fluxo-caixa/exportar?${new URLSearchParams({ visao: "mensal", ano: String(p.ano), ...(p.contasParam && { contas: p.contasParam }), ...(p.ver !== "ambos" && { ver: p.ver }) })}`;
  const botao = "inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-white border border-surface-border text-ink-muted hover:bg-surface-alt transition-colors";
  const campo = "h-9 rounded-lg border border-surface-border bg-white px-2 text-sm text-ink";
  const colunas: { chave: string; rotulo: string; dados: Omit<MesFluxo, "mes"> }[] = [
    ...p.meses.map((m) => ({ chave: m.mes, rotulo: rotuloMesCurto(m.mes), dados: m })),
    { chave: "total", rotulo: `Total ${p.ano}`, dados: p.total },
  ];
  const numero = (v: number, saida?: boolean) => (v ? (saida ? "-" : "") + valorSemMoeda(v) : "");
  const celulas = (par: Par, saida: boolean | undefined, chave: string, destaque?: boolean) => lados.map((lado) => (
    <td key={`${chave}-${lado}`} className={cn("px-3 py-2 text-right tabular-nums whitespace-nowrap", lado === "previsto" && p.ver === "ambos" ? "text-ink-muted" : "text-ink",
      destaque && par[lado] < 0 && "text-atrasado", chave === "total" && "bg-surface-alt/60")} data-mes={chave} data-lado={lado}>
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
        <a href={exportar} className={botao} data-exportar-mensal><Download className="w-4 h-4" /> Exportar</a>
      </div>

      <div className="card px-4 py-3 flex flex-wrap items-end gap-3" data-barra-fluxo>
        <AlternarVisaoFluxo visao="mensal" hrefDiario={hrefFluxoDiario(p.mesDoDiario, p.contasParam || null)} hrefMensal={hrefFluxoMensal(p.ano, p.contasParam || null, p.ver)} />
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          Ano
          <select value={p.ano} onChange={(e) => ir({ ano: Number(e.target.value) })} className={campo} data-filtro-ano>
            {p.anos.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
        <SeletorContas contas={p.contas} escolhidas={p.escolhidas} navegar={navegar} />
        <label className="flex flex-col gap-1 text-xs text-ink-muted sm:ml-auto">
          Mostrar
          <select value={p.ver} onChange={(e) => ir({ ver: e.target.value as VerMensal })} className={campo} data-filtro-ver>
            {VER_MENSAL.map((v) => <option key={v} value={v}>{ROTULO_VER[v]}</option>)}
          </select>
        </label>
      </div>

      <div className="card-padded">
        <GraficoFluxoMensal meses={p.meses} ver={p.ver} />
      </div>

      <div className="card overflow-hidden">
        <div className="flex items-center justify-end px-3 py-2 border-b border-surface-border">
          <MenuAcoes rotulo="Expandir ou recolher" largura="min-w-48" dadosGatilho={{ "data-expandir": "menu" }} classeGatilho={botao}
            gatilho={<><ChevronsUpDown className="w-4 h-4" /> Expandir/Recolher <ChevronDown className="w-4 h-4" /></>}>
            {(fechar) => (
              <>
                <ItemMenu id="expandir-tudo" icone={ChevronsUpDown} onClick={() => { fechar(); setAbertos(new Set(["recebimentos", "pagamentos"])); }}>Expandir tudo</ItemMenu>
                <ItemMenu id="recolher-tudo" icone={ChevronsDownUp} onClick={() => { fechar(); setAbertos(new Set()); }}>Recolher tudo</ItemMenu>
              </>
            )}
          </MenuAcoes>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm" data-tabela-mensal>
            <thead className="bg-surface-alt/60 text-xs text-ink-muted">
              <tr>
                <th rowSpan={lados.length > 1 ? 2 : 1} className="sticky left-0 z-10 bg-surface-alt text-left font-semibold px-3 py-2 min-w-[220px]">Categoria</th>
                {colunas.map((c) => (
                  <th key={c.chave} colSpan={lados.length} className="text-center font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap" data-coluna-mes={c.chave}>{c.rotulo}</th>
                ))}
              </tr>
              {lados.length > 1 && (
                <tr>
                  {colunas.map((c) => lados.map((lado) => (
                    <th key={`${c.chave}-${lado}`} className={cn("text-right font-medium px-3 py-1.5 whitespace-nowrap", lado === "previsto" && "border-l border-surface-border")}>{ROTULO_VER[lado]}</th>
                  )))}
                </tr>
              )}
            </thead>
            <tbody className="divide-y divide-surface-border">
              {LINHAS_MENSAL.map((l) => {
                const grupo = l.grupo;
                const aberto = grupo ? abertos.has(grupo) : false;
                const cats = grupo === "recebimentos" ? p.categoriasRecebimento : grupo === "pagamentos" ? p.categoriasPagamento : [];
                return (
                  <Fragment key={l.chave}>
                    <tr className={cn(l.destaque ? "bg-surface-alt/40 font-semibold" : grupo ? "font-semibold" : "")} data-linha-mensal={l.chave}>
                      <th scope="row" className={cn("sticky left-0 z-10 text-left px-3 py-2 font-[inherit] whitespace-nowrap", l.destaque ? "bg-surface-alt" : "bg-white")}>
                        {grupo ? (
                          <button type="button" onClick={() => alternar(grupo)} className="inline-flex items-center gap-1.5 text-ink hover:text-acento" aria-expanded={aberto} data-abrir-grupo={grupo}>
                            {aberto ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />} {l.rotulo}
                          </button>
                        ) : <span className="text-ink">{l.rotulo}</span>}
                      </th>
                      {colunas.map((c) => celulas(parDaLinha(c.dados, l.chave), l.saida, c.chave, l.destaque))}
                    </tr>
                    {grupo && aberto && cats.map((nome) => (
                      <tr key={`${grupo}-${nome}`} data-categoria-mensal={nome} data-grupo={grupo}>
                        <th scope="row" className="sticky left-0 z-10 bg-white text-left font-normal text-ink-muted pl-9 pr-3 py-1.5 whitespace-nowrap">{nome}</th>
                        {colunas.map((c) => {
                          const porCat = grupo === "recebimentos" ? c.dados.recebimentosPorCategoria : c.dados.pagamentosPorCategoria;
                          return celulas(porCat[nome] ?? { previsto: 0, realizado: 0 }, l.saida, c.chave);
                        })}
                      </tr>
                    ))}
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
