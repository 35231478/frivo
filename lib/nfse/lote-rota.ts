import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { temModulo } from "@/lib/modulos/servidor";
import { ErroLote } from "@/lib/nfse/lote-server";

/**
 * A guarda das rotas do lote de NFS-e: Financeiro › Fiscal (a mesma da tela Notas fiscais) e o módulo Fiscal ligado.
 * O contador (perfil somente leitura com Fiscal) baixa o zip; enviar é gravação, e o middleware recusa a dele.
 */
export async function guardaDoLote() {
  const guard = await exigirPermissao("financeiro", "fiscal");
  if (guard.erro) return guard;
  const u = guard.session.user!;
  if (!(await temModulo(u.empresaId, "fiscal"))) {
    return { erro: true as const, resposta: NextResponse.json({ erro: "O módulo Fiscal está desligado nesta empresa." }, { status: 403 }) };
  }
  return guard;
}

export function respostaDoErro(e: unknown) {
  if (e instanceof ErroLote) return NextResponse.json({ erro: e.message }, { status: e.status });
  throw e;
}
