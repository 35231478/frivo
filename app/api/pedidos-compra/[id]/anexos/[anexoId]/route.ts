import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { CACHE_ARQUIVO_FIXO_SEGUNDOS, respostaDoArquivo } from "@/lib/arquivos/servidor";
import { SELECT_ARQUIVO_ANEXO_PEDIDO, exigirAnexosPedido } from "@/lib/compras/anexos-server";
import { excluirAnexo } from "@/lib/anexos-excluidos-server";

type Params = { params: Promise<{ id: string; anexoId: string }> };

const NAO_ENCONTRADO = () => NextResponse.json({ erro: "Anexo não encontrado. Atualize a página." }, { status: 404 });

/** Baixa o anexo da compra (?inline=1 abre no navegador). O pedido e o anexo são da empresa da sessão; senão, 404. */
export async function GET(req: NextRequest, { params }: Params) {
  const { id, anexoId } = await params;
  const g = await exigirAnexosPedido(id, "ver");
  if ("resposta" in g) return g.resposta;
  const anexo = await prisma.pedidoCompraAnexo.findFirst({ where: { id: anexoId, pedidoId: id, empresaId: g.empresaId }, select: SELECT_ARQUIVO_ANEXO_PEDIDO });
  if (!anexo) return NAO_ENCONTRADO();
  return respostaDoArquivo(g.empresaId, anexo, req.nextUrl.searchParams.get("inline") === "1", { cacheSegundos: CACHE_ARQUIVO_FIXO_SEGUNDOS });
}

/** Tira o anexo da compra (fica 30 dias nos excluídos, como nos outros anexos) */
export async function DELETE(_: NextRequest, { params }: Params) {
  const { id, anexoId } = await params;
  const g = await exigirAnexosPedido(id, "gravar");
  if ("resposta" in g) return g.resposta;
  if (!(await excluirAnexo({ origem: "PEDIDO_COMPRA", empresaId: g.empresaId, donoId: id, anexoId, usuarioId: g.usuarioId }))) return NAO_ENCONTRADO();
  return NextResponse.json({ ok: true });
}
