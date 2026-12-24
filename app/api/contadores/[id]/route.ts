import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { permissoesExcedentes, type Permissoes } from "@/lib/permissoes";
import { urlBasePublica } from "@/lib/acesso/recuperacao";
import { limiteDeContadores, reenviarConviteContador, revogarContador, type Ator } from "@/lib/contador/acessos-server";

type Params = { params: Promise<{ id: string }> };

/**
 * Acesso e contador, PR 4: um contador da empresa. POST { acao: "reenviar", canal?: "email" | "link" } manda um convite
 * novo (o anterior para de valer; só para quem ainda não criou a senha); { acao: "revogar" } tira o acesso na hora (o
 * login fica inativo e a sessão aberta cai na requisição seguinte). Sempre dentro da empresa da sessão.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const eu = guard.session.user!;
  const ator: Ator = { id: eu.id, empresaId: eu.empresaId, role: eu.role, permissoes: eu.permissoes as Permissoes };
  const { id } = await params;
  const body = await req.json().catch(() => ({}));

  if (body?.acao === "revogar") {
    const r = await revogarContador({ ator, id });
    if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
    return NextResponse.json({ revogado: r.id, limite: await limiteDeContadores(eu.empresaId) });
  }
  if (body?.acao === "reenviar") {
    const r = await reenviarConviteContador({ ator, id, baseUrl: urlBasePublica(req.nextUrl.origin), porEmail: body?.canal !== "link",
      excede: (a, alvo) => permissoesExcedentes(a.permissoes, (alvo ?? {}) as Permissoes, a.role).length > 0,
    });
    if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
    const { ok: _ok, ...resto } = r;
    return NextResponse.json(resto);
  }
  return NextResponse.json({ erro: "Ação inválida. Atualize a página e tente de novo." }, { status: 400 });
}
