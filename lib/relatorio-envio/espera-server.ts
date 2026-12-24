/**
 * O relatório automático fora do horário de mensagem (lib/mensagens/horario): a OS concluída de noite ou no domingo não
 * manda e-mail ao cliente na hora. Fica anotada no histórico da OS e a rotina das 8h05, de segunda a sábado
 * (/api/cron/relatorios-em-espera), manda. A chave de cada envio automático é única: nada sai duas vezes.
 */
import { prisma } from "@/lib/prisma";
import { EMPRESAS_JUNTAS, ENVIOS_JUNTOS, enquantoDerTempo, juntos } from "@/lib/rotinas/tempo";
import { horarioDeMensagem } from "@/lib/mensagens/horario";
import { configDoEnvio, relatoriosDaOsConcluida } from "@/lib/relatorio-envio/server";
import type { Contexto } from "@/lib/rotinas/servidor";

export const ACAO_EM_ESPERA = "Relatório ao cliente em espera";
export const DETALHE_EM_ESPERA = "OS concluída fora do horário de envio. O e-mail sai às 08:05 do próximo dia, de segunda a sábado.";
/** Quantos dias para trás a rotina procura (o domingo e um dia sem rotina) */
const DIAS = 4;

/** Na conclusão da OS: manda na hora ou deixa em espera */
export async function relatoriosAoConcluir(osId: string, empresaId: string, usuarioId: string | null, agora: Date = new Date()): Promise<void> {
  if (horarioDeMensagem(agora)) { await relatoriosDaOsConcluida(osId, empresaId, usuarioId); return; }
  if ((await configDoEnvio(empresaId)).modo !== "AUTOMATICO") return;
  const os = await prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: { criadoPorId: true } });
  if (!os) return;
  // A OS reaberta e concluída de novo na mesma noite fica com uma anotação só
  const ja = await prisma.osHistorico.count({ where: { ordemServicoId: osId, acao: ACAO_EM_ESPERA, criadoEm: { gte: new Date(agora.getTime() - 12 * 3_600_000) } } });
  if (!ja) await prisma.osHistorico.create({ data: { ordemServicoId: osId, usuarioId: usuarioId ?? os.criadoPorId, acao: ACAO_EM_ESPERA, detalhes: DETALHE_EM_ESPERA, criadoEm: agora } });
}

/** A rotina da manhã: manda o que ficou em espera (a OS reaberta ou cancelada nesse meio-tempo não manda) */
export async function enviarRelatoriosEmEspera(ctx: Pick<Contexto, "porEmpresa">, agora: Date = new Date()): Promise<{ ordens: number; enviados: number }> {
  if (!horarioDeMensagem(agora)) return { ordens: 0, enviados: 0 };
  const espera = await prisma.osHistorico.findMany({
    where: { acao: ACAO_EM_ESPERA, criadoEm: { gte: new Date(agora.getTime() - DIAS * 86_400_000) }, ordemServico: { status: "CONCLUIDA" } },
    distinct: ["ordemServicoId"], orderBy: { criadoEm: "asc" }, select: { ordemServicoId: true, usuarioId: true, ordemServico: { select: { empresaId: true } } },
  });
  let enviados = 0;
  await ctx.porEmpresa(new Set(espera.map((e) => e.ordemServico.empresaId)), async (empresaId) => {
    await juntos(enquantoDerTempo(espera.filter((x) => x.ordemServico.empresaId === empresaId)), ENVIOS_JUNTOS, async (e) => {
      const n = await relatoriosDaOsConcluida(e.ordemServicoId, empresaId, e.usuarioId);
      enviados += n;
    });
  }, EMPRESAS_JUNTAS);
  return { ordens: espera.length, enviados };
}
