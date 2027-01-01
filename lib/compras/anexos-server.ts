/**
 * ANEXOS DA COMPRA (Nova compra): a proposta, o boleto, a foto da nota. O mesmo desenho dos anexos da despesa: a empresa
 * vem da sessão, o pedido e o anexo são conferidos por ela (outra empresa = 404) e o arquivo segue lib/arquivos.
 * Ver = quem vê o pedido; anexar e excluir = quem edita o pedido, em qualquer situação (o comprovante vem depois).
 */
import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { exigirModuloNaApi } from "@/lib/permissoes-server";
import { podeEditarPedido, podeVerPedido, veValoresDoPedido } from "@/lib/compras/pedido";
import { carregarPedido, pedidoNoEscopo } from "@/lib/compras/pedido-server";
import type { AnexoReceberView } from "@/lib/financeiro/anexos-receber";

export const SELECT_ANEXO_PEDIDO = { id: true, nome: true, tipo: true, tamanho: true, criadoEm: true, pedidoId: true } satisfies Prisma.PedidoCompraAnexoSelect;
export const SELECT_ARQUIVO_ANEXO_PEDIDO = { nome: true, tipo: true, tamanho: true, conteudo: true, chaveArquivo: true } satisfies Prisma.PedidoCompraAnexoSelect;

export const anexoPedidoParaView = ({ pedidoId, ...a }: { id: string; nome: string; tipo: string; tamanho: number; criadoEm: Date; pedidoId: string }): AnexoReceberView => ({ ...a, contaId: pedidoId });

/** Sessão, módulo, pedido da empresa e permissão, num lugar só para as rotas dos anexos */
export async function exigirAnexosPedido(pedidoId: string, para: "ver" | "gravar"): Promise<{ resposta: NextResponse } | { empresaId: string; usuarioId: string }> {
  const session = await auth();
  if (!session) return { resposta: NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 }) };
  const barrado = bloqueioPainelTecnico(session);
  if (barrado) return { resposta: barrado as NextResponse };
  const u = session.user!;
  const pedido = await carregarPedido(pedidoId, u.empresaId);
  if (!pedido) return { resposta: NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 }) };
  const acesso = await pedidoNoEscopo(u, pedido);
  if (!(para === "ver" ? podeVerPedido(u, acesso) : podeEditarPedido(u, acesso))) return { resposta: NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 }) };
  // O anexo é a cotação ou a nota do fornecedor: mostra o preço que a tela esconde
  if (!veValoresDoPedido(u, acesso)) return { resposta: NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 }) };
  const semModulo = para === "gravar" ? await exigirModuloNaApi(u.empresaId, "compras") : null;
  return semModulo ? { resposta: semModulo as NextResponse } : { empresaId: u.empresaId, usuarioId: u.id };
}

export async function anexosDoPedido(empresaId: string, pedidoId: string): Promise<AnexoReceberView[]> {
  const ls = await prisma.pedidoCompraAnexo.findMany({ where: { pedidoId, empresaId }, select: SELECT_ANEXO_PEDIDO, orderBy: [{ criadoEm: "asc" }, { id: "asc" }] });
  return ls.map(anexoPedidoParaView);
}
