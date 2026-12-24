import { NextRequest, NextResponse } from "next/server";
import { criarPersonalizado, listarPersonalizados, quemPersonaliza } from "@/lib/financeiro/relatorios-personalizados-server";
import { schemaCriarPersonalizado } from "@/lib/financeiro/relatorios-personalizados";

/** GET /api/financeiro/relatorios/personalizados — a aba Personalizados de quem pede (só os relatórios que ele abre) */
export async function GET() {
  const q = await quemPersonaliza();
  if (q.resposta) return q.resposta;
  return NextResponse.json({ personalizados: await listarPersonalizados(q.u) });
}

/** POST — Salvar filtros: { nome, url, periodoAtual, substituir? }. O relatório de base sai do endereço. */
export async function POST(req: NextRequest) {
  const q = await quemPersonaliza();
  if (q.resposta) return q.resposta;
  const p = schemaCriarPersonalizado.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ erro: p.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const r = await criarPersonalizado(q.u, p.data);
  if (!r.ok) return NextResponse.json({ erro: r.erro, ...("podeSubstituir" in r ? { podeSubstituir: r.podeSubstituir } : {}) }, { status: r.status });
  return NextResponse.json({ id: r.id, substituido: !!r.substituido }, { status: r.substituido ? 200 : 201 });
}
