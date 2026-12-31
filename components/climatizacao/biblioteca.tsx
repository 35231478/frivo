"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { BookOpen, ChevronDown, Package, Plus, Wrench } from "lucide-react";
import { toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { Drawer } from "@/components/ui/drawer";
import { Select } from "@/components/ui/select";
import { ErroAoCarregar, PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";
import { BarraSelecao } from "@/components/listagem/barra-selecao";
import { FaixaQuantidade } from "@/components/listagem/faixa-quantidade";
import { LinhaPesquisa } from "@/components/listagem/linha-pesquisa";
import { CampoBusca, SkeletonLista } from "@/components/listagem/listagem-ui";
import { PainelDaLista } from "@/components/listagem/painel-lista";
import { GATILHO_ACOES_LINHA } from "@/components/ui/menu-acoes";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { erroDaResposta } from "@/components/config/permissao-config";
import { siglaNaTela } from "@/lib/estoque/unidades-medida";
import { chaveNome } from "@/lib/empresa/padroes";
import { PLANILHA } from "@/lib/planilha";
import { cn } from "@/lib/utils";
import type { EquipamentoBib, ProdutoBib, ServicoBib } from "@/lib/climatizacao/biblioteca";
import type { MotivoFora, ResultadoImportacaoBib, SituacaoBiblioteca } from "@/lib/climatizacao/importar-server";

type Biblioteca = typeof import("@/lib/climatizacao/biblioteca");
type Aba = "servicos" | "produtos";
type Situacao = "ativo" | "inativo" | undefined;
/** Os quadros em cima da lista: o que falta importar, o que já está no cadastro e tudo */
type Quadro = "disponiveis" | "cadastro" | "todos";
const noQuadro = (quadro: Quadro, s: Situacao) => quadro === "todos" || (quadro === "cadastro") === !!s;
/** O título das colunas como nas listas do comercial: letra normal */
const TH = cn(PLANILHA.th, "text-xs normal-case tracking-normal py-1.5 text-left");
/** "12000" acha "12.000"; a ordem das palavras e os acentos não importam */
const paraBuscar = (t: string) => chaveNome(t).replace(/(\d)\.(?=\d{3})/g, "$1");

const contar = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
export const resumoDaImportacao = (servicos: number, produtos: number) =>
  [servicos ? contar(servicos, "serviço", "serviços") : "", produtos ? contar(produtos, "produto", "produtos") : ""].filter(Boolean).join(" e ");
const MOTIVO: Record<MotivoFora, string> = { INATIVO: "está inativo", UNIDADE: "tem outra unidade", KIT: "é um kit" };

const alternar = (s: ReadonlySet<string>, ids: readonly string[], marcar: boolean) => { const n = new Set(s); for (const id of ids) if (marcar) n.add(id); else n.delete(id); return n; };

/**
 * A biblioteca de climatização (lib/climatizacao/biblioteca): a empresa marca os serviços e produtos que usa e importa de
 * uma vez. Os produtos dos serviços marcados vão junto. O que já está no cadastro aparece marcado e não muda; o preço fica
 * em branco. O conteúdo só é carregado quando a gaveta abre.
 */
export function BibliotecaClimatizacao({ aberto, onFechar, abaInicial = "servicos", onImportado }: {
  aberto: boolean; onFechar: () => void; abaInicial?: Aba; onImportado: () => void;
}) {
  // Serviço pede Configurações › Gerenciar; quem só cadastra produtos vê só a aba deles
  const veServicos = usePermissoes().pode("configuracoes", "gerenciar");
  const [lib, setLib] = useState<Biblioteca | null>(null);
  const [situacao, setSituacao] = useState<SituacaoBiblioteca | null>(null);
  const [erro, setErro] = useState(false);
  const [aba, setAba] = useState<Aba>(abaInicial);
  const [equipamento, setEquipamento] = useState<"" | EquipamentoBib>("");
  const [grupo, setGrupo] = useState("");
  const [busca, setBusca] = useState("");
  const [quadro, setQuadro] = useState<Quadro>("disponiveis");
  const [servicos, setServicos] = useState<ReadonlySet<string>>(new Set());
  const [produtos, setProdutos] = useState<ReadonlySet<string>>(new Set());
  const [abertos, setAbertos] = useState<ReadonlySet<string>>(new Set());
  const [importando, setImportando] = useState(false);

  const carregar = useCallback(async () => {
    setErro(false);
    try {
      const [l, r] = await Promise.all([import("@/lib/climatizacao/biblioteca"), fetch("/api/climatizacao/biblioteca", { cache: "no-store" })]);
      if (!r.ok) throw new Error();
      setLib(l); setSituacao(await r.json());
    } catch { setErro(true); }
  }, []);
  useEffect(() => {
    if (!aberto) return;
    setServicos(new Set()); setProdutos(new Set()); setAbertos(new Set()); setGrupo(""); setEquipamento(""); setBusca(""); setQuadro("disponiveis"); setAba(veServicos ? abaInicial : "produtos"); setSituacao(null);
    void carregar();
  }, [aberto, abaInicial, veServicos, carregar]);

  /** Os produtos que os serviços marcados levam junto e a empresa ainda não tem */
  const juntos = useMemo(() => new Set(lib && situacao ? lib.produtosDosServicos(servicos).filter((id) => !situacao.produtos[id]) : []), [lib, situacao, servicos]);
  const totalProdutos = new Set([...produtos, ...juntos]).size;
  const total = servicos.size + totalProdutos;

  async function importar() {
    if (importando || !total) return;
    setImportando(true);
    try {
      const r = await fetch("/api/climatizacao/biblioteca", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ servicos: [...servicos], produtos: [...produtos] }) });
      if (!r.ok) { toast(await erroDaResposta(r, "Não foi possível importar. Tente de novo."), "erro"); return; }
      const res: ResultadoImportacaoBib = await r.json();
      const fora = res.foraDosMateriais;
      const feito = resumoDaImportacao(res.servicos, res.produtos);
      if (fora.length) {
        const primeiro = `“${fora[0].nome}” ${MOTIVO[fora[0].motivo]}`;
        toast(`Importação: ${feito}. Fora dos materiais: ${primeiro}${fora.length > 1 ? ` e mais ${fora.length - 1}` : ""}.`, "info", undefined, 9000);
      } else toast(feito ? `Importação: ${feito}.` : "Os itens marcados já estavam no cadastro.");
      onImportado(); onFechar();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setImportando(false); }
  }

  const ehServicos = aba === "servicos";
  const palavras = paraBuscar(busca).split(/\s+/).filter(Boolean);
  const bate = (nome: string, doGrupo: string) => { const t = paraBuscar(`${nome} ${doGrupo}`); return palavras.every((p) => t.includes(p)); };
  const linhaServico = (s: ServicoBib): LinhaBib => {
    const tempo = lib!.textoTempo(s.horas), equipe = lib!.textoPessoas(s.pessoas), materiais = s.materiais.length ? contar(s.materiais.length, "material", "materiais") : "";
    return {
      id: s.id, nome: s.nome, situacao: situacao?.servicos[s.id] as Situacao, marcado: servicos.has(s.id), preso: false,
      resumo: [tempo, equipe, materiais].filter(Boolean).join(" · "), celulas: [tempo, equipe, materiais || "—"],
      detalhe: <DetalheDoServico servico={s} lib={lib!} />,
    };
  };
  const linhaProduto = (p: ProdutoBib): LinhaBib => {
    const uso = p.uso === "PECA" ? "Peça" : "Material";
    return {
      id: p.id, nome: p.nome, situacao: situacao?.produtos[p.id] as Situacao, marcado: produtos.has(p.id) || juntos.has(p.id), preso: juntos.has(p.id),
      resumo: `${siglaNaTela(p.unidade)} · ${uso}`, celulas: [siglaNaTela(p.unidade), uso],
      detalhe: p.descricao ? <p>{p.descricao}</p> : null,
    };
  };
  // Os quadros contam o que a pesquisa e os filtros deixaram; a lista mostra só o quadro escolhido
  const filtrados = !lib || !situacao ? [] : ehServicos
    ? lib.CATEGORIAS_SERVICO.filter((c) => !grupo || c.id === grupo).map((c) => ({
      ...c, linhas: lib.SERVICOS.filter((s) => s.categoria === c.id && (!equipamento || !s.equipamentos.length || s.equipamentos.includes(equipamento)) && bate(s.nome, c.nome)).map(linhaServico),
    }))
    : lib.FAMILIAS.filter((f) => !grupo || f.id === grupo).map((f) => ({ ...f, linhas: lib.PRODUTOS.filter((p) => p.familia === f.id && bate(p.nome, f.nome)).map(linhaProduto) }));
  const todas = filtrados.flatMap((g) => g.linhas), q = (qual: Quadro) => todas.filter((l) => noQuadro(qual, l.situacao)).length;
  const grupos = filtrados.map((g) => ({ ...g, linhas: g.linhas.filter((l) => noQuadro(quadro, l.situacao)) })).filter((g) => g.linhas.length);
  const livres = grupos.flatMap((g) => g.linhas).filter((l) => !l.situacao && !l.preso), marcadas = livres.filter((l) => l.marcado).length;
  const marcar = (ids: readonly string[], v: boolean) => (ehServicos ? setServicos : setProdutos)((s) => alternar(s, ids, v));
  const mudarAba = (a: string) => { setAba(a as Aba); setGrupo(""); };
  const temFiltro = !!(busca.trim() || grupo || (ehServicos && equipamento));
  const limparFiltros = () => { setBusca(""); setGrupo(""); setEquipamento(""); };
  // Nos produtos, os que vão junto saem com os serviços marcados
  const limparMarcados = () => { setServicos(new Set()); if (!ehServicos) setProdutos(new Set()); };
  const equipamentos = !lib ? [] : [{ id: "" as const, nome: "Todos" }, ...lib.EQUIPAMENTOS_SERVICO];
  const colunas = ehServicos ? ["Tempo previsto", "Equipe", "Materiais"] : ["Unidade", "Uso"];
  const oQue = ehServicos ? "serviço" : "produto";

  return (
    <Drawer aberto={aberto} onFechar={onFechar} titulo="Biblioteca de climatização" tamanho="grande" alteracoesNaoSalvas={total > 0 && !importando}
      abas={veServicos ? [
        { id: "servicos", label: servicos.size ? `Serviços (${servicos.size})` : "Serviços", icone: Wrench },
        { id: "produtos", label: totalProdutos ? `Produtos (${totalProdutos})` : "Produtos", icone: Package },
      ] : undefined}
      abaAtiva={aba} onAbaChange={mudarAba}
      rodape={(
        <>
          <span className="mr-auto min-w-0 text-[13px] text-ink-muted tabular-nums" role="status" data-marcados={total}>{total ? resumoDaImportacao(servicos.size, totalProdutos) : "Nenhum item marcado"}</span>
          <Button type="button" variant="secondary" onClick={onFechar} className="max-sm:hidden">Fechar</Button>
          <Button type="button" onClick={() => void importar()} disabled={!total} loading={importando} data-importar-biblioteca><Plus className="w-4 h-4" aria-hidden /> Importar</Button>
        </>
      )}>
      {erro ? <ErroAoCarregar oque="a biblioteca" onTentar={() => void carregar()} />
        : !lib || !situacao ? <SkeletonLista linhas={8} />
        : (
          <div data-biblioteca-climatizacao={aba}>
          <PainelDaLista>
            <div className="p-3">
              <LinhaPesquisa
                busca={<CampoBusca valor={busca} onChange={setBusca} placeholder="Pesquisar" rotulo={`Pesquisar ${oQue}s da biblioteca`} atalho={false} />}
                campos={(
                  <div className="flex flex-wrap items-end gap-2.5">
                    {ehServicos && (
                      <Campo rotulo="Tipo de equipamento" className="max-sm:basis-full">
                        <div role="group" aria-label="Tipo de equipamento" className="max-sm:hidden inline-flex h-9 rounded-lg border border-surface-border bg-white p-0.5">
                          {equipamentos.map((e) => (
                            <button key={e.id || "todos"} type="button" aria-pressed={equipamento === e.id} onClick={() => setEquipamento(e.id)} data-equipamento-biblioteca={e.id || "todos"}
                              className={cn("rounded-md px-3 text-sm font-semibold whitespace-nowrap", equipamento === e.id ? "bg-primary-500 text-white" : "text-ink-muted hover:text-ink")}>
                              {e.nome}
                            </button>
                          ))}
                        </div>
                        <div className="sm:hidden">
                          <Select value={equipamento} onChange={(e) => setEquipamento(e.target.value as "" | EquipamentoBib)} aria-label="Tipo de equipamento">
                            {equipamentos.map((e) => <option key={e.id || "todos"} value={e.id}>{e.nome}</option>)}
                          </Select>
                        </div>
                      </Campo>
                    )}
                    <Campo rotulo="Grupo" className="max-sm:basis-full sm:w-56">
                      <Select value={grupo} onChange={(e) => setGrupo(e.target.value)} aria-label="Grupo" className="sm:h-9" data-grupo-biblioteca>
                        <option value="">Todos</option>
                        {(ehServicos ? lib.CATEGORIAS_SERVICO : lib.FAMILIAS).map((g) => <option key={g.id} value={g.id}>{g.nome}</option>)}
                      </Select>
                    </Campo>
                  </div>
                )}
              />
            </div>
            <FaixaQuantidade rotuloAcessivel="Situação na biblioteca" ativa={quadro} onEscolher={(id) => setQuadro(id as Quadro)}
              partes={[
                { id: "disponiveis", rotulo: "Disponíveis", q: q("disponiveis"), cor: "text-ok-texto" },
                { id: "cadastro", rotulo: "No cadastro", q: q("cadastro"), cor: "text-ink-muted" },
                { id: "todos", rotulo: "Todos", q: q("todos"), cor: "text-acento" },
              ]} />
            <div className="px-3 py-2">
              <BarraSelecao n={ehServicos ? servicos.size : totalProdutos} onLimpar={limparMarcados}>
                <span className="inline-flex items-center gap-1 text-ink-muted">Importação sem preço<Dica rotulo="Importação sem preço" texto="Os itens entram no cadastro da empresa sem preço e livres para editar. Tempo, equipe e quantidades são ponto de partida. A bitola e a carga de fluido seguem o manual e a etiqueta de cada equipamento." /></span>
              </BarraSelecao>
            </div>
            {!grupos.length ? (temFiltro ? <SemResultado busca={busca.trim() || null} onLimpar={limparFiltros} />
              : <PrimeiraVez frase={quadro === "cadastro" ? `Nenhum ${oQue} da biblioteca no cadastro.` : `Todos os ${oQue}s da biblioteca já estão no cadastro.`} />) : (
            <table className={cn(PLANILHA.tabela, "max-sm:text-sm [&>tbody:last-child>tr:last-child]:border-b-0")}>
              <caption className="sr-only">{ehServicos ? "Serviços da biblioteca" : "Produtos da biblioteca"}</caption>
              <thead>
                <tr className="border-b border-ink/15 bg-surface-alt">
                  <th scope="col" className={cn(TH, "w-10 pl-3")}><Caixa rotulo="Selecionar todos" marcado={!!livres.length && marcadas === livres.length} parte={marcadas > 0 && marcadas < livres.length} desabilitado={!livres.length} onChange={(v) => marcar(livres.map((l) => l.id), v)} /></th>
                  <th scope="col" className={TH}>{ehServicos ? "Serviço" : "Produto"}</th>
                  {colunas.map((c) => <th key={c} scope="col" className={cn(TH, "max-sm:hidden w-32")}>{c}</th>)}
                  <th scope="col" className={cn(TH, "max-sm:hidden w-28")}>Situação</th>
                  <th scope="col" className={cn(TH, "w-12 sm:w-28")}><span className="sr-only">Detalhes</span></th>
                </tr>
              </thead>
              {grupos.map((g) => {
                const soltas = g.linhas.filter((l) => !l.situacao && !l.preso), n = soltas.filter((l) => l.marcado).length;
                return (
                  <tbody key={g.id} aria-label={g.nome} data-grupo={g.id}>
                    <tr className="border-b border-surface-linha bg-surface-page">
                      <td className="pl-3 py-1.5 align-middle"><Caixa id={`grupo-${g.id}`} rotulo={g.nome} marcado={!!soltas.length && n === soltas.length} parte={n > 0 && n < soltas.length} desabilitado={!soltas.length} onChange={(v) => marcar(soltas.map((l) => l.id), v)} doGrupo /></td>
                      <th scope="colgroup" colSpan={colunas.length + 3} className="px-2 py-1.5 text-left">
                        <label htmlFor={`grupo-${g.id}`} className="font-semibold text-ink">{g.nome}</label>
                        <span className="ml-2 text-xs font-normal text-ink-muted tabular-nums">{n ? `${n} de ${g.linhas.length}` : g.linhas.length}</span>
                      </th>
                    </tr>
                    {g.linhas.map((l) => {
                      const aberta = abertos.has(l.id), travada = !!l.situacao || l.preso;
                      return (
                        <Fragment key={l.id}>
                          <tr className={cn("border-b border-surface-linha", PLANILHA.linhaHover, l.marcado && "bg-primary-50")} data-item-biblioteca={l.id}>
                            <td className="pl-3 py-1 align-middle max-sm:align-top max-sm:pt-3">
                              <input id={`item-${l.id}`} type="checkbox" className="block h-4 w-4 accent-acento" checked={l.marcado || !!l.situacao} disabled={travada} onChange={(e) => marcar([l.id], e.target.checked)} />
                            </td>
                            <td className={cn(PLANILHA.td, "p-0")}>
                              <label htmlFor={`item-${l.id}`} className={cn("block px-2 py-2 max-sm:min-h-11 break-words", travada ? "text-ink-muted" : "cursor-pointer text-ink")}>
                                {l.nome}
                                <span className="sm:hidden block text-xs text-ink-muted tabular-nums">{l.resumo}</span>
                                {l.situacao && <span className="sm:hidden mt-1 block"><SituacaoDoItem situacao={l.situacao} /></span>}
                                {l.preso && <span className="block text-xs text-ink-muted">Usado nos serviços marcados</span>}
                              </label>
                            </td>
                            {l.celulas.map((c, i) => <td key={colunas[i]} className={cn(PLANILHA.td, "max-sm:hidden tabular-nums text-ink-muted")}>{c}</td>)}
                            <td className={cn(PLANILHA.td, "max-sm:hidden")}><SituacaoDoItem situacao={l.situacao} noCadastro={l.situacao} /></td>
                            <td className="py-1 pr-3 text-right align-middle max-sm:align-top max-sm:pr-0">
                              {l.detalhe && (
                                <button type="button" aria-expanded={aberta} aria-label={`Detalhes: ${l.nome}`} onClick={() => setAbertos((s) => alternar(s, [l.id], !aberta))} data-detalhes={l.id}
                                  className={cn(GATILHO_ACOES_LINHA, "max-sm:h-11 max-sm:w-11 max-sm:justify-center max-sm:border-0 max-sm:p-0")}>
                                  <span className="max-sm:sr-only">Detalhes</span><ChevronDown className={cn("h-3.5 w-3.5 transition-transform", aberta && "rotate-180")} aria-hidden />
                                </button>
                              )}
                            </td>
                          </tr>
                          {aberta && l.detalhe && (
                            <tr className="border-b border-surface-linha bg-surface-page">
                              <td />
                              <td colSpan={colunas.length + 3} className="space-y-2 px-2 py-3 pr-3 text-[13px] leading-normal text-ink-muted" data-detalhe-aberto>{l.detalhe}</td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                );
              })}
            </table>
            )}
          </PainelDaLista>
          </div>
        )}
    </Drawer>
  );
}

interface LinhaBib { id: string; nome: string; situacao: Situacao; marcado: boolean; preso: boolean; /** No celular, embaixo do nome */ resumo: string; celulas: string[]; detalhe: ReactNode }

function Campo({ rotulo, className, children }: { rotulo: string; className?: string; children: ReactNode }) {
  return <div className={cn("flex flex-col gap-1 min-w-0", className)}><span className="text-xs font-medium text-ink-muted" aria-hidden>{rotulo}</span>{children}</div>;
}

function SituacaoDoItem({ situacao, noCadastro }: { situacao: Situacao; noCadastro?: Situacao }) {
  if (!situacao) return <span className="text-ink-muted">Disponível</span>;
  return <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap", situacao === "ativo" ? "bg-ok-claro text-ok-texto" : "bg-surface-alt text-ink-muted")} data-no-cadastro={noCadastro}>{situacao === "ativo" ? "No cadastro" : "Inativo"}</span>;
}

function Caixa({ id, rotulo, marcado, parte, desabilitado, onChange, doGrupo }: { id?: string; rotulo: string; marcado: boolean; parte: boolean; desabilitado: boolean; onChange: (v: boolean) => void; doGrupo?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (ref.current) ref.current.indeterminate = parte; }, [parte]);
  return <input ref={ref} id={id} type="checkbox" aria-label={rotulo} className="block h-4 w-4 accent-acento" checked={marcado} disabled={desabilitado} onChange={(e) => onChange(e.target.checked)} {...{ [doGrupo ? "data-marcar-grupo" : "data-marcar-todos"]: "" }} />;
}

/** A descrição técnica (a que vai para o orçamento) e os materiais por unidade do serviço */
function DetalheDoServico({ servico, lib }: { servico: ServicoBib; lib: Biblioteca }) {
  return (
    <>
      <p>{servico.descricao}</p>
      {servico.materiais.length > 0 && (
        <ul className="grid gap-x-6 sm:grid-cols-2" aria-label="Materiais">
          {servico.materiais.map((m) => {
            const p = lib.produtoDaBiblioteca(m.produto)!;
            return <li key={m.produto} className="flex justify-between gap-3"><span className="min-w-0">{p.nome}</span><span className="shrink-0 tabular-nums">{lib.textoQtdMaterial(m.quantidade)} {siglaNaTela(p.unidade)}</span></li>;
          })}
        </ul>
      )}
    </>
  );
}

/**
 * O que as telas de Serviços e Produtos precisam para oferecer a biblioteca: o item da setinha do Novo, o botão da lista
 * vazia, a gaveta e o atalho "?biblioteca=1" (Primeiros passos).
 */
export function useBibliotecaClimatizacao(aba: Aba, recarregar: () => void) {
  const [aberta, setAberta] = useState(false);
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("biblioteca") !== "1") return;
    url.searchParams.delete("biblioteca");
    window.history.replaceState(window.history.state, "", url);
    setAberta(true);
  }, []);
  const abrir = () => setAberta(true);
  return {
    noNovo: { id: "biblioteca-climatizacao", rotulo: "Biblioteca de climatização", icone: BookOpen, onClick: abrir, dados: { "data-abrir-biblioteca": "" } },
    noVazio: <Button type="button" variant="secondary" onClick={abrir} data-biblioteca-vazio><BookOpen className="w-4 h-4" aria-hidden /> Biblioteca de climatização</Button>,
    gaveta: <BibliotecaClimatizacao aberto={aberta} onFechar={() => setAberta(false)} abaInicial={aba} onImportado={recarregar} />,
  };
}
