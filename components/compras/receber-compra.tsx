"use client";

/**
 * Lacunas de Compras e Estoque: RECEBER a compra sem NF (a "Compra" do Conta Azul) e DEVOLVER ao fornecedor.
 *
 *  - Receber: por item, total ou parte (o que falta vem preenchido) e o preço; o que veio a mais entra e o pedido sobe junto; frete,
 *    seguro, impostos, outros custos e desconto em R$ ou %; quando chegou (data e hora); a categoria, o centro de custo e o
 *    pagamento, no mesmo bloco da Nova compra, com o vencimento e o valor de cada parcela. O que foi combinado no
 *    pedido já vem preenchido, menos o que outro recebimento levou.
 *  - Recebimentos: cada um com os itens, o total e as parcelas geradas; Devolver tira do estoque pelo custo e abate
 *    nas parcelas em aberto.
 */
import { aVista } from "@/components/ui/a-vista";
import { useEffect, useMemo, useState } from "react";
import { PackageCheck, Undo2 } from "lucide-react";
import { enviarConferindoRepetida } from "@/lib/ao-mesmo-tempo/enviar";
import { round2, totalDaConta } from "@/lib/arredondar";
import { Button } from "@/components/ui/button";
import { Subtitulo } from "@/components/financeiro/detalhe/painel-detalhe";
import { Modal } from "@/components/ui/modal";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { FormField } from "@/components/ui/form-field";
import { InputData } from "@/components/ui/input-data";
import { InputHora } from "@/components/ui/input-hora";
import { Dica } from "@/components/ui/dica";
import { toast } from "@/components/ui/avisos";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { useModulos } from "@/components/providers/modulos-provider";
import { SeletorCadastro } from "@/components/cadastros/seletor-cadastro";
import { SeletorCategoria } from "@/components/financeiro/seletor-categoria";
import { BlocoPagamento, usePagamentoCompra } from "@/components/compras/pagamento-compra";
import { chaveHojeBR, horaBR } from "@/lib/fuso";
import { descontoEmReais, ratearRecebimento, valorDaDevolucao, type Acrescimos, type ItemADevolver } from "@/lib/compras/recebimento";
import { SEM_CUSTOS, type CustosCompra } from "@/lib/compras/movimento";
import type { PedidoTela, RecebimentoDoPedidoTela } from "@/lib/compras/pedido";
import { arred3, textoConversao } from "@/lib/compras/item-medida";
import { numeroDigitado } from "@/lib/forms/erros";

const qtd = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 4 });
/** "1.234,56", "1.500" e "12,5" → número; vazio = 0 */
const num = (s: string) => {
  return s.trim() ? numeroDigitado(s) ?? NaN : 0;
};
const txt = (n: number | null | undefined) => (n == null ? "" : String(Math.round(n * 10_000) / 10_000).replace(".", ","));

/** Preço no campo: "18,50" (mais casas só quando o preço tem mais) */
const preco = (n: number | null | undefined) => (n == null ? "" : Math.abs(n * 100 - Math.round(n * 100)) < 1e-6 ? n.toFixed(2).replace(".", ",") : txt(n));

interface LinhaForm { pedidoItemId: string; descricao: string; unidade: string; temProduto: boolean; falta: number; quantidade: string; preco: string;
  /** Comprado em outra unidade: recebe-se em rolo e o estoque recebe em metro. `faltaProduto` é a falta exata na unidade do produto */
  fator: number; unidadeProduto: string; faltaProduto: number }

/** Quanto a quantidade digitada passa do que falta no pedido */
const aMais = (l: LinhaForm) => { const q = num(l.quantidade); return q > l.falta + 1e-6 ? Math.round((q - l.falta) * 10_000) / 10_000 : 0; };
const AMais = ({ l }: { l: LinhaForm }) => (aMais(l) > 0 ? <span className="block text-[11px] text-atencao-texto" data-a-mais>{qtd(aMais(l))} {l.unidade} a mais que o pedido</span> : null);

/** O que chegou, na unidade do produto: o que faltava inteiro entra exato */
const noProduto = (l: LinhaForm, q: number) => (l.fator === 1 ? q : Math.abs(q - l.falta) < 0.00006 ? l.faltaProduto : arred3(q * l.fator));
/** "1 rolo = 15 m · entra 30 m no estoque" */
const Conversao = ({ l }: { l: LinhaForm }) => (l.fator === 1 ? null : (
  <span className="block text-[11px] text-ink-muted tabular-nums" data-conversao-receber>{textoConversao(l.unidade, l.fator, l.unidadeProduto)} · entra no estoque: {qtd(noProduto(l, num(l.quantidade) || 0))} {l.unidadeProduto}</span>
));

