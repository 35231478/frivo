"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { LINHAS_TECLADO, linhaDoTeclado } from "@/components/ui/linhas-teclado";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { dinheiroParaForm, type GrupoFormProps } from "@/components/cadastros/cadastro-padrao";
import { SeletorCadastro, useCadastro } from "@/components/cadastros/seletor-cadastro";
import { QuantidadeUso } from "@/components/estoque/quantidade-uso";
import { ComportamentoDoProduto, useCustosProdutos } from "@/components/estoque/composicao";
import type { ItemCadastro } from "@/lib/cadastros/opcoes";
import { custoDoKit, qtd, type ProdutoDaComposicao } from "@/lib/estoque/composicao";
import { formatarQtd } from "@/lib/estoque/regras";
import { usoDoProduto } from "@/lib/estoque/unidade-uso";
import { numeroDigitado } from "@/lib/forms/erros";
import { comprimentoDoKit, quantidadeDoItemNoKit } from "@/lib/orcamentos/metros-linha";
import { semKits } from "@/lib/produtos/formato";
import { somaDoKit, valorTotalNoKit } from "@/lib/produtos/kit";
import { formatarMoeda } from "@/lib/utils";

type ProdutoLista = ItemCadastro & ProdutoDaComposicao & { unidade?: string | null; valorPadrao?: unknown };
interface ItemEdit { _id: string; produtoId: string; quantidade: string; valorUnitario: string; escalaComprimento: boolean; arredondaCima: boolean }
export interface ItemKitGravado { produtoId: string; quantidade: unknown; valorUnitario?: unknown; escalaComprimento?: boolean | null; arredondaCima?: boolean | null }
export interface KitGravado { comprimentoPadrao?: unknown; valorMetroAdicional?: unknown; itens?: ItemKitGravado[] }

const uid = () => Math.random().toString(36).slice(2);
const textoNum = (v: unknown) => (v == null || v === "" ? "" : String(v).replace(".", ","));
/** "1.500,00" / "2,5" → número; vazio = null; o que não é número segue como veio e o servidor recusa */
const lerNum = (t: string) => (t.trim() ? numeroDigitado(t) ?? t.trim() : null);
const paraEdicao = (itens: readonly ItemKitGravado[]): ItemEdit[] => itens.map((i) => ({
  _id: uid(), produtoId: i.produtoId, quantidade: textoNum(i.quantidade), valorUnitario: dinheiroParaForm(i.valorUnitario), escalaComprimento: !!i.escalaComprimento, arredondaCima: !!i.arredondaCima,
}));
const paraGravar = (itens: readonly ItemEdit[]): ItemKitGravado[] => itens.filter((i) => i.produtoId || i.quantidade !== "1").map((i) => ({
  produtoId: i.produtoId, quantidade: lerNum(i.quantidade), valorUnitario: lerNum(i.valorUnitario), ...(i.escalaComprimento && { escalaComprimento: true, arredondaCima: i.arredondaCima }),
}));
const lerItens = (json: string | undefined): ItemKitGravado[] | null => { try { const v = JSON.parse(json || "null"); return Array.isArray(v) ? v : null; } catch { return null; } };

/** O que o formulário de um kit clonado já traz: os itens e os metros de linha da origem */
export const valoresDoKit = (kit: KitGravado): Record<string, string> => ({
  formato: "KIT",
  itensKit: JSON.stringify((kit.itens ?? []).map((i) => ({ produtoId: i.produtoId, quantidade: Number(i.quantidade), valorUnitario: i.valorUnitario == null ? null : Number(i.valorUnitario), escalaComprimento: !!i.escalaComprimento, arredondaCima: !!i.arredondaCima }))),
  ...(kit.comprimentoPadrao != null && { comprimentoPadrao: textoNum(kit.comprimentoPadrao) }),
  ...(kit.valorMetroAdicional != null && { valorMetroAdicional: dinheiroParaForm(kit.valorMetroAdicional) }),
});

/**
 * Produtos do kit, no cadastro do produto (formato Kit de produtos): produto, quantidade, valor unitário e total de cada
 * item. A soma preenche o Valor de venda enquanto a pessoa não digita outro. Grava junto com o produto (`itensKit`).
 */
