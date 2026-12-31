/**
 * PMOC — o RESPONSÁVEL TÉCNICO e a ART do contrato, no formato dos campos do plano. O plano ligado a um contrato herda
 * os dois (editáveis): o rascunho criado do contrato, o "Novo plano de manutenção" da aba do contrato e a troca do
 * contrato no plano. Sempre preso à empresa de quem pede.
 */
import { prisma } from "@/lib/prisma";
import { artsDoContrato } from "@/lib/arts/do-contrato";

/** O RT e a ART do contrato, no formato dos campos do plano (null = o contrato não tem) */
export interface RtEArtDoContrato {
  responsavelTecnicoId: string | null;
  rtNome: string | null;
  rtCrea: string | null;
  /** A ART do cadastro que cobre o contrato (aberta); sem ela, só o número antigo do contrato (`artNumero`) */
  artId: string | null;
  artNumero: string | null;
}

export const SEM_RT_E_ART: RtEArtDoContrato = { responsavelTecnicoId: null, rtNome: null, rtCrea: null, artId: null, artNumero: null };

/**
 * O RT e a ART do contrato (null = o contrato não é desta empresa). A ART do cadastro só vale se o item é do mesmo
 * cliente do contrato (na múltipla, o do item; sem ele, o da ART).
 */
export async function rtEArtDoContrato(empresaId: string, contratoId: string): Promise<(RtEArtDoContrato & { clienteId: string }) | null> {
  const c = await prisma.contrato.findFirst({
    where: { id: contratoId, empresaId },
    select: {
      clienteId: true, artNumero: true,
      responsavelTecnico: { select: { id: true, nome: true, crea: true } },
    },
  });
  if (!c) return null;
  // A ART encerrada não é mais a do contrato: o plano novo não a herda (lib/arts/do-contrato)
  const { atual, digitada } = (await artsDoContrato(empresaId, [{ id: contratoId, clienteId: c.clienteId, artNumero: c.artNumero }])).get(contratoId)!;
  const artDoCliente = atual?.clienteId === c.clienteId ? atual : null;
  return {
    clienteId: c.clienteId,
    responsavelTecnicoId: c.responsavelTecnico?.id ?? null,
    rtNome: c.responsavelTecnico?.nome ?? null,
    rtCrea: c.responsavelTecnico?.crea ?? null,
    artId: artDoCliente?.id ?? null,
    artNumero: artDoCliente?.numero ?? (atual ? c.artNumero?.trim() || null : digitada),
  };
}

export interface ArtDoContrato { id: string; numero: string; /** "AAAA-MM-DD" */ termino: string | null }
/** A ART aberta (do cadastro) de cada contrato, com o término que vale para ele: o do item, na múltipla */
export async function artsDosContratos(empresaId: string, contratoIds: string[]): Promise<Map<string, ArtDoContrato>> {
  const itens = contratoIds.length ? await prisma.artItem.findMany({
    where: { empresaId, contratoId: { in: contratoIds }, encerradoEm: null, art: { empresaId, encerradaEm: null } }, orderBy: { criadoEm: "asc" },
    select: { contratoId: true, clienteId: true, termino: true, contrato: { select: { clienteId: true } }, art: { select: { id: true, numero: true, tipo: true, termino: true, clienteId: true } } },
  }) : [];
  return new Map(itens.filter((i) => i.contrato?.clienteId === (i.clienteId ?? i.art.clienteId)).map((i) => {
    const termino = i.art.tipo === "MULTIPLA" ? i.termino ?? i.art.termino : i.art.termino;
    return [i.contratoId!, { id: i.art.id, numero: i.art.numero, termino: termino?.toISOString().slice(0, 10) ?? null }];
  }));
}
/** A ART do contrato só serve à vigência que ela alcança: a do ano passado não vai para o plano novo */
export const artQueCobre = (art: ArtDoContrato | undefined, inicioDoPlano: string): ArtDoContrato | null => (art?.termino && art.termino > inicioDoPlano ? art : null);
