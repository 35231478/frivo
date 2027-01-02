/**
 * Execução da OS por EQUIPAMENTO — carga do servidor. Para uma atividade: os equipamentos vinculados
 * e, de CADA um, o checklist do tipo dele (itens ativos + os já respondidos que saíram do checklist),
 * as respostas, as fotos (só os ids — a imagem é servida à parte), a observação e o formulário do
 * tipo (tipo de OS × tipo de equipamento), com o que falta para concluir.
 * A empresa SEMPRE vem da sessão de quem chama.
 */
import { itemNaFaixaDoEquipamento } from "@/lib/equipamento/temperatura";
import { observacaoDestaVisita } from "@/lib/pausas/regras";
import { variosLocais } from "@/lib/listagem/em-lotes";
import { conferirConcluidas } from "@/lib/execucao/checklist-mudou";
import { avisaNaoAtendidosDoTipo } from "@/lib/tecnico/conferir-conclusao";
import type { Prisma } from "@prisma/client";
import { SELECT_CONDICOES } from "@/lib/formularios/condicoes-server";
import { condicaoDoCampo, type CondicaoPergunta } from "@/lib/formularios/perguntas";
import { itensDoLado } from "@/lib/checklist/lado-unidade";
import { ladosDosEquipamentos } from "@/lib/checklist/lado-unidade-server";
import { modelosDasAtividades } from "@/lib/checklist/modelos-server";
import { itensDosChecklists, itensNaConclusao, respostasComAudio, respostasDoChecklist } from "@/lib/formularios/checklist-novo";
import { prisma } from "@/lib/prisma";
import { lerPorPartes } from "@/lib/ler-por-partes";
import { comFormularios, modeloNovoAtivo, respostasEquipamentoDasAtividades } from "@/lib/formularios/modelo-novo";
import { vinculosDasAtividades } from "@/lib/formularios/da-atividade-server";
import { formulariosDasAtividades, type FormularioDaAtividadeCarregado } from "@/lib/formularios/tipo-os-server";
import { fotosGeraisPorAtividade } from "@/lib/execucao/fotos-gerais-server";
import { itensDoPerfil, perfilDoTipoOs, type PerfilTipoOs } from "@/lib/os/perfil-tipo-os";
import { tipoConformeModelo } from "@/lib/relatorio-os/modelo-empresa";
import { modeloDoRelatorio } from "@/lib/relatorio-os/modelo-server";
import { SELECT_FOTOS_MINIMAS, fotosMinimasDoTipo, type FotosMinimas } from "@/lib/tecnico/fotos-minimas";
import { tipoDoItem } from "@/lib/checklist/tipo";
import { situacaoValida, type SituacaoEquipamento } from "@/lib/relatorio-os/situacao";
import { temModulo } from "@/lib/modulos/servidor";
import { textoPortaoConsumo } from "@/lib/estoque/separacao";
import { paraSeparavel } from "@/lib/estoque/separacao-server";
import { ambienteEquipamento, descricaoEquipamento, fabricanteModelo } from "@/lib/equipamento-descricao";
import { externaDoCadastro } from "@/lib/equipamento-externa";
import {
  completo, faltasEquipamento, mensagemFaltaFormularios, paraPendencia, verificarConclusao, textoDispensa, MSG_SEM_EQUIPAMENTO, MSG_SAIDAS_SEM_EQUIPAMENTO,
  type DispensaEquipamento, type EquipamentoParaPendencia, type FaltasEquipamento, type FormularioExecucao, type ItemExecucao, type RespostaItem, type ResultadoConclusao, type StatusItem,
} from "@/lib/execucao/pendencias";

export const STATUS_BLOQUEADOS = ["CONCLUIDA", "CANCELADA"];

export const SELECT_EQUIP_EXECUCAO = {
  id: true, nome: true, tipo: true, marca: true, modelo: true, capacidade: true, localizacao: true, setor: true,
  patrimonio: true, numeroSerie: true, ativo: true, tipoEquipamentoId: true, garantiaAte: true,
  tipoEquipamento: { select: { id: true, nome: true } }, unidade: { select: { nome: true, clienteId: true } },
  // Projetos O-5 (PR C): a obra que instalou o equipamento (a garantia da obra ao lado dele na OS)
  projeto: { select: { id: true, numero: true } },
  // T3 (17, campo 05/12): a unidade externa (split 1 para 1) e a condensadora a que ele está ligado (multi-split/VRF)
  externaMarca: true, externaModelo: true, externaNumeroSerie: true, externaLocal: true, ligadaAId: true,
  // Item 12 (A30+A31): a capacidade, o fluido e a tensão da externa (as fotos vão à parte: só os endereços)
  externaCapacidade: true, externaFluido: true, externaTensao: true,
  // Câmara fria: a faixa de temperatura do cadastro entra nas medições da temperatura interna
  temperaturaMin: true, temperaturaMax: true,
} as const;

