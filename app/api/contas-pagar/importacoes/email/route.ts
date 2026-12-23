import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { ErroFila } from "@/lib/importacoes/servidor";
import { salvarCaixa, telaDaCaixa } from "@/lib/importacoes/email-server";

const schema = z.object({
  ativa: z.boolean(),
  remetentes: z.array(z.string().max(254)).max(50),
  trocarEndereco: z.boolean().optional(),
});

/**
 * GET/PUT /api/contas-pagar/importacoes/email — a caixa de e-mail de entrada da empresa da sessão: o endereço, ligada
 * ou não, os remetentes autorizados e a última recusa. Financeiro › fluxo de caixa (quem lança na fila; o somente
 * leitura é barrado no middleware ao gravar). Com o recebimento desligado no servidor: `ligado: false` e o PUT, 409.
 */
export async function GET() {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  return NextResponse.json(await telaDaCaixa(guard.session.user!.empresaId));
}

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error);
  try {
    return NextResponse.json(await salvarCaixa(guard.session.user!.empresaId, parsed.data));
  } catch (e) {
    if (e instanceof ErroFila) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
