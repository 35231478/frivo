/**
 * A19 NO ESCRITÓRIO — o lado do servidor da chave "Mostrar o andamento ao vivo" (Configurações › Preferências ›
 * Ordens de serviço; padrão ligada). Desligada, nenhuma tela do escritório recebe o início do andamento.
 */
import { prisma } from "@/lib/prisma";
import type { RespostaMapa } from "@/lib/tecnico/posicao";
import { posicoesDoMapa } from "@/lib/tecnico/posicao-server";

/** A chave da empresa (sem linha de configuração: o padrão, ligada) */
export async function aoVivoLigado(empresaId: string): Promise<boolean> {
  const c = await prisma.configuracao.findUnique({ where: { empresaId }, select: { osAndamentoAoVivo: true } });
  return c?.osAndamentoAoVivo ?? true;
}

/** O mapa com a chave desligada: a OS de cada técnico sem o início do andamento (o "Executando" de sempre) */
export function mapaSemAoVivo(r: RespostaMapa): RespostaMapa {
  return { ...r, tecnicos: r.tecnicos.map((t) => (t.os ? { ...t, os: { ...t.os, aoVivoDesde: null } } : t)) };
}

/**
 * O que o Operações › Mapa entrega ao escritório (página e atualização), já com a chave da empresa aplicada.
 * Quem chama já conferiu o módulo Mapa; as posições e a chave são lidas juntas (MAP-01).
 */
export async function mapaDoEscritorio(empresaId: string, agora: Date = new Date()): Promise<RespostaMapa> {
  const [r, aoVivo] = await Promise.all([posicoesDoMapa(empresaId, agora, true), aoVivoLigado(empresaId)]);
  return aoVivo ? r : mapaSemAoVivo(r);
}
