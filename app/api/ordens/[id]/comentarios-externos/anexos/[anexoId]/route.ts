import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { prisma } from "@/lib/prisma";
import { CACHE_ARQUIVO_FIXO_SEGUNDOS, respostaDoArquivo } from "@/lib/arquivos/servidor";

type Params = { params: Promise<{ id: string; anexoId: string }> };

/**
 * GET — um anexo da comunicação externa da OS (OS igual ao Field, parte 5), para o escritório. Só da OS e da empresa
 * de quem pede; ?baixar=1 baixa, sem ele abre no navegador. Nunca muda: cache privado.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const bloqueio = bloqueioPainelTecnico(guard.session);
  if (bloqueio) return bloqueio;
  const { id, anexoId } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id);
  if (foraDoEscopo) return foraDoEscopo;
  const { empresaId } = guard.session.user;
  const a = await prisma.osComentarioAnexo.findFirst({
    where: { id: anexoId, empresaId, comentario: { ordemServicoId: id, empresaId } },
    select: { nome: true, tipo: true, tamanho: true, conteudo: true, chaveArquivo: true },
  });
  if (!a) return NextResponse.json({ erro: "Anexo não encontrado. Atualize a página." }, { status: 404 });
  const baixar = new URL(req.url).searchParams.get("baixar") === "1";
  return respostaDoArquivo(empresaId, a, !baixar, { cacheSegundos: CACHE_ARQUIVO_FIXO_SEGUNDOS });
}
