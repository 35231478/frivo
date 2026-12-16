import type { Prisma } from "@prisma/client";

/** As fotos que o cliente mandou ao abrir o chamado nascem junto com a OS: até 1 minuto depois dela */
export const JANELA_FOTOS_DO_CHAMADO_MS = 60_000;

/**
 * Portal, detalhe do chamado: os anexos que aparecem em "Fotos enviadas". Só as imagens enviadas pelo cliente ao abrir
 * o chamado (criadas junto com a OS, numa OS aberta pelo portal); o que a equipe sobe depois é material interno. A
 * página e a rota da foto usam a mesma regra. O filtro roda no banco: a página não lê o conteúdo das fotos.
 */
export function ondeFotosDoChamado(os: { id: string; criadoEm: Date }): Prisma.OsAnexoWhereInput {
  return {
    ordemServicoId: os.id,
    criadoEm: { lte: new Date(os.criadoEm.getTime() + JANELA_FOTOS_DO_CHAMADO_MS) },
    OR: [{ tipo: { startsWith: "image/" } }, { conteudo: { startsWith: "data:image/" } }],
  };
}

/** O endereço da foto do chamado (a rota confere a sessão do portal e guarda no navegador) */
export const enderecoFotoDoChamado = (osId: string, anexoId: string) =>
  `/api/portal/chamados/${encodeURIComponent(osId)}/fotos/${encodeURIComponent(anexoId)}`;
