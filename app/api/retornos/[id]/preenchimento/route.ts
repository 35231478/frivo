import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { preenchimentoDoRetorno } from "@/lib/retornos/pendencia-server";

type Params = { params: Promise<{ id: string }> };

/** RETORNO PROGRAMADO: o que a Nova OS e o Novo orçamento trazem preenchido no "Cliente confirmou". Retorno › gerenciar. */
export async function GET(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("retornos", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const r = await preenchimentoDoRetorno(guard.session.user!.empresaId, id);
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json(r.dados);
}