type EquipBanco = {
  id: string; nome: string | null; tipo: string; marca: string; modelo: string; capacidade: string | null;
  localizacao: string | null; setor: string | null; patrimonio: string | null; numeroSerie: string | null; ativo: boolean;
  tipoEquipamentoId: string | null; tipoEquipamento: { id: string; nome: string } | null; unidade: { nome: string; clienteId: string } | null;
  /** Fim da garantia do equipamento (cadastro); ausente nos selects antigos */
  garantiaAte?: Date | null;
  /** A obra que instalou o equipamento; ausente nos selects antigos */
  projeto?: { id: string; numero: string } | null;
  /** A unidade externa e a ligação; ausentes nos selects antigos */
  externaMarca?: string | null; externaModelo?: string | null; externaNumeroSerie?: string | null; externaLocal?: string | null;
  externaCapacidade?: string | null; externaFluido?: string | null; externaTensao?: string | null;
  ligadaAId?: string | null;
  temperaturaMin?: number | null; temperaturaMax?: number | null;
};

/** Como o equipamento aparece na execução (o mesmo critério do relatório da OS). */
export function apresentarEquipamento(e: EquipBanco) {
  const amb = ambienteEquipamento(e, null);
  return {
    id: e.id,
    titulo: (e.nome ?? "").trim() || descricaoEquipamento(e),
    descricao: descricaoEquipamento(e),
    fabricante: fabricanteModelo(e),
    tag: (e.patrimonio ?? "").trim() || null,
    numeroSerie: (e.numeroSerie ?? "").trim() || null,
    local: [amb.principal, amb.complemento].filter(Boolean).join(" · ") || null,
    unidade: e.unidade?.nome ?? null,
    ativo: e.ativo,
    tipo: e.tipoEquipamento,
    /** T3 (7, campo 05/12): a marca na lista e no topo do equipamento; a ficha em leitura mostra o resto */
    marca: (e.marca ?? "").trim() || null,
    modelo: (e.modelo ?? "").trim() || null,
    capacidade: (e.capacidade ?? "").trim() || null,
    setor: (e.setor ?? "").trim() || null,
    ambiente: (e.localizacao ?? "").trim() || null,
    /** Tipo do sistema (enum): o app reconhece a condensadora (lib/equipamento-externa › ehUnidadeExterna) */
    tipoChave: e.tipo,
    /** T3 (17): a unidade externa (split 1 para 1) e a condensadora a que ele está ligado (multi-split/VRF) */
    externa: externaDoCadastro(e),
    ligadaAId: e.ligadaAId ?? null,
    /** Até quando o equipamento está em garantia (o app mostra "Em garantia até …"); null = sem garantia cadastrada */
    garantiaAte: e.garantiaAte ? e.garantiaAte.toISOString() : null,
    /** Projetos O-5 (PR C): a obra que instalou (a OS mostra "Obra OBR-N" e a garantia ao lado do equipamento) */
    obra: e.projeto ? { id: e.projeto.id, numero: e.projeto.numero } : null,
  };
}

/** Resposta como a tela recebe: + o id da resposta quando tem áudio (servido à parte) */
export type RespostaTela = RespostaItem & { audioId: string | null };
export interface FotoExecucao {
  id: string; itemId: string | null; momento: "ANTES" | "DEPOIS" | null; clientId: string | null; criadoEm: Date; /** D4: a legenda escrita (null = a do sistema) */ legenda?: string | null;
  /** Quem tirou (N8: no app, só ele apaga — o retrato do app troca por `podeMexer`) */
  criadoPorId?: string | null;
  /** Item 9 (A33): a foto do problema da situação; ausente = não é */
  problema?: boolean;
}
export interface ServicoAdicionalTela {
  id: string; clientId: string | null; descricao: string; equipamentoId: string | null;
  statusCobranca: "A_AVALIAR" | "COBRAR" | "NAO_COBRAR";
  fotos: { id: string; clientId: string | null; criadoPorId?: string | null }[];
  criadoPor: string | null; criadoEm: Date;
  /** Quem lançou (N10: no app, ele ou o líder — o retrato do app troca por `podeMexer`) */
  criadoPorId?: string | null;
}

/** Fotos do serviço (galeria da OS) tiradas nesta atividade: equipamento da OS ou Geral (null) + legenda */
export interface FotoServicoTela {
  id: string; clientId: string | null; equipamentoId: string | null; legenda: string | null;
  /** T2 (20): "GALERIA" = escolhida da galeria do celular (null = câmera) e a data original */
  origem: string | null; tiradaEm: Date | null;
  /** Quem tirou (N10: no app, ele ou o líder — o retrato do app troca por `podeMexer`) */
  criadoPorId?: string | null; criadoPor?: string | null;
}

