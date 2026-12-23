import { exigirDonoDoFrivo } from "@/lib/empresa/guarda-dono";
import { painelDoDono } from "@/lib/assinatura/servidor";
import { responderAssinatura } from "@/lib/assinatura/rotas";

/** Painel das assinaturas (área do dono do Frivo): planos, empresas com a situação, receita por mês e atrasos. */
export async function GET() {
  const g = await exigirDonoDoFrivo();
  if (g.erro) return g.erro;
  return responderAssinatura(() => painelDoDono());
}
