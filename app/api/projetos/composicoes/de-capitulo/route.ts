import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { salvarComoModeloSchema } from "@/lib/projetos/custo";
import { capituloComoComposicao } from "@/lib/projetos/custo-server";
import { tratar } from "@/lib/projetos/rotas";
import { exigirCusto } from "@/lib/projetos/rotas-planilha";

/**
 * POST { capituloId, nome, unidade, unidades } — salva um capítulo gravado da planilha de custo como modelo de composição
 * (a quantidade por 1 unidade). Projetos › Editar e Ver custo e margem.
 */
export async function POST(req: NextRequest) {
  const guard = await exigirCusto("editar");
  if (guard.erro) return guard.resposta;
  const parsed = salvarComoModeloSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { capituloId, ...d } = parsed.data;
  return tratar(async () => NextResponse.json(await capituloComoComposicao(guard.session.user!.empresaId, capituloId, d), { status: 201 }));
}
