import { NextResponse } from "next/server";
import { comEscopo, filtroOrdens } from "@/lib/escopo/proprios";
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { prisma } from "@/lib/prisma";
import { SOLICITACAO_PENDENTE } from "@/lib/solicitacoes";
import { SELECT_SOLICITACAO, montarSolicitacao } from "@/lib/solicitacoes-server";

/** Solicitações pendentes dos clientes (chamados do portal, do QR Code e do WhatsApp ainda não aceitos nem recusados). */
export async function GET() {
  const guard = await exigirAlgumaPermissao([["ordens", "editar"], ["ordens", "excluir"]]);
  if (guard.erro) return guard.resposta;
  const barrado = bloqueioPainelTecnico(guard.session); // a caixa é do escritório: o app do técnico não a usa
  if (barrado) return barrado;
  const empresaId = guard.session.user!.empresaId;

  const lista = await prisma.ordemServico.findMany({
    where: comEscopo({ empresaId, ...SOLICITACAO_PENDENTE }, filtroOrdens(guard.session.user)), // COM-1: escopo
    select: SELECT_SOLICITACAO,
    orderBy: { criadoEm: "asc" },
  });
  return NextResponse.json(lista.map(montarSolicitacao));
}
