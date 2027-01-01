"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowRightLeft, Check, Lightbulb, Link2, Loader2, PackagePlus, Save, Search, Sparkles, X } from "lucide-react";
import { confirmar, toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { BuscaSelect } from "@/components/ui/busca-select";
import { Input } from "@/components/ui/input";
import { RodapeAcoes } from "@/components/ui/rodape-acoes";
import { RodapeTelaCheia } from "@/components/ui/tela-cheia";
import { cn, formatarMoeda } from "@/lib/utils";
import { PLANILHA } from "@/lib/planilha";
import { formatarQtd } from "@/lib/estoque/regras";
import { Dica } from "@/components/ui/dica";
import { avisoCusto, converterItem, formatarFator, lerNumero, mesmaUnidade, unidadeTributavelDoProduto } from "@/lib/estoque/preco";
import { formatarNcm } from "@/lib/compras/rotulos";
import { PrecoVenda, type PrecoDefinido } from "@/components/estoque/preco-venda";
import { corpoFinanceiro, FinanceiroNotaEditor, financeiroInicial, type FinanceiroNota, type FinanceiroUi } from "@/components/compras/financeiro-nota";
import { ComprasJaRecebidas, SugestoesPedido } from "@/components/compras/pedido-da-nota";
import { textoLancarDeNovo, type CompraRecebidaTela, type SugestaoPedidoTela } from "@/lib/compras/conciliacao";
import { fatorDoCadastro, type ConversaoCompra } from "@/lib/produtos/conversao-compra";
import type { FatorDoXml } from "@/lib/compras/nfe";
import { useModulos } from "@/components/providers/modulos-provider";

export interface FiscalProduto { ncm: string | null; cest: string | null; gtin: string | null; origemMercadoria: string | null; unidadeTributavel: string | null }
export interface ProdutoConciliacao {
  /** Código do produto (a busca também acha por ele) */
  codigo?: string | number | null;
  id: string; nome: string; unidade: string; saldo?: number;
  /** preço de venda atual, margem alvo e custo médio (por unidade do produto) */
  preco: number | null; margemVenda: number | null; custo: number | null;
  fiscal: FiscalProduto;
  /** A conversão de unidade na compra do cadastro do produto */
  conversoes?: ConversaoCompra[];
}
export interface ItemConciliacao {
  id: string; numeroItem: number; codigoFornecedor: string; descricaoFornecedor: string;
  unidade: string; quantidade: number; valorUnitario: number; valorTotal: number;
  /** o custo por unidade da nota, com frete, seguro, outras despesas, IPI, ICMS-ST e desconto */
  custoUnitario: number;
  fiscal: FiscalProduto;
  /** fator salvo no item: 1 [unidade da nota] = fator [unidade do produto] */
  fator: number;
  /** o que o de-para deste fornecedor aprendeu para este código */
  fatorAprendido: { unidade: string | null; fator: number } | null;
  /** a conversão que o XML traz (unidade comercial × tributável): só vem preenchida, para a pessoa conferir */
  fatorDoXml?: FatorDoXml | null;
  produto: ProdutoConciliacao | null;
  /** Sem vínculo: o produto do cadastro que parece ser este item (só sugere) */
  parecido?: ProdutoConciliacao | null;
  /** veio vinculado pelo de-para (aprendido de nota anterior deste fornecedor) */
  aprendido: boolean;
  /** preço de venda já definido nesta nota (rascunho salvo), aplicado ao produto só ao lançar */
  precoRascunho?: PrecoDefinido | null;
}
type Escolha = { modo: "existente"; produto: ProdutoConciliacao } | { modo: "novo"; nome: string; unidade: string } | null;
type PrecoTela = PrecoDefinido | null | "invalido";

const moeda4 = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 4 });
const unidadeDoProduto = (i: ItemConciliacao, e: Escolha) => (e?.modo === "existente" ? e.produto.unidade : e?.modo === "novo" ? (e.unidade.trim() || i.unidade) : null);
const CAMPOS_FISCAIS = [["ncm", "NCM"], ["cest", "CEST"], ["gtin", "GTIN"], ["origemMercadoria", "origem"], ["unidadeTributavel", "un. trib."]] as const;

