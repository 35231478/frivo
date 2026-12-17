import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { respostaFoto } from "@/lib/anexos-server";
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";

type Params = { params: Promise<{ id: string }> };

/**
 * Serve a foto da equipe como imagem, sob demanda: a lista de OS leva só o endereço (lib/equipes/foto).
 * Liberado para quem vê as equipes ou as OS (onde a equipe aparece). Equipe de outra empresa = 404.
 * O tipo sai dos BYTES e só imagem é servida (respostaFoto).
 */
export async function GET(_req: NextRequest, { params }: Params) {
  const guard = await exigirAlgumaPermissao([["equipes", "visualizar"], ["ordens", "visualizar"], ["calendario", "visualizar"]]);
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;
  const equipe = await prisma.equipe.findFirst({ where: { id, empresaId }, select: { foto: true } });
  return respostaFoto(equipe?.foto);
}
