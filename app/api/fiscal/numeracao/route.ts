import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ErroPlugNotas } from "@/lib/nfse/plugnotas";
import { ErroFiscal } from "@/lib/nfse/emitente-server";
import { carregarNumeracaoRps, salvarNumeracaoRps } from "@/lib/nfse/numeracao-rps-server";

/**
 * GET /api/fiscal/numeracao — as séries do RPS/DPS e o próximo número de cada uma, lidos do emissor.
 * PUT { serie, numero } — muda o próximo número da série (ou cadastra a série nova) no emissor. Financeiro › Fiscal.
 */
const schema = z.object({ serie: z.string().trim().max(5, "A série tem até 5 letras ou números."), numero: z.number({ message: "Informe o próximo número." }) });

const erro = (e: unknown) => {
  if (e instanceof ErroFiscal) return NextResponse.json({ erro: e.message }, { status: e.status });
  if (e instanceof ErroPlugNotas) return NextResponse.json({ erro: e.message }, { status: e.status >= 500 && e.status !== 503 ? 502 : e.status });
  throw e;
};

export async function GET() {
  const guard = await exigirPermissao("financeiro", "fiscal");
  if (guard.erro) return guard.resposta;
  try {
    return NextResponse.json(await carregarNumeracaoRps(guard.session.user!.empresaId));
  } catch (e) { return erro(e); }
}

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "fiscal");
  if (guard.erro) return guard.resposta;
  const p = schema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ erro: p.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.", campo: p.error.issues[0]?.path[0] ?? null }, { status: 400 });
  try {
    const r = await salvarNumeracaoRps(guard.session.user!.empresaId, p.data);
    return "erro" in r ? NextResponse.json(r, { status: 422 }) : NextResponse.json(r);
  } catch (e) { return erro(e); }
}
