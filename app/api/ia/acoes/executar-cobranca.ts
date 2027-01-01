import { prisma } from "@/lib/prisma";
import type { ConteudoProposta } from "@/lib/ia/acoes-token";
import type { ContextoIA } from "@/lib/ia/base";
import { MSG_SEM_ARQUIVO, type AjudaGrupo4, type Execucao } from "@/app/api/ia/acoes/executar-banco";
import { hrefDetalhePagar } from "@/lib/financeiro/movimentos";
import { hrefContaReceber } from "@/lib/financeiro/conta-receber-gestao";
import { LISTA_PAGAR, LISTA_RECEBER } from "@/lib/financeiro/painel-links";
import { saldoDaConta } from "@/lib/financeiro/parcelas";
import { mesPorExtenso } from "@/lib/ia/ferramentas-cobranca";
import { comCobrancaSemNota, faturaDaOsSemNota } from "@/lib/faturamento/boleto-sem-nota-server";
import { previaEmissao } from "@/lib/nfse/emissao-server";
import { formatarMoeda } from "@/lib/utils";
import { POST as emitirBoleto } from "@/app/api/contas-receber/[id]/boleto/route";
import { POST as enviarBoletoRota } from "@/app/api/contas-receber/[id]/boleto/enviar/route";
import { POST as emitirNotaRota } from "@/app/api/fiscal/notas/route";
import { POST as renegociarRota } from "@/app/api/contas-receber/renegociar/route";
import { POST as lotePagar } from "@/app/api/contas-pagar/lote/route";
import { POST as loteReceber } from "@/app/api/contas-receber/lote/route";
import { POST as anexarPagar } from "@/app/api/contas-pagar/[id]/anexos/route";
import { POST as anexarReceber } from "@/app/api/contas-receber/[id]/anexos/route";
import { POST as pacoteRota } from "@/app/api/contador/pacote/route";

/**
 * Frivo IA, tarefas pelo chat (grupo 4): o Confirmar do boleto, da nota, do acordo, do que muda numa conta e do envio ao
 * contador. Cada tipo chama a rota da tela. Antes de emitir, o valor é conferido de novo: se mudou desde o cartão, nada
 * sai. O que o banco, a prefeitura ou o e-mail recusam volta escrito como veio.
 */
const mudou = (o: string): Execucao => ({ ok: false, erro: `${o} mudou depois que o cartão foi preparado. Peça de novo no chat.`, status: 409 });
const cent = (n: number) => Math.round(n * 100);

