import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { registrarHistorico } from "@/lib/pmoc-documento-server";
import { cobertoPeloPlano } from "@/lib/pmoc";

/**
 * Cria uma cópia do PMOC como RASCUNHO: mesmos dados gerais, RT e os equipamentos que o plano cobre
 * (ativos e do mesmo cliente: lib/pmoc › cobertoPeloPlano).
 * Não copia a ART (número e arquivo são de cada plano) — precisa de uma nova.
 */
export async function POST(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("pmoc", "criar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;
  const { id } = await params;
  const o = await prisma.pmoc.findFirst({
    where: { id, empresaId },
    select: {
      nome: true, descricao: true, clienteId: true, unidadeId: true, dataInicio: true, dataExpiracao: true,
      responsavelTecnicoId: true, rtNome: true, rtCrea: true,
      equipamentos: { select: { equipamentoId: true, equipamento: { select: { ativo: true, unidade: { select: { clienteId: true } } } } } },
    },
  });
  if (!o) return NextResponse.json({ erro: "PMOC não encontrado. Atualize a página." }, { status: 404 });
  const copia = await prisma.pmoc.create({
    data: {
      empresaId, criadoPorId: session.user!.id, status: "RASCUNHO",
      nome: `Cópia de ${o.nome}`.slice(0, 150), descricao: o.descricao, clienteId: o.clienteId, unidadeId: o.unidadeId,
      dataInicio: o.dataInicio, dataExpiracao: o.dataExpiracao,
      responsavelTecnicoId: o.responsavelTecnicoId, rtNome: o.rtNome, rtCrea: o.rtCrea,
      // A cópia leva só o que o plano cobre: o inativo e o que mudou de cliente ficam (lib/pmoc › cobertoPeloPlano)
      equipamentos: { create: o.equipamentos.filter((e) => cobertoPeloPlano(e.equipamento, o.clienteId)).map((e) => ({ equipamentoId: e.equipamentoId })) },
    },
    select: { id: true },
  });
  await registrarHistorico(prisma, { pmocId: copia.id, usuarioId: session.user!.id, acao: "Plano criado como cópia", detalhes: `De: ${o.nome}. A ART não é copiada.` });
  return NextResponse.json(copia, { status: 201 });
}
