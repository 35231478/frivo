"use client";

import { Fragment, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronRight, Settings2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import { chaveHojeBR } from "@/lib/fuso";
import { analiseHorizontal, analiseVertical, type BaseDre, type LinhaEstruturaDre, type ValoresDre } from "@/lib/financeiro/dre";
import {
  PERIODICIDADES, PILULAS_DRE, ROTULO_PERIODICIDADE, TITULO_PILULA_DRE, hrefCelulaDre, hrefDreFiltrada, hrefExportarDre, tituloColunaDre, tituloTotalDre,
  type ColunaDre, type ColunaPeriodo, type OpcoesFiltroDre, type ParamsDre,
} from "@/lib/financeiro/dre-filtros";
import { TITULO_DRE } from "@/lib/financeiro/dre-exportar";
import { TITULO_CONFIGURAR, URL_CONFIGURAR } from "@/lib/financeiro/dre-config";
import { ROTULO_FILTRO_PERIODO, rotuloMes, type FiltroPeriodo } from "@/lib/financeiro/relacao-contas";
import { EngrenagemNivel } from "@/components/financeiro/relacao-contas-view";
import { CABECALHO_PRESO, MolduraRelatorio, PRIMEIRA_PRESA, PilulaRelatorio, TOTAL_PRESO } from "@/components/relatorios/moldura-relatorio";
import { AnoComSetas, BotaoAtualizar, EscolhaRelatorio, MesOuAnoComSetas } from "@/components/relatorios/periodo-ano";
import { GavetaLancamentosDoValor, ValorClicavel } from "@/components/relatorios/lancamentos-valor";
import { Dica } from "@/components/ui/dica";

export interface DreViewProps {
  base: BaseDre;
  /** Na DRE do ano, o total de cada linha no ano anterior (a análise horizontal do Total) */
  anoAnterior?: Record<string, number>;
  params: ParamsDre;
  /** Os períodos com movimento; o total do ano vai no fim de cada linha */
  colunas: ColunaPeriodo[];
  linhas: LinhaEstruturaDre[];
  receitaBruta: ValoresDre;
  quantidade: number;
  opcoes: OpcoesFiltroDre;
  /** Na DRE de um mês, o valor de cada linha no mês anterior (a análise horizontal) */
  anterior?: Record<string, number>;
  /** Quem edita o plano de categorias abre Configurar DRE */
  configurar?: boolean;
}

/** Os rótulos da barra: o período já se explica (fica só para o leitor de tela) e, no computador, os outros vão para o lado do campo */
const ROTULOS_DA_BARRA = cn(
  "[&_[data-rotulo-ano]]:sr-only",
  "xl:[&_label]:flex xl:[&_label]:items-center xl:[&_label]:gap-2 xl:[&_label]:space-y-0",
);

/** O que cada data mostra, numa linha */
const SUB: Record<FiltroPeriodo, string> = {
  competencia: "O resultado pela data de competência, com o rateio das contas.",
  vencimento: "O resultado pela data de vencimento, com as contas pagas e em aberto.",
  baixa: "O resultado pelo que entrou e saiu das contas, na data da baixa.",
};
const AJUDA_SECOES =
  "A linha de cada valor é a escolhida em Configurar, na categoria ou no grupo. Sem escolha, vem do código do grupo no plano (3.01, 4.01…). Categoria sem grupo entra em Outras receitas ou Outras despesas não operacionais.";

const pct = (v: number | null) => (v === null ? "—" : `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`);
const POR: readonly FiltroPeriodo[] = ["competencia", "vencimento", "baixa"];
/** A coluna `b` é o período logo depois da `a` (só os períodos com movimento aparecem) */
const seguidas = (a: ColunaPeriodo, b: ColunaPeriodo) => new Date(`${a.ate}T00:00:00Z`).getTime() + 86_400_000 === new Date(`${b.de}T00:00:00Z`).getTime();

/**
 * DRE Gerencial e Visão de caixa (lib/financeiro/dre.ts): o mês ou o ano (a Visão de caixa, só o ano), a data e a periodicidade em cima; as pílulas de filtro; a
 * tabela com todos os níveis abertos. Cada valor abre os lançamentos que o formam.
 */
export function DreView(p: DreViewProps) {
  const router = useRouter();
  const [carregando, iniciar] = useTransition();
  const [av, setAv] = useState(false);
  const [ah, setAh] = useState(false);
  const [fechados, setFechados] = useState<Set<string>>(new Set());
  const [maisFiltros, setMaisFiltros] = useState(false);
  // Celular: cabem dois períodos ao lado da primeira coluna. A tabela abre no de hoje, não no primeiro do ano
  const tela = useRef<HTMLDivElement>(null);
  const periodoDeHoje = p.colunas.find((c) => c.de <= chaveHojeBR() && chaveHojeBR() <= c.ate)?.de;
  useEffect(() => {
    if (!periodoDeHoje || !window.matchMedia("(max-width: 767.98px)").matches) return;
    const rolagem = tela.current?.querySelector<HTMLElement>("[data-rolagem-relatorio]");
    const coluna = rolagem?.querySelector<HTMLElement>(`[data-coluna-periodo="${periodoDeHoje}"]`);
    const primeira = rolagem?.querySelector<HTMLElement>("thead th");
    if (rolagem && coluna && primeira) rolagem.scrollLeft = coluna.offsetLeft - primeira.offsetWidth;
  }, [periodoDeHoje]);
  const [celula, setCelula] = useState<string | null>(null);
  const ir = (m: Partial<ParamsDre>) => iniciar(() => router.push(hrefDreFiltrada(p.base, { ...p.params, ...m })));
  const alternar = (k: string) => setFechados((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  /** O Total do ano contra o ano anterior: o percentual e, embaixo, o valor de lá */
  const sobreAnoAnterior = (valor: number, id: string) => {
    const la = p.anoAnterior?.[id];
    if (!la) return "—";
    return <>{pct(analiseHorizontal(valor, la))}<span className="block text-[11px]" data-total-ano-anterior>{valorSemMoeda(la)}</span></>;
  };
  const secoes = p.linhas.flatMap((l) => (l.tipo === "secao" ? [l.secao] : []));
  const queAbrem = [...secoes.filter((s) => s.grupos.length).map((s) => s.id), ...secoes.flatMap((s) => s.grupos.map((g) => g.id))];
  const tudoAberto = !queAbrem.some((id) => fechados.has(id));
  const n = p.colunas.length;
  const { mes } = p.params;
  const colunas = [...p.colunas.map((c, i) => ({ i, rotulo: c.rotulo, periodo: c.de })), { i: n, rotulo: tituloTotalDre(p.params), periodo: "total" }];

  /** A coluna do período anterior: a da esquerda ou, do mais novo ao mais antigo, a da direita */
  const antes = (i: number) => p.colunas.findIndex((c) => seguidas(c, p.colunas[i]));
  const variacao = (valores: ValoresDre, id: string, i: number) => {
    if (mes) return pct(analiseHorizontal(valores[i], p.anterior?.[id] ?? 0));
    return antes(i) >= 0 ? pct(analiseHorizontal(valores[i], valores[antes(i)])) : "—";
  };
  const celulas = (valores: ValoresDre, id: string, rotulo: string, destaque?: boolean) => colunas.map((c) => (
    <Fragment key={`${id}-${c.i}`}>
      <td className={cn("px-3 max-sm:px-2 py-1.5 sm:py-1 text-right tabular-nums whitespace-nowrap border-l border-surface-border", destaque && valores[c.i] < 0 && "text-atrasado", c.i === n && "bg-surface-alt")} {...(c.i === n && TOTAL_PRESO)}
        data-periodo={c.periodo} data-valor-dre>
        <ValorClicavel valor={valores[c.i]} texto={valorSemMoeda(valores[c.i])} rotulo={`${rotulo}, ${c.rotulo}`} onAbrir={() => setCelula(hrefCelulaDre(p.base, p.params, id, c.periodo))} />
      </td>
      {av && <td className="px-2 py-1.5 sm:py-1 text-right tabular-nums whitespace-nowrap text-xs text-ink-muted" data-av>{pct(analiseVertical(valores[c.i], p.receitaBruta[c.i]))}</td>}
      {ah && (
        <td className="px-2 py-1.5 sm:py-1 text-right tabular-nums whitespace-nowrap text-xs text-ink-muted" data-ah>
          {c.i < n ? variacao(valores, id, c.i) : sobreAnoAnterior(valores[n], id)}
        </td>
      )}
    </Fragment>
  ));
  const nome = (fundo: string, recuo: string) => cn(PRIMEIRA_PRESA, fundo, recuo, "text-left pr-3 max-sm:pr-2 font-[inherit] max-sm:max-w-40 max-sm:text-xs sm:whitespace-nowrap", mes && "max-sm:max-w-44");
  const abre = (id: string, rotulo: string, dado: Record<string, string>) => {
    const aberto = !fechados.has(id);
    return (
      <button type="button" onClick={() => alternar(id)} className="inline-flex items-center gap-1.5 text-left text-ink hover:text-acento" aria-expanded={aberto} {...dado}>
        {aberto ? <ChevronDown className="w-4 h-4 shrink-0" /> : <ChevronRight className="w-4 h-4 shrink-0" />} {rotulo}
      </button>
    );
  };
  /** A engrenagem do título: a ordem e a lista de valores, como na Relação de contas */
  const engrenagem = (k: ColunaDre, textos: readonly [string, string], ordem: "az" | "za", aoOrdenar: (o: "az" | "za") => Partial<ParamsDre>) => {
    const marcados = p.params[k];
    const titulo = tituloColunaDre(k, p.base, p.params);
    return (
      <span className="inline-flex items-center gap-0.5 whitespace-nowrap" data-titulo-coluna={k}>
        {titulo}
        <EngrenagemNivel nivel={k} titulo={titulo} opcoes={p.opcoes[k]} ordem={ordem} textoOrdem={textos}
          ocultos={marcados ? p.opcoes[k].map((o) => o.valor).filter((v) => !marcados.includes(v)) : []}
          aoAplicar={(r) => ir({ [k]: r.ocultos.length ? p.opcoes[k].map((o) => o.valor).filter((v) => !r.ocultos.includes(v)) : null, ...aoOrdenar(r.ordem) })} />
      </span>
    );
  };

  return (
    <div ref={tela} className="space-y-3" data-relatorio-dre={p.base}>
      <div className={cn("flex flex-wrap items-end gap-3 max-md:gap-x-1.5 max-md:gap-y-2 print:hidden", ROTULOS_DA_BARRA, !maisFiltros && "max-md:[&_[data-filtro-extra]]:hidden")} data-barra-dre>
        <div className="contents" data-filtro-extra>
        <EscolhaRelatorio rotulo="Filtrar período por" dado="por" valor={p.params.por} travado={p.base === "caixa"} aoEscolher={(por) => ir({ por })}
          opcoes={POR.map((valor) => ({ valor, rotulo: ROTULO_FILTRO_PERIODO[valor] }))} />
        </div>
        {p.base === "competencia"
          ? <MesOuAnoComSetas ano={p.params.ano} mes={mes} ir={(v) => ir({ ...v, ...(!!v.mes !== !!mes && { meses: null }) })} />
          : <AnoComSetas ano={p.params.ano} ir={(ano) => ir({ ano })} />}
        <div className="contents" data-filtro-extra>
        {!mes && <EscolhaRelatorio rotulo="Periodicidade" dado="periodicidade" valor={p.params.periodicidade} aoEscolher={(periodicidade) => ir({ periodicidade, meses: null })}
          opcoes={PERIODICIDADES.map((valor) => ({ valor, rotulo: ROTULO_PERIODICIDADE[valor] }))} />}
        </div>
        <BotaoAtualizar atualizar={() => iniciar(() => router.refresh())} carregando={carregando} />
        <button type="button" onClick={() => setMaisFiltros((v) => !v)} aria-expanded={maisFiltros} data-mais-filtros-dre
          className="md:hidden inline-flex items-center gap-1.5 min-h-11 px-3 rounded-lg border border-surface-border bg-white text-sm font-semibold text-ink">
          Mais filtros <ChevronDown className={cn("w-4 h-4", maisFiltros && "rotate-180")} aria-hidden />
        </button>
        <div className="contents" data-filtro-extra>
        <label className="inline-flex items-center gap-2 text-sm text-ink h-9 max-lg:min-h-11">
          <input type="checkbox" checked={av} onChange={(e) => setAv(e.target.checked)} data-analise-vertical /> Análise vertical
        </label>
        <label className="inline-flex items-center gap-2 text-sm text-ink h-9 max-lg:min-h-11">
          <input type="checkbox" checked={ah} onChange={(e) => setAh(e.target.checked)} data-analise-horizontal /> Análise horizontal
        </label>
        </div>
      </div>

      <MolduraRelatorio id={p.base === "competencia" ? "dre" : "visao-de-caixa"} compacto titulo={TITULO_DRE[p.base]} grupo={p.base === "competencia" ? "DRE" : "Visão de caixa"} carregando={carregando}
        sub={<span className="inline-flex items-center gap-1.5" data-legenda-dre>{SUB[p.params.por]} <Dica rotulo="De onde vem cada seção" texto={AJUDA_SECOES} /></span>}
        exportar={(formato) => hrefExportarDre(p.base, p.params, formato)}
        niveis={{ tudoAberto, alternar: () => setFechados(tudoAberto ? new Set(queAbrem) : new Set()), vazio: !queAbrem.length }}
        acoes={p.configurar && (
          <Link prefetch={false} href={URL_CONFIGURAR[p.base]} data-configurar-relatorio
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium border border-surface-border bg-white text-ink-muted hover:bg-surface-alt">
            <Settings2 className="w-4 h-4" /> {TITULO_CONFIGURAR[p.base]}
          </Link>
        )}
        pilulas={PILULAS_DRE.map((k) => <PilulaRelatorio key={k} id={k} titulo={TITULO_PILULA_DRE[k]} opcoes={p.opcoes[k]} marcados={p.params[k]} aoMudar={(v) => ir({ [k]: v })} />)}>
        {p.quantidade === 0 && <p className="sticky left-0 px-4 py-3 text-sm text-ink-muted" data-dre-vazia>Nenhum lançamento em {mes ? rotuloMes(mes) : p.params.ano} com estes filtros.</p>}
        <table className="min-w-full text-sm" data-tabela-dre>
          <thead className={CABECALHO_PRESO}>
            <tr>
              <th className="sticky left-0 z-10 bg-surface-alt text-left px-3 py-2 max-sm:!min-w-40 sm:min-w-[260px]">
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  {engrenagem("linhas", ["Da primeira à última linha", "Da última à primeira linha"], p.params.ordemLinha ?? "az", (ordemLinha) => ({ ordemLinha }))}
                  {engrenagem("categorias", ["De A a Z", "Do maior ao menor valor"], p.params.ordemCategoria === "valor" ? "za" : "az", (o) => ({ ordemCategoria: o === "za" ? "valor" : "az" }))}
                  {!mes && engrenagem("meses", ["Do mais antigo ao mais novo", "Do mais novo ao mais antigo"], p.params.ordemMes ?? "az", (ordemMes) => ({ ordemMes }))}
                </span>
              </th>
              {colunas.map((c) => (
                <Fragment key={c.i}>
                  <th className={cn("text-right px-3 py-2 border-l border-surface-border whitespace-nowrap", c.i === n && "bg-surface-alt")} {...(c.i === n && TOTAL_PRESO)} data-coluna-periodo={c.periodo}>{c.rotulo}</th>
                  {av && <th className="text-right font-medium px-2 py-2 whitespace-nowrap">AV%</th>}
                  {ah && <th className="text-right font-medium px-2 py-2 whitespace-nowrap">{c.i === n && p.anoAnterior ? `AH% ${p.params.ano - 1}` : "AH%"}</th>}
                </Fragment>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-surface-border">
            {p.linhas.map((l) => {
              if (l.tipo === "resultado") {
                return (
                  <tr key={l.id} className="bg-surface-alt font-semibold" data-resultado-dre={l.resultado}>
                    <th scope="row" className={nome("bg-surface-alt text-ink", "pl-3 py-1.5 sm:py-1")}>{l.rotulo}</th>
                    {celulas(l.valores, l.id, l.rotulo, true)}
                  </tr>
                );
              }
              const s = l.secao;
              return (
                <Fragment key={s.id}>
                  <tr className={cn("font-semibold", s.secao === "FORA" && "text-ink-muted")} data-secao-dre={s.secao}>
                    <th scope="row" className={nome("bg-white", "pl-3 py-1.5 sm:py-1")}>
                      {s.grupos.length ? abre(s.id, s.rotulo, { "data-abrir-secao": s.secao }) : <span className="text-ink pl-[1.375rem] inline-block">{s.rotulo}</span>}
                    </th>
                    {celulas(s.valores, s.id, s.rotulo)}
                  </tr>
                  {!fechados.has(s.id) && s.grupos.map((g) => (
                    <Fragment key={g.id}>
                      <tr className="font-medium" data-grupo-dre={g.rotulo}>
                        <th scope="row" className={nome("bg-white", "pl-4 sm:pl-8 py-1.5 sm:py-1")}>{abre(g.id, g.rotulo, { "data-abrir-grupo-dre": g.rotulo })}</th>
                        {celulas(g.valores, g.id, g.rotulo)}
                      </tr>
                      {!fechados.has(g.id) && g.categorias.map((c) => (
                        <tr key={c.id} {...(c.vazia ? { "data-sem-lancamentos-dre": "" } : { "data-categoria-dre": c.rotulo })}>
                          <th scope="row" className={nome("bg-white font-normal text-ink-muted", "pl-8 sm:pl-[4.25rem] py-1.5 sm:py-1")}>{c.rotulo}</th>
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
