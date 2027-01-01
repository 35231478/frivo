/**
 * Frivo IA: o aviso ao cliente que acompanha um cartão da OS. Quem recebe é o mesmo dos outros avisos de OS
 * (lib/execucao/aviso-cliente › destinatariosDaOs). O cartão mostra o destinatário ANTES do Confirmar, e o Confirmar só
 * envia se ele continuar o mesmo.
 */
import { prisma } from "@/lib/prisma";
import type { ContextoIA } from "@/lib/ia/base";
import { emailConfigAtiva } from "@/lib/email";
import { destinatariosDaOs } from "@/lib/execucao/aviso-cliente";
import { MOTIVO_EMPRESA_SEM_EMAIL } from "@/lib/os/aviso-chegada";
import { SELECT_ACESSO_DO_AVISO } from "@/lib/portal/avisos-local";

export const MSG_AVISO_PEDIDO = "Aviso ao cliente pedido: marque a caixa no cartão para enviar.";

/** "maria@…, joao@…" ou o motivo de o aviso não poder sair */
export async function destinatarioDoAviso(osId: string, ctx: Pick<ContextoIA, "empresaId">): Promise<{ para: string } | { motivo: string }> {
  const [os, ligado] = await Promise.all([
    prisma.ordemServico.findFirst({
      where: { id: osId, empresaId: ctx.empresaId },
      select: { unidadeId: true, cliente: { select: { id: true, emailReceberOs: true, emailsCopia: true } }, contatoOrigem: { select: { email: true, ativo: true, ...SELECT_ACESSO_DO_AVISO } } },
    }),
    emailConfigAtiva(ctx.empresaId),
  ]);
  if (!os) return { motivo: "OS não encontrada" };
  if (!ligado) return { motivo: MOTIVO_EMPRESA_SEM_EMAIL };
  const dest = await destinatariosDaOs(os);
  return "motivo" in dest ? dest : { para: [dest.para, ...dest.cc].join(", ") };
}
