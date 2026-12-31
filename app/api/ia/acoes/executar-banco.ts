import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import type { ConteudoProposta } from "@/lib/ia/acoes-token";
import type { ContextoIA } from "@/lib/ia/base";
import type { FeitoIA } from "@/lib/ia/proposta";
import { hrefExtrato, hrefMovimentacoes } from "@/lib/ia/achar-extrato-server";
import { hrefDetalhePagar } from "@/lib/financeiro/movimentos";
import { formatarMoeda } from "@/lib/utils";
import { POST as transferirRota } from "@/app/api/financeiro/transferencias/route";
import { POST as importarRota } from "@/app/api/financeiro/conciliacao/importar/route";
import { POST as conciliarRota } from "@/app/api/financeiro/conciliacao/[itemId]/conciliar/route";
import { POST as conciliarLoteRota } from "@/app/api/financeiro/conciliacao/lote/route";
import { POST as novoLancamentoRota } from "@/app/api/financeiro/conciliacao/[itemId]/novo-lancamento/route";
import { POST as desfazerRota } from "@/app/api/financeiro/conciliacao/[itemId]/desfazer/route";

/**
 * Frivo IA, tarefas pelo chat (grupo 4): o Confirmar da transferência e do extrato do banco. Cada tipo chama a rota da
 * tela (permissão, regras, travas e histórico são os dela); aqui só se monta o pedido e a frase do que foi feito.
 */
export type Execucao = { ok: true; feito: FeitoIA; registro: string; ids?: string[] } | { ok: false; erro: string; status: number };
export interface AjudaGrupo4 {
  pedido: (caminho: string, dados: unknown) => NextRequest;
  /** O formulário da tela com o arquivo anexado no cartão (null: a pessoa não anexou) */
  comArquivo: (caminho: string, campos: Record<string, string>) => NextRequest | null;
  erroDa: (r: Response) => Promise<string>;
}

export const MSG_SEM_ARQUIVO = "Anexe o arquivo no cartão antes de confirmar.";
const dia = (k: unknown) => String(k).slice(0, 10).split("-").reverse().join("/");
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export async function executarBanco(c: ConteudoProposta, ctx: ContextoIA, a: AjudaGrupo4): Promise<Execucao | null> {
  const d = c.dados as Record<string, any>;
  const falhou = async (r: Response): Promise<Execucao> => ({ ok: false, erro: await a.erroDa(r), status: r.status });
  const daLinha = (itemId: string) => ({ params: Promise.resolve({ itemId }) });

  if (c.tipo === "transferir") {
    const r = await transferirRota(a.pedido("/api/financeiro/transferencias", d.corpo));
    if (!r.ok) return falhou(r);
    const { id } = await r.json() as { id: string };
    return { ok: true, feito: { texto: `Transferência de ${formatarMoeda(Number(d.corpo.valor))} registrada, de ${d.de} para ${d.para}.`, href: hrefMovimentacoes(d.corpo.contaOrigemId) }, registro: id };
  }
  if (c.tipo === "importar_extrato") {
    const req = a.comArquivo("/api/financeiro/conciliacao/importar", { contaId: String(d.contaId) });
    if (!req) return { ok: false, erro: MSG_SEM_ARQUIVO, status: 400 };
    const r = await importarRota(req);
    if (!r.ok) return falhou(r);
    const j = await r.json() as { novos: number; repetidos: number; inicio: string | null; fim: string | null };
    const texto = `Extrato de ${d.conta} importado: ${plural(j.novos, "lançamento novo", "lançamentos novos")}${j.inicio && j.fim ? `, de ${dia(j.inicio)} a ${dia(j.fim)}` : ""}.${j.repetidos ? ` ${plural(j.repetidos, "já estava", "já estavam")} na conta.` : ""}`;
    return { ok: true, feito: { texto, href: hrefExtrato(String(d.contaId)) }, registro: String(d.contaId) };
  }
  if (c.tipo === "conciliar") {
    const pares = d.pares as { itemId: string; chave: string }[];
    const href = d.contaId ? hrefExtrato(String(d.contaId)) : "/financeiro/contas-financeiras";
    if (pares.length === 1) {
      const [{ itemId, chave }] = pares;
      const r = await conciliarRota(a.pedido(`/api/financeiro/conciliacao/${itemId}/conciliar`, { chave }), daLinha(itemId));
      if (!r.ok) return falhou(r);
      return { ok: true, feito: { texto: "Lançamento do banco conciliado.", href }, registro: itemId };
    }
    const r = await conciliarLoteRota(a.pedido("/api/financeiro/conciliacao/lote", { pares }));
    if (!r.ok) return falhou(r);
    const j = await r.json() as { feitos: string[]; falhas: { itemId: string; erro: string }[] };
    if (!j.feitos.length) return { ok: false, erro: j.falhas[0]?.erro ?? "Nada foi conciliado.", status: 409 };
    const motivos = [...new Set(j.falhas.map((f) => f.erro))].slice(0, 2).join(" ");
    return { ok: true, feito: { texto: `${plural(j.feitos.length, "lançamento conciliado", "lançamentos conciliados")}.${j.falhas.length ? ` ${plural(j.falhas.length, "ficou", "ficaram")} de fora. ${motivos}` : ""}`, href }, registro: j.feitos.join(",").slice(0, 200), ids: j.feitos };
  }
  if (c.tipo === "lancar_extrato") {
    const itemId = String(d.itemId);
    const r = await novoLancamentoRota(a.pedido(`/api/financeiro/conciliacao/${itemId}/novo-lancamento`, d.corpo), daLinha(itemId));
    if (!r.ok) return falhou(r);
    const { contaId } = await r.json() as { contaId: string };
    const conta = await prisma.contaPagar.findFirst({ where: { id: contaId, empresaId: ctx.empresaId }, select: { numero: true } }).catch(() => null);
    return { ok: true, feito: { texto: `Despesa ${conta?.numero ?? ""} de ${formatarMoeda(Number(d.valor))} lançada, paga e conciliada.`.replace("  ", " "), href: hrefDetalhePagar(contaId) }, registro: contaId };
  }
  if (c.tipo === "desfazer_conciliacao") {
    const itemId = String(d.itemId);
    const r = await desfazerRota(a.pedido(`/api/financeiro/conciliacao/${itemId}/desfazer`, { modo: "MANTER" }), daLinha(itemId));
    if (!r.ok) return falhou(r);
    return { ok: true, feito: { texto: `Conciliação de ${formatarMoeda(Number(d.valor))} desfeita. O lançamento do banco voltou para as pendentes.`, href: hrefExtrato(String(d.contaId)) }, registro: itemId };
  }
  return null;
}
