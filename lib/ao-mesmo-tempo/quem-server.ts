/**
 * Quem fez a última edição de um registro, pela linha do tempo dele (lib/ao-mesmo-tempo/edicao). `desde`: só vale a
 * edição a partir dali (a que entrou no mesmo instante pode ainda não ter a linha gravada: volta sem o nome).
 */
import { prisma } from "@/lib/prisma";
import type { QuemMudou } from "@/lib/ao-mesmo-tempo/edicao";
import { TIPO_CAMPOS, mudancasDoEvento } from "@/lib/orcamentos/historico-campos";

const lido = (e: { criadoEm: Date; usuario: { nome: string } | null } | null): QuemMudou | null => (e ? { nome: e.usuario?.nome ?? null, em: e.criadoEm } : null);
const comNome = { criadoEm: true, usuario: { select: { nome: true } } } as const;
const maisNova = [{ criadoEm: "desc" as const }, { id: "desc" as const }];

export const quemEditouReceber = async (contaReceberId: string, desde?: Date) =>
  lido(await prisma.contaReceberEvento.findFirst({ where: { contaReceberId, tipo: "EDITADA", ...(desde && { criadoEm: { gte: desde } }) }, orderBy: maisNova, select: comNome }));

export const quemEditouPagar = async (contaPagarId: string, desde?: Date) =>
  lido(await prisma.contaPagarEvento.findFirst({ where: { contaPagarId, tipo: "EDITADA", ...(desde && { criadoEm: { gte: desde } }) }, orderBy: maisNova, select: comNome }));

/** `atividadeId`: só o que foi mudado nela; sem ele, os campos da própria OS */
export const quemEditouOs = async (ordemServicoId: string, o: { atividadeId?: string; reagendada?: boolean; desde?: Date } = {}) =>
  lido(await prisma.osHistorico.findFirst({
    where: {
      ordemServicoId, ...(o.desde && { criadoEm: { gte: o.desde } }),
      ...(o.reagendada ? { OR: [{ acao: { contains: "eagendada" } }, { acao: "Atividade editada" }] } : o.atividadeId ? { alteracoes: { path: ["atividadeId"], equals: o.atividadeId } } : { acao: { in: ["OS editada", "Equipamentos previstos alterados"] } }),
    },
    orderBy: maisNova, select: comNome,
  }));

/** O cadastro do cliente: a última linha do Histórico dele */
export async function quemEditouCliente(clienteId: string): Promise<QuemMudou | null> {
  const h = await prisma.clienteAlteracao.findFirst({ where: { clienteId, acao: { not: "CRIADO" } }, orderBy: maisNova, select: { criadoEm: true, usuarioNome: true } });
  return h ? { nome: h.usuarioNome, em: h.criadoEm } : null;
}

/** O contrato: quem mexeu por último e o que a linha do histórico diz */
export async function quemEditouContrato(contratoId: string): Promise<{ quem: QuemMudou | null; oque: string[] }> {
  const ultimas = await prisma.contratoHistoricoStatus.findMany({ where: { contratoId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 10, select: { createdAt: true, motivo: true, statusAnterior: true, statusNovo: true, usuario: { select: { nome: true } } } });
  // A troca de situação não muda o que a tela grava: a edição é a linha com a mesma situação antes e depois
  const h = ultimas.find((l) => l.statusAnterior === l.statusNovo) ?? null;
  return { quem: h ? { nome: h.usuario.nome, em: h.createdAt } : null, oque: h?.motivo && h.motivo !== DADOS_ALTERADOS ? [h.motivo.replace(/\.$/, "")] : [] };
}
export const DADOS_ALTERADOS = "Dados do contrato alterados";

const MAX_CAMPOS = 3;
/** Os primeiros campos da edição, e quantos ficaram de fora */
const resumo = (l: string[]) => (l.length > MAX_CAMPOS ? [...l.slice(0, MAX_CAMPOS), `mais ${l.length - MAX_CAMPOS}`] : l);

export async function quemEditouOrcamento(orcamentoId: string): Promise<{ quem: QuemMudou | null; oque: string[] }> {
  const e = await prisma.orcamentoEvento.findFirst({
    where: { orcamentoId, tipo: { in: ["EDITADO", "VALOR", TIPO_CAMPOS, "VENDA_EDITADA", "VENDA_CRIADA"] } }, orderBy: maisNova, select: { ...comNome, tipo: true, detalhe: true },
  });
  if (e?.tipo === TIPO_CAMPOS) return { quem: lido(e), oque: resumo(mudancasDoEvento(e.tipo, e.detalhe).map((m) => `${m.campo}: ${m.depois || "vazio"}`)) };
  return { quem: lido(e), oque: e?.detalhe ? [e.detalhe] : [] };
}

/** O pedido de compra: o último registro da linha do tempo; numa edição, o que ela mudou */
export async function quemEditouCompra(pedidoId: string): Promise<{ quem: QuemMudou | null; oque: string[] }> {
  const e = await prisma.pedidoCompraEvento.findFirst({ where: { pedidoId }, orderBy: maisNova, select: { ...comNome, tipo: true, detalhe: true } });
  return { quem: lido(e), oque: e?.tipo === "EDITADO" && e.detalhe ? resumo(e.detalhe.split("\n")) : [] };
}
