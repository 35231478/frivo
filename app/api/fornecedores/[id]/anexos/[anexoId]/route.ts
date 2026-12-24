import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { CACHE_ARQUIVO_FIXO_SEGUNDOS, respostaDoArquivo } from "@/lib/arquivos/servidor";
import { SELECT_ARQUIVO_ANEXO_FORNECEDOR, exigirAnexosFornecedor } from "@/lib/cadastros/fornecedor-anexos-server";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { excluirAnexo } from "@/lib/anexos-excluidos-server";

type Params = { params: Promise<{ id: string; anexoId: string }> };

const NAO_ENCONTRADO = () => NextResponse.json({ erro: "Anexo não encontrado. Atualize a página." }, { status: 404 });

/** Baixa o anexo (?inline=1 abre no navegador: só imagem comum e PDF). De outra empresa ou de outro fornecedor: 404. */
export async function GET(req: NextRequest, { params }: Params) {
  const g = await exigirAnexosFornecedor("ver");
  if ("resposta" in g) return g.resposta;
  const empresaId = g.sessao.user.empresaId;
  const { id, anexoId } = await params;
  const anexo = await prisma.fornecedorAnexo.findFirst({ where: { id: anexoId, fornecedorId: id, empresaId }, select: SELECT_ARQUIVO_ANEXO_FORNECEDOR });
  if (!anexo) return NAO_ENCONTRADO();
  return respostaDoArquivo(empresaId, anexo, req.nextUrl.searchParams.get("inline") === "1", { cacheSegundos: CACHE_ARQUIVO_FIXO_SEGUNDOS });
}

/** Tira o anexo (a linha sai; o arquivo no armazenamento fica, como nos anexos da conta a pagar). */
export async function DELETE(_: NextRequest, { params }: Params) {
  const g = await exigirAnexosFornecedor("gravar");
  if ("resposta" in g) return g.resposta;
  const empresaId = g.sessao.user.empresaId;
  const { id, anexoId } = await params;
  const era = await prisma.fornecedorAnexo.findFirst({ where: { id: anexoId, fornecedorId: id, empresaId }, select: { nome: true } });
  if (!(await excluirAnexo({ origem: "FORNECEDOR", empresaId, donoId: id, anexoId, usuarioId: g.sessao.user.id }))) return NAO_ENCONTRADO();
  await registrarTrilha({ empresaId, usuarioId: g.sessao.user.id, grupo: "CADASTRO", acao: "Excluiu o anexo do fornecedor", nome: era?.nome });
  return NextResponse.json({ ok: true });
}
