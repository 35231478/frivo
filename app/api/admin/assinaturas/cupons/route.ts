import { NextRequest, NextResponse } from "next/server";
import { exigirDonoDoFrivo } from "@/lib/empresa/guarda-dono";
import { listarCupons, salvarCupom } from "@/lib/assinatura/cupons-servidor";
import { SEM_CACHE, responderAssinatura } from "@/lib/assinatura/rotas";

/** Os cupons da assinatura do Frivo (só o dono): GET lista, POST cria. */
export async function GET() {
  const g = await exigirDonoDoFrivo();
  if (g.erro) return g.erro;
  return responderAssinatura(async () => ({ cupons: await listarCupons() }));
}

export async function POST(req: NextRequest) {
  const g = await exigirDonoDoFrivo();
  if (g.erro) return g.erro;
  const corpo = await req.json().catch(() => ({}));
  let invalido: Record<string, string> | null = null;
  const res = await responderAssinatura(async () => {
    const r = await salvarCupom(null, corpo);
    if (!r.ok) invalido = r.erros;
    return r;
  });
  if (invalido) return NextResponse.json({ erro: "Confira os campos destacados.", erros: invalido }, { status: 400, headers: SEM_CACHE });
  return res;
}
