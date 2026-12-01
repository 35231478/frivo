import { NextRequest, NextResponse } from "next/server";
import { abrirContagemSchema } from "@/lib/estoque/contagem";
import { abrirContagem, listarContagens } from "@/lib/estoque/contagem-server";
import { respostaDeErro, respostaDeValidacao, sessaoDaContagem } from "@/lib/estoque/contagem-api";

/** GET /api/estoque/contagens?situacao= → as contagens (o gestor vê todas; quem conta, as dele) */
export async function GET(req: NextRequest) {
  const s = await sessaoDaContagem();
  if (s.erro) return s.resposta;
  return NextResponse.json({ contagens: await listarContagens(s.ator, { situacao: req.nextUrl.searchParams.get("situacao") ?? undefined }) });
}

/** POST /api/estoque/contagens → abre a contagem (Estoque › Aprovar contagem) */
export async function POST(req: NextRequest) {
  const s = await sessaoDaContagem();
  if (s.erro) return s.resposta;
  const p = abrirContagemSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return respostaDeValidacao(p.error);
  try { return NextResponse.json(await abrirContagem(s.ator, p.data), { status: 201 }); } catch (e) { return respostaDeErro(e); }
}
