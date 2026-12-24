import { NextRequest, NextResponse } from "next/server";
import { getPortalSession } from "@/lib/auth-portal";
import { prisma } from "@/lib/prisma";
import { MSG_TROCA_PENDENTE_PORTAL } from "@/lib/portal/senha-provisoria";
import { exigirPortalNaApi } from "@/lib/portal/modulos-server";
import { escopoDasOs } from "@/lib/portal-server";
import { CACHE_ARQUIVO_FIXO_SEGUNDOS, respostaDoArquivo } from "@/lib/arquivos/servidor";

type Params = { params: Promise<{ id: string; anexoId: string }> };

/**
 * GET /api/portal/chamados/[id]/comentarios/anexos/[anexoId] — OS igual ao Field, parte 5: um anexo da comunicação
 * externa da OS, para o cliente no portal. Só OS do cliente da sessão (e do contato, sem "Ver OS"), como a página do
 * chamado. Outro cliente, outra empresa ou anexo de outra OS: 404. A conversa interna nunca passa por aqui.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const sessao = await getPortalSession({ comTroca: true });
  if (!sessao?.user) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  if (sessao.user.trocarSenha) return NextResponse.json({ erro: MSG_TROCA_PENDENTE_PORTAL }, { status: 403 });
  const semModulo = await exigirPortalNaApi(sessao.user.empresaId);
  if (semModulo) return semModulo;
  const p = sessao.user.permissoes;
  if (!p?.verOS && !p?.abrirChamados) return NextResponse.json({ erro: "Sem permissão para ver os chamados. Fale com a empresa." }, { status: 403 });
  const { empresaId, clienteId } = sessao.user;
  const naoAchou = NextResponse.json({ erro: "Anexo não encontrado. Atualize a página." }, { status: 404 });
  const { id, anexoId } = await params;
  const os = await prisma.ordemServico.findFirst({ where: { id, empresaId, clienteId, ...escopoDasOs(sessao.user) }, select: { id: true } });
  if (!os) return naoAchou;
  const a = await prisma.osComentarioAnexo.findFirst({
    where: { id: anexoId, empresaId, comentario: { ordemServicoId: os.id, empresaId } },
    select: { nome: true, tipo: true, tamanho: true, conteudo: true, chaveArquivo: true },
  });
  if (!a) return naoAchou;
  const baixar = new URL(req.url).searchParams.get("baixar") === "1";
  return respostaDoArquivo(empresaId, a, !baixar, { cacheSegundos: CACHE_ARQUIVO_FIXO_SEGUNDOS });
}
