import { prisma } from "@/lib/prisma";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { locaisNaData } from "@/lib/equipamento/local-na-data-server";
import { comEscopo } from "@/lib/escopo/proprios";
import type { Prisma } from "@prisma/client";
import { donoDoMaterial, materialDoEquipamento } from "@/lib/equipamento/material-do-equipamento";
import { partesItemDocumento } from "@/lib/orcamentos/proposta";
import { linkRelatorioAtividade } from "@/lib/relatorio-atividade-link";

/**
 * Linha do tempo de manutenção de um equipamento.
 *
 * Um equipamento aparece num atendimento de duas formas:
 * - OS aberta diretamente para ele (`OrdemServico.equipamentoId`);
 * - atividade de OS que atende vários equipamentos (`AtividadeEquipamento`).
 * Esta função junta as duas fontes (sem duplicar) e anexa, de cada atividade, o que foi registrado
 * para ESTE equipamento: o checklist do tipo (resumo OK/Atenção/Não se aplica), as fotos dele, a
 * observação do técnico e os formulários/fotos preenchidos. Execução gravada aparece aqui sozinha.
 * Etapa 2 (app do técnico): as MEDIÇÕES (número + unidade, como o técnico registrou — sem avaliação),
 * as observações em áudio e os serviços ADICIONAIS feitos neste equipamento.
 */

export interface FormularioResumo {
  nome: string;
  fotos: string[];
  campos: number;
}

export interface ChecklistResumo { ok: number; atencao: number; naoSeAplica: number; total: number; itensAtencao: string[] }
export interface MedicaoHistorico { texto: string; valor: number; unidade: string | null }
/** Peça, fluido ou material usado NESTE equipamento na visita */
export interface MaterialHistorico { descricao: string; quantidade: number; unidade: string }
export interface AdicionalHistorico { descricao: string; statusCobranca: string; fotos: string[] }

export interface EventoHistorico {
  /** Chave estável (atividade ou OS sem atividade). */
  chave: string;
  data: string; // ISO
  titulo: string;
  tipoServico: { nome: string; cor: string | null } | null;
  tecnico: string | null;
  /** Status da atividade (ou da OS, quando não há atividade). */
  status: string;
  origemStatus: "ATIVIDADE" | "OS";
  /** Equipamento marcado como atendido na atividade (checklist da OS). */
  equipamentoFeito: boolean;
  /** Checklist do tipo respondido para este equipamento nesta atividade (null = nada respondido) */
  checklist: ChecklistResumo | null;
  /** Fotos DESTE equipamento nesta atividade (servidas em /api/fotos-atendimento/<id>) */
  fotos: string[];
  /** Observação do técnico sobre este equipamento */
  observacao: string | null;
  /** Medições do checklist (número + unidade) */
  medicoes: MedicaoHistorico[];
  /** Observações em áudio (item + endereço do áudio) */
  audios: { texto: string; url: string }[];
  /** Serviços adicionais feitos NESTE equipamento nesta atividade */
  adicionais: AdicionalHistorico[];
  /** Peças, fluido refrigerante e materiais usados neste equipamento na visita (os tirados não entram) */
  materiais?: MaterialHistorico[];
  /** Serviços e peças da OS feitos para este equipamento (o vínculo da linha do orçamento), já executados */
  itens?: string[];
  resumo: string | null;
  os: { id: string; numero: string; status: string };
  /** "Cliente · Local" em que a OS foi feita, quando não é o de hoje (o equipamento mudou de lugar) */
  onde?: string | null;
  atividadeId: string | null;
  /** Link público do relatório da atividade, já com o token (null quando não há atividade). */
  linkRelatorio: string | null;
  formularios: FormularioResumo[];
}

const SELECT_ONDE = { clienteId: true, cliente: { select: { nome: true, nomeFantasia: true } }, unidade: { select: { nome: true } } } as const;

