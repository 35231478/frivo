import { NextRequest, NextResponse } from "next/server";
import { getPortalSession } from "@/lib/auth-portal";
import { prisma } from "@/lib/prisma";
import { MSG_TROCA_PENDENTE_PORTAL } from "@/lib/portal/senha-provisoria";
import { exigirPortalNaApi } from "@/lib/portal/modulos-server";
import { respostaFotoAtendimento, SELECT_LEITURA_FOTO_ATENDIMENTO } from "@/lib/arquivos/foto-atendimento";
import { atencaoNoPortal, ondeAtencaoDoCliente } from "@/lib/ocorrencias/portal-server";
import { ondeFotosDoProblema } from "@/lib/ocorrencias/servidor";

type Params = { params: Promise<{ id: string }> };

/**
 * A34 — portal do cliente: a miniatura de uma foto do problema de um equipamento que precisa de atenção. Pede "Ver
 * equipamentos" e a seção ligada (Configurações › Ocorrências); só a ocorrência ABERTA do cliente da sessão e só uma
 * foto que o critério do problema mostra (o "depois" não). Outro cliente ou outra empresa: 404.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const sessao = await getPortalSession({ comTroca: true });
  if (!sessao?.user) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  if (sessao.user.trocarSenha) return NextResponse.json({ erro: MSG_TROCA_PENDENTE_PORTAL }, { status: 403 });
  const semModulo = await exigirPortalNaApi(sessao.user.empresaId, "equipamentos");
  if (semModulo) return semModulo;
  if (!sessao.user.permissoes?.verEquipamentos) return NextResponse.json({ erro: "Sem permissão para ver os equipamentos. Fale com a empresa." }, { status: 403 });
  const { empresaId, clienteId } = sessao.user;
  const naoAchou = NextResponse.json({ erro: "Sem foto" }, { status: 404 });
  if (!(await atencaoNoPortal(empresaId))) return naoAchou;
  const { id } = await params;
  const fotoId = req.nextUrl.searchParams.get("f")?.slice(0, 40);
  if (!fotoId) return naoAchou;
  const o = await prisma.pmocOcorrencia.findFirst({
    // Acessos por local (#607): a sessão leva o papel e os locais (a ocorrência de outro local é 404)
    where: { id, ...ondeAtencaoDoCliente(sessao.user) },
    select: { equipamentoId: true, atividadeId: true, eventos: { select: { atividadeId: true } } },
  });
  const onde = o ? ondeFotosDoProblema(empresaId, o) : null;
  if (!onde) return naoAchou;
  const foto = await prisma.fotoAtendimento.findFirst({ where: { AND: [onde, { id: fotoId }] }, select: SELECT_LEITURA_FOTO_ATENDIMENTO });
  if (!foto) return naoAchou;
  return respostaFotoAtendimento(empresaId, foto, { miniatura: true });
}
