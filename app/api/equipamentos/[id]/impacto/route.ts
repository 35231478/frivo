import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { futurasComEquipamento } from "@/lib/pmoc-futuras-server";
import { plural } from "@/lib/texto/plural";

const lista = (itens: string[], max = 3) => itens.slice(0, max).join(", ") + (itens.length > max ? ` e mais ${itens.length - max}` : "");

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
  const futurasDosPlanos = await futurasComEquipamento(id, empresaId);
  const avisos = futurasDosPlanos.map((p) => {
    const futuras = `${plural(p.n, "OS futura", "OS futuras")} do ${p.nome}`;
    const iniciadas = p.n === 1 ? "iniciada" : "iniciadas";
    return `Sai de ${futuras} ainda não ${iniciadas}; a que ficar sem equipamento é cancelada.`;
  });
  // Em uso: a OS em aberto segue com ele. A do plano ainda não iniciada já está no aviso de cima (ele sai dela)
  const [os, planos] = await Promise.all([
    prisma.ordemServico.findMany({
      where: { empresaId, status: { notIn: ["CONCLUIDA", "CANCELADA"] }, NOT: { status: { in: ["ABERTA", "AGUARDANDO_ATENDIMENTO", "AGENDADA"] }, pmocExecucoes: { some: {} } }, OR: [{ equipamentoId: id }, { atividades: { some: { equipamentos: { some: { equipamentoId: id } } } } }] },
      select: { numero: true, chamadoNumero: true }, orderBy: { criadoEm: "desc" },
    }),
    prisma.pmoc.findMany({ where: { empresaId, ativo: true, equipamentos: { some: { equipamentoId: id } } }, select: { nome: true }, orderBy: { nome: "asc" } }),
  ]);
  if (os.length) avisos.unshift(`Está em ${os.length} OS em aberto (${lista(os.map((o) => o.chamadoNumero ?? o.numero))}).`);
  const semFuturas = planos.map((p) => p.nome).filter((nome) => !futurasDosPlanos.some((f) => f.nome === nome));
  if (semFuturas.length) {
    const [plano, deixa] = semFuturas.length === 1 ? ["O plano", "deixa"] : ["Os planos", "deixam"];
    avisos.push(`${plano} ${lista(semFuturas)} ${deixa} de gerar OS para ele.`);
  }
  return NextResponse.json({ bloqueio: null, avisos });
}