/** `escopoOs`: COM-1 — com "Ver só os próprios" em OS, a linha do tempo só traz as OS do escopo de quem vê. */
export async function carregarHistoricoEquipamento(empresaId: string, equipamentoId: string, escopoOs: Prisma.OrdemServicoWhereInput = {}): Promise<EventoHistorico[]> {
  const comOs = Object.keys(escopoOs).length ? { ordemServico: escopoOs } : {};
  const [atividades, osSemAtividade, respostas, checklist, fotos, audios, adicionais, materiais, itensDaOs] = await Promise.all([
    prisma.atividadeOs.findMany({
      where: {
        empresaId,
        OR: [
          { ordemServico: { equipamentoId } },
          { equipamentos: { some: { equipamentoId } } },
          { servicosAdicionais: { some: { equipamentoId } } },
        ],
        ...comOs,
      },
      orderBy: { criadoEm: "desc" },
      select: {
        id: true, titulo: true, status: true, dataAgendada: true, criadoEm: true, resumo: true, tokenRelatorio: true,
        tipoOs: { select: { nome: true, cor: true } },
        tecnico: { select: { nome: true } },
        ordemServico: { select: { id: true, numero: true, status: true, dataConclusao: true, ...SELECT_ONDE } },
        equipamentos: { where: { equipamentoId }, select: { feito: true, feitoEm: true, observacao: true } },
      },
    }),
    prisma.ordemServico.findMany({
      where: comEscopo({ empresaId, equipamentoId, atividades: { none: {} } }, escopoOs),
      orderBy: { criadoEm: "desc" },
      select: { id: true, numero: true, status: true, descricao: true, criadoEm: true, dataConclusao: true, ...SELECT_ONDE },
    }),
    prisma.respostaFormularioEquipamento.findMany({
      where: { empresaId, equipamentoId },
      select: { atividadeId: true, formularioId: true, arquivoUrl: true, formulario: { select: { nome: true } } },
    }),
    prisma.checklistResposta.findMany({
      where: { empresaId, equipamentoId, OR: [{ status: { not: null } }, { valor: { not: null } }] },
      select: { atividadeId: true, status: true, textoItem: true, valor: true, unidade: true, item: { select: { ordem: true } } },
    }),
    prisma.fotoAtendimento.findMany({ where: { empresaId, equipamentoId }, orderBy: { criadoEm: "asc" }, select: { id: true, atividadeId: true, momento: true } }),
    prisma.checklistResposta.findMany({ where: { empresaId, equipamentoId, audioUrl: { not: null } }, select: { id: true, atividadeId: true, textoItem: true } }),
    prisma.servicoAdicional.findMany({
      where: { empresaId, equipamentoId },
      orderBy: { criadoEm: "asc" },
      select: { atividadeId: true, descricao: true, statusCobranca: true, fotos: { orderBy: { criadoEm: "asc" }, select: { id: true } } },
    }),
    prisma.atividadeMaterial.findMany({
      where: { empresaId, removidoEm: null, ...materialDoEquipamento([equipamentoId]) },
      orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
      select: { atividadeId: true, equipamentoId: true, descricao: true, quantidade: true, unidade: true, atividade: { select: { equipamentos: { select: { equipamentoId: true }, take: 2 } } } },
    }),
    // O item que veio do material lançado em campo já aparece nos materiais
    prisma.osItemOrcamento.findMany({
      where: { equipamentoIds: { has: equipamentoId }, executado: true, materialCampoId: null, ordemServico: comEscopo({ empresaId, status: { not: "CANCELADA" } }, escopoOs) },
      orderBy: [{ tipo: "asc" }, { ordem: "asc" }],
      select: { descricao: true, servicoId: true, produtoId: true, ordemServico: { select: { id: true, numero: true, status: true, descricao: true, criadoEm: true, dataConclusao: true, ...SELECT_ONDE } } },
    }),
  ]);
  const itensPorOs = new Map<string, string[]>();
  for (const i of itensDaOs) itensPorOs.set(i.ordemServico.id, [...(itensPorOs.get(i.ordemServico.id) ?? []), partesItemDocumento(i.descricao, { vinculado: !!(i.servicoId ?? i.produtoId) }).nome]);
  // A OS em que o aparelho só aparece na linha vendida: entra como OS, sem visita
  const comEvento = new Set([...atividades.map((a) => a.ordemServico.id), ...osSemAtividade.map((o) => o.id)]);
  const soNaLinha = [...new Map(itensDaOs.filter((i) => !comEvento.has(i.ordemServico.id)).map((i) => [i.ordemServico.id, i.ordemServico])).values()];
  // Uma vez por OS: na última visita concluída; sem nenhuma, na mais recente
  const visitaDosItens = new Map<string, string>();
  for (const a of [...atividades].sort((x, y) => Number(y.status === "CONCLUIDA") - Number(x.status === "CONCLUIDA"))) if (!visitaDosItens.has(a.ordemServico.id)) visitaDosItens.set(a.ordemServico.id, a.id);

  // Checklist do tipo por atividade: contagem e os itens em "Atenção" (o que pede acompanhamento)
  const checklistPorAtividade = new Map<string, ChecklistResumo>();
  const medicoesPorAtividade = new Map<string, MedicaoHistorico[]>();
  for (const r of [...checklist].sort((a, b) => (a.item?.ordem ?? 0) - (b.item?.ordem ?? 0))) {
    if (r.valor !== null && !r.status) {
      medicoesPorAtividade.set(r.atividadeId, [...(medicoesPorAtividade.get(r.atividadeId) ?? []), { texto: r.textoItem, valor: r.valor.toNumber(), unidade: r.unidade }]);
      continue;
    }
    const c = checklistPorAtividade.get(r.atividadeId) ?? { ok: 0, atencao: 0, naoSeAplica: 0, total: 0, itensAtencao: [] };
    c.total += 1;
    if (r.status === "OK") c.ok += 1;
    else if (r.status === "ATENCAO") { c.atencao += 1; c.itensAtencao.push(r.textoItem); }
    else if (r.status === "NAO_SE_APLICA") c.naoSeAplica += 1;
    checklistPorAtividade.set(r.atividadeId, c);
  }
  const fotosPorAtividade = new Map<string, string[]>();
  // Antes do serviço primeiro, depois do serviço por último
  const ordem = { ANTES: 0, DEPOIS: 2 } as const;
  for (const f of [...fotos].map((f, i) => ({ f, i })).sort((a, b) => (a.f.momento ? ordem[a.f.momento] : 1) - (b.f.momento ? ordem[b.f.momento] : 1) || a.i - b.i).map((x) => x.f))
    fotosPorAtividade.set(f.atividadeId, [...(fotosPorAtividade.get(f.atividadeId) ?? []), `/api/fotos-atendimento/${f.id}`]);
  // CHAT-1.1: as fotos do chat vinculadas a ESTE equipamento, por referência (a rota da foto confere quem vê). Vão para a
  // atividade de onde o técnico escreveu; a do escritório (sem atividade), para a 1ª atividade da mesma OS na linha do tempo
  const fotosChat = await prisma.osComentarioFoto.findMany({
    where: { empresaId, equipamentoId, comentario: { ordemServicoId: { not: null }, canal: "PRINCIPAL", ...(Object.keys(escopoOs).length ? { ordemServico: { is: escopoOs } } : {}) } },
    orderBy: { criadoEm: "asc" },
    select: { id: true, comentario: { select: { atividadeId: true, ordemServicoId: true } } },
  });
  for (const f of fotosChat) {
    const atividadeId = f.comentario.atividadeId && atividades.some((a) => a.id === f.comentario.atividadeId)
      ? f.comentario.atividadeId
      : atividades.find((a) => a.ordemServico.id === f.comentario.ordemServicoId)?.id;
    if (atividadeId) fotosPorAtividade.set(atividadeId, [...(fotosPorAtividade.get(atividadeId) ?? []), `/api/conversas/fotos/${f.id}`]);
  }
  const audiosPorAtividade = new Map<string, { texto: string; url: string }[]>();
  for (const a of audios) audiosPorAtividade.set(a.atividadeId, [...(audiosPorAtividade.get(a.atividadeId) ?? []), { texto: a.textoItem, url: `/api/checklist-respostas/${a.id}/audio` }]);
  const adicionaisPorAtividade = new Map<string, AdicionalHistorico[]>();
  for (const s of adicionais) adicionaisPorAtividade.set(s.atividadeId, [...(adicionaisPorAtividade.get(s.atividadeId) ?? []), {
    descricao: s.descricao, statusCobranca: s.statusCobranca, fotos: s.fotos.map((f) => `/api/servicos-adicionais/fotos/${f.id}`),
  }]);

  const materiaisPorAtividade = new Map<string, MaterialHistorico[]>();
  for (const m of materiais) {
    if (donoDoMaterial(m) !== equipamentoId) continue;
    const lista = materiaisPorAtividade.get(m.atividadeId) ?? [];
    // O mesmo item lançado duas vezes na visita soma numa linha só
    const igual = lista.find((x) => x.descricao === m.descricao && x.unidade === m.unidade);
    if (igual) igual.quantidade = Math.round((igual.quantidade + m.quantidade.toNumber()) * 1000) / 1000;
    else lista.push({ descricao: m.descricao, quantidade: m.quantidade.toNumber(), unidade: m.unidade });
    materiaisPorAtividade.set(m.atividadeId, lista);
  }

  // Formulários por atividade: nome, nº de campos respondidos e fotos
  const formsPorAtividade = new Map<string, Map<string, FormularioResumo>>();
  for (const r of respostas) {
    const porForm = formsPorAtividade.get(r.atividadeId) ?? new Map<string, FormularioResumo>();
    const f = porForm.get(r.formularioId) ?? { nome: r.formulario.nome, fotos: [], campos: 0 };
    f.campos += 1;
    if (r.arquivoUrl) f.fotos.push(r.arquivoUrl);
    porForm.set(r.formularioId, f);
    formsPorAtividade.set(r.atividadeId, porForm);
  }

  const [localEm, dono] = await Promise.all([
    locaisNaData(empresaId, [equipamentoId]),
    prisma.equipamento.findFirst({ where: { id: equipamentoId, empresaId }, select: { unidade: { select: { clienteId: true } } } }),
  ]);
  const ondeFoi = (o: { clienteId: string; cliente: { nome: string; nomeFantasia: string | null }; unidade: { nome: string } | null }, data: Date): string | null => {
    const l = localEm(equipamentoId, data, { clienteId: o.clienteId, unidade: o.unidade?.nome ?? null });
    if (!l.mudou) return null;
    return [o.clienteId !== dono?.unidade.clienteId ? nomeExibido(o.cliente) : null, l.texto].filter(Boolean).join(" · ") || null;
  };

  const eventos: EventoHistorico[] = atividades.map((a) => {
    const vinculo = a.equipamentos[0];
    const concluida = a.status === "CONCLUIDA";
    const data = vinculo?.feitoEm ?? (concluida ? a.ordemServico.dataConclusao : null) ?? a.dataAgendada ?? a.criadoEm;
    return {
      chave: `at-${a.id}`,
      data: data.toISOString(),
      titulo: a.titulo,
      tipoServico: a.tipoOs ? { nome: a.tipoOs.nome, cor: a.tipoOs.cor } : null,
      tecnico: a.tecnico?.nome ?? null,
      status: a.status,
      origemStatus: "ATIVIDADE",
      equipamentoFeito: !!vinculo?.feito,
      checklist: checklistPorAtividade.get(a.id) ?? null,
      fotos: fotosPorAtividade.get(a.id) ?? [],
      observacao: (vinculo?.observacao ?? "").trim() || null,
      medicoes: medicoesPorAtividade.get(a.id) ?? [],
      audios: audiosPorAtividade.get(a.id) ?? [],
      adicionais: adicionaisPorAtividade.get(a.id) ?? [],
      materiais: materiaisPorAtividade.get(a.id) ?? [],
      itens: visitaDosItens.get(a.ordemServico.id) === a.id ? itensPorOs.get(a.ordemServico.id) ?? [] : [],
      resumo: a.resumo ?? null,
      os: { id: a.ordemServico.id, numero: a.ordemServico.numero, status: a.ordemServico.status },
      onde: ondeFoi(a.ordemServico, data),
      atividadeId: a.id,
      linkRelatorio: linkRelatorioAtividade(a),
      formularios: [...(formsPorAtividade.get(a.id)?.values() ?? [])],
    };
  });

  for (const o of [...osSemAtividade, ...soNaLinha]) {
    eventos.push({
      chave: `os-${o.id}`,
      data: (o.dataConclusao ?? o.criadoEm).toISOString(),
      titulo: o.descricao,
      tipoServico: null,
      tecnico: null,
      status: o.status,
      origemStatus: "OS",
      equipamentoFeito: false,
      checklist: null,
      fotos: [],
      observacao: null,
      medicoes: [],
      audios: [],
      adicionais: [],
      itens: itensPorOs.get(o.id) ?? [],
      resumo: null,
      os: { id: o.id, numero: o.numero, status: o.status },
      onde: ondeFoi(o, o.dataConclusao ?? o.criadoEm),
      atividadeId: null,
      linkRelatorio: null,
      formularios: [],
    });
  }

  return eventos.sort((a, b) => b.data.localeCompare(a.data));
}
