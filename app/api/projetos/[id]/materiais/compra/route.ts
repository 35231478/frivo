import { NextRequest, NextResponse } from "next/server";
import { exigirAlgumaPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { pode, type Permissoes } from "@/lib/permissoes";
import { compraDaObraSchema } from "@/lib/projetos/materiais";
import { solicitarCompraDaObra } from "@/lib/projetos/materiais-server";
import { usuarioVeCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { quemDa, tratar } from "@/lib/projetos/rotas";

/**
 * POST { horizonte } — "Solicitar compra dos faltantes" da obra: o pedido de compra (Solicitado, ligado à obra) do que
 * falta para as etapas do horizonte. Clicar de novo não duplica. Pede Projetos › Visualizar e, como o pedido do
 * orçamento, Compras › Gerenciar ou Projetos › Editar; com o módulo Compras ligado.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirAlgumaPermissao([["compras", "gerenciar"], ["projetos", "editar"]]);
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  if (!pode(u.permissoes as Permissoes, "projetos", "visualizar", u.role)) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const semModulo = (await exigirModuloNaApi(u.empresaId, "compras")) ?? (await exigirModuloNaApi(u.empresaId, "projetos"));
  if (semModulo) return semModulo;
  const parsed = compraDaObraSchema.safeParse(await req.json().catch(() => ({})));
  const horizonte = parsed.success ? parsed.data.horizonte : 0;
  const { id } = await params;
  return tratar(async () => {
    const r = await solicitarCompraDaObra(u.empresaId, quemDa(guard.session), id, horizonte, new Date(), usuarioVeCustoDeCompra(u));
    if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
    return NextResponse.json(r, { status: r.acao === "criado" ? 201 : 200 });
  });
}
