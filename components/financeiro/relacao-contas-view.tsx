"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, ChevronsDownUp, ChevronsUpDown, FileSpreadsheet, FileText, Maximize2, Minimize2,
  Printer, RotateCw, Search, Settings, Upload,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { URL_RELATORIOS } from "@/lib/financeiro/relatorios";
import {
  chavesQueAbrem, CHIPS, COLUNAS_VALOR, FILTROS_PERIODO, hrefExportarRelacao, hrefRelacaoContas, LADOS, mesMais, ROTULO_FILTRO_PERIODO, ROTULO_LADO,
  rotuloDoChip, rotuloMes, TITULO_CHIP, TITULO_NIVEL_DATA, TITULO_RELACAO_CONTAS, valorBr,
  type FiltroPeriodo, type Lado, type NoRelacao, type OpcaoChip, type ParamsRelacao, type Relacao, type ValoresRelacao,
} from "@/lib/financeiro/relacao-contas";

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
  const quadro = useRef<HTMLElement>(null);
  const ir = (p: Partial<ParamsRelacao>) => iniciar(() => router.push(hrefRelacaoContas({ ...params, ...p }, hoje)));

  // Novo filtro, novo relatório: tudo recolhido
  const chaveDados = [params.mes, params.filtro, params.lados.join(","), ...CHIPS.map((c) => params[c]?.join(",") ?? "")].join("|");
  useEffect(() => { setAbertos(new Set()); }, [chaveDados]);
  useEffect(() => {
    const aoMudar = () => setTelaCheia(document.fullscreenElement === quadro.current && !!quadro.current);
    document.addEventListener("fullscreenchange", aoMudar);
    return () => document.removeEventListener("fullscreenchange", aoMudar);
  }, []);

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
  const niveis = Math.max(1, ...linhas.map((l) => l.celulas.length));
  const titulos = TITULOS_NIVEL(params.filtro).slice(0, niveis);

  const telaCheiaAlternar = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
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

      <section ref={quadro} className={cn("card overflow-hidden flex flex-col", telaCheia && "bg-white h-full rounded-none")} data-quadro-relacao>
        <header className="flex items-start justify-between gap-3 flex-wrap px-4 pt-3 pb-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg font-medium text-ink">{TITULO_RELACAO_CONTAS}</h1>
              <span className="text-xs px-1.5 py-0.5 rounded bg-surface-alt text-ink-muted">Financeiro</span>
            </div>
            <div className="flex items-center gap-4 text-sm mt-1">
              <Link href={URL_RELATORIOS} className="inline-flex items-center gap-1 text-primary-700 hover:underline" data-voltar-relatorios>
                <ArrowLeft className="w-4 h-4" /> Voltar para Relatórios
              </Link>
              <Link href={URL_RELATORIOS} className="text-primary-700 hover:underline" data-outro-relatorio>Acessar outro relatório</Link>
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
            <button type="button" onClick={telaCheiaAlternar} className={icone} aria-label={telaCheia ? "Sair da tela cheia" : "Tela cheia"}
              title={telaCheia ? "Sair da tela cheia" : "Tela cheia"} data-tela-cheia>
              {telaCheia ? <Minimize2 className="w-5 h-5" /> : <Maximize2 className="w-5 h-5" />}
            </button>
          </div>
        </header>

        <div className={cn("mx-4 mb-4 border border-surface-border rounded flex flex-col min-h-0", telaCheia && "flex-1")}>
          <div className="flex items-center gap-2 flex-wrap px-2 py-2 bg-surface-alt border-b border-surface-border" data-chips-relacao>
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
          <div className={cn("overflow-auto", telaCheia ? "flex-1" : "max-h-[60vh]", carregando && "opacity-60")} data-tabela-relacao>
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10 bg-white text-xs font-semibold text-ink">
                <tr className="border-b border-surface-border">
                  {titulos.map((t, i) => (
                    <th key={t} className={cn("px-2 py-2 text-left whitespace-nowrap", i === 1 && "min-w-[18rem]")} data-titulo-nivel={i}>{t}</th>
                  ))}
                  {COLUNAS_VALOR.map((c) => <th key={c.chave} className="px-2 py-2 text-right whitespace-nowrap" data-coluna={c.chave}>{c.titulo}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {linhas.length === 0 && (
                  <tr><td colSpan={niveis + COLUNAS_VALOR.length} className="px-4 py-10 text-center text-ink-muted" data-sem-contas>
                    Nenhuma conta neste período.
                  </td></tr>
                )}
                {linhas.map((l) => (
                  <tr key={l.chave} className="hover:bg-surface-alt/50" data-linha-relacao={l.chave}>
                    {Array.from({ length: niveis }, (_, i) => {
                      const n = l.celulas[i];
                      if (!n) return <td key={i} className="px-2 py-2" />;
                      const abre = n.filhos.length > 0;
                      const aberto = abertos.has(n.chave);
                      return (
                        <td key={i} className="px-2 py-2 whitespace-nowrap max-w-[28rem]" data-nivel={i}>
                          <div className="flex items-center gap-1 min-w-0">
                            {abre ? (
                              <button type="button" onClick={() => alternar(n.chave)} aria-expanded={aberto}
                                aria-label={`${aberto ? "Fechar" : "Abrir"} ${n.rotulo}`} className="text-ink-muted hover:text-ink" data-abrir-nivel={n.chave}>
                                {aberto ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                              </button>
                            ) : <span className="w-3.5" aria-hidden />}
                            {n.href
                              ? <Link href={n.href} className="truncate text-ink hover:text-primary-700 hover:underline" title="Abrir a conta" data-abrir-conta>{n.rotulo}</Link>
                              : <span className="truncate" title={n.rotulo}>{n.rotulo}</span>}
                          </div>
                        </td>
                      );
                    })}
                    {COLUNAS_VALOR.map((c) => <Valor key={c.chave} chave={c.chave} centavos={l.valores[c.chave]} />)}
                  </tr>
                ))}
              </tbody>
              {linhas.length > 0 && (
                <tfoot className="sticky bottom-0 bg-surface-alt font-semibold border-t border-surface-border" data-total-geral>
                  <tr>
                    <td colSpan={niveis} className="px-2 py-2">Total geral</td>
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

/**
 * Um chip do CA (print r06): o título, o que está escolhido e a engrenagem. Abre a lista com "Selecionar tudo" (as
 * visíveis), a contagem, o Pesquisar e uma caixa por valor; Cancelar fecha sem mudar, Aplicar recarrega. Nada marcado
 * não aplica (o relatório ficaria vazio). Usado pelo "A pagar ou a receber" (sem o Pesquisar: são dois) e pelos chips
 * Origem do lançamento, Categoria e Centro de custo.
 */
function ChipLista({ id, titulo, opcoes, marcados: marcadosAgora, rotulo, pesquisar = true, aoAplicar }: {
  id: string; titulo: string; opcoes: OpcaoChip[]; marcados: string[]; rotulo: string; pesquisar?: boolean;
  aoAplicar: (valores: string[]) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [marcados, setMarcados] = useState<Set<string>>(() => new Set());
  const [busca, setBusca] = useState("");
  const caixaRef = useRef<HTMLDivElement>(null);
  const abrir = () => { setMarcados(new Set(marcadosAgora.filter((v) => opcoes.some((o) => o.valor === v)))); setBusca(""); setAberto(true); };
  // Esc ou um clique fora fecham sem aplicar, como o Cancelar
  useEffect(() => {
    if (!aberto) return;
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") setAberto(false); };
    const fora = (e: MouseEvent) => { if (caixaRef.current && !caixaRef.current.contains(e.target as Node)) setAberto(false); };
    document.addEventListener("keydown", tecla);
    document.addEventListener("mousedown", fora);
    return () => { document.removeEventListener("keydown", tecla); document.removeEventListener("mousedown", fora); };
  }, [aberto]);
  const visiveis = busca.trim() ? opcoes.filter((o) => simples(o.rotulo).includes(simples(busca.trim()))) : opcoes;
  const todasVisiveis = visiveis.length > 0 && visiveis.every((o) => marcados.has(o.valor));
  const alternarTodas = () => setMarcados((s) => {
    const n = new Set(s);
    for (const o of visiveis) { if (todasVisiveis) n.delete(o.valor); else n.add(o.valor); }
    return n;
  });
  const caixa = "w-4 h-4 accent-primary-600";
  return (
    <div className="relative" ref={caixaRef}>
      <button type="button" onClick={() => (aberto ? setAberto(false) : abrir())} aria-expanded={aberto}
        className="inline-flex items-center gap-1.5 rounded-full border border-surface-border bg-white px-3 py-1 text-sm hover:border-primary-300" data-chip={id}
        {...(id === "lados" && { "data-chip-lados": "" })}>
        <span className="font-semibold text-primary-700">{titulo}</span>
        <span className="text-primary-700 max-w-[14rem] truncate" data-chip-rotulo>{rotulo}</span>
        <Settings className="w-3.5 h-3.5 text-primary-700" aria-hidden />
      </button>
      {aberto && (
        <div role="dialog" aria-label={titulo} className="absolute left-0 top-full mt-1 z-20 w-80 rounded-lg border border-surface-border bg-white shadow-lg p-4 space-y-3"
          data-painel-chip={id} {...(id === "lados" && { "data-painel-lados": "" })}>
          <div className="flex items-center justify-between gap-2">
            <p className="font-semibold text-ink truncate" title={titulo}>{titulo}</p>
            <div className="flex gap-2 shrink-0">
              <button type="button" onClick={() => setAberto(false)} className="px-3 py-1.5 rounded-lg border border-surface-border text-sm"
                data-cancelar-chip {...(id === "lados" && { "data-cancelar-lados": "" })}>Cancelar</button>
              <button type="button" disabled={marcados.size === 0} onClick={() => { setAberto(false); aoAplicar(opcoes.filter((o) => marcados.has(o.valor)).map((o) => o.valor)); }}
                className="px-3 py-1.5 rounded-lg bg-primary-600 text-white text-sm disabled:opacity-50"
                data-aplicar-chip {...(id === "lados" && { "data-aplicar-lados": "" })}>Aplicar</button>
            </div>
          </div>
          <div className="border border-surface-border rounded text-sm">
            <div className="flex items-center gap-2 px-3 py-2 border-b border-surface-border bg-surface-alt">
              <label className="flex items-center gap-2 font-medium min-w-0">
                <input type="checkbox" className={caixa} checked={todasVisiveis} disabled={!visiveis.length} onChange={alternarTodas}
                  data-chip-todos {...(id === "lados" && { "data-lados-todos": "" })} />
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
              {opcoes.length === 0 && <p className="px-3 py-2 text-ink-muted" data-chip-vazio>Nenhum valor neste mês.</p>}
              {opcoes.length > 0 && visiveis.length === 0 && <p className="px-3 py-2 text-ink-muted">Nada encontrado.</p>}
              {visiveis.map((o) => (
                <label key={o.valor} className="flex items-center gap-2 px-3 py-2 hover:bg-surface-alt/60">
                  <input type="checkbox" className={caixa} checked={marcados.has(o.valor)} data-opcao={o.valor} {...(id === "lados" && { "data-lado": o.valor })}
                    onChange={() => setMarcados((s) => { const n = new Set(s); if (n.has(o.valor)) n.delete(o.valor); else n.add(o.valor); return n; })} />
                  <span className="truncate" title={o.rotulo}>{o.rotulo}</span>
                </label>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
