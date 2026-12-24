import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { descontoMesesSchema } from "@/lib/contratos/desconto-meses";
import { ErroDesconto, descontoPorMeses, previstasDoContrato } from "@/lib/contratos/desconto-meses-server";

const falha = (e: unknown) => {
  if (e instanceof ErroDesconto) return NextResponse.json({ erro: e.message }, { status: e.status });
  throw e;
};

/** As cobranças previstas do contrato, para a janela do desconto por meses. Contratos › Editar. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("contratos", "editar");
  if (guard.erro) return guard.resposta;
  return previstasDoContrato(guard.session.user!.empresaId, (await params).id).then((r) => NextResponse.json(r), falha);
}

/** Dá ou tira o desconto nas cobranças previstas de N meses (lib/contratos/desconto-meses-server). Contratos › Editar. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("contratos", "editar");
  if (guard.erro) return guard.resposta;
  const parsed = descontoMesesSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  return descontoPorMeses(guard.session.user!.empresaId, (await params).id, parsed.data, guard.session.user!.id).then((r) => NextResponse.json({ ok: true, ...r }), falha);
}
