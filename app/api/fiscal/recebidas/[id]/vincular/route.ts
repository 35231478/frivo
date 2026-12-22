import { NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { temModulo } from "@/lib/modulos/servidor";
import { ErroRecebidas } from "@/lib/notas-recebidas/servidor";
import { desfazerVinculo, vincularConta } from "@/lib/notas-recebidas/lancar-server";

type Params = { params: Promise<{ id: string }> };

const corpo = z.object({ contaPagarId: z.string().min(1).max(40) });

async function guarda() {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return { resposta: guard.resposta };
  const empresaId = guard.session.user!.empresaId;
  if (!(await temModulo(empresaId, "financeiro"))) return { resposta: NextResponse.json({ erro: "O módulo Financeiro está desligado nesta empresa." }, { status: 403 }) };
  return { empresaId };
}

/**
 * POST /api/fiscal/recebidas/[id]/vincular { contaPagarId } — liga a nota "A informar" a uma conta a pagar que já
 * existia (não cancelada e sem outra nota). A conta não muda. Financeiro › fluxo de caixa; empresa da sessão.
 */
export async function POST(req: Request, { params }: Params) {
  const g = await guarda();
  if (g.resposta) return g.resposta;
  const parsed = corpo.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: "Escolha a conta a pagar." }, { status: 400 });
  const { id } = await params;
  try {
    return NextResponse.json(await vincularConta(g.empresaId, id, parsed.data.contaPagarId));
  } catch (e) {
    if (e instanceof ErroRecebidas) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}

/** DELETE /api/fiscal/recebidas/[id]/vincular — desfaz o vínculo (a nota volta para "A informar"; a conta fica) */
export async function DELETE(_req: Request, { params }: Params) {
  const g = await guarda();
  if (g.resposta) return g.resposta;
  const { id } = await params;
  try {
    await desfazerVinculo(g.empresaId, id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof ErroRecebidas) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
