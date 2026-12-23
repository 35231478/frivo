import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { REPETIDA } from "@/lib/ao-mesmo-tempo/repetida";
import { ErroEstoque, ErroEstoqueRepetido } from "@/lib/estoque/servidor";
import { usuarioVeCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { mensagemManual, movimentacaoManualSchema } from "@/lib/estoque/movimentacao-manual";
import { lancarManual } from "@/lib/estoque/movimentacao-manual-server";

/**
 * POST /api/estoque/movimentacoes: a Nova movimentação (Estoque › Gerenciar), com um ou mais produtos, tudo ou nada.
 *   { tipo: ENTRADA|SAIDA|TRANSFERENCIA|CUSTO_MEDIO|AJUSTE, data?, hora?, localId?, paraLocalId?, observacao?,
 *     itens: [{ produtoId, quantidade?, custo? }] } → 201 { produtos, avisos }
 * Sem data = agora; data passada até 90 dias. Sem local = o local padrão. Empresa e pessoa vêm da sessão.
 * A mesma entrada, saída ou transferência chegando quase junto: 409 com `repetida` (lib/ao-mesmo-tempo/repetida).
 */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("estoque", "gerenciar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const recebido = await req.json().catch(() => null);
  const { confirmarRepetida, ...resto } = recebido ?? {};
  const p = movimentacaoManualSchema.safeParse(recebido && typeof recebido === "object" ? resto : recebido);
  if (!p.success) return NextResponse.json({ erro: mensagemManual(p.error) }, { status: 400 });
  if (p.data.tipo === "CUSTO_MEDIO" && !usuarioVeCustoDeCompra(u)) return NextResponse.json({ erro: "Ajustar o custo médio precisa da permissão de ver custo de compra." }, { status: 403 });
  try {
    return NextResponse.json(await lancarManual({ id: u.id, empresaId: u.empresaId }, p.data, new Date(), confirmarRepetida !== true), { status: 201 });
  } catch (e) {
    if (e instanceof ErroEstoqueRepetido) return NextResponse.json({ erro: e.message, ...REPETIDA }, { status: 409 });
    if (e instanceof ErroEstoque) return NextResponse.json({ erro: e.message }, { status: 400 });
    throw e;
  }
}
