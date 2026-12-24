import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { prisma } from "@/lib/prisma";
import { parcelasDaVenda } from "@/lib/orcamentos/condicao-pagamento";

/**
 * A condição de pagamento da venda que gerou a OS: o "Faturar" da OS já abre com as parcelas do orçamento
 * (como a venda do Conta Azul leva a condição para a cobrança). Só leitura; mesma permissão do Faturar
 * (Financeiro › Medições), empresa da sessão. Sem orçamento de origem, ou orçamento de contrato: à vista (1).
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("financeiro", "medicoes");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id);
  if (foraDoEscopo) return foraDoEscopo;
  const os = await prisma.ordemServico.findFirst({
    where: { id, empresaId: guard.session.user!.empresaId },
    select: { orcamentoOrigem: { select: { tipo: true, parcelas: true } } },
  });
  if (!os) return NextResponse.json({ erro: "OS não encontrada. Atualize a página." }, { status: 404 });
  const o = os.orcamentoOrigem;
  return NextResponse.json({ parcelas: o && o.tipo === "COMUM" ? parcelasDaVenda(o.parcelas) : 1 });
}
