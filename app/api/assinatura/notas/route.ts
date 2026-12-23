import { exigirAssinaturaLiberada } from "@/lib/assinatura/servidor";
import { notasDasFaturas } from "@/lib/assinatura/faturamento";
import { guardaDaAssinatura, responderAssinatura } from "@/lib/assinatura/rotas";

/** As notas fiscais das faturas da assinatura, para "Baixar nota" no Histórico de pagamento. Só o administrador da empresa. */
export async function GET() {
  const g = await guardaDaAssinatura();
  if (g.erro) return g.erro;
  const empresaId = g.session.user.empresaId;
  return responderAssinatura(async () => {
    await exigirAssinaturaLiberada(empresaId);
    return { notas: await notasDasFaturas(empresaId) };
  });
}
