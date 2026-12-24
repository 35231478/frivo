import { prisma } from "@/lib/prisma";
import { temModulo } from "@/lib/modulos/servidor";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import { rastreiaLocalizacao } from "@/lib/tecnico/localizacao-modo";
import { situacaoDaLocalizacao, type SituacaoLocalizacao } from "@/lib/colaborador/localizacao";

/** A localização (ativa ou não) dos colaboradores da página. Só a hora da última leitura; a posição fica no Mapa. */
export async function localizacaoDosColaboradores(empresaId: string, ids: string[], agora: Date = new Date()): Promise<Map<string, SituacaoLocalizacao | null>> {
  if (!ids.length) return new Map();
  const [config, mapa, tecnicos] = await Promise.all([
    carregarConfigApp(empresaId), temModulo(empresaId, "mapa"),
    prisma.tecnico.findMany({ where: { empresaId, id: { in: ids } }, select: { id: true, ativo: true, tipoEquipe: true, posicao: { select: { registradoEm: true } } } }),
  ]);
  const rastreio = rastreiaLocalizacao(config, mapa);
  return new Map(tecnicos.map((t) => [t.id, situacaoDaLocalizacao({ campo: t.tipoEquipe === "CAMPO", ativo: t.ativo, rastreio, ultima: t.posicao?.registradoEm ?? null }, agora)]));
}
