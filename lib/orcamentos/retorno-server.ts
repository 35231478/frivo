/** O retorno do orçamento: o prazo da empresa e para qual WhatsApp a mensagem vai. A empresa vem sempre do orçamento/sessão. */
import { prisma } from "@/lib/prisma";
import { contatosDoAssunto } from "@/lib/cliente/contato-marcado";
import { DIAS_RETORNO_PADRAO, retornoDoEnvio } from "@/lib/orcamentos/retorno";

/** O prazo do lembrete "não respondido" da empresa; vale como prazo do retorno mesmo com o e-mail automático desligado */
export async function diasDoRetorno(empresaId: string): Promise<number> {
  const cfg = await prisma.emailConfig.findUnique({ where: { empresaId }, select: { diasLembreteOrcamento: true } });
  return cfg?.diasLembreteOrcamento ?? DIAS_RETORNO_PADRAO;
}

/** O que o envio grava no retorno (recomeçou o ciclo = a data de antes não vale) */
export async function retornoAoEnviar(o: { empresaId: string; status: string; retornoEm: Date | null }, agora = new Date()) {
  return retornoDoEnvio({ retornoEm: o.status === "REPROVADO" ? null : o.retornoEm }, await diasDoRetorno(o.empresaId), agora);
}

/**
 * O WhatsApp do orçamento: o contato A/C; sem número nele, o marcado em Orçamentos (aba Comunicação), o contato principal
 * e o cadastro do cliente. O mesmo no envio e no retorno.
 */
export async function whatsappDoOrcamento(o: {
  clienteId: string; unidadeId: string | null;
  cliente: { celular: string | null; telefone: string | null };
  contatoCliente: { nome: string; whatsapp: string | null; telefone: string | null; ativo: boolean } | null;
}): Promise<{ telefone: string; quemRecebe: string | null }> {
  const contato = o.contatoCliente?.ativo === false ? null : o.contatoCliente;
  const telefone = contato?.whatsapp || contato?.telefone || "";
  if (telefone) return { telefone, quemRecebe: contato!.nome };
  const { whatsapp, principal } = await contatosDoAssunto(o.clienteId, "ORCAMENTOS", { unidadeId: o.unidadeId });
  const reserva = whatsapp?.numero ?? principal?.whatsapp ?? principal?.telefone;
  if (reserva) return { telefone: reserva, quemRecebe: (whatsapp ?? principal)!.nome };
  return { telefone: o.cliente.celular || o.cliente.telefone || "", quemRecebe: contato?.nome ?? null };
}
