import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import type { ConteudoProposta } from "@/lib/ia/acoes-token";
import type { ContextoIA } from "@/lib/ia/base";
import type { FeitoIA } from "@/lib/ia/proposta";
import { hrefDetalhePagar } from "@/lib/financeiro/movimentos";
import { hrefContaReceber } from "@/lib/financeiro/conta-receber-gestao";
import { LISTA_PAGAR, LISTA_RECEBER } from "@/lib/financeiro/painel-links";
import { saldoDaConta } from "@/lib/financeiro/parcelas";
import { formatarMoeda } from "@/lib/utils";
import { POST as criarContaPagar } from "@/app/api/contas-pagar/route";
import { POST as informarPagamento } from "@/app/api/contas-pagar/[id]/pagamentos/route";
import { POST as informarRecebimento } from "@/app/api/contas-receber/[id]/recebimentos/route";
import { POST as estornarPagamento } from "@/app/api/contas-pagar/[id]/pagamentos/estornar/route";
import { POST as estornarRecebimento } from "@/app/api/contas-receber/[id]/recebimentos/estornar/route";
import { POST as lotePagar } from "@/app/api/contas-pagar/lote/route";
import { POST as loteReceber } from "@/app/api/contas-receber/lote/route";

/**
 * Frivo IA, tarefas pelo chat (grupo 1): o Confirmar das contas a pagar e a receber. Cada tipo chama a rota da tela
 * (permissão, regras e histórico são os dela); aqui só se monta o pedido e a frase do que foi feito.
 */
type Execucao = { ok: true; feito: FeitoIA; registro: string; ids?: string[] } | { ok: false; erro: string; status: number };
interface Ajuda {
  pedido: (caminho: string, dados: unknown) => NextRequest;
  erroDa: (r: Response) => Promise<string>;
  nota: string;
}

const dia = (k: unknown) => String(k).slice(0, 10).split("-").reverse().join("/");
const moeda = (n: unknown) => formatarMoeda(Number(n));
const cent = (n: number) => Math.round(n * 100);
const comId = (id: string) => ({ params: Promise.resolve({ id }) });
const MUDOU = "As contas mudaram depois que o cartão foi preparado. Peça de novo no chat.";

async function despesa(d: Record<string, any>, a: Ajuda): Promise<Execucao> {
  const r = await criarContaPagar(a.pedido("/api/contas-pagar", { ...d.conta, observacao: a.nota }));
  if (!r.ok) return { ok: false, erro: await a.erroDa(r), status: r.status };
  const j = await r.json() as { id?: string; numero?: string; contas?: { id: string; numero: string }[]; parcelas?: { id: string; numero: string }[] };
  const varias = j.contas ?? j.parcelas;
  if (varias?.length) {
    const n = varias.length;
    const numeros = `${varias[0].numero} a ${varias[n - 1].numero}`, valor = moeda(d.conta.valorTotal);
    const texto = j.contas ? `${n} contas de ${valor} lançadas, de ${numeros}.` : `${n} parcelas lançadas, ${valor} no total, de ${numeros}.`;
    return { ok: true, feito: { texto, href: hrefDetalhePagar(varias[0].id) }, registro: varias[0].id, ids: varias.map((x) => x.id) };
  }
  const id = j.id!, href = hrefDetalhePagar(id);
  if (!d.pagamento) return { ok: true, feito: { texto: `Despesa ${j.numero} de ${moeda(d.conta.valorTotal)} lançada, vencimento ${dia(d.conta.dataVencimento)}.`, href }, registro: id };
  // Já paga: a despesa e depois o pagamento, como na tela. Se o pagamento não entrar, a despesa fica e a frase diz isso
  const p = await informarPagamento(a.pedido(`/api/contas-pagar/${id}/pagamentos`, { ...d.pagamento, observacao: a.nota }), comId(id))
    .catch((e) => { console.error("[frivo-ia] a despesa foi lançada, mas o pagamento falhou:", e); return null; });
  const texto = p?.ok
    ? `Despesa ${j.numero} de ${moeda(d.conta.valorTotal)} lançada e paga em ${dia(d.pagamento.dataPagamento)}.`
    : p ? `Despesa ${j.numero} lançada, ainda em aberto. O pagamento não entrou: ${await a.erroDa(p)}`
      : `Despesa ${j.numero} lançada. O pagamento não foi confirmado: confira na conta.`;
  return { ok: true, feito: { texto, href }, registro: id };
}

