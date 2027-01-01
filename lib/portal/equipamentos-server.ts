/**
 * Portal do cliente — os equipamentos do cliente, lado do servidor. Toda consulta filtra pela EMPRESA e pelo CLIENTE da
 * sessão (o equipamento do local inativo, o inativo e o de outro cliente não aparecem; o atendimento de outro cliente no
 * mesmo equipamento também não).
 *
 * O que vem de onde:
 *  - última manutenção: a OS concluída do equipamento ou o equipamento marcado como atendido numa atividade
 *    (lib/equipamento-indicadores, a mesma regra da lista do escritório), só deste cliente;
 *  - conformidade do PMOC (rodada 3, PR 3): as execuções do PMOC publicado, medidas pelo mês de competência
 *    (lib/portal/conformidade, lib/portal/conformidade-server);
 *  - próxima prevista: de hoje em diante, a preventiva do PMOC, a atividade agendada que tem o equipamento e a OS
 *    aberta para ele;
 *  - ocorrências: as do PMOC publicado do cliente (o mesmo plano que o portal já mostra em Documentos).
 *
 * Quem vê o quê (decidido na página com as permissões do contato): a lista e a situação pedem "Ver equipamentos"; o
 * histórico de atendimentos pede "Ver histórico de OS" (ou "Abrir chamados"); as ocorrências, "Ver documentos".
 */
import { prisma } from "@/lib/prisma";
import { formatoDaFoto, ROTA_FOTO, srcDaFoto } from "@/lib/arquivos/foto-equipamento-ref";
import { chaveDiaCivil } from "@/lib/fuso";
import { estadoParaOCliente, visitaParaOCliente } from "@/lib/portal/inicio";
import { SELECT_ATIVIDADE_DA_VISITA } from "@/lib/portal/agenda-server";
import { dataISO, hojeISO } from "@/lib/pmoc";
import { ultimosAtendimentos } from "@/lib/equipamento-indicadores";
import { aparelhoNoPortal, fabricanteDistinto, formatarCapacidade, modeloDistinto, nomeNoPortal, rotuloTipoEquipamento } from "@/lib/equipamento-descricao";
import { LABELS_GRAVIDADE, LABELS_SITUACAO, type GravidadeOcorrencia, type SituacaoOcorrencia } from "@/lib/pmoc-ocorrencias";
import { marcaInformada, proximaPrevista, situacaoDoEquipamento, type EquipamentoPortal } from "@/lib/portal/equipamentos";
import { mapaDeModulos, temModulo } from "@/lib/modulos/servidor";
import { conformidadeDoEquipamento } from "@/lib/portal/conformidade";
import { carregarPreventivas, toleranciaPreventiva, type PreventivaCarregada } from "@/lib/portal/conformidade-server";
import { trocasDoEquipamento } from "@/lib/equipamento/trocar-server";
import { dentroDoLocal, locaisDoContato, type ContatoComLocais } from "@/lib/portal/escopo-local";

/**
 * O contato que lê: empresa, cliente e, para o Usuário de local, o papel e os locais (#607). A sessão do portal serve
 * direto (`sessao.user`). Sem papel, todos os locais do cliente.
 */
export interface ContatoPortal extends ContatoComLocais { empresaId: string; clienteId: string }

/** Situações da ocorrência que deixam o equipamento "com ocorrência aberta" */
const OCORRENCIA_ABERTA = ["ABERTA", "EM_ANDAMENTO"];
/** OS que ainda vai acontecer (a concluída e a cancelada não contam como manutenção prevista) */
const OS_ENCERRADA = ["CONCLUIDA", "CANCELADA"] as const;

/** O plano do PMOC que o portal mostra (publicado e ativo, do cliente) — o mesmo critério de Documentos */
const planoDoCliente = (c: ContatoPortal) => ({ empresaId: c.empresaId, clienteId: c.clienteId, ativo: true, status: "PUBLICADO" as const });

const SELECT_EQUIP = {
  id: true, nome: true, tipo: true, marca: true, modelo: true, capacidade: true, numeroSerie: true, patrimonio: true, setor: true, localizacao: true,
  fluido: true, tensao: true, anoFabricacao: true, dataInstalacao: true, garantiaAte: true, atualizadoEm: true,
  unidade: { select: { id: true, nome: true } },
  tipoEquipamento: { select: { nome: true } },
  qrcode: { select: { codigo: true, ativo: true } },
} as const;

