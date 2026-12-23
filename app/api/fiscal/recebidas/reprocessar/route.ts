import { NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ErroRecebidas } from "@/lib/notas-recebidas/servidor";
import { reprocessarPelaChave } from "@/lib/notas-recebidas/compra-server";

const Corpo = z.object({ chaves: z.string({ message: "Cole as chaves de acesso." }).max(5000, "Texto grande demais.") });

/**
 * POST /api/fiscal/recebidas/reprocessar — "Reprocessar pela chave": pede ao PlugNotas para buscar de novo na SEFAZ
 * as NF-e destas chaves (até 18, uma por linha); elas chegam na próxima atualização da lista. Financeiro › Fiscal (o
 * mesmo de ligar a busca); empresa da sessão.
 */
export async function POST(req: Request) {
  const guard = await exigirPermissao("financeiro", "fiscal");
  if (guard.erro) return guard.resposta;
  const corpo = Corpo.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: corpo.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  try {
    return NextResponse.json(await reprocessarPelaChave(guard.session.user!.empresaId, corpo.data.chaves));
  } catch (e) {
    if (e instanceof ErroRecebidas) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
