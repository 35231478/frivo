import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { projetoSchema } from "@/lib/projetos/regras";
import { criarProjeto } from "@/lib/projetos/servidor";
import { quemDa, tratar } from "@/lib/projetos/rotas";

/** POST — cria o projeto (nasce Em orçamento, com o número OBR-N). Pede Projetos › Criar. */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("projetos", "criar");
  if (guard.erro) return guard.resposta;
  const parsed = projetoSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos");
  return tratar(async () => NextResponse.json(await criarProjeto(guard.session.user!.empresaId, parsed.data, quemDa(guard.session)), { status: 201 }));
}
