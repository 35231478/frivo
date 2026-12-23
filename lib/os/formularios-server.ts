/**
 * OS IGUAL AO FIELD, PARTE 3 (servidor): os formulários da OS para a aba Formulários e a contagem do selo da aba.
 * A regra de cada cartão está em lib/os/ficha/formularios-field.ts; aqui só se lê o banco.
 *
 * Lê o que a execução da atividade já monta (lib/execucao/dados › carregarExecucao: os itens congelados do checklist,
 * as respostas, as fotos e o formulário do equipamento), as respostas do formulário da atividade e o estado de cada
 * formulário na OS (Público ou Privado, arquivado). As atividades canceladas ficam de fora, como na conclusão.
 */

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { carregarExecucao } from "@/lib/execucao/dados";
import { variosLocais } from "@/lib/listagem/em-lotes";
import { linhaDaVisita, type EquipamentoDaVisita } from "@/lib/os/ficha/atendimento";
import {
  TIPO_CHECKLIST, chaveChecklist, chaveFormularioAtividade, chaveFormularioEquipamento, perguntaDoChecklist,
  perguntaDoFormulario, situacaoDoFormulario, somaDosPontos, type FormularioDaOs, type PerguntaDoFormulario, type Quem,
} from "@/lib/os/ficha/formularios-field";

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

/** Quem respondeu primeiro e quem mexeu por último (só quando foi depois: um minuto de folga) */
function autoria(linhas: { nome: string | null; em: Date; editadoEm?: Date }[]): { respondido: Quem | null; editado: Quem | null } {
  if (!linhas.length) return { respondido: null, editado: null };
  const primeira = linhas.reduce((a, b) => (b.em < a.em ? b : a));
  const ultima = linhas.reduce((a, b) => ((b.editadoEm ?? b.em) > (a.editadoEm ?? a.em) ? b : a));
  const ultimaEm = ultima.editadoEm ?? ultima.em;
  return {
    respondido: { nome: primeira.nome, em: iso(primeira.em) },
    editado: ultimaEm.getTime() - primeira.em.getTime() > 60_000 ? { nome: ultima.nome, em: iso(ultimaEm) } : null,
  };
}

function agrupar<T>(itens: T[], chave: (t: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const i of itens) { const k = chave(i); m.set(k, [...(m.get(k) ?? []), i]); }
  return m;
}

/**
 * Os formulários da OS, na ordem das atividades (e dos equipamentos de cada uma). `filtroAtividades`: o escopo de
 * quem olha (lib/tecnico/escopo › filtroEscopo) — o técnico em modo técnico vê só os das atividades dele.
 */
