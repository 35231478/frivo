import { NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { respostaPdfArquivo } from "@/lib/pdf/resposta";
import { ErroReajuste } from "@/lib/contratos/reajuste-server";
import { enviarCartas, gerarCartas, MAX_LOTE } from "@/lib/contratos/reajuste-preparo-server";

export const maxDuration = 60;
const corpo = z.object({ ids: z.array(z.string().min(1)).min(1).max(MAX_LOTE), como: z.enum(["PDF", "EMAIL"]) }).strict();

/** POST: a carta de reajuste dos contratos marcados. PDF: um arquivo com uma folha por contrato. EMAIL: uma por cliente */
export async function POST(req: Request) {
  const guard = await exigirPermissao("contratos", "editar");
  if (guard.erro) return guard.resposta;
  const parsed = corpo.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const u = guard.session.user!;
  const quem = { nome: u.name ?? null };
  try {
    return parsed.data.como === "PDF"
      ? respostaPdfArquivo(await gerarCartas(u.empresaId, parsed.data.ids, quem), false)
      : NextResponse.json(await enviarCartas(u.empresaId, parsed.data.ids, quem));
  } catch (e) {
    if (e instanceof ErroReajuste) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
