"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, ChevronsDownUp, ChevronsUpDown, FileSpreadsheet, FileText, Maximize2, Minimize2,
  Printer, RotateCw, Search, Settings, Upload,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { QUADRO_NA_TELA_TODA, ehCelular, useTelaCheiaCelular } from "@/components/relatorios/quadro-relatorio";
import { URL_RELATORIOS } from "@/lib/financeiro/relatorios";
import {
  chavesQueAbrem, CHIPS, COLUNAS_VALOR, FILTROS_PERIODO, hrefExportarRelacao, hrefRelacaoContas, LADOS, mesMais, ROTULO_FILTRO_PERIODO, ROTULO_LADO,
  rotuloDoChip, rotuloMes, TITULO_CHIP, TITULO_NIVEL_DATA, TITULO_RELACAO_CONTAS, valorBr,
  type FiltroPeriodo, type Lado, type NoRelacao, type OpcaoChip, type Ordem, type ParamsRelacao, type Relacao, type ValoresRelacao,
} from "@/lib/financeiro/relacao-contas";
import { TituloComEstrela } from "@/components/financeiro/estrela-relatorio";
import { AcessarOutroRelatorio } from "@/components/relatorios/acessar-outro";
import { rolagemMoveAncora } from "@/lib/ui/flutuante";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";

export interface RelacaoContasViewProps {
  relacao: Relacao;
  params: ParamsRelacao;
  /** Os lados que a pessoa pode ver (a permissão de cada lista) */
  permitidos: Lado[];
  /** AAAA-MM-DD de hoje (Brasília) */
  hoje: string;
}

/** Uma célula de nível na linha: o nó que ela mostra (null = em branco, o nível de cima já apareceu) */
interface Linha { chave: string; celulas: (NoRelacao | null)[]; valores: ValoresRelacao }

const TITULOS_NIVEL = (filtro: FiltroPeriodo) => [TITULO_NIVEL_DATA[filtro], "Descrição da parcela", "Nome do cliente ou fornecedor"];

/**
 * A Relação de contas a receber/pagar (prints r01 a r06 do CA): "Filtrar período por" e o mês com as setas no topo; no
 * quadro, o título, a volta para os relatórios, os botões Expandir/Recolher tudo e tela cheia, o chip "A pagar ou a
 * receber" e a tabela dinâmica. Abrir um nível mostra a coluna do nível seguinte (como o CA): a linha aberta dá lugar às
 * de baixo, com o rótulo dela só na primeira.
 */
