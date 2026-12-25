import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { contarVeiculoNasFuturas, mudancaDaEquipe } from "@/lib/veiculos/veiculo-futuras-server";

/**
 * GET ?veiculos=id,id — quantas OS futuras não iniciadas mudam de veículo se a equipe ficar com estes. Só leitura; a troca
 * vai junto com o salvar da equipe. Pede Equipes › Gerenciar e Ordens de serviço › Editar.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("equipes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const os = await exigirPermissao("ordens", "editar");
  if (os.erro) return os.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;
  if (!(await prisma.equipe.findFirst({ where: { id, empresaId }, select: { id: true } }))) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  const veiculos = (req.nextUrl.searchParams.get("veiculos") ?? "").split(",").filter(Boolean);
  return NextResponse.json(await contarVeiculoNasFuturas(empresaId, await mudancaDaEquipe(prisma, empresaId, id, veiculos)));
}
