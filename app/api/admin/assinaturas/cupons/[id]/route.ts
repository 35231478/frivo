import { NextRequest, NextResponse } from "next/server";
import { exigirDonoDoFrivo } from "@/lib/empresa/guarda-dono";
import { excluirCupom, pausarCupom, salvarCupom, usosDoCupom } from "@/lib/assinatura/cupons-servidor";
import { SEM_CACHE, responderAssinatura } from "@/lib/assinatura/rotas";

type Ctx = { params: Promise<{ id: string }> };

/** Um cupom (só o dono): GET quem usou, PUT edita, PATCH { pausado } pausa ou retoma, DELETE exclui (só sem uso). */
export async function GET(_req: NextRequest, { params }: Ctx) {
  const g = await exigirDonoDoFrivo();
  if (g.erro) return g.erro;
  const { id } = await params;
  return responderAssinatura(() => usosDoCupom(id));
}

export async function PUT(req: NextRequest, { params }: Ctx) {
  const g = await exigirDonoDoFrivo();
  if (g.erro) return g.erro;
  const { id } = await params;
  const corpo = await req.json().catch(() => ({}));
  let invalido: Record<string, string> | null = null;
  const res = await responderAssinatura(async () => {
    const r = await salvarCupom(id, corpo);
    if (!r.ok) invalido = r.erros;
    return r;
  });
  if (invalido) return NextResponse.json({ erro: "Confira os campos destacados.", erros: invalido }, { status: 400, headers: SEM_CACHE });
  return res;
}

export async function PATCH(req: NextRequest, { params }: Ctx) {
  const g = await exigirDonoDoFrivo();
  if (g.erro) return g.erro;
  const { id } = await params;
  const corpo = (await req.json().catch(() => ({}))) as { pausado?: unknown };
  return responderAssinatura(async () => ({ cupom: await pausarCupom(id, corpo?.pausado === true) }));
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const g = await exigirDonoDoFrivo();
  if (g.erro) return g.erro;
  const { id } = await params;
  return responderAssinatura(async () => { await excluirCupom(id); return { ok: true }; });
}
