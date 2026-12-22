import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { veiculoManutencaoSchema } from "@/lib/validations";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { valorDaTrilha } from "@/lib/auditoria/trilha";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Params) {
  // Registrar/remover manutenção altera o cadastro do veículo: exige "veiculos.gerenciar"
  const guard = await exigirPermissao("veiculos", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;
  const { id } = await params;

  const veiculo = await prisma.veiculo.findFirst({ where: { id, empresaId } });
  if (!veiculo) return NextResponse.json({ erro: "Veículo não encontrado" }, { status: 404 });

  const body = await req.json();
  const parsed = veiculoManutencaoSchema.safeParse(body);
  if (!parsed.success) return erroDeValidacao(parsed.error);

  const { dataRealizacao, proximaData, anexoUrl, ...rest } = parsed.data;

  const manutencao = await prisma.veiculoManutencao.create({
    data: {
      ...rest,
      veiculoId: id,
      dataRealizacao: new Date(dataRealizacao),
      proximaData: proximaData ? new Date(proximaData) : null,
      anexoUrl: anexoUrl || null,
    },
  });

  // Atualiza a próxima revisão do veículo quando informada
  if (parsed.data.proximaData || parsed.data.proximaKm != null) {
    await prisma.veiculo.update({
      where: { id },
      data: {
        proximaRevisaoData: parsed.data.proximaData ? new Date(parsed.data.proximaData) : veiculo.proximaRevisaoData,
        proximaRevisaoKm: parsed.data.proximaKm ?? veiculo.proximaRevisaoKm,
      },
    });
  }

  return NextResponse.json(manutencao, { status: 201 });
}

export async function DELETE(req: NextRequest, { params }: Params) {
  // Registrar/remover manutenção altera o cadastro do veículo: exige "veiculos.gerenciar"
  const guard = await exigirPermissao("veiculos", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;
  const { id } = await params;
  const { searchParams } = new URL(req.url);
  const manutencaoId = searchParams.get("manutencaoId");
  if (!manutencaoId) return NextResponse.json({ erro: "manutencaoId obrigatório" }, { status: 400 });

  const veiculo = await prisma.veiculo.findFirst({ where: { id, empresaId } });
  if (!veiculo) return NextResponse.json({ erro: "Veículo não encontrado" }, { status: 404 });

  const era = await prisma.veiculoManutencao.findFirst({ where: { id: manutencaoId, veiculoId: id } });
  await prisma.veiculoManutencao.deleteMany({ where: { id: manutencaoId, veiculoId: id } });
  if (era) await registrarTrilha({
    empresaId, usuarioId: session.user!.id, grupo: "VEICULO", acao: "Excluiu a manutenção do veículo", nome: veiculo.placa,
    mudancas: [era.descricao, `Data: ${valorDaTrilha(era.dataRealizacao, "data")}`, `Valor: ${valorDaTrilha(era.custo, "moeda")}`],
  });
  return NextResponse.json({ ok: true });
}

/**
 * Corrigir uma manutenção já registrada (auditoria 05/12, E8): PUT ?manutencaoId=, o mesmo schema e a
 * mesma permissão do registro; a manutenção precisa ser de um veículo da empresa da sessão.
 * Não mexe na próxima revisão do veículo: corrigir um registro antigo não pode voltar a revisão
 * que já foi atualizada por um mais novo.
 */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("veiculos", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;
  const { id } = await params;
  const manutencaoId = new URL(req.url).searchParams.get("manutencaoId");
  if (!manutencaoId) return NextResponse.json({ erro: "manutencaoId obrigatório" }, { status: 400 });

  const atual = await prisma.veiculoManutencao.findFirst({ where: { id: manutencaoId, veiculoId: id, veiculo: { empresaId } }, select: { id: true } });
  if (!atual) return NextResponse.json({ erro: "Manutenção não encontrada" }, { status: 404 });

  const body = await req.json().catch(() => null);
  const parsed = veiculoManutencaoSchema.safeParse(body);
  if (!parsed.success) return erroDeValidacao(parsed.error);

  const { dataRealizacao, proximaData, anexoUrl, ...rest } = parsed.data;
  const manutencao = await prisma.veiculoManutencao.update({
    where: { id: atual.id },
    data: {
      ...rest,
      dataRealizacao: new Date(dataRealizacao),
      proximaData: proximaData ? new Date(proximaData) : null,
      // O formulário não mexe no anexo: só troca quando o campo vem no corpo
      ...(anexoUrl !== undefined && { anexoUrl: anexoUrl || null }),
    },
  });
  return NextResponse.json(manutencao);
}
