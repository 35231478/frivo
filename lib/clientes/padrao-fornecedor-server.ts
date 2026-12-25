/**
 * A categoria e o centro de custo padrão do fornecedor, os que a compra e a nota já sugerem. A nota lançada continua
 * ensinando; aqui, o cadastro os mostra e troca. Chegam no corpo como `padraoFornecedor`, só quando a pessoa mexeu.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { erroNoCampo } from "@/lib/forms/erros-server";
import { categoriaParaGravar, ErroRefEmpresa, validarRefEmpresa } from "@/lib/ref-empresa";

const id = z.string().trim().max(60).nullish().transform((v) => (v === undefined ? undefined : v || null));
const schema = z.object({ categoriaId: id, centroCustoId: id });

export interface PadraoGravado { categoriaPadraoId?: string | null; centroCustoPadraoId?: string | null }
/** O que o cadastro mostra na consulta e na edição */
export const SELECT_PADRAO_FORNECEDOR = {
  categoriaPadraoId: true, centroCustoPadraoId: true, categoriaPadrao: { select: { nome: true } }, centroCustoPadrao: { select: { nome: true, codigo: true } },
} as const;

/** Confere o pedido: da empresa, ativos (o que já estava pode ficar) e a categoria de despesa. Sem o campo no corpo, nada muda */
export async function padraoParaGravar(empresaId: string, pedido: unknown, atual?: PadraoGravado | null): Promise<{ dados: PadraoGravado } | { resposta: NextResponse }> {
  if (pedido === undefined || pedido === null) return { dados: {} };
  const lido = schema.safeParse(pedido);
  if (!lido.success) return { resposta: erroNoCampo("categoriaPadraoId", "Categoria ou centro de custo inválido. Escolha de novo.") };
  const { categoriaId, centroCustoId } = lido.data;
  try { await categoriaParaGravar(categoriaId, empresaId, atual?.categoriaPadraoId, "DESPESA"); }
  catch (e) { if (e instanceof ErroRefEmpresa) return { resposta: erroNoCampo("categoriaPadraoId", e.message) }; throw e; }
  try { await validarRefEmpresa("centroCusto", centroCustoId, empresaId, "Centro de custo", { novoAtivo: true, manter: [atual?.centroCustoPadraoId] }); }
  catch (e) { if (e instanceof ErroRefEmpresa) return { resposta: erroNoCampo("centroCustoPadraoId", e.message) }; throw e; }
  return { dados: { ...(categoriaId !== undefined && { categoriaPadraoId: categoriaId }), ...(centroCustoId !== undefined && { centroCustoPadraoId: centroCustoId }) } };
}

/** Grava no fornecedor ligado ao cliente (o cadastro que é dos dois) */
export async function gravarPadraoDoLigado(empresaId: string, clienteId: string, dados: PadraoGravado) {
  if (Object.keys(dados).length) await prisma.fornecedor.updateMany({ where: { empresaId, clienteId }, data: dados });
}