async function lote(d: Record<string, any>, lado: "pagar" | "receber", ctx: ContextoIA, a: Ajuda): Promise<Execucao> {
  const ids = d.lote.ids as string[];
  // A baixa de várias paga o saldo de agora: se ele mudou desde o cartão, a pessoa confere outra vez
  if (d.lote.acao === "baixar") {
    const contas = lado === "pagar"
      ? (await prisma.contaPagar.findMany({ where: { empresaId: ctx.empresaId, id: { in: ids } }, select: { saldoRestante: true } })).map((c) => Number(c.saldoRestante))
      : (await prisma.contaReceber.findMany({ where: { empresaId: ctx.empresaId, id: { in: ids } }, select: { valor: true, valorRecebido: true, status: true } })).map((c) => saldoDaConta(c));
    if (cent(contas.reduce((s, v) => s + v, 0)) !== cent(Number(d.total))) return { ok: false, erro: MUDOU, status: 409 };
  }
  const r = await (lado === "pagar" ? lotePagar : loteReceber)(a.pedido(`/api/contas-${lado}/lote`, d.lote));
  if (!r.ok) return { ok: false, erro: await a.erroDa(r), status: r.status };
  const j = await r.json() as { feitas: { id: string; numero: string }[]; ignoradas: { numero: string; motivo: string }[]; total: number };
  if (!j.feitas.length) return { ok: false, erro: j.ignoradas[0] ? `${j.ignoradas[0].numero}: ${j.ignoradas[0].motivo}` : MUDOU, status: 409 };
  const n = j.feitas.length;
  const fora = j.ignoradas.length ? ` ${j.ignoradas.map((x) => `${x.numero} ficou de fora: ${x.motivo}`).slice(0, 3).join(" ")}` : "";
  const v = d.lote.vencimento;
  const oQue = d.lote.acao === "baixar"
    ? n === 1 ? `${j.feitas[0].numero} ${lado === "pagar" ? "paga" : "recebida"}, ${moeda(j.total)}.` : `${n} contas ${lado === "pagar" ? "pagas" : "recebidas"}, ${moeda(j.total)}.`
    : `${n === 1 ? `Vencimento da ${j.feitas[0].numero} alterado` : `Vencimento de ${n} contas alterado`}${v?.modo === "data" ? ` para ${dia(v.data)}` : ` em ${v?.dias} dias`}.`;
  const href = n === 1 ? (lado === "pagar" ? hrefDetalhePagar : hrefContaReceber)(j.feitas[0].id) : `${lado === "pagar" ? LISTA_PAGAR : LISTA_RECEBER}?periodo=todos`;
  return { ok: true, feito: { texto: `${oQue}${fora}`, href }, registro: j.feitas.map((x) => x.id).join(",").slice(0, 200), ids: j.feitas.map((x) => x.id) };
}

export async function executarContas(c: ConteudoProposta, ctx: ContextoIA, a: Ajuda): Promise<Execucao | null> {
  const d = c.dados as Record<string, any>;
  if (c.tipo === "criar_despesa") return despesa(d, a);
  const m = /^(baixar|estornar|vencimento)_(pagar|receber)$/.exec(c.tipo);
  if (!m) return null;
  const lado = m[2] as "pagar" | "receber";
  if (d.lote) return lote(d, lado, ctx, a);

  const id = String(d.contaId);
  const href = lado === "pagar" ? hrefDetalhePagar(id) : hrefContaReceber(id);
  if (m[1] === "baixar") {
    const r = lado === "pagar"
      ? await informarPagamento(a.pedido(`/api/contas-pagar/${id}/pagamentos`, { ...d.corpo, observacao: a.nota }), comId(id))
      : await informarRecebimento(a.pedido(`/api/contas-receber/${id}/recebimentos`, { ...d.corpo, comentario: a.nota }), comId(id));
    if (!r.ok) return { ok: false, erro: await a.erroDa(r), status: r.status };
    const resta = Number(d.resta) > 0 ? ` Continua em aberto: ${moeda(d.resta)}.` : "";
    return { ok: true, feito: { texto: `${lado === "pagar" ? "Pagamento" : "Recebimento"} de ${moeda(d.valor)} na ${d.numero}.${resta}`, href }, registro: id };
  }
  const r = lado === "pagar"
    ? await estornarPagamento(a.pedido(`/api/contas-pagar/${id}/pagamentos/estornar`, d.corpo), comId(id))
    : await estornarRecebimento(a.pedido(`/api/contas-receber/${id}/recebimentos/estornar`, d.corpo), comId(id));
  if (!r.ok) return { ok: false, erro: await a.erroDa(r), status: r.status };
  return { ok: true, feito: { texto: `${lado === "pagar" ? "Pagamento" : "Recebimento"} de ${moeda(d.valor)} estornado. A ${d.numero} voltou para em aberto.`, href }, registro: id };
}
