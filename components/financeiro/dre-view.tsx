"use client";

import { Fragment, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronRight, FolderTree, ListTree } from "lucide-react";
import { cn } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import { analiseHorizontal, analiseVertical, type BaseDre, type LinhaEstruturaDre, type ValoresDre } from "@/lib/financeiro/dre";
import {
  PERIODICIDADES, PILULAS_DRE, ROTULO_PERIODICIDADE, TITULO_PILULA_DRE, hrefCelulaDre, hrefDreFiltrada, hrefExportarDre,
  type ColunaPeriodo, type ParamsDre, type PilulaDre,
} from "@/lib/financeiro/dre-filtros";
import { TITULO_DRE } from "@/lib/financeiro/dre-exportar";
import { ROTULO_FILTRO_PERIODO, type FiltroPeriodo, type OpcaoChip } from "@/lib/financeiro/relacao-contas";
import { CABECALHO_PRESO, MolduraRelatorio, PRIMEIRA_PRESA, PilulaRelatorio, TOTAL_PRESO } from "@/components/relatorios/moldura-relatorio";
import { AnoComSetas, BotaoAtualizar, EscolhaRelatorio } from "@/components/relatorios/periodo-ano";
import { GavetaLancamentosDoValor, ValorClicavel } from "@/components/relatorios/lancamentos-valor";
import { Dica } from "@/components/ui/dica";
import type { CategoriaFinanceiraOpcao } from "@/lib/financeiro/categoria";
import { TITULO_LINHAS_DRE } from "@/lib/financeiro/linhas-dre";
import { LinhasDreModal } from "@/components/financeiro/linhas-dre-modal";
import { TITULO_GRUPOS_DRE, type GrupoDreProprio } from "@/lib/financeiro/grupos-dre";
import { GruposDreModal } from "@/components/financeiro/grupos-dre-modal";

export interface DreViewProps {
  base: BaseDre;
  params: ParamsDre;
  /** Os períodos com movimento; o total do ano vai no fim de cada linha */
  colunas: ColunaPeriodo[];
  linhas: LinhaEstruturaDre[];
  receitaBruta: ValoresDre;
  quantidade: number;
  opcoes: Record<PilulaDre, OpcaoChip[]>;
  /** DRE configurável: o plano para a tela Linhas da DRE (só para quem edita o plano de categorias) */
  configurar?: { categorias: CategoriaFinanceiraOpcao[]; gruposDre: GrupoDreProprio[] } | null;
}

/** O que cada data mostra, numa linha */
const SUB: Record<FiltroPeriodo, string> = {
  competencia: "O resultado pela data de competência, com o rateio das contas.",
  vencimento: "O resultado pela data de vencimento, com as contas pagas e em aberto.",
  baixa: "O resultado pelo que entrou e saiu das contas, na data da baixa.",
};
const AJUDA_SECOES =
  "A seção de cada valor vem da linha escolhida em Linhas da DRE (na categoria ou no grupo). Sem escolha, vem do código do grupo no plano (3.01, 4.01…). Categoria sem grupo entra em Outras receitas ou Outras despesas não operacionais. A categoria num grupo de Grupos da DRE aparece nele, na linha do grupo.";

const pct = (v: number | null) => (v === null ? "—" : `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`);
const POR: readonly FiltroPeriodo[] = ["competencia", "vencimento", "baixa"];
/** A coluna `b` é o período logo depois da `a` (só os períodos com movimento aparecem) */
const seguidas = (a: ColunaPeriodo | undefined, b: ColunaPeriodo) => !!a && new Date(`${a.ate}T00:00:00Z`).getTime() + 86_400_000 === new Date(`${b.de}T00:00:00Z`).getTime();

/**
 * DRE Gerencial e Visão de caixa (lib/financeiro/dre.ts): o ano, a data e a periodicidade em cima; as pílulas de filtro; a
 * tabela com todos os níveis abertos. Cada valor abre os lançamentos que o formam.
 */