export type CampoFormularioTela = {
  id: string; label: string; descricao?: string | null; tipo: string; obrigatorio: boolean; ordem: number; opcoes: unknown; ativo: boolean;
  /** Só aparece quando a resposta de outra pergunta atende (modelo único) */
  condicao?: CondicaoPergunta | null;
};
export interface EquipamentoExecucao {
  vinculoId: string;
  feito: boolean;
  observacao: string | null;
  equipamento: ReturnType<typeof apresentarEquipamento>;
  itens: (ItemExecucao & { ordem: number })[];
  respostas: Record<string, RespostaTela>;
  fotos: FotoExecucao[];
  formulario: (FormularioExecucao & { campos: CampoFormularioTela[] }) | null;
  faltas: FaltasEquipamento;
  completo: boolean;
  /**
   * A situação informada (Normal / Atenção / Parado) e o que o equipamento precisa, como o relatório lê
   * (atividade_equipamentos): o resumo do Concluir no app monta com eles, no aparelho. null = não informada
   */
  situacao?: SituacaoEquipamento | null;
  necessidade?: string | null;
  /** Item 9 (A33): há áudio do "O que está acontecendo"; ausente = não */
  situacaoAudio?: boolean;
  /** A1: o toque "Iniciar limpeza" no app; ausente = não tocado (a câmera do app decide pelas fotos) */
  limpezaIniciadaEm?: Date | null;
}
export interface Execucao {
  /**
   * T2 (13): o tipo de OS leva o perfil do app (abas do equipamento, aba Materiais, checklist geral). `modeloRelatorio`:
   * o modelo do relatório (a palavra da linha de totais do resumo do Concluir: "vistoriados"), como o relatório lê
   */
  atividade: {
    id: string; titulo: string; status: string; tipoOs: ({ id: string; nome: string; cor: string; modeloRelatorio?: string | null; materiaisAoConcluir?: string | null; /** Item 16 (2ª rodada) */ fotosMinimas?: FotosMinimas; /** Menos toques (22/12) */ avisarNaoAtendidos?: boolean } & PerfilTipoOs) | null;
    /** G12 (teste de campo de 19/12): a concluída diz no topo do app quando terminou e o resumo. Só na CONCLUIDA */
    concluidaEm?: Date | string | null; resumo?: string | null;
    /** OS reaberta: o resumo que o técnico já tinha escrito ao concluir (o Concluir começa por ele). Só na não concluída */
    resumoAnterior?: string | null;
  };
  os: { id: string; numero: string; status: string; clienteId: string; unidadeId: string | null };
  /** Atividade concluída/cancelada: só leitura (reabra para editar) */
  bloqueada: boolean;
  equipamentos: EquipamentoExecucao[];
  /** Serviços a mais pedidos na visita (mesma OS, mesmo relatório, destacados como "Adicional") */
  adicionais: ServicoAdicionalTela[];
  /** Fotos do serviço tiradas nesta atividade (fora do checklist), com a referência e a legenda */
  fotosServico: FotoServicoTela[];
  /** T2: fotos gerais que o app enviou nas outras atividades desta OS (o limite de fotos gerais é por OS) */
  fotosGeraisOutras: number;
  conclusao: ResultadoConclusao;
  /** Saída da exigência de equipamento desta atividade (a tela e o app recalculam a conclusão com ela) */
  dispensaEquipamento: DispensaEquipamento | null;
  /** Os formulários do tipo de OS, respondidos uma vez por atividade; ausente = o tipo não tem */
  formulariosAtividade?: FormularioDaAtividadeCarregado[];
}

/**
 * A atividade pode concluir sem equipamento atendido? Nesta ordem: a empresa não usa o módulo
 * Equipamentos; a atividade não tem tipo de OS (o equipamento só é obrigatório quando o TIPO exige —
 * decisão "Pronto pra janeiro 2"); o tipo de OS dela não exige equipamento; a OS é recorrente de contrato e não tem
 * equipamento vinculado em nenhuma atividade; a OS tem a exceção justificada. null = a trava vale.
 *
 * A primeira saída é a degradação graciosa do módulo: sem Equipamentos não há o que vincular, e
 * concluir a OS é do NÚCLEO — travar por um módulo opcional desligado deixaria a OS sem saída.
 */
