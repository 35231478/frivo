import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { CACHE_ARQUIVO_FIXO_SEGUNDOS, respostaDoArquivo } from "@/lib/arquivos/servidor";
import { exigirPermissao } from "@/lib/permissoes-server";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { excluirAnexo } from "@/lib/anexos-excluidos-server";

type Params = { params: Promise<{ id: string; anexoId: string }> };

/** Baixa o anexo (?inline=1 abre no navegador — só imagem comum/PDF; o resto é sempre download). */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("contratos", "visualizar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const { id, anexoId } = await params;
  const empresaId = session.user!.empresaId;

  const anexo = await prisma.anexoContrato.findFirst({ where: { id: anexoId, contratoId: id, empresaId } });
  if (!anexo) return NextResponse.json({ erro: "Anexo não encontrado. Atualize a página." }, { status: 404 });

  // Binário com o tipo decidido pelos BYTES (nosniff + sandbox) — resolve também o anexo grande
  // que estourava o limite de resposta quando ia como JSON base64.
  // FOTOS FORA DO BANCO (b): o arquivo de um id nunca muda (só se exclui), então o navegador guarda (antes: no-store)
  return respostaDoArquivo(empresaId, anexo, req.nextUrl.searchParams.get("inline") === "1", { cacheSegundos: CACHE_ARQUIVO_FIXO_SEGUNDOS });
}

export async function DELETE(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("contratos", "editar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const { id, anexoId } = await params;
  const empresaId = session.user!.empresaId;

  const era = await prisma.anexoContrato.findFirst({ where: { id: anexoId, contratoId: id, empresaId }, select: { nome: true } });
  if (!(await excluirAnexo({ origem: "CONTRATO", empresaId, donoId: id, anexoId, usuarioId: session.user!.id }))) return NextResponse.json({ erro: "Anexo não encontrado. Atualize a página." }, { status: 404 });
  await registrarTrilha({ empresaId, usuarioId: session.user!.id, grupo: "CONTRATO", acao: "Excluiu o anexo do contrato", nome: era?.nome });
  return NextResponse.json({ ok: true });
}
