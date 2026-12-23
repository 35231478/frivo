import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { ErroFila, lancarDocumento } from "@/lib/importacoes/servidor";

type Params = { params: Promise<{ id: string }> };

const schema = z.object({
  descricao: z.string().max(500).optional(),
  valor: z.number().positive().max(999_999_999).nullable().optional(),
  vencimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  categoriaId: z.string().max(50).nullable().optional(),
});

/**
 * POST /api/contas-pagar/importacoes/[id]/lancar — o lançamento direto do documento: vira conta a pagar (ou a receber, na receita) com o que a
 * pessoa conferiu na tela (descrição, valor, vencimento e categoria por cima da leitura e da regra), e o arquivo vira
 * o anexo da conta. Financeiro › fluxo de caixa (receita: também Contas a receber); documento de outra empresa: 404; já lançado ou descartado: 409.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const { id } = await params;
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error);
  try {
    return NextResponse.json(await lancarDocumento(u.empresaId, u.id ?? null, id, parsed.data, { podeReceber: pode(u.permissoes, "financeiro", "contasReceber", u.role), semFolha: semFolhaPara(u) }), { status: 201 });
  } catch (e) {
    if (e instanceof ErroFila) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