type Linha = Awaited<ReturnType<typeof buscar>>[number];
function buscar(c: ContatoPortal, id?: string) {
  // Acessos por local (#607): o Usuário de local só vê os equipamentos dos locais dele (lista, detalhe e foto)
  const locais = locaisDoContato(c);
  return prisma.equipamento.findMany({
    where: {
      empresaId: c.empresaId, ativo: true, ...(id ? { id } : {}),
      unidade: { empresaId: c.empresaId, clienteId: c.clienteId, ativo: true, ...(locais ? { id: { in: locais } } : {}) },
    },
    select: SELECT_EQUIP,
    orderBy: [{ nome: "asc" }, { id: "asc" }],
  });
}

/**
 * Os dias ("AAAA-MM-DD") da manutenção marcada FORA do PMOC e não feita, por equipamento: a atividade agendada e a OS
 * aberta com previsão. A OS do cronograma do PMOC fica de fora: ela é medida pela competência (lib/portal/conformidade).
 */
async function pendentesForaDoPmoc(c: ContatoPortal, ids: string[]): Promise<Map<string, string[]>> {
  const mapa = new Map<string, string[]>();
  if (!ids.length) return mapa;
  const add = (eq: string, quando: Date | null) => { if (quando) mapa.set(eq, [...(mapa.get(eq) ?? []), chaveDiaCivil(quando)]); };
  const osAberta = { clienteId: c.clienteId, empresaId: c.empresaId, status: { notIn: [...OS_ENCERRADA] }, pmocExecucoes: { none: {} } };
  const [atividades, diretas] = await Promise.all([
    prisma.atividadeEquipamento.findMany({
      where: { equipamentoId: { in: ids }, feito: false, atividade: { empresaId: c.empresaId, status: { in: ["AGENDADA", "EM_ANDAMENTO"] }, dataAgendada: { not: null }, ordemServico: osAberta } },
      select: { equipamentoId: true, atividade: { select: { dataAgendada: true } } },
    }),
    prisma.ordemServico.findMany({
      where: { ...osAberta, equipamentoId: { in: ids }, previsaoConclusao: { not: null }, atividades: { none: {} } },
      select: { equipamentoId: true, previsaoConclusao: true },
    }),
  ]);
  for (const a of atividades) add(a.equipamentoId, a.atividade.dataAgendada);
  for (const o of diretas) if (o.equipamentoId) add(o.equipamentoId, o.previsaoConclusao);
  return mapa;
}

/** As preventivas do PMOC publicado do cliente, por equipamento (vazio com o módulo PMOC desligado) */
async function preventivasPorEquipamento(c: ContatoPortal, ids: string[], temPmoc: boolean): Promise<Map<string, PreventivaCarregada[]>> {
  const mapa = new Map<string, PreventivaCarregada[]>();
  if (!ids.length || !temPmoc) return mapa;
  for (const p of await carregarPreventivas({ equipamentoId: { in: ids }, pmoc: planoDoCliente(c) }, c)) {
    mapa.set(p.equipamentoId, [...(mapa.get(p.equipamentoId) ?? []), p]);
  }
  return mapa;
}

