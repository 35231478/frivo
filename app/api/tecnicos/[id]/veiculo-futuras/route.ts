import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { contarVeiculoNasFuturas, mudancaDoColaborador } from "@/lib/veiculos/veiculo-futuras-server";

/**
 * GET ?veiculoId= — quantas OS futuras não iniciadas mudam de veículo se este for o padrão do colaborador (vazio = nenhum).
 * Só leitura; a troca vai junto com o salvar da ficha. Pede Equipes › Gerenciar e Ordens de serviço › Editar.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("equipes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const os = await exigirPermissao("ordens", "editar");
  if (os.erro) return os.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;
  if (!(await prisma.tecnico.findFirst({ where: { id, empresaId }, select: { id: true } }))) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json(await contarVeiculoNasFuturas(empresaId, await mudancaDoColaborador(prisma, empresaId, id, req.nextUrl.searchParams.get("veiculoId") || null)));
}