export async function dispensaDaAtividade(
  empresaId: string, osId: string,
  a: { tipoOs: { nome: string; exigeEquipamento: boolean } | null },
  os: { origem: string; semEquipamentoMotivo: string | null },
  temVinculado: () => Promise<boolean> = () => temEquipamentoVinculado(empresaId, osId),
): Promise<DispensaEquipamento | null> {
  if (!(await temModulo(empresaId, "equipamentos"))) return { motivo: "MODULO", texto: textoDispensa("MODULO") };
  if (!a.tipoOs) return { motivo: "SEM_TIPO", texto: textoDispensa("SEM_TIPO") };
  if (a.tipoOs?.exigeEquipamento === false) return { motivo: "TIPO", texto: textoDispensa("TIPO", a.tipoOs.nome) };
  if (os.origem === "RECORRENTE" && !(await temVinculado()))
    return { motivo: "RECORRENTE", texto: textoDispensa("RECORRENTE") };
  if (os.semEquipamentoMotivo) return { motivo: "JUSTIFICADA", texto: textoDispensa("JUSTIFICADA", os.semEquipamentoMotivo) };
  return null;
}

/** Algum equipamento vinculado em alguma atividade (não cancelada) da OS? */
async function temEquipamentoVinculado(empresaId: string, osId: string) {
  return (await prisma.atividadeEquipamento.count({ where: { atividade: { ordemServicoId: osId, empresaId, status: { not: "CANCELADA" } } } })) > 0;
}

const numero = (v: { toNumber(): number } | number | null | undefined) => (v === null || v === undefined ? null : typeof v === "number" ? v : v.toNumber());

/** As linhas de cada atividade, sem a coluna que só serve para separar */
function porAtividade<T extends { atividadeId: string | null }>(linhas: readonly T[]): (atividadeId: string) => Omit<T, "atividadeId">[] {
  const m = new Map<string | null, Omit<T, "atividadeId">[]>();
  for (const { atividadeId, ...resto } of linhas) {
    const l = m.get(atividadeId);
    if (l) l.push(resto); else m.set(atividadeId, [resto]);
  }
  return (id) => m.get(id) ?? [];
}

/** A execução de uma visita: o lote de uma só */
export async function carregarExecucao(empresaId: string, osId: string, atividadeId: string): Promise<Execucao | null> {
  return (await carregarExecucoes(empresaId, osId, [atividadeId])).get(atividadeId) ?? null;
}

/**
 * A execução de várias visitas da MESMA OS, com as mesmas consultas de uma só: antes, a OS com 20 visitas repetia cada
 * leitura 20 vezes. O que é da empresa ou da OS (o modelo novo, o módulo, o modelo do relatório) é lido uma vez.
 * Visita que não é desta OS ou desta empresa não aparece no resultado. A ordem é a de `atividadeIds`.
 */
