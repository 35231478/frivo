import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao, erroNoCampo } from "@/lib/forms/erros-server";
import { validarDocumentoDataUrl } from "@/lib/anexos-server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { veiculoManutencaoSchema } from "@/lib/validations";
import { respostaRefEmpresa, validarRefEmpresa } from "@/lib/ref-empresa";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { valorDaTrilha } from "@/lib/auditoria/trilha";
import { manutencaoQueDefine, revisaoDepoisDeExcluir } from "@/lib/veiculos/proxima-revisao";

/** D-44: a tela mostra a oficina ao lado da data */
const FORNECEDOR = { fornecedor: { select: { id: true, nome: true } } } as const;

type Params = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Params) {
  // Registrar/remover manutenção altera o cadastro do veículo: exige "veiculos.gerenciar"
  const guard = await exigirPermissao("veiculos", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;
  const { id } = await params;

  const veiculo = await prisma.veiculo.findFirst({ where: { id, empresaId } });
  if (!veiculo) return NextResponse.json({ erro: "Veículo não encontrado. Atualize a página." }, { status: 404 });

  const body = await req.json();
  const parsed = veiculoManutencaoSchema.safeParse(body);
  if (!parsed.success) return erroDeValidacao(parsed.error);

  const { dataRealizacao, proximaData, anexoUrl, fornecedorId, ...rest } = parsed.data;
  const anexo = validarDocumentoDataUrl(anexoUrl, "Anexo");
  if (!anexo.ok) return erroNoCampo("anexoUrl", anexo.erro);
  try { await validarRefEmpresa("fornecedor", fornecedorId, empresaId, "Fornecedor", { novoAtivo: true }); }
  catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }

  const manutencao = await prisma.veiculoManutencao.create({
    include: FORNECEDOR,
    data: {
      ...rest,
      fornecedorId: fornecedorId || null,
      veiculoId: id,
      dataRealizacao: new Date(dataRealizacao),
      proximaData: proximaData ? new Date(proximaData) : null,
      anexoUrl: anexo.conteudo,
    },
  });

  // Atualiza a próxima revisão do veículo quando informada. VO-42: só se esta é a manutenção mais recente; lançar uma
  // antiga depois não volta a revisão para uma data que já passou
  const todas = await prisma.veiculoManutencao.findMany({ where: { veiculoId: id }, select: { id: true, dataRealizacao: true, criadoEm: true, proximaData: true, proximaKm: true } });
  if ((parsed.data.proximaData || parsed.data.proximaKm != null) && manutencaoQueDefine(todas)?.id === manutencao.id) {
    await prisma.veiculo.update({
      where: { id },
      data: {
        proximaRevisaoData: parsed.data.proximaData ? new Date(parsed.data.proximaData) : veiculo.proximaRevisaoData,
        proximaRevisaoKm: parsed.data.proximaKm ?? veiculo.proximaRevisaoKm,
      },
    });
  }

  // VO-42: a tela do veículo passa a mostrar a revisão que ficou gravada (não a digitada na manutenção)
  return NextResponse.json({ ...manutencao, revisaoDoVeiculo: await revisaoDoVeiculo(id) }, { status: 201 });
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
  if (!veiculo) return NextResponse.json({ erro: "Veículo não encontrado. Atualize a página." }, { status: 404 });

  const removida = await prisma.veiculoManutencao.findFirst({ where: { id: manutencaoId, veiculoId: id } });
  await prisma.veiculoManutencao.deleteMany({ where: { id: manutencaoId, veiculoId: id } });
  // VO-42: excluir (desfazer) a manutenção tira do veículo a próxima revisão que veio dela
  if (removida) {
    const restantes = await prisma.veiculoManutencao.findMany({ where: { veiculoId: id }, select: { id: true, dataRealizacao: true, criadoEm: true, proximaData: true, proximaKm: true } });
    const data = revisaoDepoisDeExcluir(veiculo, removida, restantes);
    if (Object.keys(data).length) await prisma.veiculo.update({ where: { id }, data });
  }
  if (removida) await registrarTrilha({
    empresaId, usuarioId: session.user!.id, grupo: "VEICULO", acao: "Excluiu a manutenção do veículo", nome: veiculo.placa,
    mudancas: [removida.descricao, `Data: ${valorDaTrilha(removida.dataRealizacao, "data")}`, `Valor: ${valorDaTrilha(removida.custo, "moeda")}`],
  });
  return NextResponse.json({ ok: true, revisaoDoVeiculo: await revisaoDoVeiculo(id) });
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

  const atual = await prisma.veiculoManutencao.findFirst({ where: { id: manutencaoId, veiculoId: id, veiculo: { empresaId } }, select: { id: true, fornecedorId: true } });
  if (!atual) return NextResponse.json({ erro: "Manutenção não encontrada. Atualize a página." }, { status: 404 });

  const body = await req.json().catch(() => null);
  const parsed = veiculoManutencaoSchema.safeParse(body);
  if (!parsed.success) return erroDeValidacao(parsed.error);

  const { dataRealizacao, proximaData, anexoUrl, fornecedorId, ...rest } = parsed.data;
  const anexo = validarDocumentoDataUrl(anexoUrl, "Anexo");
  if (!anexo.ok) return erroNoCampo("anexoUrl", anexo.erro);
  try { await validarRefEmpresa("fornecedor", fornecedorId, empresaId, "Fornecedor", { novoAtivo: true, manter: [atual.fornecedorId] }); }
  catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }
  const manutencao = await prisma.veiculoManutencao.update({
    where: { id: atual.id },
    include: FORNECEDOR,
    data: {
      ...rest,
      ...(fornecedorId !== undefined && { fornecedorId: fornecedorId || null }),
      dataRealizacao: new Date(dataRealizacao),
      proximaData: proximaData ? new Date(proximaData) : null,
      // O formulário não mexe no anexo: só troca quando o campo vem no corpo
      ...(anexoUrl !== undefined && { anexoUrl: anexo.conteudo }),
    },
  });
  return NextResponse.json(manutencao);
}

/** VO-42: a próxima revisão gravada no veículo, no formato do formulário ("" = vazio) */
async function revisaoDoVeiculo(id: string) {
  const v = await prisma.veiculo.findUnique({ where: { id }, select: { proximaRevisaoData: true, proximaRevisaoKm: true } });
  return {
    proximaRevisaoData: v?.proximaRevisaoData ? v.proximaRevisaoData.toISOString().slice(0, 10) : "",
    proximaRevisaoKm: v?.proximaRevisaoKm != null ? String(v.proximaRevisaoKm) : "",
  };
}
