import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { paramsDe } from "@/lib/listagem";
import { contarAlertas, listarEstoque } from "@/lib/estoque/servidor";
import { usuarioVeCustoDeCompra } from "@/lib/estoque/custo-acesso";

/**
 * GET /api/estoque?busca=&situacao=abaixo|negativo&inativos=1&ordem=nome|codigo|categoria|local|origem|saldo|minimo|unidade&dir=&pagina=&por=
 * Saldos dos produtos da empresa da sessão (paginado) + contadores de alerta. O custo médio de cada linha só vem para
 * quem pode ver custo (lib/estoque/custo-acesso › usuarioVeCustoDeCompra); para os outros a chave nem existe.
 */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("estoque", "visualizar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const [lista, alertas] = await Promise.all([
    listarEstoque(u.empresaId, paramsDe(req.nextUrl.searchParams), { comCusto: usuarioVeCustoDeCompra(u) }),
    contarAlertas(u.empresaId),
  ]);
  return NextResponse.json({ ...lista, alertas });
}