export async function formulariosDaOs(empresaId: string, osId: string, filtroAtividades: Prisma.AtividadeOsWhereInput = {}): Promise<FormularioDaOs[]> {
  const atividades = await prisma.atividadeOs.findMany({
    where: { ordemServicoId: osId, empresaId, status: { not: "CANCELADA" }, ...filtroAtividades },
    orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
    select: { id: true, titulo: true },
  });
  if (!atividades.length) return [];
  const ids = atividades.map((a) => a.id);
  const [estados, checklist, doEquipamento, daAtividade] = await Promise.all([
    prisma.osFormularioEstado.findMany({ where: { ordemServicoId: osId, empresaId }, select: { chave: true, privado: true, arquivadoEm: true } }),
    prisma.checklistResposta.findMany({
      where: { atividadeId: { in: ids }, empresaId },
      select: { atividadeId: true, equipamentoId: true, respondidoEm: true, atualizadoEm: true, respondidoPor: { select: { nome: true } } },
    }),
    prisma.respostaFormularioEquipamento.findMany({
      where: { atividadeId: { in: ids }, empresaId },
      select: { atividadeId: true, equipamentoId: true, formularioId: true, campoId: true, respondidoEm: true, respondidoPor: { select: { nome: true } }, campo: { select: { pontos: true } } },
    }),
    prisma.atividadeResposta.findMany({
      where: { atividadeId: { in: ids } },
      select: {
        atividadeId: true, campoId: true, resposta: true, arquivoUrl: true,
        formulario: { select: { id: true, nome: true } },
        campo: { select: { id: true, label: true, tipo: true, opcoes: true, pontos: true, ordem: true } },
      },
    }),
  ]);
  const estado = new Map(estados.map((e) => [e.chave, e]));
  const autoriaChecklist = agrupar(checklist, (r) => `${r.atividadeId}:${r.equipamentoId}`);
  const autoriaForm = agrupar(doEquipamento, (r) => `${r.atividadeId}:${r.equipamentoId}:${r.formularioId}`);
  const pontosDoCampo = new Map(doEquipamento.map((r) => [r.campoId, r.campo.pontos]));
  const formsDaAtividade = agrupar(daAtividade, (r) => `${r.atividadeId}:${r.formulario.id}`);

  const lista: FormularioDaOs[] = [];
  const cartao = (c: Omit<FormularioDaOs, "situacao" | "pontos" | "privado" | "arquivado">): FormularioDaOs => {
    const e = estado.get(c.chave);
    return { ...c, situacao: situacaoDoFormulario(c.perguntas), pontos: somaDosPontos(c.perguntas), privado: !!e?.privado, arquivado: !!e?.arquivadoEm };
  };

  for (const a of atividades) {
    const exec = await carregarExecucao(empresaId, osId, a.id);
    const comLocal = variosLocais((exec?.equipamentos ?? []).map((e) => e.equipamento.unidade));
    for (const e of exec?.equipamentos ?? []) {
      const v = linhaDaVisita(e as unknown as EquipamentoDaVisita, null, comLocal);
      const eqId = e.equipamento.id;
      const perguntas: PerguntaDoFormulario[] = e.itens.map((item) =>
        perguntaDoChecklist(item, e.respostas[item.id], e.fotos.filter((f) => f.itemId === item.id).map((f) => f.id)));
      const quem = autoria((autoriaChecklist.get(`${a.id}:${eqId}`) ?? []).map((r) => ({ nome: r.respondidoPor?.nome ?? null, em: r.respondidoEm, editadoEm: r.atualizadoEm })));
      lista.push(cartao({
        chave: chaveChecklist(a.id, eqId), origem: "checklist", tipo: TIPO_CHECKLIST, nome: v.sala, detalhe: [v.linha, a.titulo].filter(Boolean).join(" · "),
        atividade: { id: a.id, titulo: a.titulo }, equipamentoId: eqId, ...quem, perguntas,
      }));
      const f = e.formulario;
      if (f && Object.keys(f.respostas).length) {
        const perguntasForm = f.campos.map((c) => perguntaDoFormulario({ ...c, opcoes: (c as { opcoes?: unknown }).opcoes ?? null, pontos: pontosDoCampo.get(c.id) }, f.respostas[c.id]));
        const quemForm = autoria((autoriaForm.get(`${a.id}:${eqId}:${f.id}`) ?? []).map((r) => ({ nome: r.respondidoPor?.nome ?? null, em: r.respondidoEm })));
        lista.push(cartao({
          chave: chaveFormularioEquipamento(a.id, eqId, f.id), origem: "formulario_equipamento", tipo: f.nome, nome: v.sala,
          detalhe: [comLocal ? e.equipamento.unidade : null, f.nome, a.titulo].filter(Boolean).join(" · "), atividade: { id: a.id, titulo: a.titulo }, equipamentoId: eqId, ...quemForm, perguntas: perguntasForm,
        }));
      }
    }
    for (const [k, respostas] of formsDaAtividade) {
      if (!k.startsWith(`${a.id}:`)) continue;
      const form = respostas[0].formulario;
      const perguntas = [...respostas].sort((x, y) => x.campo.ordem - y.campo.ordem)
        .map((r) => perguntaDoFormulario(r.campo, { resposta: r.resposta, arquivoUrl: r.arquivoUrl }));
      lista.push(cartao({
        chave: chaveFormularioAtividade(a.id, form.id), origem: "formulario_atividade", tipo: form.nome, nome: form.nome, detalhe: a.titulo,
        atividade: { id: a.id, titulo: a.titulo }, equipamentoId: null, respondido: null, editado: null, perguntas,
      }));
    }
  }
  return lista;
}

/**
 * O número do selo da aba (sem montar as respostas): um checklist por equipamento atendido em cada atividade, mais
 * os formulários do equipamento e da atividade que têm resposta. É o mesmo que formulariosDaOs lista.
 */
export async function contarFormulariosDaOs(empresaId: string, osId: string, filtroAtividades: Prisma.AtividadeOsWhereInput = {}): Promise<number> {
  const daOs = { ordemServicoId: osId, empresaId, status: { not: "CANCELADA" as const }, ...filtroAtividades };
  const [equipamentos, doEquipamento, daAtividade] = await Promise.all([
    prisma.atividadeEquipamento.count({ where: { atividade: daOs } }),
    prisma.respostaFormularioEquipamento.groupBy({ by: ["atividadeId", "equipamentoId", "formularioId"], where: { empresaId, atividade: daOs } }),
    prisma.atividadeResposta.groupBy({ by: ["atividadeId", "formularioId"], where: { atividade: daOs } }),
  ]);
  return equipamentos + doEquipamento.length + daAtividade.length;
}
