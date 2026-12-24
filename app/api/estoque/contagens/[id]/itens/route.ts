import { NextRequest, NextResponse } from "next/server";
import { comHoraAcertada, registrarContagemSchema } from "@/lib/estoque/contagem";
import { buscarParaIncluir, registrarContagem } from "@/lib/estoque/contagem-server";
import { respostaDeErro, respostaDeValidacao, sessaoDaContagem } from "@/lib/estoque/contagem-api";

type Params = { params: Promise<{ id: string }> };

/** GET ?q= → produtos que não estão na contagem (para incluir), por nome, código ou código de barras */
export async function GET(req: NextRequest, { params }: Params) {
  const s = await sessaoDaContagem();
  if (s.erro) return s.resposta;
  const { id } = await params;
  try { return NextResponse.json({ produtos: await buscarParaIncluir(s.ator, id, req.nextUrl.searchParams.get("q") ?? "") }); } catch (e) { return respostaDeErro(e); }
}

/** POST { itens: [{ produtoId, quantidade, contadoEm }] } → grava o contado (a fila do celular, idempotente) */
export async function POST(req: NextRequest, { params }: Params) {
  const s = await sessaoDaContagem();
  if (s.erro) return s.resposta;
  const { id } = await params;
  const p = registrarContagemSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return respostaDeValidacao(p.error);
  try { return NextResponse.json({ gravados: await registrarContagem(s.ator, id, comHoraAcertada(p.data.itens, p.data.agora)) }); } catch (e) { return respostaDeErro(e); }
}
