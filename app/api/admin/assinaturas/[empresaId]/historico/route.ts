import { exigirDonoDoFrivo } from "@/lib/empresa/guarda-dono";
import { historicoDaEmpresa } from "@/lib/assinatura/servidor";
import { responderAssinatura } from "@/lib/assinatura/rotas";

/** O histórico da assinatura de uma empresa (teste, assinatura, cupom, prorrogação, troca de plano, isenção). */
export async function GET(_req: Request, { params }: { params: Promise<{ empresaId: string }> }) {
  const g = await exigirDonoDoFrivo();
  if (g.erro) return g.erro;
  const { empresaId } = await params;
  return responderAssinatura(async () => ({ eventos: await historicoDaEmpresa(empresaId) }));
}
