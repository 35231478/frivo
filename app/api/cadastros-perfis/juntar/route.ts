import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { idDoAvulso, podePerfilFornecedor } from "@/lib/clientes/perfis";
import { juntarCadastros, previaDaJuncao } from "@/lib/clientes/juntar-server";

const entrada = z.object({ fica: z.string().min(1).max(80), sai: z.string().min(1).max(80), confirmar: z.boolean().optional() });

/**
 * Juntar dois cadastros. Sem `confirmar`, só a prévia. Pede Clientes › Editar e Excluir (o outro cadastro é inativado);
 * com um cadastro só de fornecedor no meio, também a permissão de gravar fornecedor.
 */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("clientes", "excluir");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const p = (m: string, a: Parameters<typeof pode>[2]) => pode(u.permissoes, m, a, u.role);
  const dados = entrada.safeParse(await req.json().catch(() => null));
  if (!dados.success) return NextResponse.json({ erro: "Escolha os dois cadastros." }, { status: 400 });
  const { fica, sai, confirmar } = dados.data;
  if (!p("clientes", "editar") || ((idDoAvulso(fica) || idDoAvulso(sai)) && !podePerfilFornecedor(p)))
    return NextResponse.json({ erro: "Sem permissão para juntar cadastros. Fale com o administrador." }, { status: 403 });
  const r = confirmar
    ? await juntarCadastros({ empresaId: u.empresaId, usuarioId: u.id, usuarioNome: u.name }, fica, sai)
    : await previaDaJuncao(u.empresaId, fica, sai);
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json({ previa: r.previa, juntado: !!confirmar });
}
