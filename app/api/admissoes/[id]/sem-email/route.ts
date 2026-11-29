import { confirmarSemEmail } from "@/lib/admissao/admissao-server";
import { guardaDoRh, responderAdmissao } from "@/lib/admissao/admissao-rotas";

/** PJ4.2 (decisão 9): o RH confirma que o candidato não tem e-mail (quem e quando ficam gravados). */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { ator, resposta } = await guardaDoRh();
  if (!ator) return resposta;
  return responderAdmissao(() => confirmarSemEmail(ator, id));
}
