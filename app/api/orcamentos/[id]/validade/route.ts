import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { prisma } from "@/lib/prisma";
import { chaveHojeBR } from "@/lib/fuso";
import { validadePadrao, DIAS_VALIDADE_PADRAO } from "@/lib/orcamentos/calculo";
import { registrarEvento } from "@/lib/orcamentos/ciclo-server";
import { validarNovaValidade } from "@/lib/orcamentos/reabrir";
import { lembretesDaValidadeNova } from "@/lib/orcamentos/lembretes";
import { formatarData } from "@/lib/utils";

/**
 * Validade nova do orçamento reaberto (venda vencida volta a valer, como no Conta Azul ao reabrir uma
 * proposta vencida). GET: a validade de hoje + os dias de Configurações › Orçamento. PATCH { validadeEm }:
 * só no Rascunho e nunca antes de hoje; vai para a linha do tempo e recomeça a contagem de lembretes. Permissão: Orçamentos › editar.
 */
async function carregar(id: string) {
  const guard = await exigirPermissao("orcamentos", "editar");
  if (guard.erro) return { resposta: guard.resposta } as const;
  const foraDoEscopo = await escopoBarra("orcamento", id);
  if (foraDoEscopo) return { resposta: foraDoEscopo } as const;
  const empresaId = guard.session.user!.empresaId;
  const o = await prisma.orcamento.findFirst({ where: { id, empresaId }, select: { id: true, status: true, validadeEm: true } });
  if (!o) return { resposta: NextResponse.json({ erro: "Orçamento não encontrado. Atualize a página." }, { status: 404 }) } as const;
  return { o, empresaId, usuarioId: guard.session.user!.id } as const;
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await carregar(id);
  if ("resposta" in c) return c.resposta;
  const cfg = await prisma.configuracao.findUnique({ where: { empresaId: c.empresaId }, select: { orcamentoValidadeDias: true } });
  const sugerida = validadePadrao(chaveHojeBR(), cfg?.orcamentoValidadeDias ?? DIAS_VALIDADE_PADRAO);
  return NextResponse.json({ atual: c.o.validadeEm ? c.o.validadeEm.toISOString().slice(0, 10) : null, sugerida });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await carregar(id);
  if ("resposta" in c) return c.resposta;
  const corpo = await req.json().catch(() => ({}));
  const erro = validarNovaValidade(c.o.status, corpo?.validadeEm, chaveHojeBR());
  if (erro) return NextResponse.json({ erro: erro.mensagem }, { status: erro.status });
  const nova = new Date(`${corpo.validadeEm}T00:00:00.000Z`);
  const atualizado = await prisma.orcamento.update({ where: { id }, data: { validadeEm: nova, ...lembretesDaValidadeNova(c.o.validadeEm, nova) }, select: { id: true, validadeEm: true } });
  await registrarEvento({
    empresaId: c.empresaId, orcamentoId: id, tipo: "STATUS", usuarioId: c.usuarioId,
    detalhe: `Validade: ${c.o.validadeEm ? formatarData(c.o.validadeEm) : "sem data"} → ${formatarData(nova)}`,
  });
  return NextResponse.json({ validadeEm: atualizado.validadeEm });
}
