/**
 * PROJETOS / OBRAS (D-62) — o teste de pressão e vácuo na OS da etapa: os equipamentos da obra entram na OS com o formulário
 * do teste, e as respostas vão para o termo de entrega. Nada de custo.
 */
import { prisma } from "@/lib/prisma";
import { chaveDiaBR } from "@/lib/fuso";
import { conferirVinculos } from "@/lib/os/continuidade-server";
import { configNumero } from "@/lib/formularios/perguntas";
import { FormularioInvalido, definirFormulariosDaAtividade, formulariosParaEscolher, semChecklistGeral } from "@/lib/formularios/da-atividade-server";
import { nomeDoEquipamento } from "@/lib/equipamento-descricao";
import { testesPorEquipamento, type TesteDoEquipamento, type TesteEntrada } from "@/lib/projetos/teste-pressao";
import { ErroProjeto, MSG_PROJETO_INATIVO, registrar, type QuemFez } from "@/lib/projetos/servidor";

export const MSG_OS_FECHADA_TESTE = "A OS já foi concluída ou cancelada.";
const FECHADAS = ["CONCLUIDA", "CANCELADA"];

/** A OS da obra e a atividade em aberto dela (a primeira) */
async function osDoTeste(empresaId: string, projetoId: string, vinculoId: string) {
  const v = await prisma.projetoOs.findFirst({
    where: { id: vinculoId, projetoId, empresaId, ordemServicoId: { not: null } },
    select: {
      projeto: { select: { ativo: true } },
      ordemServico: { select: { id: true, numero: true, status: true, atividades: { where: { status: { notIn: ["CONCLUIDA", "CANCELADA"] } }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }], take: 1, select: { id: true, equipamentos: { select: { equipamentoId: true } } } } } },
    },
  });
  if (!v?.ordemServico) throw new ErroProjeto(null, "OS não encontrada nesta obra. Atualize a página.", 404);
  if (!v.projeto.ativo) throw new ErroProjeto(null, MSG_PROJETO_INATIVO, 409);
  const atividade = v.ordemServico.atividades[0];
  if (!atividade || FECHADAS.includes(v.ordemServico.status)) throw new ErroProjeto(null, MSG_OS_FECHADA_TESTE, 409);
  return { os: v.ordemServico, atividade };
}

/** O que a janela mostra: os equipamentos ativos da obra (os que já estão na OS, marcados) e o formulário por tipo */
export async function carregarTeste(empresaId: string, projetoId: string, vinculoId: string) {
  const { os, atividade } = await osDoTeste(empresaId, projetoId, vinculoId);
  const [equipamentos, escolhidos] = await Promise.all([
    prisma.equipamento.findMany({
      where: { empresaId, projetoId, ativo: true }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
      select: { id: true, nome: true, tipo: true, marca: true, modelo: true, capacidade: true, patrimonio: true, setor: true, tipoEquipamentoId: true },
    }),
    prisma.atividadeFormulario.findMany({ where: { empresaId, atividadeId: atividade.id }, select: { tipoEquipamentoId: true, formularioId: true } }),
  ]);
  const naOs = new Set(atividade.equipamentos.map((e) => e.equipamentoId));
  const formularios = await formulariosParaEscolher(empresaId, [...new Set(equipamentos.map((e) => e.tipoEquipamentoId).filter((x): x is string => !!x))], "TESTE");
  const atual = new Map(escolhidos.map((x) => [x.tipoEquipamentoId, `f:${x.formularioId}`]));
  return {
    numero: os.numero,
    equipamentos: equipamentos.map((e) => ({ id: e.id, nome: nomeDoEquipamento(e), tag: e.patrimonio, setor: e.setor, tipoId: e.tipoEquipamentoId, naOs: naOs.has(e.id) })),
    formularios: { ...formularios, tipos: formularios.tipos.map((t) => { const v = atual.get(t.id); return v && formularios.opcoes.some((o) => o.valor === v) ? { ...t, sugestao: v } : t; }) },
  };
}
export type TesteTela = Awaited<ReturnType<typeof carregarTeste>>;

/** Põe os equipamentos na OS, com o formulário do teste de cada tipo. Repetir não duplica; quem já estava na OS fica. */
export async function salvarTeste(empresaId: string, projetoId: string, vinculoId: string, d: TesteEntrada, quem: QuemFez) {
  const { os, atividade } = await osDoTeste(empresaId, projetoId, vinculoId);
  const ids = [...new Set(d.equipamentoIds)];
  const equipamentos = await prisma.equipamento.findMany({ where: { id: { in: ids }, empresaId, projetoId, ativo: true }, select: { id: true, tipoEquipamentoId: true } });
  if (equipamentos.length !== ids.length) throw new ErroProjeto("equipamentoIds", "Equipamento não encontrado. Atualize a página.", 404);
  const ja = new Set(atividade.equipamentos.map((e) => e.equipamentoId));
  const novos = ids.filter((id) => !ja.has(id));
  const conf = await conferirVinculos(empresaId, os.id, atividade.id, novos);
  if (!conf.ok) throw new ErroProjeto("equipamentoIds", conf.erro, conf.status);
  try {
    await prisma.$transaction(async (tx) => {
      await tx.atividadeEquipamento.createMany({ data: novos.map((equipamentoId) => ({ atividadeId: atividade.id, equipamentoId })), skipDuplicates: true });
      await definirFormulariosDaAtividade(tx, { empresaId, usuarioId: quem.usuarioId }, atividade.id, d.formularios, equipamentos.flatMap((e) => (e.tipoEquipamentoId ? [e.tipoEquipamentoId] : [])), "TESTE");
      const detalhes = `${ids.length} ${ids.length === 1 ? "equipamento" : "equipamentos"} no teste de pressão e vácuo.`;
      await tx.osHistorico.create({ data: { ordemServicoId: os.id, usuarioId: quem.usuarioId, acao: "Teste de pressão e vácuo", detalhes } });
      await registrar(tx, empresaId, projetoId, quem, "TESTE_PRESSAO", `${os.numero}: ${detalhes}`);
    }, { timeout: 20_000 });
  } catch (e) {
    if (e instanceof FormularioInvalido) throw new ErroProjeto("formularios", e.message, 409);
    throw e;
  }
  await semChecklistGeral(empresaId, atividade.id);
  return { numero: os.numero, incluidos: novos.length };
}

/** As medidas do teste de cada equipamento, das OS desta obra que não foram canceladas (a do teste, a do start-up ou outra) */
export async function testesDosEquipamentos(empresaId: string, projetoId: string, ids: readonly string[]): Promise<Map<string, TesteDoEquipamento>> {
  if (!ids.length) return new Map();
  const l = await prisma.respostaFormularioEquipamento.findMany({
    where: {
      empresaId, equipamentoId: { in: [...ids] }, campo: { tipo: { in: ["NUMERO", "MEDICAO"] } },
      atividade: { empresaId, status: { not: "CANCELADA" }, ordemServico: { empresaId, status: { not: "CANCELADA" }, projetoVinculo: { projetoId } } },
    },
    orderBy: { respondidoEm: "asc" },
    select: { equipamentoId: true, resposta: true, respondidoEm: true, campo: { select: { label: true, opcoes: true } } },
  });
  return testesPorEquipamento(l.map((x) => ({ equipamentoId: x.equipamentoId, resposta: x.resposta, pergunta: x.campo.label, unidade: configNumero(x.campo.opcoes).unidade, dia: chaveDiaBR(x.respondidoEm) })));
}
