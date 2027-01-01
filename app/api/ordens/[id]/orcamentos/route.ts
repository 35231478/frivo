import { NextRequest, NextResponse } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { pode, type Permissoes } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { acertarVendaDoOrcamento } from "@/lib/estoque/venda-server";
import { comEscopo, filtroOrcamentos } from "@/lib/escopo/proprios";
import { escopoBarra } from "@/lib/escopo/proprios-server";

type Params = { params: Promise<{ id: string }> };

// Lista orçamentos disponíveis para vincular a esta OS (mesmo cliente, status RASCUNHO/ENVIADO)
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  // Os orçamentos do cliente (com o valor) pedem Orçamentos › visualizar. A lista segue com o módulo desligado (histórico)
  if (!pode(session.user!.permissoes as Permissoes, "orcamentos", "visualizar", session.user!.role)) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const empresaId = session.user!.empresaId;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;

  const os = await prisma.ordemServico.findFirst({
    where: { id, empresaId },
    select: { clienteId: true },
  });
  if (!os) return NextResponse.json({ erro: "OS não encontrada. Atualize a página." }, { status: 404 });

  const orcamentos = await prisma.orcamento.findMany({
    where: comEscopo({
      empresaId,
      clienteId: os.clienteId,
      status: { in: ["RASCUNHO", "ENVIADO"] },
      ordensServico: { none: { ordemServicoId: id } },
    }, filtroOrcamentos(session.user)),
    select: { id: true, codigo: true, nome: true, status: true, tipo: true, totalGeral: true, valorMensal: true },
    orderBy: { criadoEm: "desc" },
  });

  return NextResponse.json(orcamentos);
}

// Vincula um orçamento à OS
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  // Loja de Módulos: ligar/desligar proposta na OS é mexer em Orçamentos (a lista ligada continua no GET: histórico)
  const semModulo = await exigirModuloNaApi(guard.session.user!.empresaId, "orcamentos");
  if (semModulo) return semModulo;
  const { session } = guard;
  // Os orçamentos do cliente (com o valor) são do módulo Orçamentos: ver ou editar a OS não basta
  const semOrcamentos = await exigirPermissao("orcamentos", "visualizar");
  if (semOrcamentos.erro) return semOrcamentos.resposta;
  const empresaId = session.user!.empresaId;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;

  const { orcamentoId } = await req.json();
  if (!orcamentoId) return NextResponse.json({ erro: "Informe o orçamento" }, { status: 400 });

  const [os, orc] = await Promise.all([
    prisma.ordemServico.findFirst({ where: { id, empresaId }, select: { id: true, clienteId: true } }),
    prisma.orcamento.findFirst({ where: comEscopo({ id: orcamentoId, empresaId }, filtroOrcamentos(session.user)), select: { id: true, clienteId: true } }),
  ]);
  if (!os) return NextResponse.json({ erro: "OS não encontrada. Atualize a página." }, { status: 404 });
  if (!orc) return NextResponse.json({ erro: "Orçamento não encontrado. Atualize a página." }, { status: 404 });
  if (os.clienteId !== orc.clienteId) {
    return NextResponse.json({ erro: "OS e orçamento são de clientes diferentes" }, { status: 400 });
  }

  // QA-38: o que a OS ligada leva deixa de contar como venda sem OS (e volta a contar ao desligar)
  await prisma.$transaction(async (tx) => {
    await tx.orcamentoOs.upsert({
      where: { orcamentoId_ordemServicoId: { orcamentoId, ordemServicoId: id } },
      update: {},
      create: { orcamentoId, ordemServicoId: id },
    });
    await acertarVendaDoOrcamento(tx, { empresaId, usuarioId: session.user!.id }, orcamentoId);
  });

  return NextResponse.json({ ok: true });
}

// Desvincula
export async function DELETE(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  // Loja de Módulos: ligar/desligar proposta na OS é mexer em Orçamentos (a lista ligada continua no GET: histórico)
  const semModulo = await exigirModuloNaApi(guard.session.user!.empresaId, "orcamentos");
  if (semModulo) return semModulo;
  const { session } = guard;
  // Os orçamentos do cliente (com o valor) são do módulo Orçamentos: ver ou editar a OS não basta
  const semOrcamentos = await exigirPermissao("orcamentos", "visualizar");
  if (semOrcamentos.erro) return semOrcamentos.resposta;
  const empresaId = session.user!.empresaId;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;

  const { searchParams } = new URL(req.url);
  const orcamentoId = searchParams.get("orcamentoId");
  if (!orcamentoId) return NextResponse.json({ erro: "Informe o orçamento" }, { status: 400 });

  // Garante que o orçamento e a OS são do tenant
  const orc = await prisma.orcamento.findFirst({ where: comEscopo({ id: orcamentoId, empresaId }, filtroOrcamentos(session.user)), select: { id: true } });
  if (!orc) return NextResponse.json({ erro: "Orçamento não encontrado. Atualize a página." }, { status: 404 });

  await prisma.$transaction(async (tx) => {
    await tx.orcamentoOs.deleteMany({ where: { orcamentoId, ordemServicoId: id } });
    await acertarVendaDoOrcamento(tx, { empresaId, usuarioId: session.user!.id }, orcamentoId);
  });

  return NextResponse.json({ ok: true });
}