/** O custo combinado no pedido que nenhum recebimento levou ainda (0 = campo vazio) */
function custoQueFalta(pedido: PedidoTela, campo: keyof CustosCompra): string {
  const falta = (pedido.compra?.faltaCustos ?? pedido.compra?.custos ?? SEM_CUSTOS)[campo];
  return falta > 0.004 ? falta.toFixed(2).replace(".", ",") : "";
}

const DICA_RATEIO = "Frete, seguro, impostos e outros custos, menos o desconto, entram no custo de cada item pelo valor dele.";

export function ReceberCompra({ pedido, aberto, onFechar, onFeito }: { pedido: PedidoTela; aberto: boolean; onFechar: () => void; onFeito: () => void }) {
  const servico = pedido.compra?.tipoCompra === "SERVICO";
  const temFinanceiro = useModulos().tem("financeiro");
  const inicial = (): LinhaForm[] => pedido.itens.map((i) => {
    const faltaProduto = Math.max(0, Math.round((i.quantidade - i.recebido) * 10_000) / 10_000);
    const m = i.medida, falta = m ? (i.recebido > 0 ? Math.round((faltaProduto / m.fator) * 10_000) / 10_000 : m.quantidade) : faltaProduto;
    // O preço do rolo: o da compra; com outro preço já pago pela nota, o dela vezes a conversão
    const pagoDiferente = i.valorReal != null && i.valorEstimado != null && Math.abs(i.valorReal - i.valorEstimado) >= 0.01;
    return {
      pedidoItemId: i.id, descricao: i.descricao, unidade: m?.unidade ?? i.unidade, temProduto: !!i.produtoId || servico, falta,
      quantidade: i.produtoId || servico ? txt(falta) : "", preco: preco(!m ? i.valorReal ?? i.valorEstimado : pagoDiferente ? round2(i.valorReal! * m.fator) : m.valor),
      fator: m?.fator ?? 1, unidadeProduto: i.unidade, faltaProduto,
    };
  });
  const [linhas, setLinhas] = useState<LinhaForm[]>(inicial);
  const [frete, setFrete] = useState(() => custoQueFalta(pedido, "frete")), [seguro, setSeguro] = useState(() => custoQueFalta(pedido, "seguro"));
  const [impostos, setImpostos] = useState(() => custoQueFalta(pedido, "impostos")), [outras, setOutras] = useState(() => custoQueFalta(pedido, "outrasDespesas"));
  const [desconto, setDesconto] = useState(() => custoQueFalta(pedido, "desconto")), [descontoTipo, setDescontoTipo] = useState<"R$" | "%">("R$");
  const [data, setData] = useState(chaveHojeBR), [hora, setHora] = useState(() => horaBR(new Date()));
  const [categoria, setCategoria] = useState(pedido.compra?.categoria?.id ?? ""), [centro, setCentro] = useState(pedido.compra?.centroCusto?.id ?? "");
  const [observacao, setObservacao] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  const mudar = (k: number, campo: "quantidade" | "preco", v: string) => { setLinhas((ls) => ls.map((l, j) => (j === k ? { ...l, [campo]: v } : l))); setErro(""); };

  const calc = useMemo(() => {
    const ativos = linhas.map((l, k) => ({ l, k, q: num(l.quantidade), p: num(l.preco) })).filter((x) => x.q > 0);
    const bruto = ativos.reduce((s, x) => s + (totalDaConta(x.q, x.p) || 0), 0);
    const desc = descontoTipo === "%" ? descontoEmReais(bruto, { percentual: num(desconto) }) : descontoEmReais(bruto, { valor: num(desconto) });
    const r = ratearRecebimento(ativos.map((x) => ({ quantidade: x.q, valorUnitario: x.p })), {
      frete: num(frete) || 0, seguro: num(seguro) || 0, impostos: num(impostos) || 0, outrasDespesas: num(outras) || 0, desconto: desc || 0,
    });
    // O custo é por unidade do produto, a do estoque
    const custos = new Map(ativos.map((x, j) => { const q = noProduto(x.l, x.q); return [x.k, x.l.fator === 1 || !(q > 0) ? r.itens[j]?.custoUnitario ?? 0 : ((r.itens[j]?.custoUnitario ?? 0) * x.q) / q]; }));
    return { ativos, desc, r, custos };
  }, [linhas, frete, seguro, impostos, outras, desconto, descontoTipo]);
  const total = Number.isFinite(calc.r.valorTotal) ? Math.max(0, calc.r.valorTotal) : 0;
  // Sem data da compra no pedido, a competência é o dia em que chegou
  const pagamento = usePagamentoCompra({
    formaPagamento: pedido.compra?.formaPagamento, contaBancariaId: pedido.compra?.conta?.id, parcelas: pedido.compra?.parcelas, gerarFinanceiro: pedido.compra?.gerarFinanceiro, condicao: 1,
  }, total, pedido.compra?.dataCompra ?? data);
  const comFinanceiro = temFinanceiro && pagamento.gerar;

  // A categoria e o centro que a compra não trouxe vêm do padrão do fornecedor, à vista e editáveis
  const fornecedorId = pedido.fornecedor?.id;
  useEffect(() => {
    if (!fornecedorId || !temFinanceiro) return;
    let vivo = true;
    fetch(`/api/compras/padrao-fornecedor?fornecedorId=${encodeURIComponent(fornecedorId)}`).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (!vivo) return;
      if (d?.categoriaId) setCategoria((v) => v || d.categoriaId);
      if (d?.centroCustoId) setCentro((v) => v || d.centroCustoId);
    }).catch(() => {});
    return () => { vivo = false; };
  }, [fornecedorId, temFinanceiro]);

  function validar(): string {
    if (!calc.ativos.length) return "Informe a quantidade recebida de ao menos um item.";
    for (const x of calc.ativos) {
      if (!x.l.temProduto) return `${x.l.descricao}: escolha o produto do item (Editar) para dar entrada no estoque.`;
      if (!Number.isFinite(x.p) || x.p < 0) return `${x.l.descricao}: preço inválido.`;
    }
    if ([frete, seguro, impostos, outras, desconto].some((v) => !Number.isFinite(num(v)) || num(v) < 0)) return "Valores de frete, seguro, impostos, outros custos e desconto não podem ser negativos. Informe zero ou mais.";
    if (descontoTipo === "%" && num(desconto) > 100) return "O desconto em % vai de 0 a 100.";
    if (calc.r.valorTotal < 0) return "O desconto passou do valor da compra.";
    if (!data) return "Informe a data de recebimento.";
    if (data > chaveHojeBR()) return "A data de recebimento não pode ser futura. Informe hoje ou um dia anterior.";
    if (comFinanceiro && total > 0) {
      if (!categoria) return "Escolha a categoria de despesa.";
      if (!pagamento.plano.length) return "Informe o vencimento.";
      if (pagamento.motivo) return pagamento.motivo;
    }
    return "";
  }

  /** O servidor recebe na unidade do produto, com o mesmo total da linha */
  function emProduto({ l, q, p }: { l: LinhaForm; q: number; p: number }) {
    const mais = aMais(l), qP = noProduto(l, q);
    return { quantidade: qP, valorUnitario: l.fator === 1 || !(qP > 0) ? p : (q * p) / qP, ...(mais > 0 && { aMais: l.fator === 1 ? mais : arred3(qP - l.faltaProduto) }) };
  }

  async function confirmar() {
    const falta = validar();
    if (falta) { setErro(falta); return; }
    setEnviando(true);
    try {
      const res = await enviarConferindoRepetida(`/api/pedidos-compra/${pedido.id}/recebimentos`, {
          itens: calc.ativos.map((x) => ({ pedidoItemId: x.l.pedidoItemId, ...emProduto(x) })),
          frete: num(frete) || 0, seguro: num(seguro) || 0, impostos: num(impostos) || 0, outrasDespesas: num(outras) || 0,
          ...(descontoTipo === "%" ? { descontoPercentual: num(desconto) || 0 } : { desconto: num(desconto) || 0 }),
          data, ...(hora && { hora }), ...pagamento.corpo(), ...(!temFinanceiro && { gerarFinanceiro: false }),
          ...(comFinanceiro && total > 0 && { planoParcelas: pagamento.plano }), categoriaId: categoria || null, centroCustoId: centro || null,
          ...(observacao.trim() && { observacao: observacao.trim() }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setErro(d.erro ?? "Não foi possível receber. Tente de novo."); return; }
      const contas = (d.contas ?? []) as unknown[];
      toast(`Compra recebida: ${formatarMoeda(d.valorTotal)}${contas.length ? ` em ${contas.length} ${contas.length === 1 ? "conta a pagar" : "contas a pagar"}` : ""}.`, "sucesso");
      for (const a of (d.avisos ?? []) as string[]) toast(a, "info");
      onFeito();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setEnviando(false); }
  }

  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo={`Receber ${pedido.numero}`} tamanho="xl">
      <div className="p-4 sm:p-5 space-y-4" data-modal-receber-compra>
        <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] sm:grid-cols-3 gap-3">
          <FormField label="Data de recebimento" required><InputData value={data} onChange={(v) => { setData(v); setErro(""); }} aria-label="Data de recebimento" /></FormField>
          <FormField label="Hora de recebimento"><InputHora value={hora} onChange={setHora} aria-label="Hora de recebimento" /></FormField>
        </div>

        {/* Celular: um cartão por item (Receber e Preço lado a lado); da tela média para cima, a tabela */}
        <ul className="sm:hidden space-y-2" data-itens-receber-cartoes>
          {linhas.map((l, k) => {
            const custo = calc.custos.get(k);
            return (
              <li key={l.pedidoItemId} className="border border-surface-border rounded-lg p-3 space-y-2" data-cartao-receber={l.pedidoItemId}>
                <div className="flex items-start justify-between gap-2 text-sm">
                  <span className="text-ink font-medium">{l.descricao}</span>
                  <span className="text-ink-muted tabular-nums whitespace-nowrap">falta {qtd(l.falta)} {l.unidade}</span>
                </div>
                {!l.temProduto && <p className="text-[11px] text-atencao-texto">Sem produto: não entra no estoque.</p>}
                <AMais l={l} />
                <Conversao l={l} />
                <div className="grid grid-cols-2 gap-2">
                  <FormField label="Receber"><Input value={l.quantidade} onChange={(e) => mudar(k, "quantidade", e.target.value)} inputMode="decimal" className="text-right" disabled={!l.temProduto || l.falta <= 0} data-qtd-receber-cartao /></FormField>
                  <FormField label="Preço (R$)"><Input value={l.preco} onChange={(e) => mudar(k, "preco", e.target.value)} inputMode="decimal" className="text-right" /></FormField>
                </div>
                {custo != null && <p className="text-xs text-ink-muted text-right tabular-nums">custo {formatarMoeda(custo)}/{l.unidadeProduto}</p>}
              </li>
            );
          })}
        </ul>
        <div className="hidden sm:block overflow-x-auto border border-surface-border rounded-lg">
          <table className="w-full text-sm min-w-[560px]" data-itens-receber>
            <thead className="bg-surface-alt border-b border-surface-border text-xs uppercase text-ink-muted">
              <tr>
                <th className="text-left px-3 py-2 font-semibold">Item</th>
                <th className="text-right px-3 py-2 font-semibold">Falta</th>
                <th className="text-right px-3 py-2 font-semibold w-28">Receber</th>
                <th className="text-right px-3 py-2 font-semibold w-32">Preço (R$)</th>
                <th className="text-right px-3 py-2 font-semibold">Custo por un</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((l, k) => {
                const custo = calc.custos.get(k);
                return (
                  <tr key={l.pedidoItemId} className="border-b border-surface-border last:border-0" data-linha-receber={l.pedidoItemId}>
                    <td className="px-3 py-2 text-ink">
                      {l.descricao}
                      {!l.temProduto && <span className="block text-[11px] text-atencao-texto">Sem produto: não entra no estoque.</span>}
                      <AMais l={l} />
                      <Conversao l={l} />
                    </td>
                    <td className="px-3 py-2 text-right text-ink-muted tabular-nums whitespace-nowrap">{qtd(l.falta)} {l.unidade}</td>
                    <td className="px-3 py-2"><Input value={l.quantidade} onChange={(e) => mudar(k, "quantidade", e.target.value)} inputMode="decimal" className="text-right" aria-label={`Receber ${l.descricao}`} disabled={!l.temProduto || l.falta <= 0} data-qtd-receber /></td>
                    <td className="px-3 py-2"><Input value={l.preco} onChange={(e) => mudar(k, "preco", e.target.value)} inputMode="decimal" className="text-right" aria-label={`Preço de ${l.descricao}`} data-preco-receber /></td>
                    <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap text-ink" data-custo-receber>
                      {custo != null ? `${formatarMoeda(custo)}/${l.unidadeProduto}` : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3" data-acrescimos>
          <FormField label="Frete (R$)"><Input value={frete} onChange={(e) => { setFrete(e.target.value); setErro(""); }} inputMode="decimal" placeholder="0,00" data-frete /></FormField>
          <FormField label="Seguro (R$)"><Input value={seguro} onChange={(e) => { setSeguro(e.target.value); setErro(""); }} inputMode="decimal" placeholder="0,00" data-seguro /></FormField>
          <FormField label="Impostos (R$)"><Input value={impostos} onChange={(e) => { setImpostos(e.target.value); setErro(""); }} inputMode="decimal" placeholder="0,00" data-impostos /></FormField>
          <FormField label="Outros custos (R$)"><Input value={outras} onChange={(e) => { setOutras(e.target.value); setErro(""); }} inputMode="decimal" placeholder="0,00" data-outras /></FormField>
          <FormField label="Desconto">
            <div className="flex gap-1">
              <Input value={desconto} onChange={(e) => { setDesconto(e.target.value); setErro(""); }} inputMode="decimal" placeholder="0" data-desconto />
              <Select value={descontoTipo} onChange={(e) => setDescontoTipo(e.target.value as "R$" | "%")} className="w-20" aria-label="Desconto em" data-desconto-tipo>
                <option value="R$">R$</option><option value="%">%</option>
              </Select>
            </div>
          </FormField>
        </div>

        {temFinanceiro && (
          <div className="border-t border-surface-border pt-4 space-y-4">
            {comFinanceiro && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <FormField label="Categoria de despesa" required><SeletorCategoria tipo="DESPESA" valor={categoria} placeholder="Selecione…" onChange={(v) => { setCategoria(v); setErro(""); }} nome="categoriaId" /></FormField>
                <FormField label="Centro de custo"><SeletorCadastro entidade="centros-custo" valor={centro} vazio="Opcional" editavel onChange={(v) => setCentro(v)} nome="centroCustoId" /></FormField>
              </div>
            )}
            <BlocoPagamento p={pagamento} compacto />
          </div>
        )}
        <FormField label="Observação"><Input value={observacao} onChange={(e) => setObservacao(e.target.value)} maxLength={500} placeholder="Ex.: retirado no balcão" data-observacao-receber /></FormField>

        <div className="rounded-lg border border-surface-border bg-surface-alt/50 p-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm" data-resumo-receber>
          <dl className="space-y-1">
            <div className="flex justify-between"><dt className="text-ink-muted">Itens</dt><dd className="tabular-nums">{formatarMoeda(calc.r.valorProdutos)}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-muted inline-flex items-center gap-1">Acréscimos e desconto <Dica texto={DICA_RATEIO} rotulo="Rateio" /></dt>
              <dd className="tabular-nums">{calc.r.acrescimo >= 0 ? "+ " : "− "}{formatarMoeda(Math.abs(calc.r.acrescimo))}</dd></div>
            <div className="flex justify-between font-semibold text-ink border-t border-surface-border pt-1"><dt>Total da compra</dt><dd className="tabular-nums" data-total-receber={calc.r.valorTotal}>{formatarMoeda(calc.r.valorTotal)}</dd></div>
          </dl>
          <ul className="space-y-0.5 text-xs text-ink-muted" data-parcelas-previa>
            {comFinanceiro && pagamento.plano.map((p, k) => (
              <li key={k} className="flex justify-between"><span>Parcela {k + 1}/{pagamento.plano.length} · {formatarData(p.vencimento)}</span><span className="tabular-nums text-ink">{formatarMoeda(p.valor)}</span></li>
            ))}
          </ul>
        </div>

        {erro && <p ref={aVista} role="alert" className="text-sm text-atrasado" data-erro-receber>{erro}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onFechar}>Voltar</Button>
          <Button type="button" onClick={confirmar} loading={enviando} data-confirmar-receber><PackageCheck className="w-4 h-4" /> Receber</Button>
        </div>
      </div>
    </Modal>
  );
}

const ROTULO_CONTA: Record<string, string> = { PENDENTE: "A pagar", VENCIDO: "Vencida", PAGO_PARCIAL: "Paga em parte", PAGO_TOTAL: "Paga", CANCELADO: "Cancelada" };

/** Os recebimentos sem NF do pedido: itens, total, parcelas e Devolver */
export function RecebimentosDoPedido({ pedidoId, recebimentos, podeDevolver, onMudou, noCartao }: {
  /** Na página do pedido: num cartão branco com o título */
  noCartao?: boolean;
  pedidoId: string; recebimentos: RecebimentoDoPedidoTela[]; podeDevolver: boolean; onMudou: () => void;
}) {
  const [devolvendo, setDevolvendo] = useState<RecebimentoDoPedidoTela | null>(null);
  if (!recebimentos.length) return null;
  return (
    <section className={noCartao ? "bg-white border border-surface-border rounded-card px-4 sm:px-5 py-4 space-y-4" : undefined} data-recebimentos-pedido>
      {noCartao ? <Subtitulo>Recebimentos sem NF</Subtitulo> : (
        <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-muted flex items-center gap-1.5 mb-2"><PackageCheck className="w-3.5 h-3.5" /> Recebimentos sem NF</h4>
      )}
      <ul className="space-y-2">
        {recebimentos.map((r) => {
          const devolvivel = r.itens.some((i) => i.quantidade - i.devolvido > 1e-6);
          return (
            <li key={r.id} className="border border-surface-border rounded-lg px-3 py-2 space-y-1.5" data-recebimento={r.id}>
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                <p className="text-sm text-ink">
                  <span className="font-semibold tabular-nums">{formatarMoeda(r.valorTotal)}</span>
                  <span className="text-ink-muted"> · {formatarData(r.data ?? r.criadoEm)}{r.usuarioNome ? ` · ${r.usuarioNome}` : ""}</span>
                </p>
                {podeDevolver && devolvivel && (
                  <Button variant="ghost" size="sm" onClick={() => setDevolvendo(r)} className="shrink-0 self-start" data-devolver-recebimento={r.id}><Undo2 className="w-4 h-4" /> Devolver</Button>
                )}
              </div>
              <p className="text-xs text-ink-muted">
                {r.itens.map((i) => `${i.descricao}: ${qtd(i.quantidade)} ${i.unidade}${i.devolvido > 0 ? ` (devolvido ${qtd(i.devolvido)})` : ""}`).join(" · ")}
              </p>
              {(r.frete > 0 || r.seguro > 0 || r.impostos > 0 || r.outrasDespesas > 0 || r.desconto > 0) && (
                <p className="text-xs text-ink-muted" data-acrescimos-recebimento>
                  {[r.frete > 0 && `frete ${formatarMoeda(r.frete)}`, r.seguro > 0 && `seguro ${formatarMoeda(r.seguro)}`, r.impostos > 0 && `impostos ${formatarMoeda(r.impostos)}`,
                    r.outrasDespesas > 0 && `outros ${formatarMoeda(r.outrasDespesas)}`, r.desconto > 0 && `desconto ${formatarMoeda(r.desconto)}`].filter(Boolean).join(" · ")}
                </p>
              )}
              {r.contas.length > 0 && (
                <ul className="text-xs flex flex-wrap gap-x-4 gap-y-0.5" data-contas-recebimento>
                  {r.contas.map((c) => (
                    <li key={c.id} className={cn("tabular-nums", c.status === "CANCELADO" ? "text-ink-subtle line-through" : "text-ink")} data-conta-recebimento={c.numero}>
                      {c.numero} · {c.dataVencimento ? formatarData(c.dataVencimento) : "—"} · {formatarMoeda(c.valorTotal)} <span className="text-ink-muted">({ROTULO_CONTA[c.status] ?? c.status})</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      {devolvendo && (
        <DevolverFornecedor url={`/api/pedidos-compra/${pedidoId}/recebimentos/${devolvendo.id}/devolver`} compra={devolvendo} onFechar={() => setDevolvendo(null)} onFeito={() => { setDevolvendo(null); onMudou(); }} />
      )}
    </section>
  );
}

/** O diálogo Devolver ao fornecedor: da compra sem NF e da nota lançada (components/compras/devolver-nota) */
export function DevolverFornecedor({ url, compra: recebimento, onFechar, onFeito }: {
  url: string; compra: Acrescimos & { itens: (Omit<ItemADevolver, "devolver"> & { descricao: string; unidade: string })[]; contas: { status: string; saldoRestante: number }[] }; onFechar: () => void; onFeito: () => void;
}) {
  const [qtds, setQtds] = useState<Record<string, string>>({});
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const valor = valorDaDevolucao(recebimento.itens.map((i) => ({ ...i, devolver: Math.max(0, num(qtds[i.id] ?? "") || 0) })), recebimento);
  // A conta cancelada não tem o que abater (28ª volta)
  const temConta = recebimento.contas.some((c) => c.status !== "CANCELADO");
  const semAbate = recebimento.contas.length ? "A conta a pagar desta compra foi cancelada: não há o que abater" : "Esta compra não gerou conta a pagar";

  const emAberto = recebimento.contas.filter((c) => c.status !== "CANCELADO").reduce((t, c) => t + c.saldoRestante, 0);
  const credito = temConta ? Math.max(0, Math.round((valor - emAberto) * 100) / 100) : 0;

  async function confirmar() {
    const itens = recebimento.itens.map((i) => ({ itemId: i.id, quantidade: num(qtds[i.id] ?? "") })).filter((i) => i.quantidade !== 0);
    if (!itens.length) { setErro("Informe a quantidade devolvida de ao menos um item."); return; }
    if (itens.some((i) => !Number.isFinite(i.quantidade) || i.quantidade < 0)) { setErro("Quantidade inválida. Confira o campo."); return; }
    if (motivo.trim().length < 3) { setErro("Informe o motivo da devolução."); return; }
    setEnviando(true);
    try {
      const res = await fetch(url, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itens, motivo: motivo.trim() }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setErro(d.erro ?? "Não foi possível devolver. Tente de novo."); return; }
      const abatido = d.abatimentos?.length ? ", abatido das parcelas em aberto" : "";
      const aReceber = d.credito ? `, com crédito de ${formatarMoeda(d.credito.valor)} em ${d.credito.numero}` : "";
      toast(`Devolvido ao fornecedor: ${formatarMoeda(d.valorDevolvido)}${abatido}${aReceber}.`, "sucesso");
      onFeito();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setEnviando(false); }
  }

  return (
    <Modal aberto onFechar={onFechar} titulo="Devolver ao fornecedor" tamanho="md">
      <div className="p-5 space-y-3" data-modal-devolver-fornecedor>
        <p className="text-xs text-ink-muted">Sai do estoque pelo custo da compra{temConta ? "; o valor abate as parcelas em aberto" : `. ${semAbate}`}.
          {temConta && <>{" "}<Dica rotulo="Devolução" texto="A parte já paga vira uma receita em aberto em Contas a receber, com o fornecedor na descrição." /></>}
        </p>
        <ul className="space-y-2">
          {recebimento.itens.map((i) => {
            const pode = Math.round((i.quantidade - i.devolvido) * 10_000) / 10_000;
            return (
              <li key={i.id} className="flex items-center justify-between gap-3 text-sm" data-item-devolver={i.id}>
                <span className="min-w-0"><span className="text-ink">{i.descricao}</span><span className="block text-[11px] text-ink-muted">até {qtd(pode)} {i.unidade}</span></span>
                <Input value={qtds[i.id] ?? ""} onChange={(e) => { setQtds((q) => ({ ...q, [i.id]: e.target.value })); setErro(""); }} inputMode="decimal"
                  className="w-28 text-right" aria-label={`Devolver ${i.descricao}`} disabled={pode <= 0} data-qtd-devolver />
              </li>
            );
          })}
        </ul>
        <FormField label="Motivo" required>
          <Input value={motivo} onChange={(e) => { setMotivo(e.target.value); setErro(""); }} maxLength={500} placeholder="Ex.: peça com defeito" data-motivo-devolver />
        </FormField>
        <p className="text-sm text-ink">Valor devolvido: <span className="font-semibold tabular-nums" data-valor-devolver>{formatarMoeda(valor)}</span></p>
        {credito > 0 && <p className="text-sm text-ink" data-credito-devolver>Crédito a receber do fornecedor: <span className="font-semibold tabular-nums">{formatarMoeda(credito)}</span></p>}
        {erro && <p ref={aVista} role="alert" className="text-sm text-atrasado">{erro}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onFechar}>Voltar</Button>
          <Button type="button" onClick={confirmar} loading={enviando} data-confirmar-devolver><Undo2 className="w-4 h-4" /> Devolver</Button>
        </div>
      </div>
    </Modal>
  );
}
