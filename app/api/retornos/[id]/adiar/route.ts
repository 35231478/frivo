import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao, erroNoCampo } from "@/lib/forms/erros-server";
import { adiarRetornoSchema } from "@/lib/retornos/regras";
import { adiarRetorno } from "@/lib/retornos/pendencia-server";

type Params = { params: Promise<{ id: string }> };

/** RETORNO PROGRAMADO: adiar (nova data). Só o em aberto. Retorno › gerenciar. Outra empresa: 404. */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("retornos", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const u = guard.session.user!;
  const parsed = adiarRetornoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return erroDeValidacao(parsed.error);
  const r = await adiarRetorno({ empresaId: u.empresaId, nome: u.name ?? "Usuário" }, id, parsed.data);
  if (!r.ok) return r.campo ? erroNoCampo(r.campo, r.erro, r.status) : NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json(r);
}