/** Fator para começar: mesma unidade = 1; o salvo/aprendido se houver; senão vazio (a pessoa informa). */
function fatorInicial(i: ItemConciliacao, fornecedorId?: string | null): string {
  if (!i.produto) return "";
  if (mesmaUnidade(i.unidade, i.produto.unidade)) return "1";
  const aprendidoValido = i.fatorAprendido && (i.fatorAprendido.unidade == null || mesmaUnidade(i.fatorAprendido.unidade, i.unidade));
  return i.fator !== 1 || aprendidoValido ? formatarFator(i.fator) : textoSugerido(i.produto, i, fornecedorId);
}
/** O fator do cadastro do produto para a unidade da nota; sem ele, o que o XML traz ("" = nenhum dos dois diz) */
function textoSugerido(p: ProdutoConciliacao, i: ItemConciliacao, fornecedorId?: string | null): string {
  const f = fatorDoCadastro(p.conversoes, i.unidade, fornecedorId);
  return f == null ? textoDoXml(i, p.unidade) : formatarFator(f);
}
/** A conversão do XML serve quando a unidade tributável da nota é a do produto */
const textoDoXml = (i: ItemConciliacao, unidade: string | null) => (i.fatorDoXml && mesmaUnidade(i.fatorDoXml.unidade, unidade) ? formatarFator(i.fatorDoXml.fator) : "");
/** Fator em uso: mesma unidade = 1; senão o digitado (null = falta ou inválido) */
function fatorEfetivo(i: ItemConciliacao, e: Escolha, txt: string): number | null {
  const un = unidadeDoProduto(i, e);
  if (un == null) return null;
  if (mesmaUnidade(i.unidade, un)) return 1;
  const f = lerNumero(txt);
  return f != null && f > 0 ? f : null;
}

/**
 * Central de lançamento da nota de compra (rascunho até "Confirmar e lançar"):
 *  - itens: cada um → produto existente (busca) OU produto novo (nome e unidade editáveis na linha);
 *    o que o fornecedor já mandou antes chega vinculado ("aprendido"), com o fator de conversão;
 *    unidade diferente = "1 [unidade da nota] = ___ [unidade do produto]";
 *  - preço de venda NA LINHA (custo · preço · margem · markup, ao vivo): definido aqui, vai para o produto
 *    só ao lançar; custo diferente do custo médio: só AVISA;
 *  - financeiro: categoria e centro de custo (padrão do fornecedor), forma de pagamento (do XML) e as
 *    parcelas editáveis, com o boleto de cada uma.
 * "Salvar rascunho" grava tudo sem lançar; "Confirmar e lançar" faz tudo numa transação.
 */