async function montar(c: ContatoPortal, linhas: Linha[], agora: Date): Promise<EquipamentoPortal[]> {
  const ids = linhas.map((l) => l.id);
  if (!ids.length) return [];
  // Loja de Módulos: sem PMOC, nem cronograma nem ocorrência do plano; sem QR Codes, nem o código da etiqueta
  const mods = await mapaDeModulos(c.empresaId, ["pmoc", "qrcodes"]);
  const [ultimos, pendentes, preventivas, tolerancia, ocorrencias, fotos] = await Promise.all([
    ultimosAtendimentos(c.empresaId, ids, c.clienteId),
    pendentesForaDoPmoc(c, ids),
    // Loja de Módulos: PMOC desligado = o cronograma do plano não conta (as OS avulsas, sim)
    preventivasPorEquipamento(c, ids, mods.pmoc),
    toleranciaPreventiva(c.empresaId),
    mods.pmoc ? prisma.pmocOcorrencia.groupBy({
      by: ["equipamentoId"],
      where: { empresaId: c.empresaId, ativo: true, equipamentoId: { in: ids }, situacao: { in: OCORRENCIA_ABERTA }, pmoc: planoDoCliente(c) },
      _count: { _all: true },
    }) : Promise.resolve([] as { equipamentoId: string; _count: { _all: number } }[]),
    inicioDaPrimeiraFoto(ids),
  ]);
  const abertas = new Map(ocorrencias.map((o) => [o.equipamentoId, o._count._all]));
  const hoje = hojeISO(agora);
  return linhas.map((e) => {
    const ultima = ultimos.get(e.id) ? chaveDiaCivil(ultimos.get(e.id)!) : null;
    const pend = pendentes.get(e.id) ?? [];
    const doPmoc = preventivas.get(e.id);
    const pmoc = doPmoc?.length ? conformidadeDoEquipamento(doPmoc, hoje, tolerancia) : null;
    const nAbertas = abertas.get(e.id) ?? 0;
    const nome = nomeNoPortal(e);
    // A sala que virou o nome não se repete na linha do setor
    const setor = [e.setor, e.localizacao].map((v) => (v ?? "").trim()).filter((v) => v && v !== nome);
    return {
      id: e.id,
      nome,
      aparelho: aparelhoNoPortal(e),
      modelo: modeloDistinto(e),
      marca: marcaInformada(e.marca),
      tipo: rotuloTipoEquipamento(e),
      capacidade: formatarCapacidade(e.capacidade),
      numeroSerie: (e.numeroSerie ?? "").trim() || null,
      tag: (e.patrimonio ?? "").trim() || null,
      localId: e.unidade.id,
      local: e.unidade.nome,
      // setor › ambiente (o separador de hierarquia do escritório; o padrão visual não usa "·")
      setor: [...new Set(setor)].join(" › ") || null,
      etiqueta: mods.qrcodes && e.qrcode?.ativo ? e.qrcode.codigo : null,
      foto: fotoDoEquipamentoPortal(e.id, fotos.get(e.id), e.atualizadoEm),
      ultima,
      proxima: proximaPrevista([pmoc?.proxima ?? null, ...pend], hoje),
      ocorrenciasAbertas: nAbertas,
      situacao: situacaoDoEquipamento({ pmoc, pendentes: pend, ultima, ocorrenciasAbertas: nAbertas }, hoje),
      pmoc,
    };
  });
}

/** O endereço da miniatura no portal (?v= troca quando o equipamento muda, para o navegador não mostrar a antiga) */
/** Quanto do texto da 1ª foto a lista lê: a referência "arquivo:<chave>" inteira (< 120) e o cabeçalho da data URL */
const INICIO_FOTO = 200;

/**
 * A 1ª foto de cada equipamento, só o começo do texto: basta para o leitor do #365 saber o formato (a referência
 * "arquivo:" cabe inteira; da data URL só o cabeçalho) sem trazer as imagens do banco. Sem foto: fora do mapa.
 */
export async function inicioDaPrimeiraFoto(ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const linhas = await prisma.$queryRaw<{ id: string; inicio: string }[]>`SELECT id, left(fotos[1], ${INICIO_FOTO}::int) AS inicio FROM equipamentos WHERE id = ANY(${ids}) AND cardinality(fotos) > 0`;
  return new Map(linhas.map((r) => [r.id, r.inicio]));
}

/**
 * O endereço da miniatura no portal, pelo LEITOR DA FOTO do #365 (lib/arquivos/foto-equipamento-ref) e pela rota do
 * portal dele (ROTA_FOTO.portal, que confere a permissão e lê os dois formatos):
 *  - "arquivo:" → `srcDaFoto` (`…/foto?f=<id da foto>`, cache longo: cada foto tem chave nova);
 *  - data URL antiga → a mesma rota pela posição (`?i=0`), com `&v=` da última alteração do equipamento. A data URL
 *    NÃO vai inteira para a página: numa lista de dezenas de equipamentos, seriam megabytes no HTML;
 *  - inválida ou sem foto → null (o marcador "sem foto").
 */
