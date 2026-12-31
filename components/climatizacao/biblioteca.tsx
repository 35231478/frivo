"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, ChevronDown, Package, Plus, Wrench } from "lucide-react";
import { toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { Drawer } from "@/components/ui/drawer";
import { Select } from "@/components/ui/select";
import { ErroAoCarregar } from "@/components/ui/sem-dado";
import { SkeletonLista } from "@/components/listagem/listagem-ui";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { erroDaResposta } from "@/components/config/permissao-config";
import { siglaNaTela } from "@/lib/estoque/unidades-medida";
import { cn } from "@/lib/utils";
import type { EquipamentoBib, ProdutoBib, ServicoBib } from "@/lib/climatizacao/biblioteca";
import type { MotivoFora, ResultadoImportacaoBib, SituacaoBiblioteca } from "@/lib/climatizacao/importar-server";

type Biblioteca = typeof import("@/lib/climatizacao/biblioteca");
type Aba = "servicos" | "produtos";
type Situacao = "ativo" | "inativo" | undefined;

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
    setServicos(new Set()); setProdutos(new Set()); setAbertos(new Set()); setGrupo(""); setEquipamento(""); setAba(veServicos ? abaInicial : "produtos"); setSituacao(null);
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
  const linhaServico = (s: ServicoBib) => ({
    id: s.id, nome: s.nome, situacao: situacao?.servicos[s.id] as Situacao, marcado: servicos.has(s.id), preso: false,
    resumo: [lib!.textoTempo(s.horas), lib!.textoPessoas(s.pessoas), s.materiais.length ? contar(s.materiais.length, "material", "materiais") : ""].filter(Boolean).join(" · "),
    detalhe: <DetalheDoServico servico={s} lib={lib!} />,
  });
  const linhaProduto = (p: ProdutoBib) => ({
    id: p.id, nome: p.nome, situacao: situacao?.produtos[p.id] as Situacao, marcado: produtos.has(p.id) || juntos.has(p.id), preso: juntos.has(p.id),
    resumo: [siglaNaTela(p.unidade), p.uso === "PECA" ? "Peça" : "Material", juntos.has(p.id) ? "usado nos serviços marcados" : ""].filter(Boolean).join(" · "),
    detalhe: p.descricao ? <p>{p.descricao}</p> : null,
  });
  const grupos = !lib || !situacao ? [] : ehServicos
    ? lib.CATEGORIAS_SERVICO.filter((c) => !grupo || c.id === grupo).map((c) => ({
      ...c, linhas: lib.SERVICOS.filter((s) => s.categoria === c.id && (!equipamento || !s.equipamentos.length || s.equipamentos.includes(equipamento))).map(linhaServico),
    })).filter((g) => g.linhas.length)
    : lib.FAMILIAS.filter((f) => !grupo || f.id === grupo).map((f) => ({ ...f, linhas: lib.PRODUTOS.filter((p) => p.familia === f.id).map(linhaProduto) }));
  const marcar = (ids: readonly string[], v: boolean) => (ehServicos ? setServicos : setProdutos)((s) => alternar(s, ids, v));
  const mudarAba = (a: string) => { setAba(a as Aba); setGrupo(""); };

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
          <div className="space-y-4" data-biblioteca-climatizacao={aba}>
            <p className="text-sm text-ink-muted">
              Os itens marcados entram no cadastro da empresa, sem preço e livres para editar.
              <Dica texto="Tempo, equipe e quantidades são ponto de partida. A bitola e a carga de fluido seguem o manual e a etiqueta de cada equipamento." />
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {ehServicos && (
                <div role="group" aria-label="Tipo de equipamento" className="flex flex-wrap gap-1.5">
                  {[{ id: "" as const, nome: "Todos" }, ...lib.EQUIPAMENTOS_SERVICO].map((e) => (
                    <button key={e.id || "todos"} type="button" aria-pressed={equipamento === e.id} onClick={() => setEquipamento(e.id)} data-equipamento-biblioteca={e.id || "todos"}
                      className={cn("h-9 max-lg:min-h-11 px-3 rounded-lg border text-sm transition-colors", equipamento === e.id ? "border-acento bg-primary-50 text-primary-700 font-medium" : "border-surface-border bg-white text-ink hover:bg-surface-alt")}>
                      {e.nome}
                    </button>
                  ))}
                </div>
              )}
              <div className="w-full sm:w-60 sm:ml-auto">
                <Select value={grupo} onChange={(e) => setGrupo(e.target.value)} aria-label="Filtrar por grupo" data-grupo-biblioteca>
                  <option value="">Todos os grupos</option>
                  {(ehServicos ? lib.CATEGORIAS_SERVICO : lib.FAMILIAS).map((g) => <option key={g.id} value={g.id}>{g.nome}</option>)}
                </Select>
              </div>
            </div>
            {grupos.map((g) => {
              const livres = g.linhas.filter((l) => !l.situacao && !l.preso);
              const n = livres.filter((l) => l.marcado).length;
              return (
                <section key={g.id} aria-label={g.nome} data-grupo={g.id}>
                  <div className="flex items-center gap-2 px-3 min-h-11">
                    <CaixaDoGrupo id={`grupo-${g.id}`} marcado={!!livres.length && n === livres.length} parte={n > 0 && n < livres.length} desabilitado={!livres.length} onChange={(v) => marcar(livres.map((l) => l.id), v)} />
                    <label htmlFor={`grupo-${g.id}`} className="text-sm font-semibold text-ink">{g.nome}</label>
                    <span className="text-xs text-ink-subtle tabular-nums">{n ? `${n} de ${g.linhas.length}` : g.linhas.length}</span>
                  </div>
                  <ul className="rounded-lg border border-surface-border divide-y divide-surface-border bg-white">
                    {g.linhas.map((l) => {
                      const aberta = abertos.has(l.id);
                      return (
                        <li key={l.id} data-item-biblioteca={l.id}>
                          <div className="flex items-start">
                            <label className={cn("flex min-h-11 min-w-0 flex-1 items-start gap-2 px-3 py-2", !l.situacao && !l.preso && "cursor-pointer hover:bg-surface-alt")}>
                              <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-acento" checked={l.marcado || !!l.situacao} disabled={!!l.situacao || l.preso} onChange={(e) => marcar([l.id], e.target.checked)} />
                              <span className="min-w-0 flex-1">
                                <span className={cn("block text-sm break-words", l.situacao ? "text-ink-muted" : "text-ink")}>{l.nome}</span>
                                <span className="block text-xs text-ink-muted tabular-nums">{l.resumo}</span>
                              </span>
                              {l.situacao && <span className="shrink-0 rounded-full bg-surface-linha px-2 py-0.5 text-[11px] font-medium text-ink-muted" data-no-cadastro={l.situacao}>{l.situacao === "ativo" ? "No cadastro" : "Inativo"}</span>}
                            </label>
                            {l.detalhe && (
                              <button type="button" aria-expanded={aberta} aria-label={`Detalhes: ${l.nome}`} title="Detalhes" onClick={() => setAbertos((s) => alternar(s, [l.id], !aberta))} data-detalhes={l.id}
                                className="flex h-11 w-11 shrink-0 items-center justify-center text-ink-muted hover:text-ink">
                                <ChevronDown className={cn("h-4 w-4 transition-transform", aberta && "rotate-180")} aria-hidden />
                              </button>
                            )}
                          </div>
                          {aberta && l.detalhe && <div className="space-y-2 px-3 pb-3 pl-9 text-[13px] text-ink-muted" data-detalhe-aberto>{l.detalhe}</div>}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </div>
        )}
    </Drawer>
  );
}

function CaixaDoGrupo({ id, marcado, parte, desabilitado, onChange }: { id: string; marcado: boolean; parte: boolean; desabilitado: boolean; onChange: (v: boolean) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (ref.current) ref.current.indeterminate = parte; }, [parte]);
  return <input ref={ref} id={id} type="checkbox" className="h-4 w-4 accent-acento" checked={marcado} disabled={desabilitado} onChange={(e) => onChange(e.target.checked)} data-marcar-grupo />;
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
