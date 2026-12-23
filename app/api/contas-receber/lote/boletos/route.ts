import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { MAX_LOTE } from "@/lib/financeiro/acoes-lote";
import { ErroBoleto } from "@/lib/financeiro/boleto-server";
import { emitirBoletosDoLote } from "@/lib/financeiro/lote-boletos-server";

// Uma chamada ao banco por conta: o lote grande leva minutos
export const maxDuration = 300;

const schema = z.object({
  ids: z.array(z.string().min(1).max(40)).min(1, "Nenhuma conta selecionada").max(MAX_LOTE, `No máximo ${MAX_LOTE} contas por vez.`),
}).strict();

/**
 * "Emitir boletos" das ações em lote (Contas a Receber): a mesma permissão do "Emitir boleto" da linha (Financeiro ›
 * Contas a receber). Devolve o resultado comum do lote: as que ganharam boleto e as que ficaram de fora, com o motivo.
 * Banco desligado ou certificado vencido: 400 com a causa, nada emitido.
 */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "contasReceber");
  if (guard.erro) return guard.resposta;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Pedido inválido. Atualize a página e tente de novo." }, { status: 400 });
  try {
    return NextResponse.json(await emitirBoletosDoLote(guard.session.user!.empresaId, parsed.data.ids, guard.session.user!.id));
  } catch (e) {
    if (e instanceof ErroBoleto) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
