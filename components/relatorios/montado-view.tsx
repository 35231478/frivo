"use client";

import { useMemo, useState, type ReactNode } from "react";
import { LinkSePode } from "@/components/ui/link-se-pode";
import { useSearchParams } from "next/navigation";
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import type { PeriodoTela } from "@/lib/periodo";
import { serieGrafico } from "@/lib/ui/tokens";
import { EditorRelatorio } from "@/components/relatorios/editor-relatorio";
import { chavePersonalizado, type PersonalizadoAberto } from "@/lib/financeiro/relatorios-personalizados";
import { BarraPeriodo } from "@/components/listagem/periodo-cards";
import { Dica } from "@/components/ui/dica";
import { paramsDoPeriodo, useNavegarRelatorio } from "@/components/relatorios/cabecalho-relatorio";
import { GraficoMensal } from "@/components/relatorios/grafico-mensal";
import { CABECALHO_PRESO, MolduraRelatorio, PRIMEIRA_PRESA } from "@/components/relatorios/moldura-relatorio";
import { FiltrarPeriodoPor, PilulasFiltro } from "@/components/relatorios/pilulas-filtro";
import { PaginacaoRelatorio } from "@/components/relatorios/paginacao-relatorio";
import { NumeroRegistros } from "@/components/relatorios/numero-registros";
import {
  dataCurta, filtrosParaUrl, mesCurto, receitaParaUrl, type Campo, type ColunaMontada, type FiltroMontado, type LinhaMontada,
  type QuadroMontado, type Receita,
} from "@/lib/relatorios/montador";
import { API_MONTADO, ROTULO_BASE, URL_MONTADO, type ModeloRelatorio } from "@/lib/relatorios/modelos";
import { corDoDestaque, numeroFormatado } from "@/lib/relatorios/formato";
import type { Base } from "@/lib/relatorios/fontes";
import { hrefDosRegistros, medidaAbreRegistros, SEPARADOR_NIVEL } from "@/lib/relatorios/registros";
import { SemResultado } from "@/components/ui/sem-dado";

export interface MontadoViewProps {
  modelo: ModeloRelatorio;
  base: Base;
  campos: Campo[];
  receita: Receita;
  periodo: PeriodoTela;
  filtros: FiltroMontado[];
  quadro: QuadroMontado;
  avisos: string[];
  pagina: { pagina: number; porPagina: number; total: number };
  /** O relatório personalizado aberto: o nome no título e quem pode gravar */
  personalizado?: PersonalizadoAberto | null;
  editando?: boolean;
}

