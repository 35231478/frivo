import { NextRequest, NextResponse } from "next/server";
import { exigirDonoDoFrivo } from "@/lib/empresa/guarda-dono";
import { salvarPlano } from "@/lib/assinatura/servidor";
import { SEM_CACHE, responderAssinatura } from "@/lib/assinatura/rotas";

/** O dono do Frivo grava o plano 1 ou 2: nome, valor por mês (vazio = a definir), dias de teste e se está ativo. */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ ordem: string }> }) {
  const g = await exigirDonoDoFrivo();
  if (g.erro) return g.erro;
  const { ordem } = await params;
  const corpo = await req.json().catch(() => ({}));
  let invalido: Record<string, string> | null = null;
  const res = await responderAssinatura(async () => {
    const r = await salvarPlano(Number(ordem), corpo);
    if (!r.ok) invalido = r.erros;
    return r;
  });
  if (invalido) return NextResponse.json({ erro: "Confira os campos destacados.", erros: invalido }, { status: 400, headers: SEM_CACHE });
  return res;
}