export function RelacaoContasView({ relacao, params, permitidos, hoje }: RelacaoContasViewProps) {
  const router = useRouter();
  const [carregando, iniciar] = useTransition();
  const [abertos, setAbertos] = useState<Set<string>>(() => new Set());
  const [telaCheia, setTelaCheia] = useState(false);
  // No celular a tela cheia é uma camada da página: o iPhone não tem a do navegador, e o botão não fazia nada
  const { quadro, cheia: cheiaCelular, alternar: alternarCelular } = useTelaCheiaCelular<HTMLElement>();
  const naTelaToda = telaCheia || cheiaCelular;
  const ir = (p: Partial<ParamsRelacao>) => iniciar(() => router.push(hrefRelacaoContas({ ...params, ...p }, hoje)));

  // Novo filtro, novo relatório: tudo recolhido
  // (a engrenagem de um nível não recolhe: os nós abertos continuam com a mesma chave)
  const chaveDados = [params.mes, params.filtro, params.lados.join(","), ...CHIPS.map((c) => params[c]?.join(",") ?? "")].join("|");
  // A engrenagem de um nível: a ordem e os valores tirados dele (os outros níveis ficam)
  const aplicarNivel = (i: number, r: { ordem: Ordem; ocultos: string[] }) => ir({
    ordem: [0, 1, 2].map((n) => (n === i ? r.ordem : params.ordem?.[n] ?? "az")),
    ocultos: [0, 1, 2].map((n) => (n === i ? r.ocultos : params.ocultos?.[n] ?? [])),
  });
  useEffect(() => { setAbertos(new Set()); }, [chaveDados]);
  useEffect(() => {
    const aoMudar = () => setTelaCheia(document.fullscreenElement === quadro.current && !!quadro.current);
    // Esc sai da tela cheia (o navegador nem sempre faz isso sozinho); antes, fecha o que estiver aberto por cima
    // (o menu Exportar para o Esc na captura; uma lista de chip ou de nível, ou uma dica, fica com este Esc)
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || document.fullscreenElement !== quadro.current) return;
      if (document.querySelector("[data-painel-chip], [data-dica-texto]:not([hidden])")) return;
      void document.exitFullscreen();
    };
    document.addEventListener("fullscreenchange", aoMudar);
    window.addEventListener("keydown", tecla);
    return () => { document.removeEventListener("fullscreenchange", aoMudar); window.removeEventListener("keydown", tecla); };
  }, [quadro]);

  const todasQueAbrem = useMemo(() => chavesQueAbrem(relacao.linhas), [relacao]);
  const tudoAberto = todasQueAbrem.length > 0 && todasQueAbrem.every((k) => abertos.has(k));
  const alternar = (k: string) => setAbertos((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  const linhas = useMemo(() => {
    const achatar = (nos: NoRelacao[], cabeca: (NoRelacao | null)[]): Linha[] => nos.flatMap((n, i) => {
      const antes = i === 0 ? cabeca : cabeca.map(() => null);
      if (n.filhos.length && abertos.has(n.chave)) return achatar(n.filhos, [...antes, n]);
      return [{ chave: n.chave, celulas: [...antes, n], valores: n.valores }];
    });
    return achatar(relacao.linhas, []);
  }, [relacao, abertos]);
  // Um nível com ordem ou filtro aplicado mantém o título e a engrenagem, mesmo sem linha aberta nele:
  // sem isso, filtrar tudo de um nível tiraria da tela o único jeito de desfazer.
  const ativos = [0, 1, 2].filter((i) => params.ordem?.[i] === "za" || (params.ocultos?.[i]?.length ?? 0) > 0);
  const niveis = Math.max(1, ...linhas.map((l) => l.celulas.length), ...ativos.map((i) => i + 1));
  const titulos = TITULOS_NIVEL(params.filtro).slice(0, niveis);

  const telaCheiaAlternar = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else if (ehCelular()) alternarCelular();
    else void quadro.current?.requestFullscreen?.();
  };
  const icone = "p-2 rounded-lg text-primary-700 hover:bg-surface-alt disabled:opacity-40 disabled:pointer-events-none";

  return (
    <div className="space-y-3">
      <div className="flex items-end gap-3 flex-wrap" data-topo-relacao>
        <label className="text-xs text-ink-muted space-y-1">
          <span className="block">Filtrar período por</span>
          <select value={params.filtro} onChange={(e) => ir({ filtro: e.target.value as FiltroPeriodo })} className="input-base py-2 pr-8 text-sm text-ink" data-filtrar-periodo>
            {FILTROS_PERIODO.map((f) => <option key={f} value={f}>{ROTULO_FILTRO_PERIODO[f]}</option>)}
          </select>
        </label>
        <div className="flex items-center rounded-lg border border-surface-border bg-white" data-mes-relacao>
          <button type="button" onClick={() => ir({ mes: mesMais(params.mes, -1) })} className="p-2 text-primary-700 hover:bg-surface-alt rounded-l-lg" aria-label="Mês anterior" data-mes-anterior>
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="px-6 py-2 text-sm font-semibold text-primary-700 min-w-[12rem] text-center border-x border-surface-border" data-mes-rotulo>{rotuloMes(params.mes)}</span>
          <button type="button" onClick={() => ir({ mes: mesMais(params.mes, 1) })} className="p-2 text-primary-700 hover:bg-surface-alt rounded-r-lg" aria-label="Próximo mês" data-mes-seguinte>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
        <button type="button" onClick={() => iniciar(() => router.refresh())} className={icone} aria-label="Atualizar" title="Atualizar" data-atualizar-relacao>
          <RotateCw className={cn("w-4 h-4", carregando && "animate-spin")} />
        </button>
      </div>

      <section ref={quadro} className={cn("card overflow-hidden flex flex-col", telaCheia && "bg-white h-full rounded-none", cheiaCelular && QUADRO_NA_TELA_TODA)} data-quadro-relacao
        {...(cheiaCelular && { role: "dialog", "aria-modal": true, "aria-label": TITULO_RELACAO_CONTAS })}>
        <header className="flex items-start justify-between gap-3 flex-wrap px-4 pt-3 pb-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <TituloComEstrela id="relacao-contas" nome={TITULO_RELACAO_CONTAS}>
                <h1 className="text-lg font-medium text-ink">{TITULO_RELACAO_CONTAS}</h1>
              </TituloComEstrela>
              <span className="text-xs px-1.5 py-0.5 rounded bg-surface-alt text-ink-muted">Financeiro</span>
            </div>
            <div className={cn("flex items-center gap-4 text-sm mt-1", cheiaCelular && "max-lg:hidden")}>
              <Link prefetch={false} href={URL_RELATORIOS} className="inline-flex items-center gap-1 text-primary-700 hover:underline" data-voltar-relatorios>
                <ArrowLeft className="w-4 h-4" /> Relatórios
              </Link>
              <AcessarOutroRelatorio atual="relacao-contas" />
            </div>
          </div>
          <div className="flex items-center gap-1">
            {/* Exportar ▾ do CA (print r03): Imprimir (o PDF numa aba nova), CSV e XLS, com os filtros da tela */}
            <MenuAcoes rotulo="Exportar" largura="min-w-44" dadosGatilho={{ "data-exportar-relacao": "" }}
              classeGatilho="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium border border-surface-border bg-surface-alt text-primary-700 hover:bg-white"
              gatilho={<><Upload className="w-4 h-4" /> Exportar <ChevronDown className="w-3.5 h-3.5" /></>}>
              {(f) => (
                <div role="none" onClick={f}>
                  <ItemMenu id="imprimir" icone={Printer} href={hrefExportarRelacao("pdf", params)} novaAba>Imprimir</ItemMenu>
                  <ItemMenu id="csv" icone={FileText} href={hrefExportarRelacao("csv", params)} download>CSV</ItemMenu>
                  <ItemMenu id="xls" icone={FileSpreadsheet} href={hrefExportarRelacao("xlsx", params)} download>XLS</ItemMenu>
                </div>
              )}
            </MenuAcoes>
            <button type="button" onClick={() => setAbertos(tudoAberto ? new Set() : new Set(todasQueAbrem))} disabled={!todasQueAbrem.length}
              className={icone} aria-label={tudoAberto ? "Recolher tudo" : "Expandir tudo"} title={tudoAberto ? "Recolher tudo" : "Expandir tudo"} data-expandir-tudo>
              {tudoAberto ? <ChevronsDownUp className="w-5 h-5" /> : <ChevronsUpDown className="w-5 h-5" />}
            </button>
            <button type="button" onClick={telaCheiaAlternar} className={icone} aria-label={naTelaToda ? "Sair da tela cheia" : "Tela cheia"}
              title={naTelaToda ? "Sair da tela cheia" : "Tela cheia"} data-tela-cheia>
              {naTelaToda ? <Minimize2 className="w-5 h-5" /> : <Maximize2 className="w-5 h-5" />}
            </button>
          </div>
        </header>

        <div className={cn("mx-4 mb-4 border border-surface-border rounded flex flex-col min-h-0", naTelaToda && "flex-1", cheiaCelular && "max-lg:mx-0 max-lg:mb-0 max-lg:rounded-none max-lg:border-x-0")}>
          {/* Na tela cheia do celular, só a tabela: os filtros ficam na página */}
          <div className={cn("flex items-center gap-2 flex-wrap px-2 py-2 bg-surface-alt border-b border-surface-border", cheiaCelular && "max-lg:hidden")} data-chips-relacao>
            <ChipLista id="lados" titulo="A pagar ou a receber" opcoes={LADOS.filter((l) => permitidos.includes(l)).map((l) => ({ valor: l, rotulo: ROTULO_LADO[l] }))}
              marcados={params.lados} pesquisar={false}
              rotulo={LADOS.filter((l) => permitidos.includes(l)).every((l) => params.lados.includes(l)) ? "Todos" : params.lados.map((l) => ROTULO_LADO[l]).join(", ")}
              aoAplicar={(lados) => ir({ lados: lados as Lado[] })} />
            {/* Os chips do CA depois dos lados (print r01): a lista de cada um são os valores das contas do mês */}
            {CHIPS.map((c) => {
              const opcoes = relacao.opcoes?.[c] ?? [];
              return (
                <ChipLista key={c} id={c} titulo={TITULO_CHIP[c]} opcoes={opcoes} marcados={params[c] ?? opcoes.map((o) => o.valor)}
                  rotulo={rotuloDoChip(params[c], opcoes)}
                  aoAplicar={(valores) => ir({ [c]: valores.length === opcoes.length ? null : valores })} />
              );
            })}
          </div>
          <div className={cn("overflow-auto", naTelaToda ? "flex-1 max-lg:min-h-0" : "max-h-[60vh]", carregando && "opacity-60")} data-tabela-relacao>
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10 bg-white text-xs font-semibold text-ink">
                <tr className="border-b border-surface-border">
                  {titulos.map((t, i) => (
                    <th key={t} className={cn("px-2 py-2 text-left sm:whitespace-nowrap", i === 0 && cn(PRESA, "bg-white max-sm:min-w-28"), i === 1 && "min-w-[17rem] sm:min-w-[18rem]", i > 1 && "max-sm:min-w-[12rem]")} data-titulo-nivel={i}>
                      {/* A engrenagem do nível, logo depois do título (prints r01 a r03 do CA) */}
                      <span className="inline-flex items-center gap-1.5">
                        {t}
                        <EngrenagemNivel nivel={i} titulo={t} opcoes={relacao.niveis?.[i] ?? []} ordem={params.ordem?.[i] ?? "az"}
                          ocultos={params.ocultos?.[i] ?? []} aoAplicar={(r) => aplicarNivel(i, r)} />
                      </span>
                    </th>
                  ))}
                  {COLUNAS_VALOR.map((c) => <th key={c.chave} className="px-2 py-2 text-right whitespace-nowrap" data-coluna={c.chave}>{c.titulo}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {linhas.length === 0 && (
                  <tr><td colSpan={niveis + COLUNAS_VALOR.length} data-sem-contas><SemResultado periodo frase="Nenhuma conta neste período." /></td></tr>
                )}
                {linhas.map((l) => (
                  <tr key={l.chave} className="hover:bg-surface-alt/50" data-linha-relacao={l.chave}>
                    {Array.from({ length: niveis }, (_, i) => {
                      const n = l.celulas[i];
                      if (!n) return <td key={i} className={cn("px-2 py-2", i === 0 && cn(PRESA, "max-lg:bg-white"))} />;
                      const abre = n.filhos.length > 0;
                      const aberto = abertos.has(n.chave);
                      return (
                        <td key={i} className={cn("px-2 py-2 sm:whitespace-nowrap max-w-[28rem]", i === 0 && cn(PRESA, "max-lg:bg-white"))} data-nivel={i}>
                          <div className="flex items-center gap-1 min-w-0">
                            {abre ? (
                              <button type="button" onClick={() => alternar(n.chave)} aria-expanded={aberto}
                                aria-label={`${aberto ? "Fechar" : "Abrir"} ${n.rotulo}`} className="shrink-0 text-ink-muted hover:text-ink max-lg:-my-3 max-lg:py-3 max-lg:-ml-2 max-lg:pl-2" data-abrir-nivel={n.chave}>
                                {aberto ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                              </button>
                            ) : <span className="w-3.5" aria-hidden />}
                            {n.href
                              ? <Link prefetch={false} href={n.href} className="max-sm:line-clamp-2 sm:truncate text-ink hover:text-primary-700 hover:underline" title="Abrir a conta" data-abrir-conta>{n.rotulo}</Link>
                              : <span className="max-sm:line-clamp-2 sm:truncate" title={n.rotulo}>{n.rotulo}</span>}
                          </div>
                        </td>
                      );
                    })}
                    {COLUNAS_VALOR.map((c) => <Valor key={c.chave} chave={c.chave} centavos={l.valores[c.chave]} />)}
                  </tr>
                ))}
              </tbody>
              {linhas.length > 0 && (
                <tfoot className="sticky bottom-0 max-lg:z-[2] bg-surface-alt font-semibold border-t border-surface-border" data-total-geral>
                  <tr>
                    <td className={cn("px-2 py-2 whitespace-nowrap", PRESA, "max-lg:bg-surface-alt")}>Total geral</td>
                    {niveis > 1 && <td colSpan={niveis - 1} />}
                    {COLUNAS_VALOR.map((c) => <Valor key={c.chave} chave={c.chave} centavos={relacao.total[c.chave]} />)}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}

/** A primeira coluna fica à vista quando a tabela rola para o lado (celular e tablet) */
const PRESA = "max-lg:sticky max-lg:left-0 max-lg:z-[1]";

/** O vencido em vermelho, como no CA */
function Valor({ chave, centavos }: { chave: keyof ValoresRelacao; centavos: number }) {
  return (
    <td className={cn("px-2 py-2 text-right tabular-nums whitespace-nowrap", chave === "vencido" && centavos !== 0 && "text-atrasado")} data-valor={chave}>
      {valorBr(centavos)}
    </td>
  );
}

/** Sem acento e sem maiúsculas, para o Pesquisar */
const simples = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Esc ou um clique fora de `ref` fecham (sem aplicar, como o Cancelar) */
function useFecharFora(aberto: boolean, ref: React.RefObject<HTMLElement | null>, fechar: () => void) {
  useEffect(() => {
    if (!aberto) return;
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") fechar(); };
    const fora = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) fechar(); };
    document.addEventListener("keydown", tecla);
    document.addEventListener("mousedown", fora);
    return () => { document.removeEventListener("keydown", tecla); document.removeEventListener("mousedown", fora); };
  }, [aberto, ref, fechar]);
}

/** Atributos data-* (os nomes antigos do chip dos lados continuam, para os testes e os prints) */
type Dados = Record<`data-${string}`, string>;

/**
 * A lista do CA (print r06), a mesma nos chips e na engrenagem de cada nível: o título, Cancelar e Aplicar; "Selecionar
 * tudo" (as visíveis), a contagem, o Pesquisar e uma caixa por valor. Abre com `marcados`; nada marcado não aplica (o
 * relatório ficaria vazio). `topo` vai entre o título e a lista (a ordem, na engrenagem).
 */
function PainelLista({ id, titulo, opcoes, marcados: iniciais, pesquisar = true, topo, aoAplicar, aoCancelar, dados = {}, className, style }: {
  id: string; titulo: string; opcoes: OpcaoChip[]; marcados: string[]; pesquisar?: boolean; topo?: React.ReactNode;
  aoAplicar: (valores: string[]) => void; aoCancelar: () => void;
  dados?: { painel?: Dados; cancelar?: Dados; aplicar?: Dados; todos?: Dados; opcao?: (v: string) => Dados };
  className?: string; style?: React.CSSProperties;
}) {
  const [marcados, setMarcados] = useState<Set<string>>(() => new Set(iniciais.filter((v) => opcoes.some((o) => o.valor === v))));
  const [busca, setBusca] = useState("");
  const visiveis = busca.trim() ? opcoes.filter((o) => simples(o.rotulo).includes(simples(busca.trim()))) : opcoes;
  const todasVisiveis = visiveis.length > 0 && visiveis.every((o) => marcados.has(o.valor));
  const alternarTodas = () => setMarcados((s) => {
    const n = new Set(s);
    for (const o of visiveis) { if (todasVisiveis) n.delete(o.valor); else n.add(o.valor); }
    return n;
  });
  const caixa = "w-4 h-4 accent-primary-600";
  return (
    <div role="dialog" aria-label={titulo} className={cn("z-30 w-80 max-sm:w-[17.5rem] rounded-lg border border-surface-border bg-white shadow-lg p-4 space-y-3 text-left font-normal", className)}
      style={style} data-painel-chip={id} {...dados.painel}>
      <div className="flex items-center justify-between gap-2 max-sm:flex-wrap">
        <p className="font-semibold text-ink sm:truncate max-sm:w-full" title={titulo}>{titulo}</p>
        <div className="flex gap-2 shrink-0 max-sm:ml-auto">
          <button type="button" onClick={aoCancelar} className="px-3 py-1.5 rounded-lg border border-surface-border text-sm" data-cancelar-chip {...dados.cancelar}>Cancelar</button>
          <button type="button" disabled={marcados.size === 0} onClick={() => aoAplicar(opcoes.filter((o) => marcados.has(o.valor)).map((o) => o.valor))}
            className="px-3 py-1.5 rounded-lg bg-primary-600 text-white text-sm disabled:opacity-50" data-aplicar-chip {...dados.aplicar}>Aplicar</button>
        </div>
      </div>
      {topo}
      <div className="border border-surface-border rounded text-sm">
        <div className="flex items-center gap-2 px-3 py-2 border-b border-surface-border bg-surface-alt">
          <label className="flex items-center gap-2 font-medium min-w-0">
            <input type="checkbox" className={caixa} checked={todasVisiveis} disabled={!visiveis.length} onChange={alternarTodas} data-chip-todos {...dados.todos} />
            <span className="truncate">Selecionar tudo</span>
          </label>
          <span className="ml-auto text-xs text-ink-muted whitespace-nowrap" data-chip-contagem>{marcados.size} de {opcoes.length} selecionados</span>
        </div>
        {pesquisar && (
          <div className="flex items-center gap-2 px-3 py-1.5 border-b border-surface-border">
            <Search className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden />
            <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar" aria-label={`Pesquisar em ${titulo}`}
              className="w-full bg-transparent text-sm outline-none" data-chip-pesquisar />
          </div>
        )}
        <div className="max-h-60 overflow-auto">
          {opcoes.length === 0 && <PrimeiraVez compacto frase="Nenhum valor no período." data-chip-vazio />}
          {opcoes.length > 0 && visiveis.length === 0 && <SemResultado compacto busca={busca} rotulo="Limpar pesquisa" onLimpar={() => setBusca("")} />}
          {visiveis.map((o) => (
            <label key={o.valor} className="flex items-center gap-2 px-3 py-2 hover:bg-surface-alt/60">
              <input type="checkbox" className={caixa} checked={marcados.has(o.valor)} data-opcao={o.valor} {...dados.opcao?.(o.valor)}
                onChange={() => setMarcados((s) => { const n = new Set(s); if (n.has(o.valor)) n.delete(o.valor); else n.add(o.valor); return n; })} />
              <span className="truncate" title={o.rotulo}>{o.rotulo}</span>
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Um chip do CA (print r06): o título, o que está escolhido e a engrenagem; abre a lista (PainelLista). Usado pelo "A
 * pagar ou a receber" (sem o Pesquisar: são dois) e pelos chips Origem do lançamento, Categoria e Centro de custo.
 */
export function ChipLista({ id, titulo, opcoes, marcados, rotulo, pesquisar = true, aoAplicar }: {
  id: string; titulo: string; opcoes: OpcaoChip[]; marcados: string[]; rotulo: string; pesquisar?: boolean;
  aoAplicar: (valores: string[]) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const caixaRef = useRef<HTMLDivElement>(null);
  const fechar = useCallback(() => setAberto(false), []);
  useFecharFora(aberto, caixaRef, fechar);
  const lados = id === "lados";
  return (
    <div className="relative" ref={caixaRef}>
      <button type="button" onClick={() => setAberto((a) => !a)} aria-expanded={aberto}
        className="inline-flex items-center gap-1.5 rounded-full border border-surface-border bg-white px-3 py-1 text-sm hover:border-primary-300" data-chip={id}
        {...(lados && { "data-chip-lados": "" })}>
        <span className="font-semibold text-primary-700">{titulo}</span>
        <span className="text-primary-700 max-w-[14rem] truncate" data-chip-rotulo>{rotulo}</span>
        <Settings className="w-3.5 h-3.5 text-primary-700" aria-hidden />
      </button>
      {aberto && (
        <PainelLista id={id} titulo={titulo} opcoes={opcoes} marcados={marcados} pesquisar={pesquisar} className="absolute left-0 top-full mt-1"
          aoCancelar={fechar} aoAplicar={(v) => { fechar(); aoAplicar(v); }}
          dados={lados ? {
            painel: { "data-painel-lados": "" }, cancelar: { "data-cancelar-lados": "" }, aplicar: { "data-aplicar-lados": "" },
            todos: { "data-lados-todos": "" }, opcao: (v) => ({ "data-lado": v }),
          } : undefined} />
      )}
    </div>
  );
}

/** A lista do nível com o título em cima dos botões e a ordem em duas linhas (celular) */
const ALTURA_LISTA_NIVEL = 490;
/** A barra de baixo do celular com a barra de início do iPhone, e uma folga */
const ALTURA_BARRA_CELULAR = 100;

/**
 * A engrenagem do título de cada nível (prints r01 a r03 do CA): a ordem (de A a Z ou de Z a A; na data, do mais antigo
 * ao mais novo ou o contrário) e a lista dos valores do nível para filtrar, com Cancelar e Aplicar. A lista abre por
 * cima da tabela (fixa na tela, para a rolagem da tabela não a cortar); rolar a página fecha sem aplicar.
 */
export function EngrenagemNivel({ nivel, titulo, opcoes, ordem, ocultos, textoOrdem: textos, aoAplicar }: {
  /** Os textos das duas ordens (padrão: de A a Z, ou pela data no nível 0); null = a ordem não muda */
  textoOrdem?: readonly [string, string] | null;
  nivel: number | string; titulo: string; opcoes: OpcaoChip[]; ordem: Ordem; ocultos: string[];
  aoAplicar: (r: { ordem: Ordem; ocultos: string[] }) => void;
}) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [escolhida, setEscolhida] = useState<Ordem>(ordem);
  const caixaRef = useRef<HTMLSpanElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const fechar = useCallback(() => setPos(null), []);
  useFecharFora(!!pos, caixaRef, fechar);
  useEffect(() => {
    if (!pos) return;
    const rolar = (e: Event) => { if (rolagemMoveAncora(e, botao.current)) fechar(); };
    window.addEventListener("scroll", rolar, true);
    window.addEventListener("resize", fechar);
    return () => { window.removeEventListener("scroll", rolar, true); window.removeEventListener("resize", fechar); };
  }, [pos, fechar]);
  const abrir = () => {
    const r = botao.current?.getBoundingClientRect();
    setEscolhida(ordem);
    // No celular a lista sobe o que precisar para caber acima da barra de baixo (antes saía da tela, com as opções)
    const embaixo = (r?.bottom ?? 0) + 4;
    const top = window.innerWidth < 640 ? Math.max(8, Math.min(embaixo, window.innerHeight - ALTURA_LISTA_NIVEL - ALTURA_BARRA_CELULAR)) : embaixo;
    setPos({ top, left: Math.max(8, Math.min((r?.left ?? 0) - 8, window.innerWidth - 400)) });
  };
  const filtrado = ocultos.some((v) => opcoes.some((o) => o.valor === v));
  const textoOrdem = textos !== undefined ? textos : nivel === 0 ? (["Do mais antigo ao mais novo (A-Z)", "Do mais novo ao mais antigo (Z-A)"] as const) : (["De A a Z", "De Z a A"] as const);
  return (
    <span className="relative inline-flex" ref={caixaRef}>
      <button ref={botao} type="button" onClick={() => (pos ? fechar() : abrir())} aria-expanded={!!pos} aria-label={`Ordenar e filtrar ${titulo}`}
        title={`Ordenar e filtrar ${titulo}`} className={cn("p-0.5 rounded hover:bg-surface-alt", filtrado || ordem === "za" ? "text-primary-700" : "text-ink-muted")}
        data-engrenagem-nivel={nivel} {...((filtrado || ordem === "za") && { "data-engrenagem-ativa": "" })}>
        <Settings className="w-3.5 h-3.5" />
      </button>
      {pos && (
        <PainelLista id={`nivel-${nivel}`} titulo={titulo} opcoes={opcoes} marcados={opcoes.map((o) => o.valor).filter((v) => !ocultos.includes(v))}
          className="fixed w-96 max-sm:w-[calc(100vw-1rem)] max-sm:max-h-[calc(100dvh-1rem)] max-sm:overflow-y-auto" style={{ top: pos.top, left: pos.left }}
          topo={textoOrdem && (
            <div className="flex gap-2" role="radiogroup" aria-label="Ordenar" data-ordem-nivel={nivel}>
              {(["az", "za"] as const).map((o, i) => (
                <button key={o} type="button" role="radio" aria-checked={escolhida === o} onClick={() => setEscolhida(o)} data-ordem={o}
                  className={cn("flex-1 px-2 py-1.5 rounded-lg border text-xs", escolhida === o ? "border-primary-600 bg-primary-50 text-primary-700 font-semibold" : "border-surface-border text-ink")}>
                  {textoOrdem[i]}
                </button>
              ))}
            </div>
          )}
          aoCancelar={fechar}
          aoAplicar={(valores) => { fechar(); aoAplicar({ ordem: escolhida, ocultos: opcoes.filter((o) => !valores.includes(o.valor)).map((o) => o.valor) }); }} />
      )}
    </span>
  );
}
