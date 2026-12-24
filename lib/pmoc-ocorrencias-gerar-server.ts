/**
 * PMOC — da ocorrência, GERAR o orçamento ou a OS corretiva (item 3 das ocorrências automáticas): já com o cliente,
 * o local, o equipamento e a descrição da ocorrência, gravando o vínculo (`orcamento_id` / `os_corretiva_id`).
 *
 *  - Uma ocorrência gera no máximo um orçamento e uma OS corretiva (gerar de novo devolve o que já existe: 409).
 *  - A OS gerada aqui (e a que nascer do orçamento gerado aqui) NÃO vira outra ocorrência automática: o problema
 *    já está registrado nesta (ver `osDeOcorrencia` em lib/pmoc-ocorrencias-auto-server).
 *  - Gerar é mexer na ocorrência: ela deixa de ser "nova".
 */
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { comNumero } from "@/lib/numeracao-server";
import { prazoAoCriar } from "@/lib/os/prazo-execucao";
import { criarPrimeiraAtividade, prepararExecucao, proximoNumeroOs } from "@/lib/os/abertura";
import { issDoOrcamentoNoBanco } from "@/lib/orcamentos/iss-orcamento-server";
import { camposDosPadroes, padroesOrcamento } from "@/lib/orcamentos/padroes-server";
import { sincronizarStatusOs } from "@/lib/os/sincronizar-status";
import { registrarHistorico } from "@/lib/pmoc-documento-server";
import { ErroOcorrencia } from "@/lib/pmoc-ocorrencias-server";
import { rotuloDoEquipamento, ROTULO_GERAL } from "@/lib/pmoc-ocorrencias";
import { ACAO_GEROU_ORCAMENTO, ACAO_GEROU_OS, descricaoParaGerar, nomeDoOrcamentoDaOcorrencia, prioridadeDaGravidade } from "@/lib/pmoc-ocorrencias-auto";

export interface AtorGerar { empresaId: string; usuarioId: string }

/** O plano (desta empresa, ativo) e a ocorrência (deste plano, ativa) com o que o orçamento e a OS precisam */
async function ocorrenciaParaGerar(pmocId: string, ocorrenciaId: string, empresaId: string) {
  const o = await prisma.pmocOcorrencia.findFirst({
    where: { id: ocorrenciaId, pmocId, empresaId, pmoc: { empresaId } },
    select: {
      id: true, ativo: true, descricao: true, gravidade: true, equipamentoId: true, orcamentoId: true, osCorretivaId: true,
      equipamento: { select: { id: true, nome: true, marca: true, modelo: true, patrimonio: true, ativo: true, unidadeId: true, unidade: { select: { clienteId: true } } } },
      pmoc: { select: { id: true, nome: true, ativo: true, clienteId: true, unidadeId: true } },
    },
  });
  // Filtrada pelo plano: sempre tem o plano (A34: a ocorrência fora do PMOC não passa por aqui)
  const pmoc = o?.pmoc;
  if (!o || !pmoc) throw new ErroOcorrencia("Ocorrência não encontrada. Atualize a página.", 404);
  if (!pmoc.ativo) throw new ErroOcorrencia("PMOC inativo: reative antes de editar.", 409);
  if (!o.ativo) throw new ErroOcorrencia("Ocorrência excluída: restaure antes de gerar.", 409);
  const equipamento = o.equipamento ? rotuloDoEquipamento(o.equipamento) : ROTULO_GERAL;
  // O local: o do equipamento (se ele ainda é do cliente do plano), senão o do plano
  const doCliente = o.equipamento?.unidade?.clienteId === pmoc.clienteId;
  const unidadeId = (doCliente ? o.equipamento?.unidadeId : null) ?? pmoc.unidadeId ?? null;
  return { o: { ...o, pmoc }, equipamento, unidadeId, equipamentoDaOs: doCliente && o.equipamento?.ativo ? o.equipamento.id : null };
}

