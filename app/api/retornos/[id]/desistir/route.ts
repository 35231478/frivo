import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { desistirRetornoSchema } from "@/lib/retornos/regras";
import { desistirRetorno } from "@/lib/retornos/pendencia-server";

type Params = { params: Promise<{ id: string }> };

/** RETORNO PROGRAMADO: o cliente desistiu (motivo; encerra ou avisa de novo no próximo ciclo). Retorno › gerenciar. */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("retornos", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const u = guard.session.user!;
  const parsed = desistirRetornoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return erroDeValidacao(parsed.error);
  const r = await desistirRetorno({ empresaId: u.empresaId, nome: u.name ?? "Usuário" }, id, parsed.data);
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json(r);
}
