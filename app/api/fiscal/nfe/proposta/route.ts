import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { entradaNfeSchema, erroDaValidacao } from "@/lib/nfe/entrada-nfe";
import { ErroNfe, propostaNfe } from "@/lib/nfe/emissao-nfe-server";

/**
 * NF-e de produto (PR3): o que a tela mostra antes de emitir — destinatário, naturezas, série, itens com a tributação
 * da regra fiscal, totais e o que falta corrigir. Não grava nada. Financeiro › Emitir NF-e.
 *
 *   POST /api/fiscal/nfe/proposta { origem: { tipo: RECEITA|ORCAMENTO, id }, naturezaId?, serieId?, linhas?, valorFrete?, … }
 */
export async function POST(req: Request) {
  const guard = await exigirPermissao("financeiro", "emitirNfe");
  if (guard.erro) return guard.resposta;
  const parsed = entradaNfeSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: erroDaValidacao(parsed.error) }, { status: 400 });
  try {
    return NextResponse.json(await propostaNfe(guard.session.user!.empresaId, parsed.data));
  } catch (e) {
    if (e instanceof ErroNfe) return NextResponse.json({ erro: e.message, pendencias: e.pendencias }, { status: e.status });
    throw e;
  }
}
