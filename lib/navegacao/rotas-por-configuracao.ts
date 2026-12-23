/**
 * Rotas do painel que uma CONFIGURAÇÃO da empresa desliga (diferente dos módulos da Loja, lib/modulos): o item some do
 * menu e a página responde "desligada". Lido pelo layout do painel a cada navegação: desligar vale na hora.
 */
import { prisma } from "@/lib/prisma";

/** A17: o endereço da antiga fila Conferir materiais (hoje redireciona para a lista "OS a conferir", OP M2);
 * desligada em Configurações › Conferência e estoque do veículo › "Conferir materiais das OS concluídas" */
export const ROTA_CONFERIR_MATERIAIS = "/ordens/conferir-materiais";

/** A34: o painel Operacional › Ocorrências (Configurações › Ocorrências › "Ligadas") */
export const ROTA_OCORRENCIAS = "/ocorrencias";

export async function rotasDesligadasPorConfiguracao(empresaId: string): Promise<string[]> {
  const c = await prisma.configuracao.findUnique({ where: { empresaId }, select: { conferirMateriais: true, ocorrenciasLigadas: true } });
  const rotas: string[] = [];
  // Sem linha de configuração: o padrão de fábrica (ligada)
  if (c && !c.conferirMateriais) rotas.push(ROTA_CONFERIR_MATERIAIS);
  if (c && !c.ocorrenciasLigadas) rotas.push(ROTA_OCORRENCIAS);
  return rotas;
}