export async function executarCobranca(c: ConteudoProposta, ctx: ContextoIA, a: AjudaGrupo4): Promise<Execucao | null> {
  const d = c.dados as Record<string, any>;
  const { empresaId } = ctx;
  const falhou = async (r: Response): Promise<Execucao> => ({ ok: false, erro: await a.erroDa(r), status: r.status });
  const comId = (id: string) => ({ params: Promise.resolve({ id }) });

  if (c.tipo === "gerar_boleto") {
    const id = String(d.contaId), href = hrefContaReceber(id);
    const conta = await prisma.contaReceber.findFirst({ where: { id, empresaId, excluidaEm: null }, select: { valor: true, valorRecebido: true, status: true } });
    if (!conta) return { ok: false, erro: "Conta não encontrada. Atualize a página.", status: 404 };
    if (cent(saldoDaConta(conta)) !== cent(Number(d.saldo))) return mudou(`O valor da ${d.numero}`);
    const inicio = new Date();
    const emitir = () => emitirBoleto(a.pedido(`/api/contas-receber/${id}/boleto`, { vencimento: d.vencimento }), comId(id));
    // Fatura da OS ainda sem nota: a pessoa confirmou com o aviso no cartão
    const semNota = d.semNota && await faturaDaOsSemNota(empresaId, { contaId: id });
    const r = semNota ? await comCobrancaSemNota({ empresaId, medicaoId: semNota.medicaoId, contaId: id, usuarioId: ctx.usuarioId }, emitir) : await emitir();
    if (!r.ok) return falhou(r);
    const feito = `Boleto da ${d.numero} emitido, ${formatarMoeda(Number(d.saldo))}, vencimento ${String(d.vencimento).split("-").reverse().join("/")}.`;
    if (!d.enviar) return { ok: true, feito: { texto: feito, href }, registro: id };
    // O e-mail automático da empresa já saiu na emissão: o segundo envio só acontece quando ele está desligado
    let erro: string | null = null;
    if (d.automatico) {
      const log = await prisma.emailLog.findFirst({ where: { empresaId, referenciaId: id, enviadoEm: { gte: new Date(inicio.getTime() - 1000) } }, orderBy: { enviadoEm: "desc" }, select: { status: true, erro: true } });
      if (log?.status !== "ENVIADO") erro = log?.erro ?? "Sem registro do envio.";
    } else {
      const e = await enviarBoletoRota(a.pedido(`/api/contas-receber/${id}/boleto/enviar`, {}), comId(id));
      if (!e.ok) erro = await a.erroDa(e);
    }
    return { ok: true, feito: { texto: erro ? `${feito} O e-mail não saiu: ${erro}` : `${feito} E-mail enviado para ${d.para}.`, href }, registro: id };
  }
  if (c.tipo === "enviar_boleto") {
    const id = String(d.contaId);
    const r = await enviarBoletoRota(a.pedido(`/api/contas-receber/${id}/boleto/enviar`, {}), comId(id));
    if (!r.ok) return falhou(r);
    return { ok: true, feito: { texto: `Boleto da ${d.numero} enviado para ${d.para}.`, href: hrefContaReceber(id) }, registro: id };
  }
  if (c.tipo === "emitir_nota") {
    const medicaoId = String(d.medicaoId), href = `/financeiro/faturas/${medicaoId}`;
    const p = await previaEmissao(empresaId, medicaoId).catch(() => null);
    const total = p?.grupos.reduce((s, g) => s + cent(g.valorServicos) - cent(g.valorDesconto), 0);
    if (total !== cent(Number(d.total))) return mudou(`A fatura da ${d.numero}`);
    const r = await emitirNotaRota(a.pedido("/api/fiscal/notas", { medicaoId, origem: "MEDICAO", ...(d.emails?.length && { emails: d.emails }) }));
    if (!r.ok) return falhou(r);
    const { notas } = await r.json() as { notas: { id: string; status: string }[] };
    // "Enviada" não é "autorizada": quem autoriza é a prefeitura, e a situação fica na fatura
    const recusadas = notas.filter((n) => n.status === "REJEITADO").length;
    if (recusadas === notas.length) {
      const n = await prisma.notaFiscal.findFirst({ where: { id: notas[0].id, empresaId }, select: { motivo: true } });
      return { ok: false, erro: n?.motivo ?? "A nota não foi aceita. Confira na fatura.", status: 422 };
    }
    const texto = `${notas.length === 1 ? "NFS-e enviada" : `${notas.length} NFS-e enviadas`} para autorização, ${formatarMoeda(Number(d.total))}. A situação aparece na fatura.${recusadas ? ` ${recusadas} não ${recusadas === 1 ? "foi aceita" : "foram aceitas"}.` : ""}`;
    return { ok: true, feito: { texto, href }, registro: notas.map((n) => n.id).join(",").slice(0, 200) };
  }
  if (c.tipo === "renegociar") {
    const r = await renegociarRota(a.pedido("/api/contas-receber/renegociar", d.corpo));
    if (!r.ok) return falhou(r);
    const j = await r.json() as { id: string; numero: string; total: number; parcelas: unknown[] };
    return { ok: true, feito: { texto: `Acordo lançado na ${j.numero}, ${formatarMoeda(j.total)}${j.parcelas.length ? ` em ${j.parcelas.length} parcelas` : ""}.`, href: hrefContaReceber(j.id) }, registro: j.id };
  }
  if (c.tipo === "enviar_contador") {
    const r = await pacoteRota(a.pedido("/api/contador/pacote", { mes: d.mes }));
    if (!r.ok) return falhou(r);
    const { envio } = await r.json() as { envio: { id: string; situacao: string; erro?: string | null; destinatarios?: string[] } };
    if (envio.situacao === "FALHOU") return { ok: false, erro: envio.erro ?? "Não foi possível enviar o pacote. Tente de novo.", status: 502 };
    const texto = `Pacote de ${mesPorExtenso(String(d.mes))} enviado${envio.destinatarios?.length ? ` para ${envio.destinatarios.slice(0, 3).join(", ")}` : ""}.${envio.situacao === "PARCIAL" && envio.erro ? ` Não chegou a todos: ${envio.erro}` : ""}`;
    return { ok: true, feito: { texto, href: `/financeiro/fechamento?mes=${d.mes}` }, registro: envio.id };
  }

  const m = /^(trocar_conta|excluir|anexar)_(pagar|receber)$/.exec(c.tipo);
  if (!m) return null;
  const lado = m[2] as "pagar" | "receber";
  const link = lado === "pagar" ? hrefDetalhePagar : hrefContaReceber;
  if (m[1] === "anexar") {
    const id = String(d.contaId);
    const req = a.comArquivo(`/api/contas-${lado}/${id}/anexos`, {});
    if (!req) return { ok: false, erro: MSG_SEM_ARQUIVO, status: 400 };
    const r = await (lado === "pagar" ? anexarPagar : anexarReceber)(req, comId(id));
    if (!r.ok) return falhou(r);
    return { ok: true, feito: { texto: `Comprovante anexado na ${d.numero}.`, href: link(id) }, registro: id };
  }
  const r = await (lado === "pagar" ? lotePagar : loteReceber)(a.pedido(`/api/contas-${lado}/lote`, d.lote));
  if (!r.ok) return falhou(r);
  const j = await r.json() as { feitas: { id: string; numero: string }[]; ignoradas: { numero: string; motivo: string }[] };
  if (!j.feitas.length) return { ok: false, erro: j.ignoradas[0] ? `${j.ignoradas[0].numero}: ${j.ignoradas[0].motivo}` : "As contas mudaram. Peça de novo no chat.", status: 409 };
  const n = j.feitas.length;
  const fora = j.ignoradas.slice(0, 3).map((x) => ` ${x.numero} ficou de fora: ${x.motivo}`).join("");
  const oQue = m[1] === "excluir"
    ? n === 1 ? `${j.feitas[0].numero} excluída.` : `${n} contas excluídas: ${j.feitas.slice(0, 6).map((x) => x.numero).join(", ")}.`
    : n === 1 ? `Conta da ${j.feitas[0].numero} alterada para ${d.para}.` : `Conta de ${n} lançamentos alterada para ${d.para}.`;
  const href = n === 1 ? link(j.feitas[0].id) : `${lado === "pagar" ? LISTA_PAGAR : LISTA_RECEBER}?periodo=todos`;
  return { ok: true, feito: { texto: `${oQue}${fora}`, href }, registro: j.feitas.map((x) => x.id).join(",").slice(0, 200), ids: j.feitas.map((x) => x.id) };
}
