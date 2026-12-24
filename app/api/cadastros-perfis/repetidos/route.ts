import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { podePerfilFornecedor, podeVerFornecedores } from "@/lib/clientes/perfis";
import { listarRepetidos } from "@/lib/clientes/parecidos-server";

/** Os cadastros repetidos da empresa e, à parte, os de matriz e filial. `podeJuntar`: quem edita e inativa clientes. Só leitura. */
export async function GET() {
  const guard = await exigirPermissao("clientes", "visualizar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const p = (m: string, a: Parameters<typeof pode>[2]) => pode(u.permissoes, m, a, u.role);
  const lista = await listarRepetidos(u.empresaId, { clientes: true, fornecedores: podeVerFornecedores(p) });
  return NextResponse.json({ ...lista, podeJuntar: p("clientes", "editar") && p("clientes", "excluir"), podeFornecedor: podePerfilFornecedor(p) });
}