/** O valor de uma célula como a tela mostra */
export function textoDaCelula(v: string | number | null, tipo: ColunaMontada["tipo"], formato?: ColunaMontada["formato"]): string {
  if (v === null || v === "") return "";
  if (typeof v === "string") return tipo === "data" ? dataCurta(v) : tipo === "mes" ? mesCurto(v) : v;
  if (formato && (tipo === "valor" || tipo === "numero" || tipo === "percentual")) return numeroFormatado(v, tipo, formato);
  if (tipo === "percentual") return `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
  if (tipo === "numero") return v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
  return valorSemMoeda(v);
}
/** O destaque do Formatar: a cor do texto e do fundo (não só a cor da letra) */
const COR_DESTAQUE = { vermelho: "bg-atrasado-claro text-atrasado-texto", verde: "bg-ok-claro text-ok-texto", amarelo: "bg-atencao-claro text-atencao-texto" } as const;
const ehTexto = (c: ColunaMontada) => c.tipo === "texto" || c.tipo === "data" || c.tipo === "mes";
const todasAsChaves = (linhas: readonly LinhaMontada[]): string[] => linhas.flatMap((l) => (l.filhas ? [l.chave, ...todasAsChaves(l.filhas)] : []));
const celula = "px-3 py-2 border-l border-surface-border whitespace-nowrap";

/**
 * Um relatório do montador (lib/relatorios/montador.ts): o período, os jeitos de agrupar, as pílulas, o gráfico e a tabela
 * com os níveis que abrem e fecham, a primeira coluna presa e o total no fim. Clicar no título de uma coluna ordena.
 */
export function MontadoView({ modelo, base, campos, receita, periodo, filtros, quadro, avisos, pagina, personalizado = null, editando = false }: MontadoViewProps) {
  const navegar = useNavegarRelatorio(URL_MONTADO);
  const sp = useSearchParams();
  const nome = personalizado?.nome ?? modelo.nome;
  const [abertos, setAbertos] = useState<ReadonlySet<string>>(new Set());
  const chaves = useMemo(() => todasAsChaves(quadro.linhas), [quadro.linhas]);
  const tudoAberto = chaves.length > 0 && chaves.every((c) => abertos.has(c));
  const agrupado = quadro.titulos.length > 0;
  const lancamentos = modelo.fonte === "lancamentos";
  const parametros: Record<string, string | null | undefined> = {
    modelo: modelo.id, ...(lancamentos && base !== "vencimento" && { base }), ...paramsDoPeriodo(periodo), ...receitaParaUrl(receita, modelo.receita),
    ...filtrosParaUrl(filtros), personalizado: personalizado?.id,
  };
  const hrefEdicao = () => { const q = new URLSearchParams(sp?.toString() ?? ""); q.set("modelo", modelo.id); q.set("editar", "1"); return `${URL_MONTADO}?${q.toString()}`; };
  const exportar = (formato: string) => {
    const q = new URLSearchParams({ formato });
    for (const [k, v] of Object.entries(parametros)) if (v !== null && v !== undefined && (v !== "" || k === "coluna")) q.set(k, v);
    return `${API_MONTADO}?${q.toString()}`;
  };
  const alternar = (chave: string) => setAbertos((a) => { const n = new Set(a); if (n.has(chave)) n.delete(chave); else n.add(chave); return n; });
  const agrupamento = modelo.agrupamentos?.find((a) => a.linhas.join() === receita.linhas.join())?.id ?? "";
  const ordenavel = (id: string) => campos.some((c) => c.id === id && (c.papel === "medida" ? !receita.colunaPor : !agrupado || receita.linhas[0] === id));
  const ordenar = (id: string, primeira: "asc" | "desc") => {
    const atual = receita.ordem?.campo === id ? receita.ordem.dir : null;
    navegar({ ordem: `${id}:${atual === null ? primeira : atual === "asc" ? "desc" : "asc"}` });
  };

  const titulo = (c: { id: string; titulo: string; ajuda?: string }, numero: boolean): ReactNode => {
    const dir = receita.ordem?.campo === c.id ? receita.ordem.dir : null;
    return (
      <span className={cn("inline-flex items-center gap-1", numero && "justify-end")}>
        {ordenavel(c.id)
          ? (
            <button type="button" onClick={() => ordenar(c.id, numero ? "desc" : "asc")} className="inline-flex items-center gap-1 hover:text-ink" data-ordenar={c.id}>
              {c.titulo}{dir && (dir === "asc" ? <ArrowUp className="w-3 h-3" aria-hidden /> : <ArrowDown className="w-3 h-3" aria-hidden />)}
            </button>
          ) : c.titulo}
        {c.ajuda && <Dica texto={c.ajuda} />}
      </span>
    );
  };
  const ariaOrdem = (id: string) => (receita.ordem?.campo === id ? { "aria-sort": receita.ordem.dir === "asc" ? "ascending" as const : "descending" as const } : {});

  /** Os registros de um número: a linha (o caminho dos níveis) e, com os meses em colunas, a coluna. Na lista, não há o que abrir */
  const medidaPor = receita.colunaPor ? receita.colunas.find((id) => campos.some((c) => c.id === id && c.papel === "medida")) : undefined;
  const registrosDe = (l: { chave: string; nivel: number } | null, coluna: string, valor: number): string | null => {
    const medida = receita.colunaPor ? medidaPor : coluna;
    if (!agrupado || !medida || !medidaAbreRegistros(modelo.fonte, medida) || (l && l.nivel >= receita.linhas.length) || coluna === "por:outros") return null;
    const niveis = l ? l.chave.split(SEPARADOR_NIVEL).map((k, i) => [receita.linhas[i], k]) : [];
    const daColuna = coluna.startsWith("por:") ? [[receita.colunaPor!, coluna.slice(4)]] : [];
    return hrefDosRegistros({ fonte: modelo.fonte, periodo, base, filtros, fixos: modelo.fixos, campos: Object.fromEntries([...niveis, ...daColuna]), medida, valor });
  };

  const valores = (l: { chave?: string; nivel?: number; celulas: (string | number | null)[]; href?: string | null }, desde: number, total = false) => quadro.colunas.slice(desde).map((c, i) => {
    const v = l.celulas[i + desde], destaque = total ? null : corDoDestaque(v, c.formato);
    return (
      <td key={c.id} className={cn(celula, ehTexto(c) ? "text-left max-w-[18rem] truncate" : "text-right tabular-nums", typeof v === "number" && v < 0 && "text-atrasado", destaque && cn("font-medium", COR_DESTAQUE[destaque]))}
        title={typeof v === "string" && c.tipo === "texto" && v.length > 28 ? v : undefined} data-coluna={c.id} data-destaque={destaque ?? undefined}>
        {typeof v === "number"
          ? <NumeroRegistros href={registrosDe(total ? null : { chave: l.chave ?? "", nivel: l.nivel ?? 0 }, c.id, v)} valor={v} texto={textoDaCelula(v, c.tipo, c.formato)} />
          : textoDaCelula(v, c.tipo, c.formato)}
      </td>
    );
  });

  const corpo: ReactNode[] = [];
  const andar = (linhas: readonly LinhaMontada[]) => {
    for (const l of linhas) {
      const aberta = abertos.has(l.chave);
      const rotulo = agrupado ? l.rotulo : textoDaCelula(l.celulas[0], quadro.colunas[0]?.tipo ?? "texto");
      corpo.push(
        <tr key={l.chave} className={cn("border-t border-surface-border", l.filhas && l.nivel === 0 ? "bg-white font-medium" : "bg-white", "hover:bg-surface-alt/40")} data-linha-montada={l.nivel}>
          <th scope="row" className={cn(PRIMEIRA_PRESA, "bg-white px-3 py-2 text-left align-top", l.filhas && l.nivel === 0 ? "font-medium text-ink" : "font-normal text-ink", agrupado && "max-w-[11rem] sm:max-w-none")}
            style={l.nivel ? { paddingLeft: `${12 + l.nivel * 18}px` } : undefined}>
            {l.filhas ? (
              <button type="button" onClick={() => alternar(l.chave)} aria-expanded={aberta} className="inline-flex items-start gap-1 text-left hover:text-acento" data-abrir-linha>
                {aberta ? <ChevronDown className="w-4 h-4 mt-0.5 shrink-0" aria-hidden /> : <ChevronRight className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />}
                {rotulo}
              </button>
            ) : l.href ? <LinkSePode prefetch={false} href={l.href} className="text-primary-700 hover:underline whitespace-nowrap">{rotulo || "Abrir"}</LinkSePode> : rotulo}
          </th>
          {valores(l, agrupado ? 0 : 1)}
        </tr>,
      );
      if (l.filhas && aberta) andar(l.filhas);
    }
  };
  andar(quadro.linhas);

  const g = quadro.grafico;
  const cores = [serieGrafico.serie1, serieGrafico.serie2];
  const pilulas = filtros.length > 0 && <PilulasFiltro filtros={filtros} navegar={navegar} />;
  const primeira = agrupado ? { id: receita.linhas[0], titulo: quadro.titulos.join(" › ") } : quadro.colunas[0];

  return (
    <div className="space-y-3" data-relatorio-montado={modelo.id}>
      <div className="card px-4 py-3 flex flex-wrap items-end gap-3">
        <BarraPeriodo atualizar periodo={periodo} navegar={(m) => navegar(m)} permitirTodos rotulo={lancamentos ? ROTULO_BASE[base] : modelo.rotuloPeriodo ?? "Competência"} />
        {lancamentos && <FiltrarPeriodoPor base={base} padrao="vencimento" navegar={navegar} />}
        {modelo.agrupamentos && (
          <label className="flex flex-col gap-1 text-xs text-ink-muted">
            Agrupar por
            <select className="h-9 rounded-lg border border-surface-border bg-white px-2 text-sm text-ink w-56" value={agrupamento} data-agrupar-por
              onChange={(e) => { const a = modelo.agrupamentos!.find((x) => x.id === e.target.value)!; navegar({ linhas: a.linhas.join() === modelo.receita.linhas.join() ? null : a.linhas.join(","), ordem: null }); }}>
              {!agrupamento && <option value="">Personalizado</option>}
              {modelo.agrupamentos.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
            </select>
          </label>
        )}
      </div>

      {editando && <EditorRelatorio campos={campos} receita={receita} padrao={modelo.receita} personalizado={personalizado} nome={nome} />}

      <MolduraRelatorio id={modelo.id} titulo={nome} grupo={personalizado ? "Personalizado" : modelo.grupo} sub={personalizado ? modelo.nome : modelo.sub}
        editar={editando ? false : hrefEdicao()} estrela={personalizado ? chavePersonalizado(personalizado.id) : undefined} acoes={modelo.ajuda ? <Dica texto={modelo.ajuda} /> : undefined}
        exportar={exportar} pilulas={pilulas || undefined}
        niveis={chaves.length ? { tudoAberto, alternar: () => setAbertos(new Set(tudoAberto ? [] : chaves)) } : undefined}
        grafico={g && (
          <>
            <GraficoMensal tipo={g.tipo} titulo={nome} numero={quadro.colunas.find((c) => c.id === g.series[0].id)?.tipo === "numero"}
              meses={g.pontos.map((p, i) => ({ mes: String(i), rotulo: /^\d{2}\/\d{2}\/\d{4}$/.test(p.rotulo) ? p.rotulo.slice(0, 5) : p.rotulo }))}
              series={g.series.map((s, i) => ({ id: s.id, nome: s.titulo, cor: cores[i], valores: g.pontos.map((p) => p.valores[i]) }))} />
            {g.cortado > 0 && <p className="text-xs text-ink-muted text-center mt-1" data-grafico-cortado>Os {g.pontos.length} primeiros de {g.pontos.length + g.cortado}.</p>}
          </>
        )}>
        {quadro.registros === 0 ? (
          <SemResultado periodo frase="Nenhum registro no período." data-vazio />
        ) : (
          <table className="min-w-full text-sm">
            <thead className={CABECALHO_PRESO}>
              <tr>
                <th scope="col" className={cn(PRIMEIRA_PRESA, "bg-surface-alt px-3 py-2 text-left whitespace-nowrap")} {...ariaOrdem(primeira.id)}>{titulo(primeira, false)}</th>
                {quadro.colunas.slice(agrupado ? 0 : 1).map((c) => (
                  <th key={c.id} scope="col" className={cn(celula, ehTexto(c) ? "text-left" : "text-right")} {...ariaOrdem(c.id)}>{titulo(c, !ehTexto(c))}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {corpo}
              {quadro.total && (
                <tr className="border-t-2 border-surface-border bg-surface-alt font-semibold" data-linha-montada="total">
                  <th scope="row" className={cn(PRIMEIRA_PRESA, "bg-surface-alt px-3 py-2 text-left text-ink")}>Total{!agrupado && ` (${quadro.registros.toLocaleString("pt-BR")})`}</th>
                  {valores({ celulas: quadro.total }, agrupado ? 0 : 1, true)}
                </tr>
              )}
            </tbody>
          </table>
        )}
      </MolduraRelatorio>
      {avisos.map((a) => <p key={a} className="text-sm text-ink-muted px-1" data-aviso-montado>{a}</p>)}
      <PaginacaoRelatorio total={pagina.total} pagina={pagina.pagina} porPagina={pagina.porPagina} rotulo={agrupado ? "linhas" : "registros"} />
    </div>
  );
}