export async function carregarExecucoes(empresaId: string, osId: string, atividadeIds: readonly string[]): Promise<Map<string, Execucao>> {
  const pedidos = [...new Set(atividadeIds)];
  if (!pedidos.length) return new Map();
  // As atividades, os equipamentos delas e o que é da empresa saem juntos (cada um só depende do endereço)
  const [lidas, todosVinculos, novo] = await Promise.all([
    lerPorPartes({
      where: { id: { in: pedidos }, ordemServicoId: osId, empresaId },
      orderBy: { id: "asc" },
      select: {
        id: true, titulo: true, status: true, tipoOsId: true,
        tipoOs: { select: { id: true, nome: true, cor: true, exigeEquipamento: true, etapasEquipamento: true, abaMateriais: true, checklistGeral: true, modeloRelatorio: true, materiaisAoConcluir: true, avisarNaoAtendidos: true, ...SELECT_FOTOS_MINIMAS } },
        empresaId: true, iniciadaEm: true, dataAgendada: true, criadoEm: true, concluidaEm: true, resumo: true,
        ordemServico: { select: { id: true, numero: true, status: true, clienteId: true, unidadeId: true, origem: true, semEquipamentoMotivo: true } },
      },
    } satisfies Prisma.AtividadeOsFindManyArgs, (a) => prisma.atividadeOs.findMany(a), 1),
    prisma.atividadeEquipamento.findMany({
      where: { atividadeId: { in: pedidos } },
      orderBy: [{ criadoEm: "asc" }, { id: "asc" }], // vínculos criados juntos: ordem estável (não muda depois de gravar)
      select: { atividadeId: true, id: true, feito: true, observacao: true, situacao: true, necessidade: true, limpezaIniciadaEm: true, equipamento: { select: SELECT_EQUIP_EXECUCAO } },
    }),
    modeloNovoAtivo(empresaId),
  ]);
  const achadas = new Map(lidas.map((a) => [a.id, a]));
  const atividades = pedidos.flatMap((id) => achadas.get(id) ?? []);
  if (!atividades.length) return new Map();
  const ids = atividades.map((a) => a.id), daOs = { atividadeId: { in: ids } };
  const vinculosDa = porAtividade(todosVinculos);
  // O "tem equipamento vinculado" é da OS: a primeira visita que precisar pergunta, as outras usam a resposta
  let vinculado: Promise<boolean> | undefined;
  const temVinculado = () => (vinculado ??= temEquipamentoVinculado(empresaId, osId));
  const tiposDa = new Map(atividades.map((a) => [a.id, [...new Set(vinculosDa(a.id).map((v) => v.equipamento.tipoEquipamentoId).filter((x): x is string => !!x))]]));
  const [dispensas, modeloRel, modelos] = await Promise.all([
    Promise.all(atividades.map((a) => dispensaDaAtividade(empresaId, osId, a, { origem: a.ordemServico?.origem ?? "MANUAL", semEquipamentoMotivo: a.ordemServico?.semEquipamentoMotivo ?? null }, temVinculado))),
    modeloDoRelatorio(osId, empresaId),
    // D10: o modelo de checklist de cada tipo em cada atividade (o do tipo da OS, senão o geral; congelado se já começou)
    modelosDasAtividades(empresaId, atividades.map((a) => ({ atividade: a, tipoIds: tiposDa.get(a.id)! }))),
  ]);

  const [itens, respostas, comAudio, fotos, mappings, respForm, adicionais, fotosServico, fotosGerais, lados, comAudioSituacao, formsDasAtividades] = await Promise.all([
    // Formulários, modelo único: itens e respostas do modelo novo quando a cópia foi feita; senão, das tabelas de hoje
    itensDosChecklists(empresaId, atividades.map((a) => modelos.get(a.id)!), undefined, novo),
    respostasDoChecklist(empresaId, { atividadeId: ids }, undefined, novo),
    // Só QUAIS têm áudio (o áudio em si é servido à parte)
    respostasComAudio(empresaId, ids, undefined, novo),
    prisma.fotoAtendimento.findMany({ where: daOs, orderBy: [{ criadoEm: "asc" }, { id: "asc" }], select: { atividadeId: true, id: true, equipamentoId: true, itemId: true, momento: true, clientId: true, criadoEm: true, legenda: true, criadoPorId: true, problema: true } }),
    formulariosDosTipos(empresaId, atividades.map((a) => ({ id: a.id, tipoOsId: a.tipoOsId, tipoIds: tiposDa.get(a.id)! })), novo),
    respostasEquipamentoDasAtividades(empresaId, ids, undefined, novo),
    prisma.servicoAdicional.findMany({
      where: { ...daOs, empresaId },
      orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
      select: {
        atividadeId: true, id: true, clientId: true, descricao: true, equipamentoId: true, statusCobranca: true, criadoEm: true, criadoPorId: true,
        criadoPor: { select: { nome: true } }, fotos: { orderBy: [{ criadoEm: "asc" }, { id: "asc" }], select: { id: true, clientId: true, criadoPorId: true } },
      },
    }),
    prisma.osAnexo.findMany({
      where: { ...daOs, ordemServicoId: osId, tipo: { startsWith: "image/" } },
      orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
      select: { atividadeId: true, id: true, clientId: true, equipamentoId: true, legenda: true, origem: true, tiradaEm: true, criadoPorId: true, criadoPor: { select: { nome: true } } },
    }),
    fotosGeraisPorAtividade(osId),
    // VRF e multi-split: a interna não responde o compressor, a externa não responde o filtro (lib/checklist/lado-unidade)
    ladosDosEquipamentos(empresaId, todosVinculos.map((v) => v.equipamento.id)),
    prisma.atividadeEquipamento.findMany({ where: { ...daOs, situacaoAudioUrl: { not: null } }, select: { id: true } }),
    formulariosDasAtividades(empresaId, atividades),
  ]);
  const audios = new Set(comAudio);
  const audiosSituacao = new Set(comAudioSituacao.map((v) => v.id));
  const totalGerais = [...fotosGerais.values()].reduce((n, x) => n + x, 0);
  const respostasDa = new Map<string, typeof respostas>(atividades.map((a) => [a.id, []]));
  for (const r of respostas) respostasDa.get(r.atividadeId)?.push(r);
  const fotosDa = porAtividade(fotos), respFormDa = porAtividade(respForm), adicionaisDa = porAtividade(adicionais), fotosServicoDa = porAtividade(fotosServico);

  const montar = (lida: (typeof atividades)[number], n: number): Execucao => {
    const atividadeId = lida.id, sel = lida.ordemServico;
    // O modelo de relatório do cliente pode pedir mais do que o tipo de OS (materiais e fotos)
    const atividade = lida.tipoOs ? { ...lida, tipoOs: tipoConformeModelo(lida.tipoOs, modeloRel) } : lida;
    const os = sel && { id: sel.id, numero: sel.numero, status: sel.status, clienteId: sel.clienteId, unidadeId: sel.unidadeId };
    const perfil = perfilDoTipoOs(atividade.tipoOs);
    const vinculos = vinculosDa(atividadeId), respostas = respostasDa.get(atividadeId)!, fotos = fotosDa(atividadeId), respForm = respFormDa(atividadeId);
    const dispensaEquipamento = dispensas[n], formsAtividade = formsDasAtividades.get(atividadeId)!;
    // T2 (8): com as abas Antes/Depois, o checklist não pede "Foto antes"/"Foto depois" (as abas já pedem). Sem resposta,
    // esses itens também não vão para o relatório (ele lê as respostas). O que já foi respondido fica, como histórico.
    // atividade concluída: os itens como estavam ao concluir (editar o checklist depois não muda a OS)
    const concluidaEm = atividade.status === "CONCLUIDA" && atividade.concluidaEm ? new Date(atividade.concluidaEm) : null;
    const itensAtivos = itensDoPerfil(itensNaConclusao(itens[n], respostas, concluidaEm), perfil);

    const formsRespondidos = new Set(respForm.map((r) => r.formularioId));
    const formPorTipo = new Map(mappings.get(atividadeId)!
      // Formulário inativo: some de quem ainda não respondeu; quem já respondeu continua vendo, sem exigir
      .filter((m) => m.formularioTemplate.ativo || formsRespondidos.has(m.formularioTemplate.id))
      .map((m) => [m.tipoEquipamentoId, m]));

    const paraConclusao: EquipamentoParaPendencia[] = [];
    const comLocal = variosLocais(vinculos.map((v) => v.equipamento.unidade?.nome));
    const equipamentos: EquipamentoExecucao[] = vinculos.map((v) => {
      const e = v.equipamento;
      const minhas = respostas.filter((r) => r.equipamentoId === e.id);
      const lado = lados.get(e.id) ?? null;
      const ativosDoTipo = itensDoLado(itensAtivos.filter((i) => i.tipoEquipamentoId === e.tipoEquipamentoId), lado, (id) => minhas.some((r) => r.itemId === id));
      const ids = new Set(ativosDoTipo.map((i) => i.id));
      // Itens respondidos que não estão mais no checklist do tipo (removidos, ou o tipo mudou): ficam à mostra, sem exigir
      const antigos = minhas.filter((r) => !ids.has(r.itemId)).map((r) => ({
        id: r.itemId, texto: r.textoItem, pedirFoto: r.item.pedirFoto, pedirObservacao: r.item.pedirObservacao, ativo: false, ordem: 10_000 + r.item.ordem,
        tipoResposta: tipoDoItem(r.item), unidade: r.item.unidade, grandeza: r.item.grandeza, valorMin: numero(r.item.valorMin), valorMax: numero(r.item.valorMax),
      }));
      // T2 (12): o texto longo sai como o seu tipo de resposta (no banco, o formato ao lado do enum)
      const itens = [...ativosDoTipo.map(({ tipoEquipamentoId: _t, valorMin, valorMax, formatoResposta, ...i }) => ({ ...i, tipoResposta: tipoDoItem({ tipoResposta: i.tipoResposta, formatoResposta }), valorMin: numero(valorMin), valorMax: numero(valorMax) })), ...antigos]
        .map((i) => itemNaFaixaDoEquipamento(i, e));
      const resp: Record<string, RespostaTela> = Object.fromEntries(minhas.map((r) => [r.itemId, {
        status: (r.status as StatusItem | null) ?? null, observacao: r.observacao, valor: numero(r.valor), unidade: r.unidade,
        audio: audios.has(r.id), audioId: audios.has(r.id) ? r.id : null,
      }]));
      // Item 9 (A33): a foto do problema da situação vai marcada (só quando é: o retrato não cresce à toa)
      const minhasFotos = fotos.filter((f) => f.equipamentoId === e.id).map(({ equipamentoId: _e, problema, ...f }) => ({ ...f, ...(problema && { problema: true }) }));

      const m = e.tipoEquipamentoId ? formPorTipo.get(e.tipoEquipamentoId) : undefined;
      const formulario = m ? {
        id: m.formularioTemplate.id,
        nome: m.formularioTemplate.nome,
        obrigatorioConcluir: m.obrigatorioConcluir && m.formularioTemplate.ativo,
        campos: m.formularioTemplate.campos.map(({ condicoes, ...c }) => ({ ...c, ...(c.ativo ? {} : { obrigatorio: false }), condicao: condicaoDoCampo({ condicoes }) })),
        respostas: Object.fromEntries(respForm.filter((r) => r.equipamentoId === e.id && r.formularioId === m.formularioTemplate.id)
          .map((r) => [r.campoId, { resposta: r.resposta, arquivoUrl: r.arquivoUrl }])),
      } : null;

      const equipamento = { ...apresentarEquipamento(e), ...(lado && { lado }) };
      const entrada = paraPendencia({ feito: v.feito, equipamento, itens, respostas: resp, fotos: minhasFotos, formulario }, comLocal);
      paraConclusao.push(entrada);
      const faltas = faltasEquipamento(entrada);
      // A situação e o que precisa (o relatório lê daqui): só quando informados (o retrato não cresce à toa)
      const situacao = situacaoValida(v.situacao), necessidade = (v.necessidade ?? "").trim() || null;
      return {
        vinculoId: v.id, feito: v.feito, observacao: observacaoDestaVisita(v, atividade), equipamento, itens, respostas: resp, fotos: minhasFotos, formulario, faltas, completo: completo(faltas),
        ...(situacao && { situacao }), ...(necessidade && { necessidade }),
        // Item 9 (A33): só QUAIS têm o áudio do "O que está acontecendo" (o áudio em si é servido à parte)
        ...(audiosSituacao.has(v.id) && { situacaoAudio: true }),
        ...(v.limpezaIniciadaEm && { limpezaIniciadaEm: v.limpezaIniciadaEm }),
      };
    });
    const conclusao = verificarConclusao(paraConclusao, dispensaEquipamento, formsAtividade);
    const tipoOs = atividade.tipoOs ? {
      id: atividade.tipoOs.id, nome: atividade.tipoOs.nome, cor: atividade.tipoOs.cor, ...perfil,
      ...(atividade.tipoOs.modeloRelatorio && { modeloRelatorio: atividade.tipoOs.modeloRelatorio }),
      // A17: o passo Materiais do Concluir (o app trava com a mesma regra do servidor; ausente = Opcional)
      ...(atividade.tipoOs.materiaisAoConcluir && { materiaisAoConcluir: atividade.tipoOs.materiaisAoConcluir }),
      // Item 16 (2ª rodada): as fotos mínimas por equipamento (o app conta e avisa sem sinal; a fila confere de novo)
      fotosMinimas: fotosMinimasDoTipo(atividade.tipoOs),
      // Menos toques (22/12): a pergunta "Concluir com menos equipamentos?" (a escolha do tipo, ou o padrão do cadastro)
      avisarNaoAtendidos: avisaNaoAtendidosDoTipo(atividade.tipoOs),
    } : null;

    return {
      atividade: {
        id: atividade.id, titulo: atividade.titulo, status: atividade.status, tipoOs,
        ...(atividade.status === "CONCLUIDA" ? { concluidaEm: atividade.concluidaEm, resumo: atividade.resumo } : atividade.resumo?.trim() ? { resumoAnterior: atividade.resumo } : {}),
      },
      os,
      bloqueada: STATUS_BLOQUEADOS.includes(atividade.status),
      equipamentos,
      adicionais: adicionaisDa(atividadeId).map(({ criadoPor, ...a }) => ({ ...a, criadoPor: criadoPor?.nome ?? null })),
      fotosServico: fotosServicoDa(atividadeId).map(({ criadoPor, ...f }) => ({ ...f, criadoPor: criadoPor?.nome ?? null })),
      // As desta visita o app já conta pela tela
      fotosGeraisOutras: totalGerais - (fotosGerais.get(atividadeId) ?? 0),
      conclusao,
      dispensaEquipamento,
      ...(formsAtividade.length > 0 && { formulariosAtividade: formsAtividade }),
    };
  };
  return new Map(atividades.map((a, n) => [a.id, montar(a, n)]));
}

