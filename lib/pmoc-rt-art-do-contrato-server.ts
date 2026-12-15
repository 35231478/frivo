/**
 * PMOC — o RESPONSÁVEL TÉCNICO e a ART do contrato, no formato dos campos do plano. O plano ligado a um contrato herda
 * os dois (editáveis): o rascunho criado do contrato, o "Novo plano de manutenção" da aba do contrato e a troca do
 * contrato no plano. Sempre preso à empresa de quem pede.
 */
import { prisma } from "@/lib/prisma";

/** O RT e a ART do contrato, no formato dos campos do plano (null = o contrato não tem) */
export interface RtEArtDoContrato {
  responsavelTecnicoId: string | null;
  rtNome: string | null;
  rtCrea: string | null;
  /** A ART do cadastro que cobre o contrato (o item aberto); sem ela, só o número antigo do contrato (`artNumero`) */
  artId: string | null;
  artNumero: string | null;
}

export const SEM_RT_E_ART: RtEArtDoContrato = { responsavelTecnicoId: null, rtNome: null, rtCrea: null, artId: null, artNumero: null };

/**
 * O RT e a ART do contrato (null = o contrato não é desta empresa). A ART do cadastro só vale se é do mesmo cliente
 * do contrato (a regra do plano: a ART é do cadastro do cliente).
 */
export async function rtEArtDoContrato(empresaId: string, contratoId: string): Promise<(RtEArtDoContrato & { clienteId: string }) | null> {
  const c = await prisma.contrato.findFirst({
    where: { id: contratoId, empresaId },
    select: {
      clienteId: true, artNumero: true,
      responsavelTecnico: { select: { id: true, nome: true, crea: true } },
      artItens: { where: { encerradoEm: null }, orderBy: { criadoEm: "desc" }, take: 1, select: { art: { select: { id: true, numero: true, clienteId: true } } } },
    },
  });
  if (!c) return null;
  const art = c.artItens[0]?.art;
  const artDoCliente = art && art.clienteId === c.clienteId ? art : null;
  return {
    clienteId: c.clienteId,
    responsavelTecnicoId: c.responsavelTecnico?.id ?? null,
    rtNome: c.responsavelTecnico?.nome ?? null,
    rtCrea: c.responsavelTecnico?.crea ?? null,
    artId: artDoCliente?.id ?? null,
    artNumero: artDoCliente?.numero ?? (c.artNumero?.trim() || null),
  };
}
