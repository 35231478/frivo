/**
 * A34 — AGENDAR A CORRETIVA das ocorrências escolhidas no painel: UMA OS corretiva por local (cliente e unidade), com
 * os equipamentos das ocorrências daquele local e quem executa escolhido (como toda OS nova, lib/os/abertura). A OS
 * fica ligada a cada ocorrência (etapa "Corretiva agendada"); concluída com o equipamento em Normal, a ocorrência
 * resolve sozinha (lib/ocorrencias/servidor).
 */
import { prisma } from "@/lib/prisma";
import { prazoAoCriar } from "@/lib/os/prazo-execucao";
import { criarPrimeiraAtividade, prepararExecucao, proximoNumeroOs } from "@/lib/os/abertura";
import { sincronizarStatusOs } from "@/lib/os/sincronizar-status";
import { rotuloDoEquipamento } from "@/lib/pmoc-ocorrencias";
import { prioridadeDaGravidade } from "@/lib/pmoc-ocorrencias-auto";
import { ROTULO_TIPO, agruparPorLocal, podeAgendarCorretiva, type TipoOcorrencia } from "@/lib/ocorrencias/regras";
import { ABERTA, ErroOcorrencias, atualizarEtapas, etapaDaLinha, registrarEvento, SELECT_LIGACOES, type Ator } from "@/lib/ocorrencias/servidor";

export const MAX_OCORRENCIAS_LOTE = 100;

const ORDEM_GRAVIDADE = ["BAIXA", "MEDIA", "ALTA", "CRITICA"];
const maiorGravidade = (l: string[]) => l.reduce((a, b) => (ORDEM_GRAVIDADE.indexOf(b) > ORDEM_GRAVIDADE.indexOf(a) ? b : a), "BAIXA");

/**
 * Agenda a corretiva das escolhidas: uma OS por local. Erro de quem executa: `campo: "execucao"`. Devolve as OS
 * criadas (número e quantas ocorrências cada uma leva).
 */
export async function agendarCorretivas(ator: Ator, ids: string[], execucao: unknown): Promise<{ id: string; numero: string; ocorrencias: number }[]> {
  const linhas = await prisma.pmocOcorrencia.findMany({
    where: { empresaId: ator.empresaId, ...ABERTA, id: { in: ids.slice(0, MAX_OCORRENCIAS_LOTE) }, tipo: { in: ator.tipos } },
    orderBy: { criadoEm: "asc" },
    select: {
      id: true, tipo: true, descricao: true, gravidade: true, clienteId: true, unidadeId: true, equipamentoId: true,
      equipamento: { select: { id: true, nome: true, marca: true, modelo: true, patrimonio: true, ativo: true } },
      ...SELECT_LIGACOES,
    },
  });
  const livres = linhas.filter((l) => l.clienteId && podeAgendarCorretiva(etapaDaLinha(l)));
  if (!livres.length) throw new ErroOcorrencias("Nenhuma das pendências escolhidas pode ter corretiva agendada agora (já têm corretiva em andamento ou estão encerradas).", 409);
  const prep = await prepararExecucao(ator.empresaId, execucao);
  if ("erro" in prep) throw Object.assign(new ErroOcorrencias(prep.erro, 400), { campo: "execucao" });

  const criadas: { id: string; numero: string; ocorrencias: number }[] = [];
  for (const grupo of agruparPorLocal(livres)) {
    const equips = [...new Map(grupo.filter((l) => l.equipamento?.ativo).map((l) => [l.equipamento!.id, l.equipamento!])).values()];
    const descricao = grupo.map((l) => `• ${l.equipamento ? rotuloDoEquipamento(l.equipamento) : ROTULO_TIPO[l.tipo as TipoOcorrencia]}: ${l.descricao.trim().replace(/\s+/g, " ")}`).join("\n");
    const os = await prisma.$transaction(async (tx) => {
      // Dois cliques ao mesmo tempo não agendam duas: a trava é por ocorrência, e quem já tem corretiva sai
      for (const l of grupo) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`ocorrencia-corretiva:${l.id}`}))`;
      const ainda = await tx.pmocOcorrencia.findMany({ where: { id: { in: grupo.map((l) => l.id) }, ...ABERTA }, select: { id: true, ...SELECT_LIGACOES } });
      const vao = ainda.filter((l) => podeAgendarCorretiva(etapaDaLinha(l))).map((l) => l.id);
      if (!vao.length) return null;
      const numero = await proximoNumeroOs(tx, ator.empresaId);
      const criada = await tx.ordemServico.create({
        data: {
          empresaId: ator.empresaId, numero, clienteId: grupo[0].clienteId!, unidadeId: grupo[0].unidadeId, responsavelId: ator.usuarioId, criadoPorId: ator.usuarioId,
          prioridade: prioridadeDaGravidade(maiorGravidade(grupo.map((l) => l.gravidade))), status: "ABERTA",
          equipamentoId: equips.length === 1 ? equips[0].id : null, descricao: `Corretiva das pendências:\n${descricao}`.slice(0, 4000),
          // O prazo padrão do tipo de OS, como na OS aberta à mão
          prazoExecucao: prazoAoCriar({ dataAgendada: prep.execucao.dataAgendada, diasDoTipo: prep.execucao.prazoExecucaoDias }),
        },
        select: { id: true, numero: true },
      });
      // O vínculo ANTES de qualquer recálculo da OS: ela já nasce "da ocorrência"
      await tx.pmocOcorrencia.updateMany({ where: { id: { in: vao } }, data: { osCorretivaId: criada.id } });
      const atividadeId = await criarPrimeiraAtividade(tx, ator.empresaId, criada.id, prep.execucao);
      if (equips.length) await tx.atividadeEquipamento.createMany({ data: equips.map((e) => ({ atividadeId, equipamentoId: e.id })) });
      await tx.osHistorico.create({ data: { ordemServicoId: criada.id, usuarioId: ator.usuarioId, acao: "OS criada", detalhes: `Ordem de serviço ${numero} criada como corretiva de ${vao.length} ${vao.length === 1 ? "pendência" : "pendências"}.` } });
      for (const id of vao) await registrarEvento(tx, { empresaId: ator.empresaId, ocorrenciaId: id, tipo: "CORRETIVA", texto: `Corretiva ${numero} agendada.`, ordemServicoId: criada.id, usuarioId: ator.usuarioId });
      return { ...criada, ocorrencias: vao };
    }, { timeout: 30_000 });
    if (!os) continue;
    // Central da OS: a 1ª atividade agendada com data já põe a OS em "Agendada" (como na abertura de toda OS)
    await sincronizarStatusOs(os.id, ator.empresaId, ator.usuarioId);
    await atualizarEtapas(ator.empresaId, { ids: os.ocorrencias, usuarioId: ator.usuarioId });
    criadas.push({ id: os.id, numero: os.numero, ocorrencias: os.ocorrencias.length });
  }
  if (!criadas.length) throw new ErroOcorrencias("As pendências escolhidas já tiveram a corretiva agendada.", 409);
  return criadas;
}
