import { NextRequest, NextResponse } from "next/server";
import { getPortalSession } from "@/lib/auth-portal";
import { prisma } from "@/lib/prisma";
import { MSG_TROCA_PENDENTE_PORTAL } from "@/lib/portal/senha-provisoria";
import { exigirPortalNaApi } from "@/lib/portal/modulos-server";
import { escopoDasOs } from "@/lib/portal-server";
import { CACHE_ARQUIVO_FIXO_SEGUNDOS, respostaDoArquivo } from "@/lib/arquivos/servidor";
import { ondeFotosDoChamado } from "@/lib/portal/fotos-chamado";

type Params = { params: Promise<{ id: string; anexoId: string }> };

/**
 * GET /api/portal/chamados/[id]/fotos/[anexoId] — FOTOS FORA DO BANCO (b): uma foto que o cliente enviou ao abrir o
 * chamado, para a tela do chamado no portal. Antes a página punha todas em base64 dentro do HTML (lia o conteúdo a
 * cada visita). Só OS do cliente da sessão (e do contato, sem "Ver OS"), aberta pelo portal, e só a foto da abertura
 * (ondeFotosDoChamado). Outro cliente, outra empresa ou anexo interno: 404. Nunca muda: cache privado.
 */
export async function GET(_: NextRequest, { params }: Params) {
  const sessao = await getPortalSession({ comTroca: true });
  if (!sessao?.user) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  if (sessao.user.trocarSenha) return NextResponse.json({ erro: MSG_TROCA_PENDENTE_PORTAL }, { status: 403 });
  const semModulo = await exigirPortalNaApi(sessao.user.empresaId);
  if (semModulo) return semModulo;
  const p = sessao.user.permissoes;
  if (!p?.verOS && !p?.abrirChamados) return NextResponse.json({ erro: "Sem permissão para ver os chamados. Fale com a empresa." }, { status: 403 });
  const { empresaId, clienteId } = sessao.user;
  const naoAchou = NextResponse.json({ erro: "Foto não encontrada. Atualize a página." }, { status: 404 });
  const { id, anexoId } = await params;
  const os = await prisma.ordemServico.findFirst({
    where: { id, empresaId, clienteId, origem: "PORTAL_CLIENTE", ...escopoDasOs(sessao.user) },
    select: { id: true, criadoEm: true },
  });
  if (!os) return naoAchou;
  const a = await prisma.osAnexo.findFirst({
    where: { AND: [ondeFotosDoChamado(os), { id: anexoId }] },
    select: { nome: true, tipo: true, tamanho: true, conteudo: true, chaveArquivo: true },
  });
  if (!a) return naoAchou;
  return respostaDoArquivo(empresaId, a, true, { cacheSegundos: CACHE_ARQUIVO_FIXO_SEGUNDOS });
}
