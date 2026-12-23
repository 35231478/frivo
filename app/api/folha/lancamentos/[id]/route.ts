import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { lancamentoSchema } from "@/lib/folha/lancamentos";
import { editarLancamento } from "@/lib/folha/lancamentos-server";
import { autorDa, tratar } from "@/lib/folha/lancamentos-rotas";

type Params = { params: Promise<{ id: string }> };

/** Editar o lançamento — só com a folha do mês aberta; grava quem alterou e quando */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "folha");
  if (guard.erro) return guard.resposta;
  const user = guard.session.user!;
  const { id } = await params;
  const parsed = lancamentoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  return tratar(async () => NextResponse.json(await editarLancamento(user.empresaId, id, parsed.data, autorDa(user))));
}
