import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { podeVerClientes, podeVerFornecedores } from "@/lib/clientes/perfis";
import { buscarParecidos } from "@/lib/clientes/parecidos-server";

const curto = z.string().max(200).nullish();
const entrada = z.object({ nome: curto, nomeFantasia: curto, documento: curto, telefone: curto, celular: curto, email: curto, exceto: z.string().max(80).nullish() });

/** Os cadastros parecidos com o que está sendo digitado (só avisa). No corpo, e não no endereço: são dados de pessoa. Só leitura. */
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const u = session.user;
  const p = (m: string, a: Parameters<typeof pode>[2]) => pode(u.permissoes, m, a, u.role);
  const ve = { clientes: podeVerClientes(p), fornecedores: podeVerFornecedores(p) };
  if (!ve.clientes && !ve.fornecedores) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const dados = entrada.safeParse(await req.json().catch(() => null));
  if (!dados.success) return NextResponse.json({ erro: "Dados inválidos. Atualize a página." }, { status: 400 });
  const { exceto, ...novo } = dados.data;
  const parecidos = await buscarParecidos(u.empresaId, ve, novo, exceto);
  return NextResponse.json({ total: parecidos.length, parecidos: parecidos.slice(0, 5) });
}
