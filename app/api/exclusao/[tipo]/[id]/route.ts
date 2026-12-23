import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { exigirModuloNaApi } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { ehTipoExcluivel, TIPOS_EXCLUIVEIS, type TipoExcluivel } from "@/lib/exclusao/tipos";
import { excluirRegistro, previaExclusao, type AtorExclusao } from "@/lib/exclusao/servidor";

type Params = { params: Promise<{ tipo: string; id: string }> };

async function entrar(params: Params["params"]): Promise<{ resposta: NextResponse } | { tipo: TipoExcluivel; id: string; ator: AtorExclusao }> {
  const session = await auth();
  if (!session?.user) return { resposta: NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 }) };
  const { tipo, id } = await params;
  if (!ehTipoExcluivel(tipo)) return { resposta: NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 }) };
  const u = session.user;
  const semModulo = await exigirModuloNaApi(u.empresaId, TIPOS_EXCLUIVEIS[tipo].modulo);
  if (semModulo) return { resposta: semModulo };
  if (tipo === "orcamento") {
    const fora = await escopoBarra("orcamento", id); // COM-1: "Ver só os próprios" → 404
    if (fora) return { resposta: fora };
  }
  return { tipo, id, ator: { id: u.id, empresaId: u.empresaId, role: u.role, permissoes: u.permissoes } };
}

/** Dá para excluir de vez? Com o motivo quando não */
export async function GET(_: NextRequest, { params }: Params) {
  const e = await entrar(params);
  if ("resposta" in e) return e.resposta;
  const r = await previaExclusao(e.tipo, e.id, e.ator);
  return r.ok ? NextResponse.json(r.previa) : NextResponse.json({ erro: r.erro }, { status: r.status });
}

/** Exclui de vez, só sem uso (lib/exclusao/servidor) */
export async function DELETE(_: NextRequest, { params }: Params) {
  const e = await entrar(params);
  if ("resposta" in e) return e.resposta;
  const r = await excluirRegistro(e.tipo, e.id, e.ator);
  return r.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ erro: r.erro }, { status: r.status });
}
