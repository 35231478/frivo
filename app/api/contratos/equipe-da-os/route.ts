import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { exigirAlgumaPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { equipesDoContrato } from "@/lib/contratos/equipe-preventiva-server";

/**
 * GET ?contratoId= (ou ?osId=, ?pmocId=, que acham o contrato): a equipe da preventiva e a reserva do contrato, e os tipos de OS que já vêm com ela (Nova OS, aceite da
 * solicitação e o topo de Quem executa). Só leitura, sempre pela empresa da sessão; a mesma permissão de
 * /api/contratos/atendimento.
 */
export async function GET(req: NextRequest) {
  const guard = await exigirAlgumaPermissao([["ordens", "criar"], ["ordens", "editar"]]);
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const semModulo = await exigirModuloNaApi(empresaId, "contratos");
  if (semModulo) return semModulo;
  const q = req.nextUrl.searchParams, osId = q.get("osId"), pmocId = q.get("pmocId");
  const contratoId = osId ? (await prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: { contratoId: true } }))?.contratoId
    : pmocId ? (await prisma.pmoc.findFirst({ where: { id: pmocId, empresaId }, select: { contratoId: true } }))?.contratoId
    : q.get("contratoId");
  return NextResponse.json(contratoId ? await equipesDoContrato(empresaId, contratoId) : { equipe: null, reserva: null, tipos: [] });
}
