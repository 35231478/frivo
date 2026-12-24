/**
 * RETORNO PROGRAMADO ao concluir a atividade (RP2): o campo opcional "Próxima manutenção" do Concluir.
 *
 * - A tela pergunta só quando a atividade é a última em aberto da OS (a visita termina ali), o cliente não tem contrato
 *   ativo e a OS ainda não combinou retorno. Quem decide se mostra é `ofertaAoConcluir`.
 * - Local, equipamentos e serviço vêm da OS: o local da OS, os equipamentos ATENDIDOS em qualquer atividade dela e o
 *   tipo de OS da atividade concluída. O valor estimado é o desta OS (a "última vez").
 * - Um retorno por OS: depois de combinado, muda-se na ficha do cliente.
 * A rota confere antes de gravar a conclusão (`conferirAoConcluir`) e cria depois (`combinarAoConcluir`).
 */
import { prisma } from "@/lib/prisma";
import { hojeISO } from "@/lib/pmoc";
import { valoresDasOs } from "@/lib/pedido-cliente/server";
import { nomeDoEquipamento } from "@/lib/equipamento-descricao";
import { configDoRetorno } from "@/lib/retornos/config-servidor";
import { clienteTemContratoAtivo } from "@/lib/retornos/servidor";
import {
  MSG_CLIENTE_COM_CONTRATO, MSG_DATA_PASSADA, MSG_RETORNO_JA_COMBINADO, dataDaEscolha, type ProximaManutencao,
} from "@/lib/retornos/regras";

type Falha = { ok: false; status: number; erro: string };
const falha = (status: number, erro: string): Falha => ({ ok: false, status, erro });
const ENCERRADAS = ["CONCLUIDA", "CANCELADA"];

/** O que o Concluir mostra junto do campo: o serviço, os equipamentos atendidos e os dias de aviso */
export interface OfertaRetorno { servico: string | null; equipamentos: string[]; avisoDias: number }

async function daOs(empresaId: string, osId: string) {
  return prisma.ordemServico.findFirst({
    where: { id: osId, empresaId },
    select: {
      id: true, clienteId: true, unidadeId: true,
      atividades: {
        select: {
          id: true, status: true, tipoOsId: true, tipoOs: { select: { nome: true } },
          equipamentos: { where: { feito: true }, select: { equipamentoId: true } },
        },
      },
    },
  });
}
type OsDoRetorno = NonNullable<Awaited<ReturnType<typeof daOs>>>;

/** Os equipamentos atendidos na OS que são do cliente (e do local da OS, quando há), com o nome da tela */
async function atendidos(empresaId: string, os: OsDoRetorno): Promise<{ id: string; nome: string }[]> {
  const ids = [...new Set(os.atividades.flatMap((a) => a.equipamentos.map((e) => e.equipamentoId)))];
  if (!ids.length) return [];
  const validos = await prisma.equipamento.findMany({
    where: { id: { in: ids }, empresaId, unidade: { clienteId: os.clienteId }, ...(os.unidadeId ? { unidadeId: os.unidadeId } : {}) },
    select: { id: true, nome: true, marca: true, modelo: true, capacidade: true, tipo: true, tipoEquipamento: { select: { nome: true } } },
  });
  return validos.map((e) => ({ id: e.id, nome: nomeDoEquipamento(e) })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

const jaCombinado = async (empresaId: string, osId: string) =>
  (await prisma.retornoProgramado.count({ where: { empresaId, osOrigemId: osId } })) > 0;

/**
 * Oferecer o campo no Concluir desta atividade? Só quando ela é a última em aberto da OS, o cliente não tem contrato
 * ativo e a OS ainda não combinou retorno. Módulo e permissão a rota confere. Null = não mostrar.
 */
export async function ofertaAoConcluir(empresaId: string, osId: string, atividadeId: string): Promise<OfertaRetorno | null> {
  const os = await daOs(empresaId, osId);
  const atividade = os?.atividades.find((a) => a.id === atividadeId);
  if (!os || !atividade || ENCERRADAS.includes(atividade.status)) return null;
  if (os.atividades.some((a) => a.id !== atividadeId && !ENCERRADAS.includes(a.status))) return null;
  if (await clienteTemContratoAtivo(empresaId, os.clienteId)) return null;
  if (await jaCombinado(empresaId, osId)) return null;
  const [equipamentos, config] = await Promise.all([atendidos(empresaId, os), configDoRetorno(empresaId)]);
  return { servico: atividade.tipoOs?.nome ?? null, equipamentos: equipamentos.map((e) => e.nome), avisoDias: config.avisoDias };
}

/** Confere a escolha antes de gravar a conclusão: data não passada, cliente sem contrato, OS sem retorno combinado */
export async function conferirAoConcluir(empresaId: string, osId: string, p: ProximaManutencao, hoje = hojeISO()): Promise<Falha | { ok: true; dataPrevista: string }> {
  const os = await prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: { clienteId: true } });
  if (!os) return falha(404, "OS não encontrada. Atualize a página.");
  const dataPrevista = dataDaEscolha(p, hoje);
  if (dataPrevista < hoje) return falha(400, MSG_DATA_PASSADA);
  if (await clienteTemContratoAtivo(empresaId, os.clienteId)) return falha(409, MSG_CLIENTE_COM_CONTRATO);
  if (await jaCombinado(empresaId, osId)) return falha(409, MSG_RETORNO_JA_COMBINADO);
  return { ok: true, dataPrevista };
}

/** Cria o retorno da OS com o que ela tem (local, equipamentos atendidos, serviço da atividade e o valor da OS) */
export async function combinarAoConcluir(
  autor: { empresaId: string; nome: string }, osId: string, atividadeId: string, p: ProximaManutencao, hoje = hojeISO(),
): Promise<Falha | { ok: true; id: string; dataPrevista: string }> {
  const { empresaId } = autor;
  const c = await conferirAoConcluir(empresaId, osId, p, hoje);
  if (!c.ok) return c;
  const os = await daOs(empresaId, osId);
  if (!os) return falha(404, "OS não encontrada. Atualize a página.");
  const atividade = os.atividades.find((a) => a.id === atividadeId);
  const equipamentos = await atendidos(empresaId, os);
  const valor = (await valoresDasOs([osId])).get(osId) ?? 0;
  const r = await prisma.$transaction(async (tx) => {
    // Um retorno por OS, mesmo com o Concluir enviado duas vezes
    await tx.$queryRaw`SELECT "id" FROM "ordens_servico" WHERE "id" = ${osId} FOR UPDATE`;
    if (await tx.retornoProgramado.count({ where: { empresaId, osOrigemId: osId } })) return null;
    return tx.retornoProgramado.create({
    data: {
      empresaId, clienteId: os.clienteId, unidadeId: os.unidadeId, tipoOsId: atividade?.tipoOsId ?? null,
      dataPrevista: new Date(`${c.dataPrevista}T00:00:00.000Z`), valorEstimado: valor > 0 ? valor : null,
      osOrigemId: osId, criadoPorNome: autor.nome,
      equipamentos: { create: equipamentos.map((e) => ({ equipamentoId: e.id })) },
    },
    select: { id: true },
    });
  });
  if (!r) return falha(409, MSG_RETORNO_JA_COMBINADO);
  return { ok: true, id: r.id, dataPrevista: c.dataPrevista };
}
