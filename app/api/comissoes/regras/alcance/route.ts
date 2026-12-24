import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { normalizarRegra, regraSchema } from "@/lib/comissoes/regras";
import { JANELA_GERACAO_DIAS, osJaFeitasDaRegra } from "@/lib/comissoes/executor-server";

/** Quantas OS já atendidas a regra do técnico alcança: a tela avisa antes de salvar. Só leitura. "Desempenho › Gerenciar". */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("desempenho", "gerenciar");
  if (guard.erro) return guard.resposta;
  const parsed = regraSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.errors[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  return NextResponse.json({ os: await osJaFeitasDaRegra(guard.session.user!.empresaId, normalizarRegra(parsed.data)), dias: JANELA_GERACAO_DIAS });
}
