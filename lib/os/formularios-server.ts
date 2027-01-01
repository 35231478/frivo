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
import { carregarExecucoes } from "@/lib/execucao/dados";
import { formulariosDasAtividades as formulariosDoTipoOs } from "@/lib/formularios/tipo-os-server";
import { variosLocais } from "@/lib/listagem/em-lotes";
import { linhaDaVisita, type EquipamentoDaVisita } from "@/lib/os/ficha/atendimento";
import {
  TIPO_CHECKLIST, chaveChecklist, chaveFormularioAtividade, chaveFormularioEquipamento, perguntaDoChecklist,
  perguntaDoFormulario, perguntasVisiveis, situacaoDoFormulario, somaDosPontos, type FormularioDaOs, type PerguntaDoFormulario, type Quem,
} from "@/lib/os/ficha/formularios-field";
import { travaDaEdicao, type EditorDoCampo, type EditorDoItem } from "@/lib/os/ficha/formularios-editar";
import { ehCalculada, grandezaDoItem, textoFaixa } from "@/lib/checklist/faixas";
import { MAX_FOTOS_EQUIPAMENTO_ATIVIDADE } from "@/lib/checklist/tipo";
import { camposVisiveis, condicaoDoCampo } from "@/lib/formularios/perguntas";
import type { CampoFormularioTela } from "@/lib/execucao/dados";
import type { ItemExecucao, RespostaItem } from "@/lib/execucao/pendencias";

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

/** Quem respondeu primeiro e quem mexeu por último (só quando foi depois: um minuto de folga) */
function autoria(linhas: { nome: string | null; em: Date; editadoEm?: Date; editadoPor?: string | null }[]): { respondido: Quem | null; editado: Quem | null } {
  if (!linhas.length) return { respondido: null, editado: null };
  const primeira = linhas.reduce((a, b) => (b.em < a.em ? b : a));
  const ultima = linhas.reduce((a, b) => ((b.editadoEm ?? b.em) > (a.editadoEm ?? a.em) ? b : a));
  const ultimaEm = ultima.editadoEm ?? ultima.em;
  return {
    respondido: { nome: primeira.nome, em: iso(primeira.em) },
    editado: ultimaEm.getTime() - primeira.em.getTime() > 60_000 ? { nome: ultima.editadoPor ?? ultima.nome, em: iso(ultimaEm) } : null,
  };
}

function agrupar<T>(itens: T[], chave: (t: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const i of itens) { const k = chave(i); m.set(k, [...(m.get(k) ?? []), i]); }
  return m;
}

const editorDoItem = (i: ItemExecucao, r: RespostaItem | undefined): EditorDoItem => {
  const faixa = textoFaixa(i.valorMin == null && i.valorMax == null ? null : { min: i.valorMin ?? null, max: i.valorMax ?? null }, i.unidade);
  return {
    de: "item", tipo: i.tipoResposta, status: r?.status ?? null, valor: r?.valor ?? null, unidade: r?.unidade ?? i.unidade, observacao: r?.observacao ?? null,
    calculada: ehCalculada(grandezaDoItem(i)), pedirObservacao: i.pedirObservacao, pedirFoto: i.pedirFoto, esperado: faixa ? `Esperado: ${faixa}` : null,
  };
};
const editorDoCampo = (c: CampoFormularioTela, r: { resposta: string | null; arquivoUrl: string | null } | undefined): EditorDoCampo => ({
  de: "campo", tipo: c.tipo, opcoes: c.opcoes ?? null, descricao: c.descricao ?? null, obrigatorio: c.obrigatorio, condicao: c.condicao ?? null,
  resposta: r?.resposta ?? null, arquivoUrl: r?.arquivoUrl ?? null,
});

/**
 * Os formulários da OS, na ordem das atividades (e dos equipamentos de cada uma). `filtroAtividades`: o escopo de
 * quem olha (lib/tecnico/escopo › filtroEscopo) — o técnico em modo técnico vê só os das atividades dele.
 */