/**
 * Pode concluir a OS? Junta as atividades (menos as canceladas): precisa de pelo menos 1 equipamento
 * atendido na OS — salvo as saídas (todas as atividades de tipo que não exige equipamento, OS
 * recorrente de contrato sem equipamento vinculado, ou exceção justificada) — e de todos os atendidos
 * completos. Mensagem já diz a atividade de cada pendência.
 */
export async function verificarConclusaoOs(empresaId: string, osId: string): Promise<{ ok: boolean; mensagem: string | null; pendencias: { atividade: string; pendencias: ResultadoConclusao["pendencias"] }[]; materiais: string | null }> {
  const atividades = await prisma.atividadeOs.findMany({
    where: { ordemServicoId: osId, empresaId, status: { not: "CANCELADA" } },
    orderBy: { criadoEm: "asc" }, select: { id: true, titulo: true },
  });
  // A concluída com itens que o aparelho não conhecia confere com o checklist que o técnico viu (lib/execucao/checklist-mudou)
  const execs = await conferirConcluidas(empresaId, [...(await carregarExecucoes(empresaId, osId, atividades.map((a) => a.id))).values()]);
  const atendidos = execs.reduce((n, x) => n + x.conclusao.atendidos, 0);
  if (!atendidos) {
    const os = await prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: { origem: true, semEquipamentoMotivo: true } });
    const dispensada = !!os && (
      !!os.semEquipamentoMotivo
      || (os.origem === "RECORRENTE" && !(await temEquipamentoVinculado(empresaId, osId)))
      || (execs.length > 0 && execs.every((x) => x.dispensaEquipamento))
    );
    if (!dispensada) return { ok: false, mensagem: `${MSG_SEM_EQUIPAMENTO} ${MSG_SAIDAS_SEM_EQUIPAMENTO}`, pendencias: [], materiais: null };
  }
  // A atividade sem equipamento atendido não trava a OS (outra atendeu); o formulário do tipo de OS dela, sim
  const comFalta = execs.filter((x) => x.conclusao.pendencias.length || x.conclusao.formularios?.length);
  const pendencias = comFalta.map((x) => ({ atividade: x.atividade.titulo, pendencias: x.conclusao.pendencias }));
  const materiais = await portaoConsumoMaterial(empresaId, osId);
  if (!pendencias.length && !materiais) return { ok: true, mensagem: null, pendencias, materiais };
  const linhas = comFalta.map((x) => `Atividade “${x.atividade.titulo}”: ${(x.conclusao.semEquipamento ? mensagemFaltaFormularios(x.conclusao.formularios!, "concluir")! : x.conclusao.mensagem!).replace(/^Para concluir, falta: /, "").replace(/\.$/, "")}`);
  if (materiais) linhas.push(materiais);
  return { ok: false, mensagem: `Para concluir a OS, falta: ${linhas.join(" | ")}.`, pendencias, materiais };
}

