import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { itensAprovadosDaOs } from "@/lib/faturamento-os";

/**
 * Orçamento de ponta a ponta (22/12): os itens da OS pelo preço que o cliente aprovou no orçamento de origem
 * (desconto de cada grupo e ISS), o total e o executado. Os cartões da aba Cobrança da OS leem daqui, para bater com
 * o "A faturar". Permissão: OS › visualizar. Empresa da sessão; "Ver só os próprios" → 404.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id);
  if (foraDoEscopo) return foraDoEscopo;
  const os = await prisma.ordemServico.findFirst({ where: { id, empresaId: guard.session.user!.empresaId }, select: { id: true } });
  if (!os) return NextResponse.json({ erro: "OS não encontrada. Atualize a página." }, { status: 404 });
  return NextResponse.json(await itensAprovadosDaOs(prisma, os.id));
}