export function fotoDoEquipamentoPortal(id: string, inicio: string | null | undefined, atualizadoEm: Date): string | null {
  const formato = formatoDaFoto(inicio);
  if (formato === "arquivo") return srcDaFoto(inicio, ROTA_FOTO.portal(id));
  if (formato === "data-url") return `${ROTA_FOTO.portal(id)}?i=0&v=${atualizadoEm.getTime()}`;
  return null;
}

/** A lista do portal: todos os equipamentos ativos dos locais ativos do cliente */
export async function equipamentosDoPortal(c: ContatoPortal, agora = new Date()): Promise<EquipamentoPortal[]> {
  return montar(c, await buscar(c), agora);
}

export interface AtendimentoPortal {
  id: string; numero: string; data: string | null; servico: string; status: string; statusCodigo: string;
  /** Token do relatório do cliente (null: ainda sem relatório) */
  relatorio: string | null;
}
export interface OcorrenciaPortal {
  id: string; data: string; gravidade: string; descricao: string; situacao: string; aberta: boolean; resolvidaEm: string | null; resolucao: string | null;
}
/** O equipamento que saiu deste lugar ("Trocar por outro"), só para leitura */
export interface EquipamentoAnteriorPortal { id: string; /** "Split Recepção · Frescor FS-12i · S/N 123" */ rotulo: string; atendimentos: AtendimentoPortal[] }
export interface DetalheEquipamentoPortal {
  equipamento: EquipamentoPortal & { fluido: string | null; tensao: string | null; anoFabricacao: string | null; instalacao: string | null; garantiaAte: string | null };
  /** null: o contato não vê o histórico de OS */
  atendimentos: AtendimentoPortal[] | null;
  /** Os que este substituiu, do mais novo ao mais antigo (vazio: nenhum, ou de local que o contato não vê) */
  anteriores: EquipamentoAnteriorPortal[];
  /** null: o contato não vê os documentos do PMOC */
  ocorrencias: OcorrenciaPortal[] | null;
}

/** O que o contato vê das OS: o escopo dele (as que ele abriu, quando não vê todas) */
type EscopoOs = { contatoOrigemId?: string };

/** Os atendimentos do equipamento para este cliente, do mais novo ao mais antigo */
async function atendimentosDoEquipamento(c: ContatoPortal, id: string, escopo: EscopoOs | undefined, agora: Date): Promise<AtendimentoPortal[]> {
  const oss = await prisma.ordemServico.findMany({
    where: {
      empresaId: c.empresaId, clienteId: c.clienteId, status: { not: "CANCELADA" }, ...escopo,
      OR: [{ equipamentoId: id }, { atividades: { some: { equipamentos: { some: { equipamentoId: id } } } } }],
    },
    select: {
      id: true, numero: true, chamadoNumero: true, status: true, descricao: true, criadoEm: true, previsaoConclusao: true, dataConclusao: true,
      atividades: { where: { status: { not: "CANCELADA" } }, orderBy: { criadoEm: "asc" }, select: { ...SELECT_ATIVIDADE_DA_VISITA, tipoOs: { select: { nome: true } } } },
      relatorios: { where: { escopo: "GERAL" }, orderBy: { criadoEm: "desc" }, take: 1, select: { tokenPublico: true } },
    },
    orderBy: { criadoEm: "desc" },
  });
  return oss
    .map((o) => ({ o, visita: visitaParaOCliente(o.atividades, o.previsaoConclusao, agora) }))
    .map(({ o, visita }) => ({
      id: o.id, numero: o.chamadoNumero ?? o.numero, data: o.status === "CONCLUIDA" && o.dataConclusao ? chaveDiaCivil(o.dataConclusao) : visita.dia ?? chaveDiaCivil(o.criadoEm),
      servico: o.atividades[0]?.tipoOs?.nome ?? o.descricao.split("\n")[0].slice(0, 120),
      // O mesmo rótulo do resto do portal ("Em execução", "A reagendar"), não o do escritório
      status: estadoParaOCliente(o.status, visita.passou).rotulo, statusCodigo: o.status,
      relatorio: o.relatorios[0]?.tokenPublico ?? null,
    }))
    .sort((a, b) => (b.data ?? "").localeCompare(a.data ?? ""));
}

