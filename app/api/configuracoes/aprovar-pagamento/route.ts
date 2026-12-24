import { conferirConfig, lerEnvioDaRota } from "@/lib/ao-mesmo-tempo/config-rota";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";

/**
 * Aprovar pagamento: ligar ou desligar a exigência (desligada por padrão; lib/financeiro/aprovacao-pagamento). Quem muda
 * precisa de Configurações › Gerenciar. Desligar não apaga as decisões: religar volta a valer para o que não mudou.
 */
const corpoSchema = z.object({ exigir: z.boolean() });

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { empresaId } = guard.session.user!;
  const envio = await lerEnvioDaRota(req);
  const parsed = corpoSchema.safeParse(envio.corpo);
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const c = await prisma.configuracao.findUnique({ where: { empresaId }, select: { pagarExigeAprovacao: true } });
  const { dados: lidos, recusa } = conferirConfig(envio, parsed.data, c ? { exigir: c.pagarExigeAprovacao } : {},
    { exigir: "Exigir aprovação antes de pagar" }, (v) => corpoSchema.safeParse(v).data);
  if (recusa) return recusa;
  const dados = { pagarExigeAprovacao: lidos.exigir };
  await prisma.configuracao.upsert({ where: { empresaId }, create: { empresaId, ...dados }, update: dados });
  return NextResponse.json({ exigir: lidos.exigir });
}