export function DreView(p: DreViewProps) {
  const router = useRouter();
  const [carregando, iniciar] = useTransition();
  const [av, setAv] = useState(false);
  const [ah, setAh] = useState(false);
  const [fechados, setFechados] = useState<Set<string>>(new Set());
  const [celula, setCelula] = useState<string | null>(null);
  const [linhasDre, setLinhasDre] = useState(false);
  const [gruposDre, setGruposDre] = useState(false);
  const ir = (m: Partial<ParamsDre>) => iniciar(() => router.push(hrefDreFiltrada(p.base, { ...p.params, ...m })));
  const alternar = (k: string) => setFechados((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  const secoes = p.linhas.flatMap((l) => (l.tipo === "secao" ? [l.secao] : []));
  const queAbrem = [...secoes.filter((s) => s.grupos.length).map((s) => s.id), ...secoes.flatMap((s) => s.grupos.map((g) => g.id))];
  const tudoAberto = !queAbrem.some((id) => fechados.has(id));
  const n = p.colunas.length;
  const colunas = [...p.colunas.map((c, i) => ({ i, rotulo: c.rotulo, periodo: c.de })), { i: n, rotulo: `Total ${p.params.ano}`, periodo: "total" }];

  const celulas = (valores: ValoresDre, id: string, rotulo: string, destaque?: boolean) => colunas.map((c) => (
    <Fragment key={`${id}-${c.i}`}>
      <td className={cn("px-3 py-1.5 text-right tabular-nums whitespace-nowrap border-l border-surface-border", destaque && valores[c.i] < 0 && "text-atrasado", c.i === n && "bg-surface-alt")} {...(c.i === n && TOTAL_PRESO)}
        data-periodo={c.periodo} data-valor-dre>
        <ValorClicavel valor={valores[c.i]} texto={valorSemMoeda(valores[c.i])} rotulo={`${rotulo}, ${c.rotulo}`} onAbrir={() => setCelula(hrefCelulaDre(p.base, p.params, id, c.periodo))} />
      </td>
      {av && <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap text-xs text-ink-muted" data-av>{pct(analiseVertical(valores[c.i], p.receitaBruta[c.i]))}</td>}
      {ah && (
        <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap text-xs text-ink-muted" data-ah>
          {c.i < n && seguidas(p.colunas[c.i - 1], p.colunas[c.i]) ? pct(analiseHorizontal(valores[c.i], valores[c.i - 1])) : "—"}
        </td>
      )}
    </Fragment>
  ));
  const nome = (fundo: string, recuo: string) => cn(PRIMEIRA_PRESA, fundo, recuo, "text-left pr-3 font-[inherit] max-sm:w-40 max-sm:max-w-40 max-sm:text-xs sm:whitespace-nowrap");
  const abre = (id: string, rotulo: string, dado: Record<string, string>) => {
    const aberto = !fechados.has(id);
    return (
      <button type="button" onClick={() => alternar(id)} className="inline-flex items-center gap-1.5 text-left text-ink hover:text-acento" aria-expanded={aberto} {...dado}>
        {aberto ? <ChevronDown className="w-4 h-4 shrink-0" /> : <ChevronRight className="w-4 h-4 shrink-0" />} {rotulo}
      </button>
    );
  };
  const botao = "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium border border-surface-border bg-white text-ink-muted hover:bg-surface-alt";

  return (
    <div className="space-y-3" data-relatorio-dre={p.base}>
      <div className="flex flex-wrap items-end gap-3 print:hidden" data-barra-dre>
        <EscolhaRelatorio rotulo="Filtrar período por" dado="por" valor={p.params.por} travado={p.base === "caixa"} aoEscolher={(por) => ir({ por })}
          opcoes={POR.map((valor) => ({ valor, rotulo: ROTULO_FILTRO_PERIODO[valor] }))} />
        <AnoComSetas ano={p.params.ano} ir={(ano) => ir({ ano })} />
        <EscolhaRelatorio rotulo="Periodicidade" dado="periodicidade" valor={p.params.periodicidade} aoEscolher={(periodicidade) => ir({ periodicidade })}
          opcoes={PERIODICIDADES.map((valor) => ({ valor, rotulo: ROTULO_PERIODICIDADE[valor] }))} />
        <BotaoAtualizar atualizar={() => iniciar(() => router.refresh())} carregando={carregando} />
        <label className="inline-flex items-center gap-2 text-sm text-ink h-9">
          <input type="checkbox" checked={av} onChange={(e) => setAv(e.target.checked)} data-analise-vertical /> Análise vertical
        </label>
        <label className="inline-flex items-center gap-2 text-sm text-ink h-9">
          <input type="checkbox" checked={ah} onChange={(e) => setAh(e.target.checked)} data-analise-horizontal /> Análise horizontal
        </label>
      </div>
      {p.configurar && <LinhasDreModal aberto={linhasDre} onFechar={() => setLinhasDre(false)} categorias={p.configurar.categorias} gruposDre={p.configurar.gruposDre} />}
      {p.configurar && <GruposDreModal aberto={gruposDre} onFechar={() => setGruposDre(false)} categorias={p.configurar.categorias} grupos={p.configurar.gruposDre} />}

      <MolduraRelatorio id={p.base === "competencia" ? "dre" : "visao-de-caixa"} titulo={TITULO_DRE[p.base]} grupo={p.base === "competencia" ? "DRE" : "Fluxo de caixa"} carregando={carregando}
        sub={<span className="inline-flex items-center gap-1.5" data-legenda-dre>{SUB[p.params.por]} <Dica rotulo="De onde vem cada seção" texto={AJUDA_SECOES} /></span>}
        exportar={(formato) => hrefExportarDre(p.base, p.params, formato)}
        niveis={{ tudoAberto, alternar: () => setFechados(tudoAberto ? new Set(queAbrem) : new Set()), vazio: !queAbrem.length }}
        acoes={p.configurar && (
          <>
            <button type="button" onClick={() => setLinhasDre(true)} className={botao} data-abrir-linhas-dre><ListTree className="w-4 h-4" /> {TITULO_LINHAS_DRE}</button>
            <button type="button" onClick={() => setGruposDre(true)} className={botao} data-abrir-grupos-dre><FolderTree className="w-4 h-4" /> {TITULO_GRUPOS_DRE}</button>
          </>
        )}
        pilulas={PILULAS_DRE.map((k) => <PilulaRelatorio key={k} id={k} titulo={TITULO_PILULA_DRE[k]} opcoes={p.opcoes[k]} marcados={p.params[k]} aoMudar={(v) => ir({ [k]: v })} />)}>
        {p.quantidade === 0 && <p className="sticky left-0 px-4 py-3 text-sm text-ink-muted" data-dre-vazia>Nenhum lançamento em {p.params.ano} com estes filtros.</p>}
        <table className="min-w-full text-sm" data-tabela-dre>
          <thead className={CABECALHO_PRESO}>
            <tr>
              <th className="sticky left-0 z-10 bg-surface-alt text-left px-3 py-2 max-sm:w-40 sm:min-w-[260px]">Descrição</th>
              {colunas.map((c) => (
                <Fragment key={c.i}>
                  <th className={cn("text-right px-3 py-2 border-l border-surface-border whitespace-nowrap", c.i === n && "bg-surface-alt")} {...(c.i === n && TOTAL_PRESO)} data-coluna-periodo={c.periodo}>{c.rotulo}</th>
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
                  <tr key={l.id} className="bg-surface-alt font-semibold" data-resultado-dre={l.resultado}>
                    <th scope="row" className={nome("bg-surface-alt text-ink", "pl-3 py-2")}>{l.rotulo}</th>
                    {celulas(l.valores, l.id, l.rotulo, true)}
                  </tr>
                );
              }
              const s = l.secao;
              return (
                <Fragment key={s.id}>
                  <tr className={cn("font-semibold", s.secao === "FORA" && "text-ink-muted")} data-secao-dre={s.secao}>
                    <th scope="row" className={nome("bg-white", "pl-3 py-2")}>
                      {s.grupos.length ? abre(s.id, s.rotulo, { "data-abrir-secao": s.secao }) : <span className="text-ink pl-[1.375rem] inline-block">{s.rotulo}</span>}
                    </th>
                    {celulas(s.valores, s.id, s.rotulo)}
                  </tr>
                  {!fechados.has(s.id) && s.grupos.map((g) => (
                    <Fragment key={g.id}>
                      <tr className="font-medium" data-grupo-dre={g.rotulo}>
                        <th scope="row" className={nome("bg-white", "pl-4 sm:pl-8 py-1.5")}>{abre(g.id, g.rotulo, { "data-abrir-grupo-dre": g.rotulo })}</th>
                        {celulas(g.valores, g.id, g.rotulo)}
                      </tr>
                      {!fechados.has(g.id) && g.categorias.map((c) => (
                        <tr key={c.id} data-categoria-dre={c.rotulo}>
                          <th scope="row" className={nome("bg-white font-normal text-ink-muted", "pl-8 sm:pl-[4.25rem] py-1.5")}>{c.rotulo}</th>
                          {celulas(c.valores, c.id, c.rotulo)}
                        </tr>
                      ))}
                    </Fragment>
                  ))}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </MolduraRelatorio>
      <GavetaLancamentosDoValor url={celula} onFechar={() => setCelula(null)} />
    </div>
  );
}
