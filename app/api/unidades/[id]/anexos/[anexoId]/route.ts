import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { CACHE_ARQUIVO_FIXO_SEGUNDOS, respostaDoArquivo } from "@/lib/arquivos/servidor";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { excluirAnexo } from "@/lib/anexos-excluidos-server";
import { SELECT_ARQUIVO_ANEXO_LOCAL, exigirLocal } from "@/lib/localizacoes/anexos-server";

type Params = { params: Promise<{ id: string; anexoId: string }> };
const NAO_ENCONTRADO = () => NextResponse.json({ erro: "Anexo não encontrado. Atualize a página." }, { status: 404 });

/** Baixa o anexo (?inline=1 abre no navegador: só imagem comum e PDF). De outra empresa ou de outro local: 404. */
export async function GET(req: NextRequest, { params }: Params) {
  const g = await exigirLocal("visualizar");
  if ("resposta" in g) return g.resposta;
  const empresaId = g.usuario.empresaId;
  const { id, anexoId } = await params;
  const anexo = await prisma.unidadeAnexo.findFirst({ where: { id: anexoId, unidadeId: id, empresaId }, select: SELECT_ARQUIVO_ANEXO_LOCAL });
  if (!anexo) return NAO_ENCONTRADO();
  return respostaDoArquivo(empresaId, anexo, req.nextUrl.searchParams.get("inline") === "1", { cacheSegundos: CACHE_ARQUIVO_FIXO_SEGUNDOS });
}

/** Exclui o anexo; fica 30 dias em Excluídos, como os outros anexos */
export async function DELETE(_: NextRequest, { params }: Params) {
  const g = await exigirLocal("editar");
  if ("resposta" in g) return g.resposta;
  const { empresaId, id: usuarioId } = g.usuario;
  const { id, anexoId } = await params;
  const era = await prisma.unidadeAnexo.findFirst({ where: { id: anexoId, unidadeId: id, empresaId }, select: { nome: true } });
  if (!(await excluirAnexo({ origem: "UNIDADE", empresaId, donoId: id, anexoId, usuarioId }))) return NAO_ENCONTRADO();
  await registrarTrilha({ empresaId, usuarioId, grupo: "CLIENTE", acao: "Excluiu o anexo do local", nome: era?.nome });
  return NextResponse.json({ ok: true });
}