/**
 * Estoque E4.2 — Portão 1 (consumo): com "Exigir prestação de contas de material" ligado na empresa, a OS não conclui
 * enquanto houver material separado sem o consumo informado. Desligado (padrão): não trava (a central só avisa).
 * Devolve o texto do que falta, ou null.
 */
export async function portaoConsumoMaterial(empresaId: string, osId: string): Promise<string | null> {
  const cfg = await prisma.configuracao.findUnique({ where: { empresaId }, select: { osExigirPrestacaoMaterial: true } });
  if (!cfg?.osExigirPrestacaoMaterial) return null;
  const separados = await prisma.osMaterial.findMany({
    where: { ordemServicoId: osId, ordemServico: { empresaId }, estadoSeparacao: "SEPARADO", quantidadeSeparada: { gt: 0 } },
    select: { id: true, produtoId: true, descricao: true, unidade: true, quantidade: true, quantidadeSeparada: true, quantidadeConsumida: true, estadoSeparacao: true },
    orderBy: { ordem: "asc" },
  });
  return textoPortaoConsumo(separados.map(paraSeparavel));
}

/**
 * Formulários, modelo único: o formulário de cada tipo de equipamento neste tipo de OS. Os vínculos vêm do modelo
 * novo (formulario_vinculos) quando a cópia já foi feita para a empresa; senão, de form_type_mappings, como antes.
 * O formulário escolhido para a atividade (OS da obra) vale no lugar do vínculo.
 */
