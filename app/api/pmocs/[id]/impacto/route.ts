import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { prisma } from "@/lib/prisma";
import { situacaoPmoc, dataBR } from "@/lib/pmoc";
import { osFuturasDoPlano } from "@/lib/pmoc-cronograma-server";

/** Pré-checagem do modal de inativar (mesmo padrão de #13). Exige "excluir". */
export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("pmoc", "excluir");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const p = await prisma.pmoc.findFirst({
    where: { id, empresaId: guard.session.user!.empresaId },
    select: { status: true, dataInicio: true, dataExpiracao: true, cliente: { select: { nome: true, nomeFantasia: true } }, _count: { select: { equipamentos: true } } },
  });
  if (!p) return NextResponse.json({ erro: "PMOC não encontrado. Atualize a página." }, { status: 404 });
  const avisos: string[] = [];
  if (situacaoPmoc(p).status === "VIGENTE") {
    avisos.push(`Este PMOC está vigente até ${dataBR(p.dataExpiracao)}.`);
    const cliente = nomeExibido(p.cliente);
    avisos.push(`Inativado, ${cliente} fica sem PMOC ativo neste local. A lei exige um plano em vigor.`);
  }
  if (p._count.equipamentos) avisos.push(`${p._count.equipamentos === 1 ? "O equipamento vinculado continua" : `Os ${p._count.equipamentos} equipamentos vinculados continuam`} no cadastro e no PMOC (nada é apagado).`);
  const futuras = await osFuturasDoPlano(id, guard.session.user!.empresaId);
  if (futuras) avisos.push(futuras === 1
    ? "1 OS futura do cronograma segue na agenda; ao inativar, ela pode ser cancelada."
    : `${futuras} OS futuras do cronograma seguem na agenda; ao inativar, elas podem ser canceladas de uma vez.`);
  return NextResponse.json({ bloqueio: null, avisos });
}
