"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { Drawer } from "@/components/ui/drawer";
import { Dica } from "@/components/ui/dica";
import { salvarCadastro, type EditorCadastroProps } from "@/components/cadastros/cadastro-padrao";
import { SeletorCadastro, useCadastro } from "@/components/cadastros/seletor-cadastro";
import { ComportamentoDoProduto, CustoDoMaterial, useCustosProdutos } from "@/components/estoque/composicao";
import type { ItemCadastro } from "@/lib/cadastros/opcoes";
import { custoDoKit, erroDosItensDoKit, qtd, type ProdutoDaComposicao } from "@/lib/estoque/composicao";
import { formatarMoeda } from "@/lib/utils";
import { numeroDigitado } from "@/lib/forms/erros";
import { usoDoProduto } from "@/lib/estoque/unidade-uso";
import { formatarQtd } from "@/lib/estoque/regras";
import { comprimentoDoKit, erroDosMetrosDoKit, quantidadeDoItemNoKit } from "@/lib/orcamentos/metros-linha";
import { QuantidadeUso } from "@/components/estoque/quantidade-uso";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

type ProdutoLista = ItemCadastro & ProdutoDaComposicao & { unidade?: string | null };
interface ItemEdit { _id: string; produtoId: string; quantidade: string; escalaComprimento: boolean; arredondaCima: boolean }
const uid = () => Math.random().toString(36).slice(2);

/** Itens gravados → edição */
const paraEdicao = (itens: unknown): ItemEdit[] =>
  (Array.isArray(itens) ? itens : []).map((it: { produtoId: string; quantidade: unknown; escalaComprimento?: boolean; arredondaCima?: boolean }) => ({ _id: uid(), produtoId: it.produtoId, quantidade: textoNum(qtd(it.quantidade)), escalaComprimento: !!it.escalaComprimento, arredondaCima: !!it.arredondaCima }));
const textoNum = (v: unknown) => (v == null || v === "" ? "" : String(v).replace(".", ","));
/** "1.500,00" / "1.500" / "2,5" / "1.5" → número (lib/forms/erros); vazio = null; o que não é número segue como veio e o servidor recusa */
const lerNum = (t: string) => (t.trim() ? numeroDigitado(t) ?? t.trim() : null);

/**
 * Editor de kit de material (CadastroPadrao › kits-material): nome, descrição e os itens (produto + quantidade).
 * O comportamento de cada item vem da categoria do produto (E3.1) e o custo somado é só referência
 * (custo médio × quantidade). Grava pela rota genérica.
 */