export function ItensDoKitSecao({ item, valores, mudar, bloqueado, campos }: GrupoFormProps) {
  const somenteLeitura = campos.some(bloqueado);
  const kit = (item?.kit ?? null) as KitGravado | null;
  const [itens, setItens] = useState<ItemEdit[]>(() => {
    const doForm = lerItens(valores.itensKit) ?? kit?.itens ?? [];
    return doForm.length ? paraEdicao(doForm) : [{ _id: uid(), produtoId: "", quantidade: "1", valorUnitario: "", escalaComprimento: false, arredondaCima: false }];
  });
  const produtos = useCadastro<ProdutoLista>("produtos");
  const precos = useMemo(() => new Map(produtos.itens.map((p) => [p.id, p.valorPadrao == null ? null : Number(p.valorPadrao)])), [produtos.itens]);
  const produtoDe = (id: string) => produtos.itens.find((p) => p.id === id) ?? null;

  const comprimento = valores.comprimentoPadrao ?? textoNum(kit?.comprimentoPadrao);
  const valorMetro = valores.valorMetroAdicional ?? dinheiroParaForm(kit?.valorMetroAdicional);
  const metros = { comprimentoPadrao: lerNum(comprimento) };
  const comprimentoNum = comprimentoDoKit(metros);

  const preenchidos = itens.filter((i) => i.produtoId);
  const conta = (i: ItemEdit) => ({ produtoId: i.produtoId, quantidade: lerNum(i.quantidade) ?? 0, valorUnitario: lerNum(i.valorUnitario), escalaComprimento: i.escalaComprimento, arredondaCima: i.arredondaCima });
  const soma = somaDoKit(preenchidos.map(conta), precos, metros);
  const ids = useMemo(() => itens.map((i) => i.produtoId).filter(Boolean), [itens]);
  const { custos } = useCustosProdutos(ids);
  const custo = custos ? custoDoKit({ ...metros, itens: preenchidos.map(conta) }, custos) : null;

  // O valor de venda acompanha a soma até a pessoa digitar outro; abrir um kit gravado não muda o preço dele
  const mexeu = useRef(false);
  const somaAnterior = useRef(soma.total);
  useEffect(() => {
    const antes = somaAnterior.current;
    somaAnterior.current = soma.total;
    if (!mexeu.current || antes === soma.total) return;
    const atual = lerNum(valores.valorPadrao ?? "");
    if (atual === null || atual === antes) mudar("valorPadrao", soma.total ? soma.total.toFixed(2).replace(".", ",") : "");
  }, [soma.total]); // eslint-disable-line react-hooks/exhaustive-deps

  const trocar = (novos: ItemEdit[]) => { mexeu.current = true; setItens(novos); mudar("itensKit", JSON.stringify(paraGravar(novos))); };
  const patch = (id: string, p: Partial<ItemEdit>) => trocar(itens.map((i) => (i._id === id ? { ...i, ...p } : i)));

  return (
    <div className="space-y-3" data-secao-itens-kit {...LINHAS_TECLADO}>
      {itens.map((it, k) => {
        const p = produtoDe(it.produtoId);
        const total = it.produtoId ? valorTotalNoKit(conta(it), precos, metros) : null;
        const preco = precos.get(it.produtoId);
        return (
          <div key={it._id} className="border border-surface-border rounded-lg p-3 bg-white grid grid-cols-2 sm:grid-cols-[minmax(0,1fr)_120px_130px_110px_auto] gap-x-3 gap-y-2 items-start" data-item-kit {...linhaDoTeclado(!!it.produtoId)}>
            <FormField label="Produto" name={k === 0 ? "itensKit" : undefined} valor={it.produtoId} required className="col-span-2 sm:col-span-1">
              <SeletorCadastro entidade="produtos" itens={produtos.itens} filtrar={semKits} valor={it.produtoId} onChange={(v, p) => {
                // O produto criado aqui entra na lista da seção: preço, unidade e as outras linhas passam a conhecê-lo
                if (p && !produtos.itens.some((x) => x.id === p.id)) produtos.setItens((l) => [...l, p as ProdutoLista]);
                patch(it._id, { produtoId: v });
              }} nome="produtoId" disabled={somenteLeitura} />
            </FormField>
            <FormField label={`${it.escalaComprimento && comprimentoNum ? "Por metro" : "Quantidade"}${usoDoProduto(p) ? ` (${usoDoProduto(p)!.unidadeUso})` : p?.unidade ? ` (${p.unidade})` : ""}`} required>
              <QuantidadeUso produto={p} valor={it.quantidade} onValor={(q) => patch(it._id, { quantidade: q })} placeholder="1" disabled={somenteLeitura} data-quantidade-item />
            </FormField>
            <FormField label="Valor unitário (R$)">
              <Input inputMode="decimal" value={it.valorUnitario} onChange={(e) => patch(it._id, { valorUnitario: e.target.value })} placeholder={preco == null ? "0,00" : preco.toFixed(2).replace(".", ",")} disabled={somenteLeitura} data-valor-item />
            </FormField>
            <div>
              <p className="text-xs text-ink-muted mb-2.5 sm:mt-0.5 sm:mb-4">Valor total</p>
              <p className="text-sm font-medium tabular-nums text-ink" data-total-item>{total == null ? "—" : formatarMoeda(total)}</p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-5 sm:pt-7">
              {p && <ComportamentoDoProduto produto={p} />}
              {!somenteLeitura && (
                <button type="button" onClick={() => trocar(itens.filter((x) => x._id !== it._id))} className="p-1.5 text-ink-muted hover:text-atrasado" aria-label={`Remover ${p?.nome ?? "item"} do kit`}><Trash2 className="w-4 h-4" /></button>
              )}
            </div>
            {comprimentoNum && (
              <div className="col-span-full flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink" data-metros-item>
                <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={it.escalaComprimento} disabled={somenteLeitura} onChange={(e) => patch(it._id, { escalaComprimento: e.target.checked, arredondaCima: e.target.checked && it.arredondaCima })} data-escala-item /> Acompanha os metros de linha</label>
                {it.escalaComprimento && <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={it.arredondaCima} disabled={somenteLeitura} onChange={(e) => patch(it._id, { arredondaCima: e.target.checked })} data-arredonda-item /> Arredonda para cima</label>}
                {it.escalaComprimento && <span className="text-ink-muted" data-no-padrao>Em {formatarQtd(comprimentoNum)} m: {formatarQtd(quantidadeDoItemNoKit({ quantidade: qtd(lerNum(it.quantidade)), escalaComprimento: true, arredondaCima: it.arredondaCima }, metros).quantidade)}{p?.unidade ? ` ${p.unidade}` : ""}</span>}
              </div>
            )}
          </div>
        );
      })}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        {!somenteLeitura && (
          <Button type="button" variant="outline" size="sm" onClick={() => trocar([...itens, { _id: uid(), produtoId: "", quantidade: "1", valorUnitario: "", escalaComprimento: false, arredondaCima: false }])} data-acao="add-item-kit" data-nova-linha><Plus className="w-4 h-4" /> Adicionar produto</Button>
        )}
        {preenchidos.length > 0 && (
          <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm ml-auto">
            {custo && (
              <div className="flex items-center gap-1 text-ink-muted" data-custo-kit={custo.total}><dt>Custo médio:</dt><dd className="tabular-nums text-ink">{formatarMoeda(custo.total)}</dd>
                {custo.semCusto.length > 0 && <span className="text-xs text-atencao-texto">({custo.semCusto.length} sem custo)</span>}
              </div>
            )}
            <div className="flex items-center gap-1 text-ink-muted" data-soma-kit={soma.total}><dt>Soma dos itens:</dt><dd className="font-semibold tabular-nums text-ink">{formatarMoeda(soma.total)}</dd>
              {soma.semValor > 0 && <span className="text-xs text-atencao-texto">({soma.semValor} sem valor)</span>}
              <Dica rotulo="Soma dos itens" texto="Preenche o Valor de venda do kit. O valor digitado no campo prevalece." />
            </div>
          </dl>
        )}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3 pt-3 border-t border-surface-border" data-metros-kit>
        <FormField label="Comprimento padrão (m)" name="comprimentoPadrao" dica="Opcional: os metros de linha que o kit já cobre (ex.: 3 m). No orçamento e na OS, a linha do serviço ganha o campo Metros de linha.">
          <Input inputMode="decimal" value={comprimento} onChange={(e) => { mexeu.current = true; mudar("comprimentoPadrao", e.target.value); }} placeholder="Ex.: 3" disabled={somenteLeitura} data-comprimento-kit />
        </FormField>
        <FormField label="Valor do metro adicional (R$)" name="valorMetroAdicional" dica="O que o serviço soma por metro além do padrão, no lugar do preço de cada material que acompanha os metros.">
          <Input inputMode="decimal" value={valorMetro} onChange={(e) => mudar("valorMetroAdicional", e.target.value)} placeholder="Ex.: 150,00" disabled={somenteLeitura} data-valor-metro-kit />
        </FormField>
      </div>
    </div>
  );
}
