import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { futurasComEquipamento } from "@/lib/pmoc-futuras-server";
import { plural } from "@/lib/texto/plural";

/**
 * Pré-checagem do modal de inativar o equipamento (o mesmo padrão dos outros cadastros). Exige "excluir".
 * PMOC B-1: avisa de quais OS futuras dos planos o equipamento vai sair sozinho.
 */
export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("equipamentos", "excluir");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const empresaId = guard.session.user!.empresaId;
  if (!(await prisma.equipamento.findFirst({ where: { id, empresaId }, select: { id: true } }))) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  const avisos = (await futurasComEquipamento(id, empresaId)).map((p) => {
    const futuras = `${plural(p.n, "OS futura", "OS futuras")} do ${p.nome}`;
    const iniciadas = p.n === 1 ? "iniciada" : "iniciadas";
    return `Sai de ${futuras} ainda não ${iniciadas}; a que ficar sem equipamento é cancelada.`;
  });
  return NextResponse.json({ bloqueio: null, avisos });
}
