import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { CACHE_ARQUIVO_FIXO_SEGUNDOS, respostaDoArquivo } from "@/lib/arquivos/servidor";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { excluirAnexo } from "@/lib/anexos-excluidos-server";

type Params = { params: Promise<{ id: string; anexoId: string }> };

/** Baixa o anexo (?inline=1 abre no navegador — só imagem comum/PDF; o resto é sempre download). */
export async function GET(req: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  if (!pode(session.user!.permissoes, "clientes", "visualizar", session.user!.role))
    return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const { id, anexoId } = await params;
  const empresaId = session.user!.empresaId;

  const anexo = await prisma.anexoCliente.findFirst({
    where: { id: anexoId, clienteId: id, empresaId },
  });
  if (!anexo) return NextResponse.json({ erro: "Anexo não encontrado. Atualize a página." }, { status: 404 });

  // Binário com o tipo decidido pelos BYTES (nosniff + sandbox) — nunca um data URL para a tela abrir.
  // FOTOS FORA DO BANCO (b): o arquivo de um id nunca muda (só se exclui), então o navegador guarda (antes: no-store)
  return respostaDoArquivo(empresaId, anexo, req.nextUrl.searchParams.get("inline") === "1", { cacheSegundos: CACHE_ARQUIVO_FIXO_SEGUNDOS });
}

export async function DELETE(_: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  if (!pode(session.user!.permissoes, "clientes", "editar", session.user!.role))
    return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const { id, anexoId } = await params;
  const empresaId = session.user!.empresaId;

  const era = await prisma.anexoCliente.findFirst({ where: { id: anexoId, clienteId: id, empresaId }, select: { nome: true } });
  if (!(await excluirAnexo({ origem: "CLIENTE", empresaId, donoId: id, anexoId, usuarioId: session.user!.id }))) return NextResponse.json({ erro: "Anexo não encontrado. Atualize a página." }, { status: 404 });
  await registrarTrilha({ empresaId, usuarioId: session.user!.id, grupo: "CLIENTE", acao: "Excluiu o anexo do cliente", nome: era?.nome });
  return NextResponse.json({ ok: true });
}