export async function formulariosDaOs(empresaId: string, osId: string, filtroAtividades: Prisma.AtividadeOsWhereInput = {}): Promise<FormularioDaOs[]> {
  const atividades = await prisma.atividadeOs.findMany({
    where: { ordemServicoId: osId, empresaId, status: { not: "CANCELADA" }, ...filtroAtividades },
    orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
    select: { id: true, titulo: true, status: true, tipoOsId: true, concluidaEm: true, ordemServico: { select: { status: true } } },
  });
  if (!atividades.length) return [];
  const ids = atividades.map((a) => a.id);
  const [estados, checklist, doEquipamento, daAtividade, noModeloNovo] = await Promise.all([
    prisma.osFormularioEstado.findMany({ where: { ordemServicoId: osId, empresaId }, select: { chave: true, privado: true, arquivadoEm: true } }),
    prisma.checklistResposta.findMany({
      where: { atividadeId: { in: ids }, empresaId },
      select: { atividadeId: true, equipamentoId: true, criadoEm: true, respondidoEm: true, atualizadoEm: true, primeiroPorId: true, respondidoPor: { select: { nome: true } } },
    }),
    prisma.respostaFormularioEquipamento.findMany({
      where: { atividadeId: { in: ids }, empresaId },
      select: { atividadeId: true, equipamentoId: true, formularioId: true, campoId: true, respondidoEm: true, respondidoPor: { select: { nome: true } }, formulario: { select: { visibilidade: true } } },
    }),
    prisma.atividadeResposta.findMany({
      where: { atividadeId: { in: ids } },
      select: {
        atividadeId: true, campoId: true, resposta: true, arquivoUrl: true, respondidoEm: true, respondidoPorId: true,
        formulario: { select: { id: true, nome: true, visibilidade: true } },
        campo: { select: { id: true, label: true, tipo: true, opcoes: true, pontos: true, ordem: true } },
      },
    }),
    // Quem gravou a resposta por último e quando ela nasceu: a tabela de hoje guarda só o técnico da atividade
    prisma.formularioResposta.findMany({
      where: { preenchimento: { empresaId, atividadeId: { in: ids } }, respondidoPorId: { not: null } },
      select: { campoId: true, criadoEm: true, respondidoPor: { select: { nome: true } }, preenchimento: { select: { atividadeId: true, equipamentoId: true } } },
    }),
  ]);
  const estado = new Map(estados.map((e) => [e.chave, e]));
  // Todas as visitas de uma vez: a OS com 20 visitas lê o mesmo que a de uma
  const execucoes = await carregarExecucoes(empresaId, osId, ids);
  // Quem respondeu primeiro, quando outra pessoa corrigiu depois
  const primeiroIds = [...new Set([...checklist.flatMap((r) => r.primeiroPorId ?? []), ...daAtividade.flatMap((r) => r.respondidoPorId ?? [])])];
  const primeiros = new Map(primeiroIds.length
    ? (await prisma.usuario.findMany({ where: { id: { in: primeiroIds }, empresaId }, select: { id: true, nome: true } })).map((u) => [u.id, u.nome]) : []);
  const autoriaChecklist = agrupar(checklist, (r) => `${r.atividadeId}:${r.equipamentoId}`);
  const autoriaForm = agrupar(doEquipamento, (r) => `${r.atividadeId}:${r.equipamentoId}:${r.formularioId}`);
  const gravadaPor = new Map(noModeloNovo.map((r) => [`${r.preenchimento.atividadeId}:${r.preenchimento.equipamentoId}:${r.campoId}`, r]));
  // As perguntas dos formulários respondidos e dos ligados: os pontos de todas (também as sem resposta: dá para responder aqui)
  const formularioIds = [...new Set(doEquipamento.map((r) => r.formularioId))];
  const comPerguntas = [...new Set([...formularioIds, ...[...execucoes.values()].flatMap((x) => (x?.equipamentos ?? []).flatMap((e) => e.formulario?.id ?? []))])];
  const comPontos = comPerguntas.length ? await prisma.formularioCampo.findMany({
    where: { formularioId: { in: comPerguntas }, formulario: { empresaId } }, orderBy: { ordem: "asc" },
    select: {
      id: true, formularioId: true, label: true, descricao: true, tipo: true, obrigatorio: true, ordem: true, opcoes: true, ativo: true, pontos: true,
      condicoes: { select: { campoOrigemId: true, operador: true, valor: true } }, formulario: { select: { nome: true, avaliado: true, visibilidade: true } },
    },
  }) : [];
  // Os pontos só valem no "Formulário avaliado", como no relatório de pontuação; desligado, ficam gravados e não aparecem
  const pontosDoCampo = new Map(comPontos.map((c) => [c.id, c.formulario.avaliado ? c.pontos : null]));
  const formsDaAtividade = agrupar(daAtividade, (r) => `${r.atividadeId}:${r.formulario.id}`);
  // "Visibilidade: Interno" no cadastro do formulário vale por cima do que está marcado na OS
  const internos = new Set([...comPontos.map((c) => ({ id: c.formularioId, v: c.formulario.visibilidade })), ...daAtividade.map((r) => ({ id: r.formulario.id, v: r.formulario.visibilidade }))].flatMap((r) => (r.v === "INTERNO" ? r.id : [])));

  const lista: FormularioDaOs[] = [];
  // Os formulários do tipo de OS (uma vez por atividade): aparecem também sem resposta, antes dos equipamentos
  // (a execução de cada visita já os traz)
  const doTipo = new Map(atividades.map((a) => [a.id, execucoes.get(a.id)?.formulariosAtividade ?? []]));
  const idsDoTipo = [...new Set([...doTipo.values()].flat().map((f) => f.id))];
  const cadastroDoTipo = idsDoTipo.length ? await prisma.formularioTemplate.findMany({ where: { empresaId, id: { in: idsDoTipo } }, select: { id: true, visibilidade: true, avaliado: true, campos: { select: { id: true, pontos: true } } } }) : [];
  for (const f of cadastroDoTipo) {
    if (f.visibilidade === "INTERNO") internos.add(f.id);
    for (const c of f.campos) pontosDoCampo.set(c.id, f.avaliado ? c.pontos : null);
  }
  const statusDe = new Map(atividades.map((a) => [a.id, a]));
  const cartao = (c: Omit<FormularioDaOs, "situacao" | "pontos" | "privado" | "interno" | "arquivado" | "editavel" | "motivoTravado">, atendido = false): FormularioDaOs => {
    const e = estado.get(c.chave);
    // a chave termina no id do formulário (menos a do checklist, que não tem formulário)
    const interno = c.origem !== "checklist" && internos.has(c.chave.slice(c.chave.lastIndexOf(":") + 1));
    const a = statusDe.get(c.atividade.id)!;
    const motivoTravado = travaDaEdicao(c, a.status, a.ordemServico.status);
    return { ...c, editavel: !motivoTravado, motivoTravado, situacao: situacaoDoFormulario(c.perguntas, atendido), pontos: somaDosPontos(perguntasVisiveis(c.perguntas)), privado: interno || !!e?.privado, ...(interno && { interno }), arquivado: !!e?.arquivadoEm };
  };

  // O respondido que perdeu o vínculo (ou foi trocado) continua na OS: as respostas de todos eles, numa leitura só
  const foraDoVinculoDe = (atividadeId: string, eqId: string, doCartao?: string) => formularioIds.filter((fid) => fid !== doCartao && autoriaForm.has(`${atividadeId}:${eqId}:${fid}`));
  const fora = [...execucoes].flatMap(([id, x]) => x.equipamentos.flatMap((e) => foraDoVinculoDe(id, e.equipamento.id, e.formulario?.id).map((formularioId) => ({ atividadeId: id, formularioId }))));
  const valoresFora = agrupar(fora.length ? await prisma.respostaFormularioEquipamento.findMany({
    where: { empresaId, atividadeId: { in: [...new Set(fora.map((x) => x.atividadeId))] }, formularioId: { in: [...new Set(fora.map((x) => x.formularioId))] } },
    select: { atividadeId: true, equipamentoId: true, formularioId: true, campoId: true, resposta: true, arquivoUrl: true },
  }) : [], (r) => `${r.atividadeId}:${r.equipamentoId}:${r.formularioId}`);

  for (const a of atividades) {
    const exec = execucoes.get(a.id);
    for (const f of doTipo.get(a.id) ?? []) {
      const chave = chaveFormularioAtividade(a.id, f.id);
      const aparecem = new Set(camposVisiveis(f.campos, f.respostas).map((c) => c.id));
      const perguntas = f.campos.map((c, i): PerguntaDoFormulario => ({
        ...perguntaDoFormulario({ ...c, opcoes: c.opcoes ?? null, pontos: pontosDoCampo.get(c.id) }, f.respostas[c.id]),
        numero: i + 1, editor: editorDoCampo(c, f.respostas[c.id]), ...(!aparecem.has(c.id) && { oculta: true }),
      }));
      // A resposta da versão anterior não guardou quem nem quando
      const quem = autoria((formsDaAtividade.get(`${a.id}:${f.id}`) ?? []).flatMap((r) => (r.respondidoEm ? [{ nome: (r.respondidoPorId && primeiros.get(r.respondidoPorId)) || null, em: r.respondidoEm }] : [])));
      lista.push(cartao({
        chave, origem: "formulario_atividade", doTipoOs: true, tipo: f.nome, nome: f.nome, detalhe: a.titulo,
        atividade: { id: a.id, titulo: a.titulo }, equipamentoId: null, ...quem, perguntas,
      }));
    }
    const comLocal = variosLocais((exec?.equipamentos ?? []).map((e) => e.equipamento.unidade));
    for (const e of exec?.equipamentos ?? []) {
      const v = linhaDaVisita(e as unknown as EquipamentoDaVisita, null, comLocal);
      const eqId = e.equipamento.id;
      const f = e.formulario;
      const foraDoVinculo = foraDoVinculoDe(a.id, eqId, f?.id);
      // Sem checklist, o cartão do equipamento é o próprio formulário (com as fotos do equipamento): nada de cartão vazio
      const oFormularioEhOCartao = !e.itens.length && (!!f || foraDoVinculo.length > 0);
      let fotosDoEquipamento: Pick<FormularioDaOs, "fotosGerais" | "fotosRestantes"> | null = {
        fotosGerais: e.fotos.filter((x) => !x.itemId).map((x) => x.id), fotosRestantes: Math.max(0, MAX_FOTOS_EQUIPAMENTO_ATIVIDADE - e.fotos.length),
      };
      const perguntas: PerguntaDoFormulario[] = e.itens.map((item) =>
        ({ ...perguntaDoChecklist(item, e.respostas[item.id], e.fotos.filter((f) => f.itemId === item.id).map((f) => f.id)), editor: editorDoItem(item, e.respostas[item.id]) }));
      const quem = autoria((autoriaChecklist.get(`${a.id}:${eqId}`) ?? []).map((r) => ({
        nome: (r.primeiroPorId && primeiros.get(r.primeiroPorId)) || (r.respondidoPor?.nome ?? null),
        em: r.criadoEm < r.respondidoEm ? r.criadoEm : r.respondidoEm, editadoEm: r.atualizadoEm, editadoPor: r.respondidoPor?.nome ?? null,
      })));
      if (!oFormularioEhOCartao) lista.push(cartao({
        chave: chaveChecklist(a.id, eqId), origem: "checklist", tipo: TIPO_CHECKLIST, nome: v.sala, detalhe: [v.linha, a.titulo].filter(Boolean).join(" · "),
        atividade: { id: a.id, titulo: a.titulo }, equipamentoId: eqId, ...quem, perguntas, ...fotosDoEquipamento,
      }, e.feito && e.completo));
      const cartaoDoFormulario = (fid: string, nome: string, campos: CampoFormularioTela[], respostas: Record<string, { resposta: string | null; arquivoUrl: string | null }>) => {
        // A condicional que não se aplica não aparece nem conta, e as outras guardam o número do formulário
        const aparecem = new Set(camposVisiveis(campos, respostas).map((c) => c.id));
        const perguntasForm = campos.map((c, i): PerguntaDoFormulario => ({
          ...perguntaDoFormulario({ ...c, opcoes: c.opcoes ?? null, pontos: pontosDoCampo.get(c.id) }, respostas[c.id]),
          numero: i + 1, editor: editorDoCampo(c, respostas[c.id]), ...(!aparecem.has(c.id) && { oculta: true }),
        }));
        const quemForm = autoria((autoriaForm.get(`${a.id}:${eqId}:${fid}`) ?? []).map((r) => {
          const nova = gravadaPor.get(`${a.id}:${eqId}:${r.campoId}`);
          const nasceu = nova && nova.criadoEm < r.respondidoEm ? nova.criadoEm : r.respondidoEm;
          const quemGravou = nova?.respondidoPor?.nome ?? null;
          return { nome: r.respondidoPor?.nome ?? quemGravou, em: nasceu, editadoEm: r.respondidoEm, editadoPor: quemGravou };
        }));
        lista.push(cartao({
          chave: chaveFormularioEquipamento(a.id, eqId, fid), origem: "formulario_equipamento", tipo: nome, nome: v.sala,
          detalhe: [comLocal ? e.equipamento.unidade : null, nome, a.titulo].filter(Boolean).join(" · "), atividade: { id: a.id, titulo: a.titulo }, equipamentoId: eqId, ...quemForm, perguntas: perguntasForm,
          ...(oFormularioEhOCartao && fotosDoEquipamento),
        }));
        // As fotos do equipamento aparecem uma vez, no primeiro cartão dele
        fotosDoEquipamento = null;
      };
      if (f && (oFormularioEhOCartao || Object.keys(f.respostas).length)) cartaoDoFormulario(f.id, f.nome, f.campos, f.respostas);
      for (const fid of foraDoVinculo) {
        const respondidas = new Map(autoriaForm.get(`${a.id}:${eqId}:${fid}`)!.map((r) => [r.campoId, r]));
        const campos = comPontos.filter((c) => c.formularioId === fid && (c.ativo || respondidas.has(c.id)));
        const valores = valoresFora.get(`${a.id}:${eqId}:${fid}`) ?? [];
        cartaoDoFormulario(fid, campos[0]?.formulario.nome ?? "Formulário",
          campos.map(({ condicoes, formulario: _f, formularioId: _i, pontos: _p, ...c }) => ({ ...c, condicao: condicaoDoCampo({ condicoes }) })),
          Object.fromEntries(valores.map((r) => [r.campoId, { resposta: r.resposta, arquivoUrl: r.arquivoUrl }])));
      }
    }
    for (const [k, respostas] of formsDaAtividade) {
      if (!k.startsWith(`${a.id}:`)) continue;
      const form = respostas[0].formulario;
      if (doTipo.get(a.id)?.some((f) => f.id === form.id)) continue;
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

/** Os da atividade: os respondidos e os do tipo de OS, também sem resposta (atividade:formulário, sem repetir) */
async function formulariosDasAtividades(empresaId: string, daOs: Prisma.AtividadeOsWhereInput): Promise<string[]> {
  const [respondidos, atividades] = await Promise.all([
    prisma.atividadeResposta.groupBy({ by: ["atividadeId", "formularioId"], where: { atividade: daOs } }),
    prisma.atividadeOs.findMany({ where: { ...daOs, tipoOs: { formulariosVinculos: { some: { alvo: "TIPO_OS" } } } }, select: { id: true, tipoOsId: true, status: true, concluidaEm: true } }),
  ]);
  const doTipo = [...(await formulariosDoTipoOs(empresaId, atividades))].flatMap(([id, fs]) => fs.map((f) => `${id}:${f.id}`));
  return [...new Set([...respondidos.map((r) => `${r.atividadeId}:${r.formularioId}`), ...doTipo])];
}

/**
 * O número do selo da aba (sem montar as respostas): um cartão por equipamento atendido em cada atividade (o checklist
 * ou, sem checklist, o formulário), mais os formulários com resposta do equipamento e da atividade. É o mesmo que
 * formulariosDaOs lista.
 */
export async function contarFormulariosDaOs(empresaId: string, osId: string, filtroAtividades: Prisma.AtividadeOsWhereInput = {}): Promise<number> {
  const daOs = { ordemServicoId: osId, empresaId, status: { not: "CANCELADA" as const }, ...filtroAtividades };
  const [equipamentos, doEquipamento, daAtividade] = await Promise.all([
    prisma.atividadeEquipamento.count({ where: { atividade: daOs } }),
    prisma.respostaFormularioEquipamento.groupBy({ by: ["atividadeId", "equipamentoId", "formularioId"], where: { empresaId, atividade: daOs } }),
    formulariosDasAtividades(empresaId, daOs),
  ]);
  const cartoes = equipamentos + doEquipamento.length + daAtividade.length;
  if (!doEquipamento.length) return cartoes;
  // O equipamento sem checklist e com formulário respondido tem um cartão só, não dois
  const comResposta = [...new Set(doEquipamento.map((r) => r.atividadeId))];
  const execucoes = [...(await carregarExecucoes(empresaId, osId, comResposta)).values()];
  const responderam = new Set(doEquipamento.map((r) => `${r.atividadeId}:${r.equipamentoId}`));
  const umSo = execucoes.reduce((n, x) => n + x.equipamentos.filter((e) => !e.itens.length && responderam.has(`${x.atividade.id}:${e.equipamento.id}`)).length, 0);
  return cartoes - umSo;
}
