import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { recusaFolha } from "@/lib/financeiro/sigilo-folha-server";
import { TIPOS_LANCAMENTO } from "@/lib/importacoes/lancamentos";
import { ErroFila } from "@/lib/importacoes/servidor";
import { anexarALancamento } from "@/lib/importacoes/vincular-server";

const schema = z.object({ contaId: z.string().min(1).max(50), tipo: z.enum(TIPOS_LANCAMENTO), usarValor: z.boolean().optional() });

/**
 * POST /api/contas-pagar/importacoes/[id]/anexar — o arquivo da fila vira anexo de uma conta que já existe, e o documento sai
 * de Pendentes sem criar outra conta. `usarValor`: a conta passa a ter o valor do boleto lido (o Alterar valor da lista). Receita pede também Contas a receber. De outra empresa: 404; já resolvido: 409.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const { contaId, tipo, usarValor } = parsed.data, u = guard.session.user!, { id } = await params;
  if (tipo === "RECEITA") {
    const receber = await exigirPermissao("financeiro", "contasReceber");
    if (receber.erro) return receber.resposta;
  } else {
    const folha = await recusaFolha(u, contaId);
    if (folha) return folha;
  }
  try {
    return NextResponse.json(await anexarALancamento(u.empresaId, u.id ?? null, id, { id: contaId, tipo }, usarValor));
  } catch (e) {
    if (e instanceof ErroFila) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
