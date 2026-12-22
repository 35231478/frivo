import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { marcarNaoDuplicadas, telaDuplicadas } from "@/lib/financeiro/despesas-duplicadas-server";

/** Cobrança C5: os grupos de despesas possivelmente duplicadas da empresa (quem vê Contas a pagar) */
export async function GET() {
  const guard = await exigirPermissao("financeiro", "visualizar");
  if (guard.erro) return guard.resposta;
  return NextResponse.json({ grupos: await telaDuplicadas(guard.session.user.empresaId) });
}

const corpo = z.object({ contas: z.array(z.string().min(1)).min(2, "Escolha o grupo inteiro.").max(50) });

/** "Não são duplicadas": marca as contas do grupo (quem lança e edita contas a pagar: Financeiro › Fluxo de caixa) */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const parsed = corpo.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos" }, { status: 400 });
  const u = guard.session.user;
  const r = await marcarNaoDuplicadas(u.empresaId, [...new Set(parsed.data.contas)], u.id ?? null);
  // Menos de duas contas da empresa: nada a comparar (outra empresa, ou cancelada no meio do caminho)
  if (r.encontradas < 2) return NextResponse.json({ erro: "Contas não encontradas." }, { status: 404 });
  return NextResponse.json({ marcadas: r.marcadas });
}
