import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { ErroBoleto } from "@/lib/financeiro/boleto-server";
import { TEXTO_VALIDACAO_ITAU } from "@/lib/bancos/itau-regras";
import { emitirBoletosDaMedicao } from "@/lib/financeiro/boleto-medicao-server";

type Params = { params: Promise<{ id: string }> };

/**
 * Emite no banco o boleto de cada cobrança em aberto da fatura. A mesma permissão do "Emitir boleto" da conta
 * a receber; vencimento, multa e juros são os da cobrança e da empresa.
 */
export async function POST(_req: Request, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "contasReceber");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const u = guard.session.user;
  try {
    const r = await emitirBoletosDaMedicao(u.empresaId, id, { usuarioId: u.id, podeMudarEncargos: pode(u.permissoes, "financeiro", "encargosBoleto", u.role) });
    return NextResponse.json(r, { status: r.emitidas.length ? 201 : 200 });
  } catch (e) {
    if ((e as Error)?.message === TEXTO_VALIDACAO_ITAU) return NextResponse.json({ erro: TEXTO_VALIDACAO_ITAU, teste: true }, { status: 409 });
    if (e instanceof ErroBoleto) return NextResponse.json({ erro: e.message }, { status: e.status });
    return NextResponse.json({ erro: (e as Error)?.message ?? "Não foi possível emitir o boleto. Tente de novo." }, { status: 502 });
  }
}