export function ConciliacaoNota({ notaId, fornecedorId = null, itens, pedidos, podeLancar, motivoSemLancar, cancelada = false, financeiro, podePrecificar = false, sugestoes: sugestoesDoServidor = [], automaticoId: automaticoDoServidor = null, recebidas: recebidasDoServidor = [], podeVincular = false, outrasAcoes }: {
  /** As ações da nota (Descartar), antes do Salvar rascunho, no rodapé */
  outrasAcoes?: ReactNode;
  notaId: string; itens: ItemConciliacao[];
  /** De quem é a nota: a conversão do cadastro pode ser só deste fornecedor */
  fornecedorId?: string | null;
  /** Pedidos em aberto que o usuário pode escolher (Compras › gerenciar; vazio = não escolhe) */
  pedidos: { id: string; numero: string }[];
  /** Pedidos que combinam com a NF e por quê; `automaticoId` = o idêntico, que vincula sozinho ao lançar */
  sugestoes?: SugestaoPedidoTela[]; automaticoId?: string | null;
  /** Compras do fornecedor que já entraram sem NF; `podeVincular` = Compras › gerenciar */
  recebidas?: CompraRecebidaTela[]; podeVincular?: boolean;
  /** Fluxo de caixa ou Compras › Lançar notas de compra: lança e mexe no financeiro */
  podeLancar: boolean; motivoSemLancar?: string | null; cancelada?: boolean;
  financeiro: FinanceiroNota;
  /** Configurações › gerenciar (cadastro de produtos): define o preço de venda na linha */
  podePrecificar?: boolean;
}) {
  const router = useRouter();
  const [escolhas, setEscolhas] = useState<Record<string, Escolha>>(() =>
    Object.fromEntries(itens.map((i) => [i.id, i.produto ? { modo: "existente", produto: i.produto } : null])));
  const [fatores, setFatores] = useState<Record<string, string>>(() => Object.fromEntries(itens.map((i) => [i.id, fatorInicial(i, fornecedorId)])));
  const [precos, setPrecos] = useState<Record<string, PrecoTela>>(() => Object.fromEntries(itens.map((i) => [i.id, i.precoRascunho ?? null])));
  const [fin, setFin] = useState<FinanceiroUi>(() => financeiroInicial(financeiro));
  // Módulo Financeiro desligado: a nota entra sem conta a pagar — o bloco do financeiro nem aparece
  const temFinanceiro = useModulos().tem("financeiro");
  const [pedidoId, setPedidoId] = useState("");
  const [enviando, setEnviando] = useState<"salvar" | "lancar" | null>(null);
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);

  const definir = (i: ItemConciliacao, e: Escolha) => {
    const antes = escolhas[i.id];
    setEscolhas((s) => ({ ...s, [i.id]: e }));
    const un = unidadeDoProduto(i, e);
    // editar o nome do produto novo (mesma unidade) não é trocar de produto: fator e preço ficam
    const mesmoProduto = (antes?.modo === "existente" && e?.modo === "existente" && antes.produto.id === e.produto.id) || (antes?.modo === "novo" && e?.modo === "novo");
    // trocou o produto (ou a unidade): fator volta para 1 (mesma unidade) ou fica em branco para informar
    if (!mesmoProduto || unidadeDoProduto(i, antes) !== un)
      setFatores((f) => ({ ...f, [i.id]: un != null && mesmaUnidade(i.unidade, un) ? "1" : e?.modo !== "existente" ? textoDoXml(i, un) : e.produto.id === i.produto?.id ? fatorInicial(i, fornecedorId) : textoSugerido(e.produto, i, fornecedorId) }));
    // o preço definido era para o produto anterior: começa de novo
    if (!mesmoProduto) setPrecos((p) => ({ ...p, [i.id]: null }));
    setMsg(null);
  };
  const completo = (i: ItemConciliacao) => {
    const e = escolhas[i.id];
    return !!e && (e.modo === "existente" || e.nome.trim().length >= 2) && fatorEfetivo(i, e, fatores[i.id] ?? "") != null;
  };
  const vinculados = itens.filter(completo).length;
  const { sugestoes, automaticoId, recebidas } = useSugestoes(notaId, { sugestoes: sugestoesDoServidor, automaticoId: automaticoDoServidor, recebidas: recebidasDoServidor }, itens.map((i) => {
    const e = escolhas[i.id];
    return { itemId: i.id, produtoId: e?.modo === "existente" ? e.produto.id : null, fator: fatorEfetivo(i, e, fatores[i.id] ?? "") };
  }));
  type CorpoItem = ({ itemId: string; produtoId: string } | { itemId: string; novo: { nome: string; unidade: string | null } }) & { fator?: number; preco?: PrecoDefinido | null };
  const corpoItens = () => itens.flatMap((i): CorpoItem[] => {
    const e = escolhas[i.id];
    if (!e) return [];
    const fator = fatorEfetivo(i, e, fatores[i.id] ?? "") ?? undefined;
    // preço só vai no corpo de quem pode precificar (sem o campo, o servidor não mexe)
    const preco = podePrecificar ? { preco: precos[i.id] === "invalido" ? null : (precos[i.id] as PrecoDefinido | null) } : {};
    return e.modo === "existente"
      ? [{ itemId: i.id, produtoId: e.produto.id, fator, ...preco }]
      : [{ itemId: i.id, novo: { nome: e.nome.trim(), unidade: e.unidade.trim() || null }, fator, ...preco }];
  });

  async function enviar(acao: "salvar" | "lancar") {
    setMsg(null);
    const invalido = itens.find((i) => precos[i.id] === "invalido" && escolhas[i.id]);
    if (invalido && podePrecificar) { setMsg({ tipo: "erro", texto: `Item ${invalido.numeroItem}: preço de venda inválido. Corrija ou mantenha o preço atual.` }); return; }
    const novoSemNome = itens.find((i) => { const e = escolhas[i.id]; return e?.modo === "novo" && e.nome.trim().length < 2; });
    if (novoSemNome) { setMsg({ tipo: "erro", texto: `Item ${novoSemNome.numeroItem}: dê um nome ao produto novo.` }); return; }
    let corpoFin: Record<string, unknown> | undefined;
    if (podeLancar && temFinanceiro) {
      const f = corpoFinanceiro(fin, financeiro);
      if (!f.ok) { setMsg({ tipo: "erro", texto: f.erro }); return; }
      corpoFin = f.corpo;
    }
    if (acao === "lancar" && recebidas.length && !(await confirmar({
      titulo: "Lançar a nota?", mensagem: textoLancarDeNovo(recebidas.map((c) => c.numero)), confirmarTexto: "Lançar mesmo assim", cancelarTexto: "Voltar", perigo: true,
    }))) return;
    setEnviando(acao);
    try {
      const corpo = { itens: corpoItens(), ...(corpoFin && { financeiro: corpoFin }), ...(acao === "lancar" && { pedidoCompraId: pedidoId || null }) };
      const r = await fetch(acao === "salvar" ? `/api/compras/notas/${notaId}/conciliacao` : `/api/compras/notas/${notaId}/lancar`, {
        method: acao === "salvar" ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setMsg({ tipo: "erro", texto: j.erro ?? "Não foi possível concluir. Tente de novo." }); return; }
      // Sucesso é toast (padrão da casa); a tela fica só com erro de validação
      setMsg(null);
      toast(acao === "salvar"
        ? (j.faltam ? `Rascunho salvo. ${j.faltam === 1 ? "Falta 1 item" : `Faltam ${j.faltam} itens`} sem produto.` : "Rascunho salvo: tudo pronto para lançar.")
        : temFinanceiro && fin.gerar ? "Nota lançada: entrada no estoque e conta a pagar criadas." : "Nota lançada: entrada no estoque registrada.");
      router.refresh();
    } catch {
      setMsg({ tipo: "erro", texto: "Sem conexão. Tente de novo." });
    } finally { setEnviando(null); }
  }

  const semVinculo = itens.filter((i) => !escolhas[i.id]);
  return (
    <div className="space-y-4">
      <div className="card overflow-hidden">
        <div className="px-4 py-3 border-b border-surface-border bg-surface-alt/40 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-ink">Itens da nota <span className="text-ink-muted font-normal">· <span data-vinculados>{vinculados}</span> de {itens.length} com produto</span></p>
          {semVinculo.length > 0 && (
            <button type="button" className="text-xs font-semibold text-primary-600 hover:underline" data-criar-todos
              onClick={() => semVinculo.forEach((i) => definir(i, { modo: "novo", nome: i.descricaoFornecedor, unidade: i.unidade }))}>
              {semVinculo.length === 1 ? "Criar produto novo para o item sem vínculo" : `Criar produto novo para os ${semVinculo.length} sem vínculo`}
            </button>
          )}
        </div>
        <ul className="divide-y divide-surface-border">
          {itens.map((i) => (
            <li key={i.id} data-item={i.numeroItem} className="px-4 py-3 space-y-3">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] text-ink-muted">Item {i.numeroItem} · cód. <span className={PLANILHA.codigo}>{i.codigoFornecedor}</span>{i.fiscal.ncm && ` · NCM ${formatarNcm(i.fiscal.ncm)}`}</p>
                  <p className="text-sm font-semibold text-ink">{i.descricaoFornecedor}</p>
                  <p className="text-xs text-ink-muted mt-0.5 tabular-nums">{formatarQtd(i.quantidade)} {i.unidade} × {moeda4(i.valorUnitario)} = <span className="font-semibold text-ink">{formatarMoeda(i.valorTotal)}</span></p>
                </div>
                <Vinculo item={i} escolha={escolhas[i.id]} onChange={(e) => definir(i, e)} />
              </div>
              {escolhas[i.id] && (
                <Linha fornecedorId={fornecedorId} item={i} escolha={escolhas[i.id]} fatorTxt={fatores[i.id] ?? ""} podePrecificar={podePrecificar}
                  preco={precos[i.id]} onPreco={(v) => { setPrecos((p) => ({ ...p, [i.id]: v })); setMsg(null); }}
                  onFator={(t) => { setFatores((f) => ({ ...f, [i.id]: t })); setMsg(null); }} />
              )}
            </li>
          ))}
        </ul>
      </div>

      {temFinanceiro && <FinanceiroNotaEditor nota={financeiro} valor={fin} onChange={(v) => { setFin(v); setMsg(null); }} podeEditar={podeLancar} cancelada={cancelada} />}

      <ComprasJaRecebidas notaId={notaId} compras={recebidas} podeVincular={podeVincular} />
      {(pedidos.length > 0 || sugestoes.length > 0) && (
        <div className="card p-4 space-y-3" data-pedido-compra>
          <SugestoesPedido sugestoes={sugestoes} automaticoId={automaticoId} escolhido={pedidoId} podeEscolher={pedidos.length > 0}
            onEscolher={(id) => { setPedidoId(id); setMsg(null); }} />
          {pedidos.length > 0 && (
            <div className="block text-sm max-w-md">
              <span className="text-[11px] uppercase tracking-wider font-semibold text-ink-muted">Pedido de compra (opcional)</span>
              {/* Pedidos em aberto crescem: o seletor com busca da casa (digitar filtra pelo número) */}
              <div className="mt-1">
                <BuscaSelect
                  rotulo="Pedido de compra" value={pedidoId} onChange={setPedidoId}
                  // a ordem em que os pedidos chegaram do servidor (mais novo primeiro) fica legível
                  // na página: com a lista fechada, as opções só existem no cliente
                  atributos={{ "data-pedido": "", "data-pedidos": pedidos.map((p) => p.id).join(",") }}
                  placeholder={automaticoId ? "Automático (o pedido idêntico)" : "Sem pedido"}
                  options={pedidos.map((p) => ({ value: p.id, label: p.numero }))}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {msg && <p role={msg.tipo === "erro" ? "alert" : "status"} className={cn("text-sm font-medium", msg.tipo === "ok" ? "text-success-700" : "text-atrasado")}>{msg.texto}</p>}
      {!podeLancar && motivoSemLancar && <p className="text-xs text-ink-muted" data-sem-lancar>{motivoSemLancar}</p>}
      <RodapeTelaCheia>
        <RodapeAcoes>
          {outrasAcoes}
          <Button type="button" variant="secondary" onClick={() => enviar("salvar")} loading={enviando === "salvar"} disabled={!!enviando} data-salvar-rascunho>
            <Save className="w-4 h-4" /> Salvar rascunho
          </Button>
          <Button type="button" onClick={() => enviar("lancar")} loading={enviando === "lancar"} disabled={!!enviando || !podeLancar || vinculados < itens.length} data-lancar-nota>
            <Check className="w-4 h-4" /> Confirmar e lançar
          </Button>
        </RodapeAcoes>
      </RodapeTelaCheia>
    </div>
  );
}

/** Os pedidos sugeridos, refeitos quando a pessoa liga ou troca um produto (sem gravar nada). Falhou: ficam os da página */
function useSugestoes(notaId: string, doServidor: { sugestoes: SugestaoPedidoTela[]; automaticoId: string | null; recebidas: CompraRecebidaTela[] }, itens: { itemId: string; produtoId: string | null; fator: number | null }[]) {
  const chave = JSON.stringify(itens);
  const inicial = useRef(chave);
  const [r, setR] = useState<{ chave: string; sugestoes: SugestaoPedidoTela[]; automaticoId: string | null; recebidas: CompraRecebidaTela[] } | null>(null);
  useEffect(() => {
    if (chave === inicial.current) return;
    const abortar = new AbortController();
    const t = setTimeout(async () => {
      try {
        const resp = await fetch(`/api/compras/notas/${notaId}/sugestoes`, { method: "POST", headers: { "Content-Type": "application/json" }, body: `{"itens":${chave}}`, signal: abortar.signal });
        const j = await resp.json();
        if (resp.ok && Array.isArray(j.sugestoes)) setR({ chave, sugestoes: j.sugestoes, automaticoId: j.automaticoId ?? null, recebidas: Array.isArray(j.recebidas) ? j.recebidas : [] });
      } catch { /* sem rede: ficam as sugestões que já estavam na tela */ }
    }, 400);
    return () => { clearTimeout(t); abortar.abort(); };
  }, [chave, notaId]);
  return r && chave !== inicial.current ? r : doServidor;
}

function Vinculo({ item, escolha, onChange }: { item: ItemConciliacao; escolha: Escolha; onChange: (e: Escolha) => void }) {
  if (escolha?.modo === "existente") {
    const aprendido = item.aprendido && item.produto?.id === escolha.produto.id;
    return (
      <div className="flex items-center gap-2 rounded-lg border border-success-200 bg-success-50/60 px-3 py-2 self-start" data-vinculo="existente">
        <Link2 className="w-4 h-4 text-success-700 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink truncate">{escolha.produto.nome}</p>
          <p className="text-[11px] text-ink-muted">unidade {escolha.produto.unidade}{aprendido && <span className="ml-1.5 inline-flex items-center gap-0.5 font-semibold text-primary-700" data-aprendido><Sparkles className="w-3 h-3" /> aprendido de nota anterior</span>}</p>
        </div>
        <button type="button" onClick={() => onChange(null)} className="text-xs font-medium text-ink-muted hover:text-ink" aria-label="Trocar produto">Trocar</button>
      </div>
    );
  }
  if (escolha?.modo === "novo") {
    return (
      <div className="rounded-lg border border-primary-200 bg-primary-50/50 px-3 py-2 space-y-2 self-start" data-vinculo="novo">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-primary-700 flex items-center gap-1"><PackagePlus className="w-3.5 h-3.5" /> Produto novo: confira o nome</p>
          <button type="button" onClick={() => onChange(null)} className="text-ink-muted hover:text-ink" aria-label="Cancelar produto novo"><X className="w-4 h-4" /></button>
        </div>
        <div className="grid grid-cols-[1fr_5.5rem] gap-2">
          <label className="block">
            <span className="text-[11px] font-semibold text-ink">Nome do produto</span>
            <Input value={escolha.nome} onChange={(e) => onChange({ ...escolha, nome: e.target.value })} aria-label="Nome do produto novo" name={`novo-nome-${item.numeroItem}`}
              maxLength={200} data-novo-nome={item.numeroItem} className={cn("mt-0.5", escolha.nome.trim().length < 2 && "border-atrasado")} />
          </label>
          <label className="block">
            <span className="text-[11px] font-semibold text-ink">Unidade</span>
            <Input value={escolha.unidade} onChange={(e) => onChange({ ...escolha, unidade: e.target.value })} aria-label="Unidade" name={`novo-un-${item.numeroItem}`} maxLength={10} className="mt-0.5" />
          </label>
        </div>
        {escolha.nome.trim().length < 2 && <p className="text-[11px] text-atrasado">Dê um nome ao produto novo.</p>}
      </div>
    );
  }
  return (
    <div className="space-y-1.5" data-vinculo="pendente">
      {item.parecido && (
        <div className="flex items-center gap-2 rounded-lg border border-primary-200 bg-primary-50/50 px-3 py-2" data-produto-parecido={item.parecido.id}>
          <Lightbulb className="w-4 h-4 text-primary-600 shrink-0" aria-hidden />
          <p className="min-w-0 flex-1 text-sm text-ink truncate" title={item.parecido.nome}>Parecido no cadastro: <strong>{item.parecido.nome}</strong></p>
          <Button type="button" variant="secondary" size="sm" className="shrink-0" onClick={() => onChange({ modo: "existente", produto: item.parecido! })} data-usar-parecido={item.numeroItem}>Usar</Button>
        </div>
      )}
      <BuscaProduto onEscolher={(p) => onChange({ modo: "existente", produto: p })} rotulo={`Pesquisar produto para o item ${item.numeroItem}`} />
      <button type="button" onClick={() => onChange({ modo: "novo", nome: item.descricaoFornecedor, unidade: item.unidade })}
        className="inline-flex items-center gap-1 text-xs font-semibold text-primary-600 hover:underline" data-criar-novo={item.numeroItem}>
        <PackagePlus className="w-3.5 h-3.5" /> ou criar produto novo
      </button>
    </div>
  );
}

/**
 * O resto da linha do item vinculado: conversão "1 UN = ___ kg" (aprendida ou a informar), o que entra e
 * a que custo, aviso de custo diferente do custo médio, o PREÇO DE VENDA (custo · preço · margem ·
 * markup ao vivo, definido aqui e aplicado ao lançar) e os dados fiscais.
 */
function Linha({ fornecedorId, item, escolha, fatorTxt, onFator, podePrecificar, preco, onPreco }: {
  fornecedorId: string | null; item: ItemConciliacao; escolha: Escolha; fatorTxt: string; onFator: (t: string) => void; podePrecificar: boolean;
  preco: PrecoTela | undefined; onPreco: (v: PrecoTela) => void;
}) {
  const un = unidadeDoProduto(item, escolha)!;
  const igual = mesmaUnidade(item.unidade, un);
  const fator = fatorEfetivo(item, escolha, fatorTxt);
  const conv = fator ? converterItem(item.quantidade, item.custoUnitario, fator) : null;
  const produto = escolha?.modo === "existente" ? escolha.produto : null;
  const aprendido = !igual && item.fatorAprendido && produto?.id === item.produto?.id
    && (item.fatorAprendido.unidade == null || mesmaUnidade(item.fatorAprendido.unidade, item.unidade)) && lerNumero(fatorTxt) === item.fatorAprendido.fator;
  const doCadastro = !igual && !aprendido && fator != null && fatorDoCadastro(produto?.conversoes, item.unidade, fornecedorId) === fator;
  const doXml = !igual && !aprendido && !doCadastro && fator != null && fatorTxt === textoDoXml(item, un);
  const unidadeMudou = !igual && item.fatorAprendido?.unidade && produto?.id === item.produto?.id && !mesmaUnidade(item.fatorAprendido.unidade, item.unidade)
    ? item.fatorAprendido : null;
  // preço novo definido na linha: o aviso de custo (sobre o preço antigo) dá lugar à decisão da pessoa
  const definido = preco != null && preco !== "invalido";
  const aviso = produto && conv && !definido ? avisoCusto({
    produtoId: produto.id, produto: produto.nome, unidade: un, custoAnterior: produto.custo, custoNovo: conv.custoUnitario, preco: produto.preco, margemAlvo: produto.margemVenda,
  }) : null;
  const divergencias = produto ? CAMPOS_FISCAIS.flatMap(([c, rot]) => {
    const daNota = c === "unidadeTributavel" ? unidadeTributavelDoProduto(item.fiscal[c], item.unidade, un) : item.fiscal[c];
    const doCadastro = produto.fiscal[c];
    return daNota && doCadastro && daNota.trim() !== doCadastro.trim() ? [`${rot}: cadastro ${doCadastro} · nota ${daNota}`] : [];
  }) : [];

  return (
    <div className="rounded-lg bg-surface-alt/50 border border-surface-border px-3 py-2.5 space-y-2.5 text-xs" data-conversao={item.numeroItem}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="inline-flex items-center gap-1.5 text-ink">
          <ArrowRightLeft className="w-3.5 h-3.5 text-primary-600" />
          1 {item.unidade} =
          <Input value={igual ? "1" : fatorTxt} onChange={(e) => onFator(e.target.value)} disabled={igual} inputMode="decimal"
            className={cn("h-8 w-24 text-right text-sm", !igual && (fator == null || doXml) && "border-atencao")} aria-label={`Quantos ${un} vêm em 1 ${item.unidade} (item ${item.numeroItem})`} data-fator-item={item.numeroItem} />
          {un}
        </span>
        {aprendido && <span className="inline-flex items-center gap-0.5 font-semibold text-primary-700" data-fator-aprendido><Sparkles className="w-3 h-3" /> fator aprendido da nota anterior</span>}
        {doCadastro && <span className="font-semibold text-primary-700" data-fator-cadastro>conversão do cadastro do produto</span>}
        {doXml && <span className="font-semibold text-atencao-texto" data-fator-xml>Veio do XML: confira</span>}
        {conv ? (
          <span className="text-ink-muted tabular-nums" data-entra>Entra <strong className="text-ink">{formatarQtd(conv.quantidade)} {un}</strong> · custo <strong className="text-ink">{moeda4(conv.custoUnitario)}/{un}</strong>{item.custoUnitario !== item.valorUnitario && <> <Dica texto="Inclui frete, seguro, outras despesas, IPI, ICMS-ST e desconto da nota." /></>}</span>
        ) : (
          <span className="text-atencao-texto font-medium" data-falta-fator>Informe quantos {un} vêm em 1 {item.unidade}.</span>
        )}
      </div>
      {unidadeMudou && (
        <p className="text-atencao-texto flex items-start gap-1" data-unidade-mudou><AlertTriangle className="w-3.5 h-3.5 mt-px shrink-0" /> Antes este item vinha em “{unidadeMudou.unidade}” (1 {unidadeMudou.unidade} = {formatarFator(unidadeMudou.fator)} {un}); nesta nota veio em “{item.unidade}”. Confira o fator.</p>
      )}
      {aviso && (
        <p className="text-atencao-texto bg-atencao-claro border border-atencao/20 rounded-md px-2.5 py-1.5 flex items-start gap-1.5" data-aviso-custo={item.numeroItem}><AlertTriangle className="w-3.5 h-3.5 mt-px shrink-0" /> {aviso.texto}</p>
      )}
      {conv && (
        <div data-preco-item={item.numeroItem}>
          <PrecoVenda key={produto?.id ?? "novo"} compacto produtoId={produto?.id ?? null} unidade={un} custo={conv.custoUnitario} rotuloCusto="Custo nesta nota"
            preco={produto?.preco ?? null} margemVenda={produto?.margemVenda ?? null} podeEditar={podePrecificar}
            rascunho={{ valor: preco && preco !== "invalido" ? preco : null, onChange: onPreco }} />
        </div>
      )}
      <Fiscal item={item} unidade={un} divergencias={divergencias} />
    </div>
  );
}

function Fiscal({ item, unidade, divergencias }: { item: ItemConciliacao; unidade: string; divergencias: string[] }) {
  const f = { ...item.fiscal, unidadeTributavel: unidadeTributavelDoProduto(item.fiscal.unidadeTributavel, item.unidade, unidade) };
  const partes = [f.ncm && `NCM ${formatarNcm(f.ncm)}`, f.cest && `CEST ${f.cest}`, f.gtin && `GTIN ${f.gtin}`, f.origemMercadoria && `origem ${f.origemMercadoria}`, f.unidadeTributavel && `un. trib. ${f.unidadeTributavel}`].filter(Boolean);
  if (!partes.length && !divergencias.length) return null;
  return (
    <div className="text-ink-subtle" data-fiscal={item.numeroItem}>
      {partes.length > 0 && <p>Fiscal da nota: {partes.join(" · ")} — vai para o cadastro do produto onde estiver vazio.</p>}
      {divergencias.map((d) => <p key={d} className="text-atencao-texto" data-divergencia-fiscal>{d} (fica o do cadastro)</p>)}
    </div>
  );
}

function BuscaProduto({ onEscolher, rotulo }: { onEscolher: (p: ProdutoConciliacao) => void; rotulo: string }) {
  const [q, setQ] = useState("");
  const [lista, setLista] = useState<ProdutoConciliacao[]>([]);
  const [carregando, setCarregando] = useState(false);
  const pedido = useRef(0);
  useEffect(() => {
    const termo = q.trim();
    // 1 dígito já busca: é o código do produto ("6")
    if (termo.length < 2 && !/^\d$/.test(termo)) { setLista([]); return; }
    const n = ++pedido.current;
    const t = setTimeout(async () => {
      setCarregando(true);
      try {
        const r = await fetch(`/api/compras/produtos?q=${encodeURIComponent(termo)}`);
        const j = await r.json().catch(() => ({}));
        if (n === pedido.current) setLista(Array.isArray(j.produtos) ? j.produtos : []);
      } finally { if (n === pedido.current) setCarregando(false); }
    }, 250);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <div className="relative">
      <Search className="w-4 h-4 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2" />
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pesquisar produto por nome ou código…" aria-label={rotulo} className="pl-9" data-busca-produto />
      {carregando && <Loader2 className="w-4 h-4 animate-spin text-ink-subtle absolute right-3 top-1/2 -translate-y-1/2" />}
      {lista.length > 0 && (
        <ul role="listbox" className="absolute z-20 mt-1 w-full bg-white border border-surface-border rounded-lg shadow-card-hover max-h-64 overflow-auto">
          {lista.map((p) => (
            <li key={p.id}>
              <button type="button" role="option" aria-selected={false} onClick={() => { onEscolher(p); setQ(""); setLista([]); }}
                className="w-full text-left px-3 py-2 text-sm hover:bg-primary-50 flex justify-between gap-2" data-opcao-produto={p.id}>
                <span className="truncate">{p.codigo != null && <span className="font-mono text-xs text-ink-muted mr-1.5">{p.codigo}</span>}{p.nome}</span><span className="text-xs text-ink-muted shrink-0">{p.unidade}{p.saldo != null && ` · saldo ${formatarQtd(p.saldo)}`}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