/** Trocas seguidas no mesmo lugar: até onde o histórico volta */
const ANTERIORES_MAX = 5;

/**
 * Os equipamentos que este substituiu ("Trocar por outro"), do mais novo ao mais antigo, só para leitura: o inativo não
 * tem página no portal. Só o deste cliente e de um local que o contato vê.
 */
async function anterioresDoEquipamento(c: ContatoPortal, id: string, escopo: EscopoOs | undefined, agora: Date): Promise<EquipamentoAnteriorPortal[]> {
  const lista: EquipamentoAnteriorPortal[] = [];
  const vistos = new Set([id]);
  for (let atual = id; lista.length < ANTERIORES_MAX;) {
    const { noLugarDe } = await trocasDoEquipamento(c.empresaId, atual);
    if (!noLugarDe || vistos.has(noLugarDe.id)) break;
    const e = await prisma.equipamento.findFirst({
      where: { id: noLugarDe.id, empresaId: c.empresaId, unidade: { clienteId: c.clienteId, ativo: true, ...dentroDoLocal(c) } },
      select: { id: true, nome: true, tipo: true, marca: true, modelo: true, capacidade: true, localizacao: true, numeroSerie: true, tipoEquipamento: { select: { nome: true } } },
    });
    if (!e) break;
    vistos.add(e.id);
    lista.push({
      id: e.id,
      rotulo: [nomeNoPortal(e), fabricanteDistinto(e), (e.numeroSerie ?? "").trim() && `S/N ${e.numeroSerie!.trim()}`].filter(Boolean).join(" · "),
      atendimentos: await atendimentosDoEquipamento(c, e.id, escopo, agora),
    });
    atual = e.id;
  }
  return lista;
}

/** O equipamento no portal (null: não é do cliente, está inativo ou num local inativo) */
export async function equipamentoDoPortal(c: ContatoPortal, id: string, op: { verAtendimentos: boolean; verOcorrencias: boolean; escopo?: { contatoOrigemId?: string } }, agora = new Date()): Promise<DetalheEquipamentoPortal | null> {
  const linhas = await buscar(c, id);
  if (!linhas.length) return null;
  const [base] = await montar(c, linhas, agora);
  const e = linhas[0];
  const [oss, anteriores, ocorrencias] = await Promise.all([
    op.verAtendimentos ? atendimentosDoEquipamento(c, id, op.escopo, agora) : Promise.resolve(null),
    op.verAtendimentos ? anterioresDoEquipamento(c, id, op.escopo, agora) : Promise.resolve([]),
    op.verOcorrencias && (await temModulo(c.empresaId, "pmoc")) ? prisma.pmocOcorrencia.findMany({
      where: { empresaId: c.empresaId, ativo: true, equipamentoId: id, pmoc: planoDoCliente(c) },
      select: { id: true, data: true, gravidade: true, descricao: true, situacao: true, resolvidaEm: true, resolucao: true },
      orderBy: [{ data: "desc" }, { criadoEm: "desc" }],
    }) : Promise.resolve(null),
  ]);
  return {
    equipamento: {
      ...base,
      fluido: (e.fluido ?? "").trim() || null, tensao: (e.tensao ?? "").trim() || null, anoFabricacao: (e.anoFabricacao ?? "").trim() || null,
      instalacao: dataISO(e.dataInstalacao), garantiaAte: dataISO(e.garantiaAte),
    },
    atendimentos: oss, anteriores,
    ocorrencias: ocorrencias ? ocorrencias.map((o) => ({
      id: o.id, data: dataISO(o.data)!, gravidade: LABELS_GRAVIDADE[o.gravidade as GravidadeOcorrencia] ?? o.gravidade,
      descricao: o.descricao, situacao: LABELS_SITUACAO[o.situacao as SituacaoOcorrencia] ?? o.situacao, aberta: OCORRENCIA_ABERTA.includes(o.situacao),
      resolvidaEm: dataISO(o.resolvidaEm), resolucao: (o.resolucao ?? "").trim() || null,
    })) : null,
  };
}