/** Trava a ocorrência até o fim da transação (dois cliques ao mesmo tempo não geram dois) */
const travar = (tx: { $executeRaw: typeof prisma.$executeRaw }, id: string) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`pmoc-ocorrencia-gerar:${id}`}))`;

/** Gera o ORÇAMENTO (rascunho) da ocorrência e grava o vínculo. 409 com o que já existe se ela já tem um. */
export async function gerarOrcamentoDaOcorrencia(pmocId: string, ocorrenciaId: string, ator: AtorGerar): Promise<{ id: string; codigo: string }> {
  const { o, equipamento, unidadeId } = await ocorrenciaParaGerar(pmocId, ocorrenciaId, ator.empresaId);
  // Os padrões de Configurações › Orçamentos e propostas e o ISS do local, como no orçamento novo da tela
  const [padroes, iss] = await Promise.all([
    padroesOrcamento(ator.empresaId), issDoOrcamentoNoBanco(ator.empresaId, { clienteId: o.pmoc.clienteId, unidadeId }),
  ]);
  return prisma.$transaction(async (tx) => {
    await travar(tx, o.id);
    const atual = await tx.pmocOcorrencia.findUnique({ where: { id: o.id }, select: { orcamentoId: true, vistaEm: true, orcamento: { select: { codigo: true } } } });
    if (atual?.orcamentoId) throw new ErroOcorrencia(`Esta ocorrência já gerou o orçamento ${atual.orcamento?.codigo ?? ""}.`.trim(), 409);
    const orc = await comNumero(ator.empresaId, "orcamento", (codigo, t) => t.orcamento.create({
      data: {
        empresaId: ator.empresaId, codigo, nome: nomeDoOrcamentoDaOcorrencia(equipamento), clienteId: o.pmoc.clienteId, unidadeId,
        descricao: descricaoParaGerar({ descricao: o.descricao, equipamento, plano: o.pmoc.nome }), status: "RASCUNHO",
        criadoPorId: ator.usuarioId, vendedorId: ator.usuarioId, tokenPublico: randomUUID(),
        ...camposDosPadroes(padroes), issAliquota: iss.aliquota,
      },
      select: { id: true, codigo: true },
    }), { db: tx });
    await tx.pmocOcorrencia.update({ where: { id: o.id }, data: { orcamentoId: orc.id, vistaEm: atual?.vistaEm ?? new Date() } });
    await registrarHistorico(tx, { pmocId: o.pmoc.id, usuarioId: ator.usuarioId, acao: ACAO_GEROU_ORCAMENTO, detalhes: `${orc.codigo} · ${equipamento}: ${o.descricao.replace(/\s+/g, " ")}`.slice(0, 400) });
    return orc;
  });
}

/**
 * Gera a OS CORRETIVA da ocorrência (com quem executa, como toda OS nova) e grava o vínculo. A prioridade vem da
 * gravidade. 409 com o que já existe se ela já tem uma. Erro de quem executa: `campo: "execucao"`.
 */
export async function gerarOsDaOcorrencia(pmocId: string, ocorrenciaId: string, ator: AtorGerar, execucao: unknown): Promise<{ id: string; numero: string }> {
  const { o, equipamento, unidadeId, equipamentoDaOs } = await ocorrenciaParaGerar(pmocId, ocorrenciaId, ator.empresaId);
  const prep = await prepararExecucao(ator.empresaId, execucao);
  if ("erro" in prep) throw Object.assign(new ErroOcorrencia(prep.erro, 400), { campo: "execucao" });
  const os = await prisma.$transaction(async (tx) => {
    await travar(tx, o.id);
    const atual = await tx.pmocOcorrencia.findUnique({ where: { id: o.id }, select: { osCorretivaId: true, vistaEm: true, osCorretiva: { select: { numero: true } } } });
    if (atual?.osCorretivaId) throw new ErroOcorrencia(`Esta ocorrência já gerou a ${atual.osCorretiva?.numero ?? "OS"}.`, 409);
    const numero = await proximoNumeroOs(tx, ator.empresaId);
    const criada = await tx.ordemServico.create({
      data: {
        empresaId: ator.empresaId, numero, clienteId: o.pmoc.clienteId, unidadeId, responsavelId: ator.usuarioId, criadoPorId: ator.usuarioId,
        prioridade: prioridadeDaGravidade(o.gravidade), status: "ABERTA", equipamentoId: equipamentoDaOs,
        descricao: descricaoParaGerar({ descricao: o.descricao, equipamento, plano: o.pmoc.nome }),
        // O prazo padrão do tipo de OS, como na OS aberta à mão
        prazoExecucao: prazoAoCriar({ dataAgendada: prep.execucao.dataAgendada, diasDoTipo: prep.execucao.prazoExecucaoDias }),
      },
      select: { id: true, numero: true },
    });
    // O vínculo ANTES de qualquer recálculo da OS: ela já nasce "da ocorrência" (não vira outra automática)
    await tx.pmocOcorrencia.update({ where: { id: o.id }, data: { osCorretivaId: criada.id, vistaEm: atual?.vistaEm ?? new Date() } });
    const atividadeId = await criarPrimeiraAtividade(tx, ator.empresaId, criada.id, prep.execucao);
    if (equipamentoDaOs) await tx.atividadeEquipamento.create({ data: { atividadeId, equipamentoId: equipamentoDaOs } });
    await tx.osHistorico.create({ data: { ordemServicoId: criada.id, usuarioId: ator.usuarioId, acao: "OS criada", detalhes: `Ordem de serviço ${numero} criada a partir de uma ocorrência do PMOC (${o.pmoc.nome}).`.slice(0, 1000) } });
    await registrarHistorico(tx, { pmocId: o.pmoc.id, usuarioId: ator.usuarioId, acao: ACAO_GEROU_OS, detalhes: `${numero} · ${equipamento}: ${o.descricao.replace(/\s+/g, " ")}`.slice(0, 400) });
    return criada;
  });
  // Central da OS: a 1ª atividade agendada com data já põe a OS em "Agendada" (como na abertura de toda OS)
  await sincronizarStatusOs(os.id, ator.empresaId, ator.usuarioId);
  return os;
}
