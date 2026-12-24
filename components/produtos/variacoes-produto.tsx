"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Layers, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/avisos";
import { valorParaForm, type GrupoFormProps } from "@/components/cadastros/cadastro-padrao";
import { CADASTROS } from "@/lib/cadastros/registro";
import { useModulos } from "@/components/providers/modulos-provider";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { podeVerCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { formatarQtd } from "@/lib/estoque/regras";
import { numeroDigitado } from "@/lib/forms/erros";
import { codigoDoProduto, SKU_MAX } from "@/lib/produtos/codigo";
import { cn, formatarMoeda } from "@/lib/utils";
import {
  chaveDaCombinacao, combinacoes, conferirAtributos, MAX_ATRIBUTOS, nomeDaVariacao,
  type AtributoVariacao,
} from "@/lib/produtos/variacao";
import type { VariacaoTela, VariacoesDoProduto } from "@/lib/produtos/variacao-server";
import { ErroAoCarregar } from "@/components/ui/sem-dado";

const AJUDA = "Cada combinação vira um produto, com código, preço, código de barras e saldo próprios. Ela entra no orçamento, na OS, na compra e no estoque. Preço vazio = o do produto principal.";
const AJUDA_SALVAR = "As variações são salvas pelo botão Salvar variações; o restante do produto, pelo Salvar do formulário.";
const SAI = "Sai das combinações: fica inativa ao salvar (o histórico continua).";

/** O que é só da variação e não vem do produto principal */
const PROPRIOS_DA_VARIACAO = new Set(["nome", "sku", "gtin", "codigoOrigem", "localEstoque", "estoqueMinimo", "estoqueMaximo", "controlaEstoque"]);

interface Linha { preco: string; gtin: string; sku: string; quantidade: string; custo: string }
const LINHA_VAZIA: Linha = { preco: "", gtin: "", sku: "", quantidade: "", custo: "" };

/**
 * Frente F (item 6): a seção VARIAÇÕES do formulário do produto (grupo "Variações" do registro). Atributos com valores
 * em etiquetas e a lista das combinações com SKU, EAN, estoque e valor. Produto gravado: um botão próprio grava na hora
 * (PUT /api/produtos/[id]/variacoes). Produto novo: monta antes de salvar e grava junto (`variacoes`). Variação: aponta o
 * principal.
 */
export function VariacoesDoProdutoSecao({ item, bloqueado, campos, valores, mudar }: GrupoFormProps) {
  const { pode } = usePermissoes();
  const temEstoque = useModulos().tem("estoque");
  const somenteLeitura = campos.some(bloqueado);
  const [dados, setDados] = useState<VariacoesDoProduto | null>(null);
  const [erroCarga, setErroCarga] = useState<string | null>(null);
  const [atributos, setAtributos] = useState<AtributoVariacao[]>([]);
  const [linhas, setLinhas] = useState<Record<string, Linha>>({});
  const [novoValor, setNovoValor] = useState<Record<number, string>>({});
  const [salvando, setSalvando] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  const id = item?.id;
  const ehVariacao = !!item?.produtoPaiId;

  const aplicar = useCallback((d: VariacoesDoProduto) => {
    setDados(d);
    setAtributos(d.atributos.map((a) => ({ nome: a.nome, valores: [...a.valores] })));
    setLinhas(Object.fromEntries(d.variacoes.map((v) => [v.chave, { ...LINHA_VAZIA, sku: v.sku ?? "", preco: v.valorPadrao == null ? "" : v.valorPadrao.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }), gtin: v.gtin ?? "" }])));
  }, []);

  useEffect(() => {
    if (!id || ehVariacao) return;
    let vivo = true;
    fetch(`/api/produtos/${id}/variacoes`)
      .then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.erro ?? "Não foi possível carregar as variações. Tente de novo."); return j; })
      .then((d) => { if (vivo) aplicar(d); })
      .catch((e) => { if (vivo) setErroCarga(e.message); });
    return () => { vivo = false; };
  }, [id, ehVariacao, aplicar, tentativa]);

  const conferido = useMemo(() => conferirAtributos(atributos), [atributos]);
  const combos = useMemo(() => (conferido.erro ? [] : combinacoes(conferido.atributos)), [conferido]);
  const existentes = useMemo(() => new Map((dados?.variacoes ?? []).map((v) => [v.chave, v])), [dados]);
  const chavesNovas = useMemo(() => new Set(combos.map((c) => chaveDaCombinacao(conferido.atributos, c))), [combos, conferido.atributos]);
  const saem = (dados?.variacoes ?? []).filter((v) => v.ativo && !chavesNovas.has(chaveDaCombinacao(conferido.atributos, v.valores)));

  const corpo = () => ({
    atributos: conferido.erro ? atributos : conferido.atributos,
    variacoes: combos.map((c) => {
      const chave = chaveDaCombinacao(conferido.atributos, c);
      const v = existentes.get(chave); const l = linhas[chave] ?? { ...LINHA_VAZIA, gtin: v?.gtin ?? "", sku: v?.sku ?? "" };
      return {
        chave, valorPadrao: l.preco.trim() || null, gtin: l.gtin.trim() || null, sku: l.sku.trim() || null,
        ...(!v && l.quantidade.trim() && { quantidade: l.quantidade.trim(), ...(l.custo.trim() && { custo: l.custo.trim() }) }),
      };
    }),
  });
  // Produto novo: o que está montado vai no formulário e é gravado junto com o produto
  const montado = !item && atributos.length ? JSON.stringify(corpo()) : "";
  useEffect(() => { if (!item && (valores.variacoes ?? "") !== montado) mudar("variacoes", montado); }, [montado]); // eslint-disable-line react-hooks/exhaustive-deps

  // Só preenche o formulário: nada é gravado até o Salvar. O que identifica a variação (nome, códigos, estoque) fica
  async function usarDadosDoPai() {
    setSalvando(true); setErro(null);
    try {
      const r = await fetch(`/api/cadastros/produtos/${item!.produtoPaiId}`, { cache: "no-store" });
      const pai = await r.json().catch(() => null);
      if (!r.ok || !pai?.id) { setErro(pai?.erro ?? "Não foi possível carregar o produto principal. Tente de novo."); return; }
      for (const c of CADASTROS.produtos.campos) if (c.tipo !== "estruturado" && !PROPRIOS_DA_VARIACAO.has(c.key) && !bloqueado(c)) mudar(c.key, valorParaForm(c, pai[c.key]));
      toast("Dados do produto principal copiados para o formulário.");
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  if (ehVariacao) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-ink-muted" data-variacao-de>
          Este produto é uma variação{item.produtoPai?.nome ? ` de ${item.produtoPai.nome}` : ""}. Os atributos e as outras variações se editam no produto principal.
        </p>
        {!somenteLeitura && (
          <Button type="button" variant="secondary" size="sm" loading={salvando} onClick={() => void usarDadosDoPai()} data-usar-dados-do-pai
            title="Repete unidade, categoria, valor de venda e dados fiscais do produto principal">Utilizar dados do produto principal</Button>
        )}
        {erro && <p className="text-sm text-atrasado-texto" role="alert">{erro}</p>}
      </div>
    );
  }
  if (erroCarga) return <ErroAoCarregar compacto oque="as variações" motivo={erroCarga} onTentar={() => { setErroCarga(null); setTentativa((n) => n + 1); }} />;
  if (item && !dados) return <p className="text-sm text-ink-muted">Carregando as variações…</p>;

  const mudarAtributo = (i: number, a: Partial<AtributoVariacao>) => setAtributos((l) => l.map((x, j) => (j === i ? { ...x, ...a } : x)));
  const addValor = (i: number) => {
    const v = (novoValor[i] ?? "").trim();
    if (!v) return;
    mudarAtributo(i, { valores: [...atributos[i].valores, v] });
    setNovoValor((n) => ({ ...n, [i]: "" }));
  };
  const linha = (chave: string, v?: VariacaoTela): Linha => linhas[chave] ?? { ...LINHA_VAZIA, gtin: v?.gtin ?? "", sku: v?.sku ?? "" };
  const mudarLinha = (chave: string, l: Partial<Linha>) => setLinhas((m) => ({ ...m, [chave]: { ...linha(chave), ...l } }));

  const principal = dados?.produto ?? { nome: valores.nome?.trim() || "Produto", valorPadrao: numeroDigitado(valores.valorPadrao ?? "") };
  // A quantidade inicial só nas variações que nascem agora, para quem lança estoque; o custo, para quem vê custo
  const lancaEstoque = !somenteLeitura && temEstoque && pode("estoque", "gerenciar") && valores.controlaEstoque !== "false";
  const lancaCusto = lancaEstoque && podeVerCustoDeCompra(pode) && combos.some((c) => !existentes.has(chaveDaCombinacao(conferido.atributos, c)));
  const campo = (rotulo: string, largura: string, controle: ReactNode) => (
    <div className={cn("min-w-0", largura)}><span className="block text-[11px] text-ink-muted mb-0.5" aria-hidden>{rotulo}</span>{controle}</div>
  );

  async function salvar() {
    if (conferido.erro) { setErro(conferido.erro); return; }
    setSalvando(true); setErro(null);
    try {
      const r = await fetch(`/api/produtos/${id}/variacoes`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo()) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(j.erro ?? "Não foi possível salvar as variações. Tente de novo."); return; }
      aplicar(j);
      const partes = [j.criadas ? `${j.criadas} ${j.criadas === 1 ? "criada" : "criadas"}` : null, j.inativadas ? `${j.inativadas} ${j.inativadas === 1 ? "inativada" : "inativadas"}` : null].filter(Boolean);
      toast(partes.length ? `Variações salvas: ${partes.join(", ")}.` : "Variações salvas.");
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  return (
    <div className="space-y-4" data-variacoes-produto>
      <p className="text-xs text-ink-muted">{AJUDA}</p>
      <div className="space-y-3">
        {atributos.map((a, i) => (
          <div key={i} className="rounded-lg border border-surface-border p-3 space-y-2" data-atributo={i}>
            <div className="flex items-center gap-2">
              <Input value={a.nome} maxLength={40} placeholder="Atributo (ex.: Capacidade)" aria-label={`Nome do atributo ${i + 1}`} disabled={somenteLeitura}
                onChange={(e) => mudarAtributo(i, { nome: e.target.value })} data-nome-atributo={i} />
              {!somenteLeitura && (
                <button type="button" className="p-2 rounded-lg text-ink-muted hover:text-atrasado hover:bg-surface-alt" aria-label={`Remover o atributo ${a.nome || i + 1}`}
                  onClick={() => setAtributos((l) => l.filter((_, j) => j !== i))} data-remover-atributo={i}><X className="w-4 h-4" /></button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {a.valores.map((v, k) => (
                <span key={`${v}-${k}`} className="inline-flex items-center gap-1 rounded-full bg-surface-alt border border-surface-border pl-2.5 pr-1 py-0.5 text-xs text-ink" data-valor-atributo={v}>
                  {v}
                  {!somenteLeitura && (
                    <button type="button" className="p-0.5 rounded-full hover:bg-white" aria-label={`Remover ${v}`}
                      onClick={() => mudarAtributo(i, { valores: a.valores.filter((_, j) => j !== k) })}><X className="w-3 h-3" /></button>
                  )}
                </span>
              ))}
              {!somenteLeitura && (
                <span className="inline-flex items-center gap-1">
                  <Input value={novoValor[i] ?? ""} maxLength={40} placeholder="Valor (ex.: 12.000)" aria-label={`Novo valor de ${a.nome || "atributo"}`} className="h-8 w-40 text-xs"
                    onChange={(e) => setNovoValor((n) => ({ ...n, [i]: e.target.value }))}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addValor(i); } }} data-novo-valor={i} />
                  <Button type="button" variant="secondary" size="sm" onClick={() => addValor(i)} data-adicionar-valor={i}>Adicionar</Button>
                </span>
              )}
            </div>
          </div>
        ))}
        {!somenteLeitura && atributos.length < MAX_ATRIBUTOS && (
          <Button type="button" variant="secondary" size="sm" onClick={() => setAtributos((l) => [...l, { nome: "", valores: [] }])} data-adicionar-atributo>
            <Plus className="w-4 h-4" aria-hidden /> Adicionar atributo
          </Button>
        )}
      </div>

      {conferido.erro && atributos.length > 0 && <p className="text-sm text-atencao-texto" data-erro-atributos>{conferido.erro}</p>}

      {combos.length > 0 && (
        <div className="rounded-lg border border-surface-border divide-y divide-surface-border" data-combinacoes>
          <p className="px-3 py-2 text-xs font-semibold text-ink-muted flex items-center gap-1.5"><Layers className="w-3.5 h-3.5" aria-hidden /> {combos.length} {combos.length === 1 ? "variação" : "variações"}</p>
          {combos.map((c) => {
            const chave = chaveDaCombinacao(conferido.atributos, c);
            const v = existentes.get(chave);
            const l = linha(chave, v);
            const nome = nomeDaVariacao(principal.nome, conferido.atributos, c);
            return (
              <div key={chave} className="px-3 py-2 grid grid-cols-2 md:flex gap-2 md:items-center" data-combinacao={chave}>
                <div className="col-span-2 min-w-0 md:flex-1">
                  <p className="text-sm text-ink break-words">{nome}</p>
                  <p className="text-xs text-ink-muted">{v ? [`SKU ${codigoDoProduto(v) ?? "—"}`, `saldo ${v.saldo.toLocaleString("pt-BR")}`, !v.ativo && "volta a ficar ativa"].filter(Boolean).join(" · ") : "Nova"}</p>
                </div>
                {campo("Código (SKU)", "md:w-32", <Input value={l.sku} maxLength={SKU_MAX} placeholder="Gerado" disabled={somenteLeitura}
                  aria-label={`Código de ${nome}`} onChange={(e) => mudarLinha(chave, { sku: e.target.value })} data-sku-variacao={chave} />)}
                {campo("Código EAN", "md:w-36", <Input inputMode="numeric" value={l.gtin} maxLength={14} placeholder="Opcional" disabled={somenteLeitura}
                  aria-label={`Código EAN de ${nome}`} onChange={(e) => mudarLinha(chave, { gtin: e.target.value })} data-gtin-variacao={chave} />)}
                {lancaEstoque && (v
                  ? campo("Estoque disponível", "md:w-28", <p className="py-2.5 text-sm tabular-nums text-ink" data-saldo-variacao={chave}>{formatarQtd(v.saldo)}</p>)
                  : campo("Estoque disponível", "md:w-28", <Input inputMode="decimal" value={l.quantidade} placeholder="0" aria-label={`Quantidade em estoque de ${nome}`}
                      onChange={(e) => mudarLinha(chave, { quantidade: e.target.value })} data-quantidade-variacao={chave} />))}
                {lancaCusto && (v ? <div className="hidden md:block md:w-28" />
                  : campo("Custo médio (R$)", "md:w-28", <Input inputMode="decimal" value={l.custo} placeholder="0,00" disabled={!l.quantidade.trim()} aria-label={`Custo médio de ${nome}`}
                      onChange={(e) => mudarLinha(chave, { custo: e.target.value })} data-custo-variacao={chave} />))}
                {campo("Valor de venda (R$)", "md:w-32", <Input inputMode="decimal" value={l.preco} placeholder={principal.valorPadrao == null ? "0,00" : formatarMoeda(principal.valorPadrao)} disabled={somenteLeitura}
                  aria-label={`Preço de ${nome}`} onChange={(e) => mudarLinha(chave, { preco: e.target.value })} data-preco-variacao={chave} />)}
              </div>
            );
          })}
        </div>
      )}

      {saem.length > 0 && (
        <div className="rounded-lg bg-atencao-claro border border-atencao/20 px-3 py-2 text-sm text-atencao-texto" data-variacoes-saem>
          <p className="font-semibold">{SAI}</p>
          <ul className="list-disc pl-5">{saem.map((v) => <li key={v.id}>{v.nome}</li>)}</ul>
        </div>
      )}

      {erro && <p className="text-sm text-atrasado-texto" role="alert" data-erro-variacoes>{erro}</p>}
      {!somenteLeitura && item && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-ink-muted">{AJUDA_SALVAR}</p>
          <Button type="button" onClick={salvar} loading={salvando} disabled={!!conferido.erro && atributos.length > 0} data-salvar-variacoes>Salvar variações</Button>
        </div>
      )}
    </div>
  );
}
