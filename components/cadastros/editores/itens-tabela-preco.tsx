"use client";

import { numeroDigitado } from "@/lib/forms/erros";
import { useMemo, useState } from "react";
import { Minus, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { ErroAoCarregar, PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";
import { AbasSituacao } from "@/components/listagem/abas-situacao";
import { cn, formatarMoeda } from "@/lib/utils";
import { margemSobreVenda } from "@/lib/estoque/preco";
import { calcularValorFinalTabela } from "@/lib/tabela-preco-helpers";
import { filtrarCatalogo, type FiltroTipo } from "@/lib/tabela-preco-selecao";
import { precoNaTabela, type RegraTabela } from "@/lib/precos/tabela-vigente";

export interface CatalogoItem { id: string; nome: string; valorPadrao: number; kind: "SERVICO" | "PRODUTO"; codigo?: string | number | null; custo?: number | null }
export interface ItemEdit {
  /** `dbId`: a linha gravada (o reajuste em massa escolhe por ela); item recém-adicionado não tem */
  _id: string; dbId?: string; catalogoId: string; kind: "SERVICO" | "PRODUTO"; nome: string; valorPadrao: number; inativo: boolean;
  tipoPreco: "VALOR_FIXO" | "DESCONTO_PERCENTUAL"; valorFixo: string; descontoPercent: string;
}
const uid = () => Math.random().toString(36).slice(2);

/** Itens gravados → edição (o serviço/produto vem junto, mesmo inativo no catálogo). */
/** O valor como se digita: 331,20 */
const comCentavos = (n: number) => n.toFixed(2).replace(".", ",");
export function itensParaEdicao(itens: unknown): ItemEdit[] {
  return (Array.isArray(itens) ? itens : []).map((it: any) => {
    const cat = it.servico ?? it.produto;
    return {
      _id: uid(), dbId: it.id, catalogoId: it.servicoId ?? it.produtoId ?? "", kind: it.servicoId ? "SERVICO" : "PRODUTO",
      nome: cat?.nome ?? "(item removido)", valorPadrao: cat?.valorPadrao ? Number(cat.valorPadrao) : 0, inativo: cat?.ativo === false,
      tipoPreco: it.tipoPreco,
      valorFixo: it.valorFixo != null ? comCentavos(Number(it.valorFixo)) : "",
      descontoPercent: it.descontoPercent != null ? String(Number(it.descontoPercent)).replace(".", ",") : "",
    };
  });
}
/** Do catálogo para a tabela: entra com o preço cadastrado como valor fixo inicial */
export const itemDoCatalogo = (c: CatalogoItem): ItemEdit => ({
  _id: uid(), catalogoId: c.id, kind: c.kind, nome: c.nome, valorPadrao: c.valorPadrao, inativo: false,
  tipoPreco: "VALOR_FIXO", valorFixo: c.valorPadrao ? comCentavos(c.valorPadrao) : "", descontoPercent: "",
});

/** Serviços e produtos ativos, com o código e, para quem vê custo, o custo (médio do produto, de cadastro do serviço) */
export async function carregarCatalogo(comCusto: boolean): Promise<{ itens: CatalogoItem[]; erro: boolean }> {
  let erro = false;
  const lista = (url: string) => fetch(url).then((r) => (r.ok ? r.json() : Promise.reject())).catch(() => { erro = true; return []; });
  const [s, p] = await Promise.all([lista("/api/cadastros/servicos?ativo=sim"), lista(`/api/cadastros/produtos?ativo=sim${comCusto ? "&custo=1" : ""}`)]);
  const numero = (v: unknown) => (v == null || v === "" ? null : Number(v));
  const de = (xs: unknown, kind: CatalogoItem["kind"], custo: string) => (Array.isArray(xs) ? xs : []).map((x: any): CatalogoItem => ({
    id: x.id, nome: x.nome, codigo: x.sku ?? x.codigo ?? null, valorPadrao: x.valorPadrao ? Number(x.valorPadrao) : 0, kind, custo: numero(x[custo]),
  }));
  return { itens: [...de(s, "SERVICO", "valorCusto"), ...de(p, "PRODUTO", "custoMedio")], erro };
}

const POR_VEZ = 50;
const TH = "px-3 py-2 font-semibold whitespace-nowrap";
const TD = "flex items-center justify-between gap-3 px-3 py-1.5 sm:table-cell sm:py-2 sm:align-middle";
const Rotulo = ({ children }: { children: React.ReactNode }) => <span className="sm:hidden text-xs text-ink-muted">{children}</span>;

/**
 * Os itens da tabela de preços, como no Conta Azul: uma tabela só com as abas Todos (o catálogo) e Itens adicionados, o
 * preço cadastrado, o preço nesta tabela e a margem (sobre a venda, só para quem vê custo). O item fora da tabela mostra
 * o preço que vale para ele: o da regra de ajuste ou o cadastrado. Sem `onMudar`, só leitura (tela de detalhes).
 */
export function ItensTabelaPreco({ catalogo, erroCatalogo = false, onTentarCatalogo = () => window.location.reload(), itens, onMudar, regra, veCusto, carregando, selecao, acoes }: {
  catalogo: CatalogoItem[]; erroCatalogo?: boolean; onTentarCatalogo?: () => void; itens: ItemEdit[]; onMudar?: (itens: ItemEdit[]) => void; regra: RegraTabela | null; veCusto: boolean; carregando?: boolean;
  /** Marcar itens gravados para o reajuste em massa */
  selecao?: { marcados: ReadonlySet<string>; alternar: (dbId: string) => void };
  acoes?: React.ReactNode;
}) {
  const [aba, setAba] = useState<"todos" | "adicionados">(onMudar ? "todos" : "adicionados");
  const [q, setQ] = useState("");
  const [tipo, setTipo] = useState<FiltroTipo>("TODOS");
  const [mostrar, setMostrar] = useState(POR_VEZ);

  const porId = useMemo(() => new Map(itens.map((i) => [i.catalogoId, i])), [itens]);
  const doCatalogo = useMemo(() => new Map(catalogo.map((c) => [c.id, c])), [catalogo]);
  // O item adicionado que saiu do catálogo (inativo) continua na lista
  const adicionados = useMemo(() => itens.map((i): CatalogoItem => doCatalogo.get(i.catalogoId) ?? { id: i.catalogoId, nome: i.nome, valorPadrao: i.valorPadrao, kind: i.kind }), [itens, doCatalogo]);
  const todos = useMemo(() => [...adicionados.filter((c) => !doCatalogo.has(c.id)), ...catalogo], [adicionados, catalogo, doCatalogo]);
  const visiveis = useMemo(() => filtrarCatalogo(aba === "todos" ? todos : adicionados, { q, tipo, jaNaTabela: new Set() }), [aba, todos, adicionados, q, tipo]);
  const filtrado = !!q.trim() || tipo !== "TODOS";
  const faltam = visiveis.filter((c) => !porId.has(c.id));
  const dentro = visiveis.filter((c) => porId.has(c.id));

  const adicionar = (cs: CatalogoItem[]) => onMudar?.([...itens, ...cs.map(itemDoCatalogo)]);
  const remover = (cs: CatalogoItem[]) => { const ids = new Set(cs.map((c) => c.id)); onMudar?.(itens.filter((i) => !ids.has(i.catalogoId))); };
  const patch = (id: string, p: Partial<ItemEdit>) => onMudar?.(itens.map((i) => (i._id === id ? { ...i, ...p } : i)));
  const filtrar = (f: () => void) => { f(); setMostrar(POR_VEZ); };

  const vazio = aba === "adicionados" && !itens.length
    ? regra ? <PrimeiraVez compacto frase="Nenhum item com preço próprio." texto="Vale a regra de ajuste para o catálogo." data-sem-itens /> : <PrimeiraVez compacto frase="Nenhum item adicionado." data-sem-itens />
    : filtrado ? <SemResultado compacto busca={q.trim()} onLimpar={() => filtrar(() => { setQ(""); setTipo("TODOS"); })} data-sem-itens />
      : <PrimeiraVez compacto frase="Nenhum serviço ou produto cadastrado." data-sem-itens />;
  return (
    <div className="space-y-3" data-itens-tabela>
      <AbasSituacao
        abas={[{ id: "todos", label: "Todos" }, { id: "adicionados", label: "Itens adicionados" }]} valor={aba}
        contagem={{ todos: todos.length, adicionados: itens.length }} onChange={(id) => filtrar(() => setAba(id as typeof aba))}
      />
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-subtle pointer-events-none" aria-hidden />
          <Input value={q} onChange={(e) => filtrar(() => setQ(e.target.value))} placeholder="Pesquisar por nome ou código" aria-label="Pesquisar serviços e produtos" className="pl-9" data-pesquisa-itens />
        </div>
        <Select value={tipo} onChange={(e) => filtrar(() => setTipo(e.target.value as FiltroTipo))} aria-label="Tipo" className="w-full sm:w-48" data-filtro-tipo>
          <option value="TODOS">Serviços e produtos</option>
          <option value="SERVICO">Só serviços</option>
          <option value="PRODUTO">Só produtos</option>
        </Select>
        <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
          {acoes}
          {onMudar && <Button type="button" size="sm" variant="secondary" disabled={!faltam.length} onClick={() => adicionar(faltam)} data-adicionar-todos><Plus className="w-4 h-4" /> Adicionar todos{filtrado && faltam.length ? ` (${faltam.length})` : ""}</Button>}
          {onMudar && <Button type="button" size="sm" variant="secondary" disabled={!dentro.length} onClick={() => remover(dentro)} data-remover-todos><Minus className="w-4 h-4" /> Remover todos{filtrado && dentro.length ? ` (${dentro.length})` : ""}</Button>}
        </div>
      </div>
      {erroCatalogo && <ErroAoCarregar compacto oque="o catálogo" onTentar={onTentarCatalogo} data-erro-catalogo />}
      {carregando ? <p className="text-sm text-ink-subtle text-center py-4">Carregando itens…</p> : !visiveis.length ? (!erroCatalogo || aba === "adicionados") && vazio : (
        <div className="border border-surface-border rounded-lg overflow-hidden">
          <table className="block sm:table w-full text-sm">
            <thead className="hidden sm:table-header-group bg-surface-page text-xs text-ink-muted border-b border-surface-border">
              <tr>
                {selecao && <th className="w-9" aria-label="Reajuste" />}
                <th className={cn(TH, "text-left")}>Item</th>
                <th className={cn(TH, "text-right")}>Preço cadastrado</th>
                <th className={cn(TH, "text-right")}>Preço nesta tabela</th>
                {veCusto && <th className={cn(TH, "text-right")}>Margem</th>}
                {onMudar && <th className={TH} aria-label="Ações" />}
              </tr>
            </thead>
            <tbody className="block sm:table-row-group divide-y divide-surface-linha">
              {visiveis.slice(0, mostrar).map((c) => {
                const it = porId.get(c.id);
                const final = it
                  ? calcularValorFinalTabela(it.tipoPreco, numeroDigitado(it.valorFixo) ?? 0, numeroDigitado(it.descontoPercent) ?? 0, it.valorPadrao)
                  : precoNaTabela({ tipo: c.kind, valorCatalogo: c.valorPadrao }, null, regra)?.valorFinal ?? c.valorPadrao;
                const margem = margemSobreVenda(final, c.custo ?? null);
                const desconto = it?.tipoPreco === "DESCONTO_PERCENTUAL";
                return (
                  <tr key={c.id} className="block py-1.5 sm:table-row sm:py-0" data-item-tabela={c.id} data-adicionado={it ? "" : undefined}>
                    {selecao && (
                      <td className={cn("px-3 pt-1.5 sm:pr-0 sm:align-middle sm:table-cell", !it?.dbId && "hidden")}>
                        {it?.dbId && <input type="checkbox" className="w-4 h-4" checked={selecao.marcados.has(it.dbId)} onChange={() => selecao.alternar(it.dbId!)} aria-label={`Selecionar ${it.nome} para o reajuste`} data-sel-reajuste={it.dbId} />}
                      </td>
                    )}
                    <td className="block px-3 py-1.5 sm:table-cell sm:py-2 sm:align-middle">
                      <span className="text-ink font-medium">{c.nome}</span>
                      {it?.inativo && <span className="ml-1.5 text-[10px] font-semibold bg-atencao-claro text-atencao-texto px-1.5 py-0.5 rounded" title="Inativo no catálogo: o preço continua valendo nesta tabela">inativo</span>}
                      <span className="block text-xs text-ink-muted">{c.kind === "SERVICO" ? "Serviço" : "Produto"}{c.codigo != null && c.codigo !== "" ? ` · ${c.codigo}` : ""}</span>
                    </td>
                    <td className={cn(TD, "sm:text-right tabular-nums whitespace-nowrap text-ink-muted")}><Rotulo>Preço cadastrado</Rotulo>{c.valorPadrao > 0 ? formatarMoeda(c.valorPadrao) : "Sem preço"}</td>
                    <td className={cn(TD, "sm:text-right")}>
                      <Rotulo>Preço nesta tabela</Rotulo>
                      {it && onMudar ? (
                        <span className="inline-flex flex-col items-end gap-0.5">
                          <span className="inline-flex items-center gap-1.5">
                            <Select value={it.tipoPreco} onChange={(e) => patch(it._id, { tipoPreco: e.target.value as ItemEdit["tipoPreco"] })} aria-label={`Tipo de preço de ${c.nome}`} className="w-32" data-tipo-preco>
                              <option value="VALOR_FIXO">Valor (R$)</option>
                              <option value="DESCONTO_PERCENTUAL">Desconto (%)</option>
                            </Select>
                            <Input inputMode="decimal" autoComplete="off" className="w-28 text-right" aria-label={`${desconto ? "Desconto" : "Preço"} de ${c.nome} nesta tabela`} data-preco-item
                              value={desconto ? it.descontoPercent : it.valorFixo} onChange={(e) => patch(it._id, desconto ? { descontoPercent: e.target.value } : { valorFixo: e.target.value })} />
                          </span>
                          {desconto && <span className="text-xs text-ink-muted tabular-nums" data-valor-final>{it.valorPadrao > 0 ? formatarMoeda(final) : "Sem preço cadastrado: digita-se no orçamento"}</span>}
                        </span>
                      ) : <span className={cn("tabular-nums whitespace-nowrap", it ? "font-semibold text-ink" : "text-ink-muted")} data-valor-final>{c.valorPadrao > 0 || final > 0 ? formatarMoeda(final) : "Sem preço"}</span>}
                    </td>
                    {veCusto && <td className={cn(TD, "sm:text-right tabular-nums whitespace-nowrap", margem != null && margem < 0 ? "text-atrasado-texto font-medium" : "text-ink-muted")} data-margem-item><Rotulo>Margem</Rotulo>{margem == null ? "—" : `${margem.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`}</td>}
                    {onMudar && (
                      <td className="block px-3 py-1.5 text-right sm:table-cell sm:w-28 sm:py-2 sm:align-middle">
                        {it
                          ? <Button type="button" size="sm" variant="ghost" onClick={() => remover([c])} aria-label={`Tirar ${c.nome} da tabela`} data-remover-item={c.id}>Remover</Button>
                          : <Button type="button" size="sm" variant="secondary" onClick={() => adicionar([c])} aria-label={`Adicionar ${c.nome} à tabela`} data-adicionar-item={c.id}>Adicionar</Button>}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {visiveis.length > mostrar && (
            <div className="p-2 text-center border-t border-surface-border">
              <Button type="button" variant="ghost" size="sm" onClick={() => setMostrar((n) => n + POR_VEZ)} data-mostrar-mais>Mostrar mais {Math.min(POR_VEZ, visiveis.length - mostrar)}</Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
