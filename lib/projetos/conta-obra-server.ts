/**
 * PROJETOS / OBRAS (O-3, PR B) — o campo Obra da conta a pagar: a conta entra no custo real da obra ("Terceiros e
 * outros"). A obra precisa ser desta empresa e estar ativa para uma escolha nova; a conta da nota de compra, do reembolso
 * de despesa e do colaborador não leva obra (já contam pela nota, pela despesa e pelas horas). A trilha da obra registra.
 */
import { prisma } from "@/lib/prisma";
import { MSG_PROJETO_INATIVO, MSG_PROJETO_NAO_ENCONTRADO, registrar, type QuemFez } from "@/lib/projetos/servidor";
import { contaAceitaObra, MSG_CONTA_SEM_OBRA } from "@/lib/projetos/custo-real-server";

export class ErroObraDaConta extends Error { constructor(readonly status: number, msg: string) { super(msg); } }

/** `undefined` = não mexe; vazio = sem obra; senão confere a obra e a conta. Devolve o que gravar. */
export async function obraParaGravar(
  projetoId: string | null | undefined, empresaId: string,
  conta: { notaCompraId?: string | null; recebimentoCompra?: { pedido: { projetoId: string | null } } | null; reembolsoTipo?: string | null; tecnicoId?: string | null; projetoId?: string | null; despesaCampo?: { id: string } | null } = {},
): Promise<{ projetoId?: string | null }> {
  if (projetoId === undefined) return {};
  if (!projetoId) return { projetoId: null };
  if (projetoId === conta.projetoId) return { projetoId };
  if (!contaAceitaObra(conta)) throw new ErroObraDaConta(400, MSG_CONTA_SEM_OBRA);
  const p = await prisma.projeto.findFirst({ where: { id: projetoId, empresaId }, select: { ativo: true } });
  if (!p) throw new ErroObraDaConta(404, MSG_PROJETO_NAO_ENCONTRADO);
  if (!p.ativo) throw new ErroObraDaConta(409, MSG_PROJETO_INATIVO);
  return { projetoId };
}

/** A trilha das obras que ganharam ou perderam a conta */
export async function registrarContaNaObra(empresaId: string, quem: QuemFez, antes: string | null, depois: string | null, conta: { numero: string; descricao: string; valorTotal: unknown }) {
  if (antes === depois) return;
  const texto = `${conta.numero} — ${conta.descricao}: ${Number(conta.valorTotal).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/\u00a0/g, " ")}`;
  if (depois) await registrar(prisma, empresaId, depois, quem, "CONTA_LIGADA", texto);
  if (antes) await registrar(prisma, empresaId, antes, quem, "CONTA_DESLIGADA", texto);
}
