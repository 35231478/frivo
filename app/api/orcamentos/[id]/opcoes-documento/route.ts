import { MOTIVO_REABRA, travadoPorVencer } from "@/lib/orcamentos/painel";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import {
  motivoOpcoesTravadas, opcoesDoDocumento, opcoesDocumentoEditaveis, STATUS_OPCOES_TRAVADAS,
} from "@/lib/orcamentos/documento-opcoes";
import { registrarCampos, retratoDoOrcamento } from "@/lib/orcamentos/historico-campos-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";

type Params = { params: Promise<{ id: string }> };

// "Orçamento E": só "mostrar materiais". O antigo "mostrarValoresMateriais" ainda é aceito (tela velha aberta) e ignorado
const corpo = z.object({ mostrarMateriais: z.boolean(), mostrarValoresMateriais: z.boolean().optional() }).strict();

/**
 * PUT /api/orcamentos/[id]/opcoes-documento — Orçamento, leva D: "Mostrar materiais ao cliente" DESTE orçamento
 * (link do cliente, impressão e PDF), sem valor de material ("Orçamento E"). Quem edita orçamento (Orçamentos ›
 * editar), só da empresa da sessão (outra empresa = 404). Aprovado, convertido ou cancelado: 409 (o documento fica
 * como foi aprovado). O custo nunca vai ao documento.
 */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("orcamentos", "editar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("orcamento", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const parsed = corpo.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: "Opções inválidas. Atualize a página e tente de novo." }, { status: 400 });

  const o = await prisma.orcamento.findFirst({ where: { id, empresaId }, select: { status: true, validadeEm: true } });
  if (!o) return NextResponse.json({ erro: "Orçamento não encontrado. Atualize a página." }, { status: 404 });
  if (!opcoesDocumentoEditaveis(o.status)) return NextResponse.json({ erro: motivoOpcoesTravadas(o.status) }, { status: 409 });
  // Field: o orçamento vencido fica travado até o Reabrir (lib/orcamentos/painel.ts)
  if (travadoPorVencer(o)) return NextResponse.json({ erro: MOTIVO_REABRA }, { status: 409 });

  const opcoes = opcoesDoDocumento(parsed.data);
  // O status entra no WHERE: aprovado entre a leitura e a gravação também não muda
  const gravou = await prisma.$transaction(async (tx) => {
    const antes = await retratoDoOrcamento(tx, id);
    const r = await tx.orcamento.updateMany({
      where: { id, empresaId, status: { notIn: [...STATUS_OPCOES_TRAVADAS] as never[] } },
      data: opcoes,
    });
    if (r.count) await registrarCampos(tx, { empresaId, orcamentoId: id, usuarioId: guard.session.user!.id, antes });
    return r.count > 0;
  });
  if (!gravou) return NextResponse.json({ erro: "O orçamento mudou de situação. Recarregue a página." }, { status: 409 });
  return NextResponse.json({ ok: true, ...opcoes });
}
