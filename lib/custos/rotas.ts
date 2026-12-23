import { NextResponse } from "next/server";
import { ErroCustos } from "@/lib/custos/servidor";
import { SEM_CACHE } from "@/lib/assinatura/rotas";

/** Resposta das rotas de custos do dono do Frivo: o erro conhecido com o seu status, o resto como 500 sem detalhe */
export async function responderCustos<T>(fn: () => Promise<T>): Promise<NextResponse> {
  try {
    const r = await fn();
    if (r && typeof r === "object" && "ok" in r && (r as { ok: unknown }).ok === false)
      return NextResponse.json({ erro: "Confira os campos destacados.", erros: (r as unknown as { erros: unknown }).erros }, { status: 400, headers: SEM_CACHE });
    return NextResponse.json(r, { headers: SEM_CACHE });
  } catch (e) {
    if (e instanceof ErroCustos) return NextResponse.json({ erro: e.message }, { status: e.status, headers: SEM_CACHE });
    console.error("[custos]", e instanceof Error ? e.message : e);
    return NextResponse.json({ erro: "Não foi possível concluir agora. Tente de novo." }, { status: 500, headers: SEM_CACHE });
  }
}
