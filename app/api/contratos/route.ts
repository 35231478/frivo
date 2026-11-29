import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao, erroNoCampo } from "@/lib/forms/erros-server";
import { salvarRegrasDoContrato } from "@/lib/atendimento/prazo-server";
import { prisma } from "@/lib/prisma";
import { respostaRefEmpresa, validarRefEmpresa, validarRefsEmpresa } from "@/lib/ref-empresa";
import { exigirAlgumaPermissao, exigirPermissao } from "@/lib/permissoes-server";
import { faltaPermissaoAutomacao } from "@/lib/contratos/automacao";
import { contratoSchema } from "@/lib/validations";
import { contratoGeraFinanceiro, gerarPrevisaoContratoContasReceber } from "@/lib/financeiro-server";
import { gerarOsRecorrentesContrato, gerarOsRecorrentesLocais } from "@/lib/recorrencia-server";

export async function GET(req: NextRequest) {
  // PMOC B-1: o plano escolhe o contrato do cliente (a lista é só número, tipo e status)
  const guard = await exigirAlgumaPermissao([["contratos", "visualizar"], ["ordens", "criar"], ["financeiro", "medicoes"], ["pmoc", "criar"], ["pmoc", "editar"]]);
  if (guard.erro) return guard.resposta;
  const { session } = guard;

  const empresaId = session.user!.empresaId;
  const { searchParams } = new URL(req.url);
  const clienteId = searchParams.get("clienteId");

  const contratos = await prisma.contrato.findMany({
    where: { empresaId, ...(clienteId && { clienteId }) },
    select: { id: true, numero: true, tipo: true, status: true, clienteId: true },
    orderBy: { criadoEm: "desc" },
  });

  return NextResponse.json(contratos);
}

export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("contratos", "criar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;

  const empresaId = session.user!.empresaId;
  const body = await req.json();
  const parsed = contratoSchema.safeParse(body);

  if (!parsed.success) {
    return erroDeValidacao(parsed.error);
  }

  const dup = await prisma.contrato.findUnique({
    where: { numero_empresaId: { numero: parsed.data.numero, empresaId } },
  });
  if (dup) return erroNoCampo("numero", "Número de contrato já cadastrado", 409);

  // PR3-A/B: a automação do faturamento fatura sem ninguém olhar — pede Financeiro › Medições (+ Fiscal / Contas a receber)
  const faltaAutomacao = faltaPermissaoAutomacao(parsed.data, {}, session.user!);
  if (faltaAutomacao) return NextResponse.json({ erro: faltaAutomacao }, { status: 403 });
  const { unidadeIds, recorrenciasLocais, prazosAtendimento, dataInicio, dataFim, valorMensal, valorTotal, responsavelTecnicoId, tipoOsRecorrenciaId, tecnicoRecorrenciaId, artVencimento, ...resto } = parsed.data;
  // Cliente, locais, tipos de OS e técnicos (inclusive os da recorrência por local) precisam ser da mesma empresa
  try {
    await Promise.all([
      validarRefEmpresa("cliente", resto.clienteId, empresaId, "Cliente"),
      validarRefsEmpresa("unidade", unidadeIds, empresaId, "Local"),
      validarRefsEmpresa("tipoOs", [tipoOsRecorrenciaId, ...recorrenciasLocais.map((r) => r.tipoOsId)], empresaId, "Tipo de OS"),
      validarRefsEmpresa("tecnico", [responsavelTecnicoId, tecnicoRecorrenciaId, ...recorrenciasLocais.map((r) => r.tecnicoId)], empresaId, "Técnico"),
      // Serviço padrão: da empresa; escolha nova precisa estar ativo (manter o atual, mesmo inativo, vale)
      validarRefEmpresa("servico", resto.servicoId, empresaId, "Serviço padrão", { novoAtivo: true }),
    ]);
  } catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }

  const contrato = await prisma.contrato.create({
    data: {
      ...resto,
      empresaId,
      dataInicio: new Date(dataInicio),
      dataFim: dataFim ? new Date(dataFim) : null,
      valorMensal: valorMensal ?? null,
      valorTotal: valorTotal ?? null,
      responsavelTecnicoId: responsavelTecnicoId || null,
      tipoOsRecorrenciaId: tipoOsRecorrenciaId || null,
      tecnicoRecorrenciaId: tecnicoRecorrenciaId || null,
      artVencimento: artVencimento ? new Date(artVencimento) : null,
      // COM-1.2: o vendedor do contrato criado à mão é quem o criou (travado; "Trocar vendedor" muda)
      vendedorId: session.user!.id,
      // PJ4.2 (item 17): a opção do material de campo vale a partir de agora
      materiaisCampoDesde: resto.materiaisCampo ? new Date() : null,
      unidades: {
        create: unidadeIds.map((unidadeId) => ({ unidadeId })),
      },
    },
    include: { unidades: true },
  });

  // Prazo de atendimento prometido, por prioridade do chamado
  if (prazosAtendimento?.length) await salvarRegrasDoContrato(prisma, empresaId, contrato.id, prazosAtendimento);

  // Configurações de recorrência por local
  if (recorrenciasLocais.length) {
    await prisma.contratoRecorrenciaLocal.createMany({
      data: recorrenciasLocais
        .filter((r) => unidadeIds.includes(r.unidadeId))
        .map((r) => ({
          empresaId, contratoId: contrato.id, unidadeId: r.unidadeId, ativa: r.ativa,
          frequencia: r.frequencia ?? null, tipoOsId: r.tipoOsId || null, tecnicoId: r.tecnicoId || null,
          dataPrimeiraOs: r.dataPrimeiraOs ? new Date(r.dataPrimeiraOs) : null,
        })),
    });
  }

  // Gera a previsão de contas a receber (idempotente).
  // CO2: só contrato ATIVO movimenta financeiro/recorrência
  if (contratoGeraFinanceiro(contrato.status)) {
    await gerarPrevisaoContratoContasReceber(contrato.id).catch(() => 0);
  }
  // Gera as OS recorrentes: por local (novo) + contrato-nível legado (idempotentes).
  await gerarOsRecorrentesLocais(contrato.id, session.user!.id).catch(() => 0);
  if (contrato.recorrencia) await gerarOsRecorrentesContrato(contrato.id, session.user!.id).catch(() => 0);
  // COM-1.2: contrato que já nasce ATIVO está fechado — gera a comissão do vendedor (nunca derruba a criação)
  const { comissoesDoContratoNoStatus } = await import("@/lib/comissoes/contrato-server");
  await comissoesDoContratoNoStatus(empresaId, contrato.id, null, contrato.status);

  return NextResponse.json(contrato, { status: 201 });
}