export function EditorKitMaterial({ item, copiaDe, aberto, onFechar, onSalvo }: EditorCadastroProps) {
  const [nome, setNome] = useState("");
  const [descricao, setDescricao] = useState("");
  const [itens, setItens] = useState<ItemEdit[]>([]);
  // Parte 3 (metros de linha): o comprimento que o kit cobre e o valor do metro adicional
  const [comprimento, setComprimento] = useState("");
  const [valorMetro, setValorMetro] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [carregando, setCarregando] = useState(false);
  // Só grava os itens depois de carregá-los: salvar com a lista vazia apagaria o kit
  const [itensOk, setItensOk] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const produtos = useCadastro<ProdutoLista>("produtos");

  useEffect(() => {
    if (!aberto) return;
    const base = item ?? copiaDe;
    setErro(""); setNome(item?.nome ?? (copiaDe ? `${copiaDe.nome} (cópia)` : "")); setDescricao((base?.descricao as string | null) ?? ""); setItens([]); setItensOk(!base);
    setComprimento(textoNum(base?.comprimentoPadrao)); setValorMetro(textoNum(base?.valorMetroAdicional));
    if (!base) return;
    let cancelado = false;
    setCarregando(true);
    fetch(`/api/cadastros/kits-material/${base.id}`, { cache: "no-store" })
      .then(async (r) => { const d = await r.json().catch(() => null); if (cancelado) return; if (r.ok && d) { setItens(paraEdicao(d.itens)); setItensOk(true); } else setErro(d?.erro ?? "Não foi possível carregar os itens do kit."); })
      .catch(() => { if (!cancelado) setErro("Sem conexão: os itens não foram carregados. Tente de novo."); })
      .finally(() => { if (!cancelado) setCarregando(false); });
    return () => { cancelado = true; };
  }, [aberto, item, copiaDe, tentativa]);

  const produtoDe = (id: string) => produtos.itens.find((p) => p.id === id) ?? null;
  const ids = useMemo(() => itens.map((i) => i.produtoId).filter(Boolean), [itens]);
  const { custos, carregando: custosCarregando } = useCustosProdutos(ids);
  // Sem permissão de ver custo de compra (custos === null): nem o custo por item nem o total aparecem
  const custo = custos ? custoDoKit({ comprimentoPadrao: lerNum(comprimento), itens: itens.filter((i) => i.produtoId).map((i) => ({ produtoId: i.produtoId, quantidade: lerNum(i.quantidade), escalaComprimento: i.escalaComprimento, arredondaCima: i.arredondaCima })) }, custos) : null;
  const comprimentoNum = comprimentoDoKit({ comprimentoPadrao: lerNum(comprimento) });
  const patch = (id: string, p: Partial<ItemEdit>) => setItens((arr) => arr.map((i) => (i._id === id ? { ...i, ...p } : i)));

  async function salvar() {
    if (!nome.trim()) { setErro("Informe o nome do kit."); return; }
    if (!itensOk) { setErro("Os itens do kit não carregaram: feche e abra de novo antes de salvar."); return; }
    const problema = erroDosItensDoKit(itens.map((i) => ({ ...i, quantidade: lerNum(i.quantidade) }))) ?? erroDosMetrosDoKit({ comprimentoPadrao: lerNum(comprimento), valorMetroAdicional: lerNum(valorMetro) }, itens.map((i) => ({ ...i, quantidade: lerNum(i.quantidade) })));
    if (problema) { setErro(problema); return; }
    setSalvando(true); setErro("");
    const r = await salvarCadastro("kits-material", item?.id ?? null, {
      nome: nome.trim(), descricao: descricao.trim() || null,
      // Parte 3: os metros só vão quando o kit tem (ou tinha: apagar manda vazio); a marca do item, só quando ligada
      ...(comprimento.trim() || valorMetro.trim() || item?.comprimentoPadrao != null || item?.valorMetroAdicional != null ? { comprimentoPadrao: lerNum(comprimento), valorMetroAdicional: lerNum(valorMetro) } : {}),
      itens: itens.map((i) => ({ produtoId: i.produtoId, quantidade: lerNum(i.quantidade), ...(i.escalaComprimento && { escalaComprimento: true, arredondaCima: i.arredondaCima }) })),
    });
    setSalvando(false);
    if (!r.ok) { setErro(r.erro); return; }
    onSalvo(r.item);
  }

  return (
    <Drawer
      aberto={aberto} onFechar={onFechar}
      titulo={item ? `Editar ${item.nome}` : "Novo kit de material"}
      largura="w-full sm:w-[58vw] sm:min-w-[520px] sm:max-w-[860px]"
      rodape={<>
        <Button type="button" variant="secondary" onClick={onFechar}>Cancelar</Button>
        <Button type="button" loading={salvando} disabled={carregando} onClick={salvar}><Check className="w-4 h-4" /> {item ? "Salvar" : "Criar"}</Button>
      </>}
    >
      <div className="space-y-4" data-editor-kit>
        {erro && <div role="alert" className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2">{erro}</div>}
        {item && item.ativo === false && <p className="text-sm bg-atencao-claro border border-atencao/20 text-atencao-texto rounded-lg px-3 py-2">Kit inativo: os serviços que já o usam continuam com ele; ele só não é oferecido em composições novas.</p>}

        <FormField label="Nome" required><Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Kit instalação split 12k" maxLength={120} /></FormField>
        <FormField label="Descrição"><Textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} rows={2} maxLength={1000} /></FormField>
        <div className="grid grid-cols-2 gap-3" data-metros-kit>
          <FormField label="Comprimento padrão (m)" dica="Opcional: os metros de linha que o kit já cobre (ex.: 3 m). No orçamento e na OS, a linha do serviço ganha o campo Metros de linha.">
            <Input inputMode="decimal" value={comprimento} onChange={(e) => setComprimento(e.target.value)} placeholder="Ex.: 3" data-comprimento-kit />
          </FormField>
          <FormField label="Valor do metro adicional (R$)" dica="O que o serviço soma por metro além do padrão (no lugar do preço de venda de cada material que acompanha os metros).">
            <Input inputMode="decimal" value={valorMetro} onChange={(e) => setValorMetro(e.target.value)} placeholder="Ex.: 150,00" data-valor-metro-kit />
          </FormField>
        </div>

        <div>
          <div className="flex items-center gap-1 mb-2">
            <h5 className="text-xs font-bold text-ink-muted uppercase tracking-wider">Itens do kit</h5>
            <Dica rotulo="Itens do kit" texto="Produto e quantidade por kit; Material ou Peça vem do Uso de cada produto. Alterar o kit muda os serviços que o usam; no orçamento e na OS, ele vira cópia editável." />
          </div>
          <div className="space-y-2">
            {carregando && <p className="text-sm text-ink-subtle text-center py-4">Carregando itens…</p>}
            {!carregando && itens.length === 0 && (itensOk
              ? <PrimeiraVez compacto frase="Nenhum item neste kit." texto="Adicione os produtos do kit." />
              : <ErroAoCarregar compacto oque="os itens" motivo={erro} onTentar={() => setTentativa((n) => n + 1)} />)}
            {itens.map((it) => {
              const p = produtoDe(it.produtoId);
              return (
                <div key={it._id} className="border border-surface-border rounded-lg p-3 bg-white grid grid-cols-1 sm:grid-cols-[1fr_120px_auto] gap-2 items-end" data-item-kit>
                  <FormField label="Produto" required>
                    <SeletorCadastro entidade="produtos" itens={produtos.itens} valor={it.produtoId} onChange={(v) => patch(it._id, { produtoId: v })} nome="produtoId" semCriar />
                  </FormField>
                  <FormField label={`${it.escalaComprimento && comprimentoNum ? "Por metro" : "Quantidade"}${usoDoProduto(p) ? ` (${usoDoProduto(p)!.unidadeUso})` : p?.unidade ? ` (${p.unidade})` : ""}`} required>
                    <QuantidadeUso produto={p} valor={it.quantidade} onValor={(q) => patch(it._id, { quantidade: q })} placeholder="1" data-quantidade-item />
                  </FormField>
                  <div className="flex items-center justify-between sm:justify-end gap-2 pb-2">
                    {p && <ComportamentoDoProduto produto={p} />}
                    {p && <CustoDoMaterial produtoId={p.id} quantidade={qtd(lerNum(it.quantidade))} custos={custos} />}
                    <button type="button" onClick={() => setItens((a) => a.filter((x) => x._id !== it._id))} className="p-1.5 text-ink-muted hover:text-atrasado" aria-label={`Tirar ${p?.nome ?? "item"} do kit`}><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                  {comprimentoNum && (
                    <div className="sm:col-span-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink" data-metros-item>
                      <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={it.escalaComprimento} onChange={(e) => patch(it._id, { escalaComprimento: e.target.checked, arredondaCima: e.target.checked && it.arredondaCima })} data-escala-item /> Acompanha os metros</label>
                      {it.escalaComprimento && <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={it.arredondaCima} onChange={(e) => patch(it._id, { arredondaCima: e.target.checked })} data-arredonda-item /> Arredonda para cima (inteiro)</label>}
                      {it.escalaComprimento && <span className="text-ink-muted" data-no-padrao>Em {formatarQtd(comprimentoNum)} m: {formatarQtd(quantidadeDoItemNoKit({ quantidade: lerNum(it.quantidade) ?? 0, escalaComprimento: true, arredondaCima: it.arredondaCima }, { comprimentoPadrao: comprimentoNum }).quantidade)} {p?.unidade ?? ""}</span>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 mt-3">
            <Button type="button" variant="outline" size="sm" onClick={() => setItens((a) => [...a, { _id: uid(), produtoId: "", quantidade: "1", escalaComprimento: false, arredondaCima: false }])} data-acao="add-item-kit"><Plus className="w-4 h-4" /> Adicionar produto</Button>
            {itens.length > 0 && custo && custos && (
              <span className="text-sm text-ink-muted flex items-center gap-1" data-custo-kit={custo.total}>
                Custo de referência: <strong className="tabular-nums text-ink">{custosCarregando && !custos.size ? "…" : formatarMoeda(custo.total)}</strong>
                {custo.semCusto.length > 0 && <span className="text-[11px] text-atencao-texto">({custo.semCusto.length} sem custo de compra)</span>}
                <Dica rotulo="Custo de referência" texto="Soma do custo médio × quantidade dos itens. Só referência: não altera preço nenhum." />
              </span>
            )}
          </div>
        </div>
      </div>
    </Drawer>
  );
}
