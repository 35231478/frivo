import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { excluirLocal, previaExcluirLocal } from "@/lib/clientes/excluir-local";

type Params = { params: Promise<{ id: string }> };

/** Excluir de vez o local sem uso. GET = a prévia (pode excluir? onde está em uso). A permissão é Clientes › Excluir. */
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("clientes", "excluir");
  if (guard.erro) return guard.resposta;
  const p = await previaExcluirLocal((await params).id, guard.session.user!.empresaId);
  return p ? NextResponse.json(p) : NextResponse.json({ erro: "Local não encontrado. Atualize a página." }, { status: 404 });
}

export async function POST(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("clientes", "excluir");
  if (guard.erro) return guard.resposta;
  const r = await excluirLocal((await params).id, guard.session.user!.empresaId);
  return r.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ erro: r.erro }, { status: r.status });
}
