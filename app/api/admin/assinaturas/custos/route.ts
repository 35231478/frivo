import { NextRequest } from "next/server";
import { exigirDonoDoFrivo } from "@/lib/empresa/guarda-dono";
import { painelCustos } from "@/lib/custos/servidor";
import { responderCustos } from "@/lib/custos/rotas";

/** O dono do Frivo: custo, receita e margem de cada empresa no mês (?mes=AAAA-MM; sem ele, o mês atual). */
export async function GET(req: NextRequest) {
  const g = await exigirDonoDoFrivo();
  if (g.erro) return g.erro;
  return responderCustos(() => painelCustos(req.nextUrl.searchParams.get("mes")));
}
