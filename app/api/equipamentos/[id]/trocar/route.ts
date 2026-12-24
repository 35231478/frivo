import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { pode, type Permissoes } from "@/lib/permissoes";
import { ErroTroca, previaDaTroca, trocarEquipamento, trocaSchema } from "@/lib/equipamento/trocar-server";

type Params = { params: Promise<{ id: string }> };

/** Trocar por outro: cadastra o novo e inativa o atual. Pede Equipamentos › Criar e Excluir (a mesma de inativar). */
async function acesso() {
  const guard = await exigirPermissao("equipamentos", "criar");
  if (guard.erro) return { resposta: guard.resposta } as const;
  const u = guard.session.user!;
  if (!pode(u.permissoes, "equipamentos", "excluir", u.role)) return { resposta: NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 }) } as const;
  return { u } as const;
}

export async function GET(_: NextRequest, { params }: Params) {
  const a = await acesso();
  if (!a.u) return a.resposta;
  const p = await previaDaTroca(a.u.empresaId, (await params).id);
  return p ? NextResponse.json(p) : NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
}

export async function POST(req: NextRequest, { params }: Params) {
  const a = await acesso();
  if (!a.u) return a.resposta;
  const dados = trocaSchema.safeParse(await req.json().catch(() => null));
  if (!dados.success) return erroDeValidacao(dados.error);
  try {
    const { u } = a;
    return NextResponse.json(await trocarEquipamento((await params).id, dados.data, { empresaId: u.empresaId, usuarioId: u.id, usuarioNome: u.name ?? "usuário", role: u.role, permissoes: u.permissoes as Permissoes }), { status: 201 });
  } catch (e) {
    if (e instanceof ErroTroca) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