async function formulariosDosTipos(empresaId: string, atividades: { id: string; tipoOsId: string | null; tipoIds: string[] }[], novo: boolean) {
  const vinculos = await vinculosDasAtividades(empresaId, atividades, undefined, novo), ids = atividades.map((a) => a.id);
  const formularioIds = [...new Set([...vinculos.values()].flat().map((v) => v.formularioId))];
  const formularios = formularioIds.length ? await prisma.formularioTemplate.findMany({ where: { empresaId, id: { in: formularioIds } }, select: selecaoForm(ids) }) : [];
  // O campo removido só aparece na visita que já o respondeu: com uma visita, a seleção acima já basta
  const removidos = ids.length > 1 ? formularios.flatMap((f) => f.campos.filter((c) => !c.ativo).map((c) => c.id)) : [];
  const respondidos = new Set((removidos.length ? await prisma.respostaFormularioEquipamento.findMany({
    where: { atividadeId: { in: ids }, campoId: { in: removidos } }, distinct: ["atividadeId", "campoId"], select: { atividadeId: true, campoId: true },
  }) : []).map((r) => `${r.atividadeId}:${r.campoId}`));
  const daVisita = (id: string) => formularios.map((f) => ({ ...f, campos: f.campos.filter((c) => c.ativo || !removidos.length || respondidos.has(`${id}:${c.id}`)) }));
  return new Map(await Promise.all(atividades.map(async (a) => [a.id, await comFormularios(vinculos.get(a.id)!, async () => daVisita(a.id))] as const)));
}

/** A mesma seleção de antes (campos ativos + os removidos que já têm resposta em alguma destas atividades) */
const selecaoForm = (atividadeIds: string[]) => ({
  id: true, nome: true, ativo: true,
  campos: {
    where: { OR: [{ ativo: true }, { respostasEquipamento: { some: { atividadeId: { in: atividadeIds } } } }] },
    orderBy: { ordem: "asc" },
    select: { id: true, label: true, descricao: true, tipo: true, obrigatorio: true, ordem: true, opcoes: true, ativo: true, condicoes: SELECT_CONDICOES },
  },
}) satisfies Prisma.FormularioTemplateSelect;
