import { NextRequest, NextResponse } from "next/server";
import { exigirModuloNaApi } from "@/lib/permissoes-server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { bytesDaImagem, CABECALHOS_IMAGEM_PREMIACAO, imagemDaPremiacao } from "@/lib/desempenho/premiacoes-server";
import { tecnicoDaSessao } from "@/lib/tecnico/sessao";
import { temModulo } from "@/lib/modulos/servidor";

/**
 * A imagem do prêmio em disputa, para a tela do colaborador no app. Não pede a permissão do módulo:
 * pede estar logado, ligado a um colaborador QUE PARTICIPA do Desempenho, e o prêmio ser da empresa dele.
 */
export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Acesso não autorizado. Entre de novo." }, { status: 401 });
  const semApp = await exigirModuloNaApi(session.user.empresaId, "app-tecnico");
  if (semApp) return semApp;
  const negado = NextResponse.json({ erro: "Imagem não encontrada. Atualize a página." }, { status: 404 });
  const tecnico = await tecnicoDaSessao(session);
  const { empresaId } = session.user;
  if (!(await temModulo(empresaId, "desempenho"))) return negado;
  if (!tecnico || !(await prisma.desempenhoParticipante.count({ where: { tecnicoId: tecnico.id, empresaId } }))) return negado;
  const imagem = await imagemDaPremiacao(empresaId, (await params).id);
  const arquivo = imagem ? bytesDaImagem(imagem) : null;
  if (!arquivo) return negado;
  return new NextResponse(new Uint8Array(arquivo.bytes), { headers: { "Content-Type": arquivo.tipo, "Cache-Control": "private, max-age=60", ...CABECALHOS_IMAGEM_PREMIACAO } });
}
