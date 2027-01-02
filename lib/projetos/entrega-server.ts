/**
 * PROJETOS / OBRAS (O-5, PR C) — a ENTREGA DA OBRA no banco: a aba Entrega (os equipamentos da obra com o start-up, os
 * cadastrados em campo, as linhas do contrato, as pendências e o termo), o cadastro em lote dos equipamentos na ficha do
 * cliente (com o QR quando o módulo está ligado), a OS de start-up (pelo caminho de abertura de toda OS), as pendências
 * (punch list), a garantia da obra e o termo de entrega (o link público com a assinatura, o envio e o termo assinado
 * anexado pelo escritório). Tudo filtrado pela empresa e pelo cliente da obra. As regras puras estão em
 * lib/projetos/entrega.ts.
 */
import { MSG_LINK_VENCIDO } from "@/lib/publico/validade";
import { termoVencidoNoLink } from "@/lib/publico/validade-server";
import { documentoDoCliente, empresaDaObra, SELECT_EMPRESA_OBRA } from "@/lib/projetos/cabecalho-documento";
import { horaPadraoDaEmpresa } from "@/lib/calendario/hora-padrao-server";
import { randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { testesDosEquipamentos } from "@/lib/projetos/teste-pressao-server";
import { temModulo } from "@/lib/modulos/servidor";
import { gerarQrCodeEquipamento } from "@/lib/qrcode-server";
import { resolverTipoEquipamento } from "@/lib/tipo-equipamento";
import { prazoAoCriar } from "@/lib/os/prazo-execucao";
import { STATUS_OS_EM_ABERTO } from "@/lib/os/sem-tecnico";
import { comEscopo } from "@/lib/escopo/proprios";
import { criarPrimeiraAtividade, prepararExecucao, proximoNumeroOs } from "@/lib/os/abertura";
import { sincronizarStatusOs } from "@/lib/os/sincronizar-status";
import { FormularioInvalido, definirFormulariosDaAtividade, formulariosParaEscolher, semChecklistGeral } from "@/lib/formularios/da-atividade-server";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { emailConfigAtiva, enviarEmail } from "@/lib/email";
import { emailContatoPrincipal, whatsappContatoPrincipal } from "@/lib/cliente/cobranca-destino";
import { whatsappLink } from "@/lib/utils";
import { chaveDiaBR, deLocalBR } from "@/lib/fuso";
import { situacaoGarantia } from "@/lib/equipamento-garantia";
import { prazosAvisoDaEmpresa } from "@/lib/prazos-aviso-server";
import { dataBR, dataISO, hojeISO, labelSituacao, paraData, podeIrPara, type Situacao } from "@/lib/projetos/regras";
import {
  caminhoPublicoTermo, DESTINO_ACAO, garantiaDaObra, LABEL_CANAL_TERMO, mensagemTermo, MSG_EQUIPAMENTOS_STARTUP, MSG_LINHAS_COM_ERRO, MSG_LOTE_VAZIO,
  MSG_PENDENCIAS_ABERTAS, MSG_SEM_LOCAL, MSG_TERMO_EM_REVISAO, MSG_TERMO_INDISPONIVEL, MSG_TERMO_JA_ASSINADO, pendenciaVencida, statusStartup,
  textoTrilhaPendencia, tokenTermoValido, validarLinhas, type AcaoPendencia, type CanalTermo, type PendenciaInput, type RegistroStartup, type Startup,
} from "@/lib/projetos/entrega";
import { ErroLinhas } from "@/lib/projetos/medicao-server";
import { fabricanteDistinto, nomeDoEquipamento, nomeOuFabricante } from "@/lib/equipamento-descricao";
import { setorESala } from "@/lib/equipamento/rotulo-sala";
import {
  aplicarGarantiaDaObra, enviarDocumento, ErroProjeto, gravarGarantiaTx, MSG_PROJETO_INATIVO, MSG_PROJETO_NAO_ENCONTRADO, mudarSituacaoTx, registrar, retirarGarantiaDaObra,
  type Autor, type QuemFez,
} from "@/lib/projetos/servidor";

type Tx = Prisma.TransactionClient;
type Db = Tx | typeof prisma;

export const MSG_PENDENCIA_NAO_ENCONTRADA = "Pendência não encontrada. Atualize a página.";
export const MSG_EQUIPAMENTO_NAO_ENCONTRADO = "Equipamento não encontrado. Atualize a página.";
export const MSG_PENDENCIA_SITUACAO = "A pendência não está numa situação que permita esta ação.";
export const MSG_SERIE_REPETIDA = "Já existe um equipamento com este número de série neste cliente.";
export const MSG_OBRA_NAO_ENTREGA = (s: string) => `A obra ${labelSituacao(s).toLowerCase()} não pode ser entregue.`;

const novoToken = () => randomBytes(24).toString("base64url");
/** A obra já foi entregue (Entregue ou Encerrada): a trava das pendências não vale mais e o termo só registra a assinatura */
const jaEntregue = (s: string) => s === "ENTREGUE" || s === "ENCERRADO";

async function obra(db: Db, empresaId: string, projetoId: string, exigirAtiva = true) {
  const p = await db.projeto.findFirst({
    where: { id: projetoId, empresaId },
    select: {
      id: true, numero: true, titulo: true, ativo: true, situacao: true, clienteId: true, unidadeId: true, garantiaMeses: true, dataEntrega: true,
      unidade: { select: { nome: true } }, cliente: { select: { nome: true, nomeFantasia: true, email: true, celular: true } },
    },
  });
  if (!p) throw new ErroProjeto(null, MSG_PROJETO_NAO_ENCONTRADO, 404);
  if (exigirAtiva && !p.ativo) throw new ErroProjeto(null, MSG_PROJETO_INATIVO, 409);
  return p;
}

/** As pendências abertas travam a entrega (da obra que ainda não foi entregue) */
async function conferirPendencias(db: Db, empresaId: string, projetoId: string, mensagem?: string) {
  const n = await db.projetoPendencia.count({ where: { projetoId, empresaId, situacao: "ABERTA" } });
  if (n > 0) throw new ErroProjeto(null, mensagem ?? MSG_PENDENCIAS_ABERTAS(n), 409);
}

/** A obra pode ser entregue agora (ou já foi)? */
function conferirSituacao(situacao: string) {
  if (!jaEntregue(situacao) && !podeIrPara(situacao, "ENTREGUE")) throw new ErroProjeto(null, MSG_OBRA_NAO_ENTREGA(situacao), 409);
}

/* ───────── a aba Entrega ───────── */

const SELECT_EQUIP = {
  id: true, nome: true, tipo: true, marca: true, modelo: true, capacidade: true, numeroSerie: true, patrimonio: true, setor: true, localizacao: true, garantiaInicio: true, garantiaAte: true, ativo: true,
  tipoEquipamento: { select: { nome: true } },
} as const;

/** O start-up de cada equipamento: as passagens dele pelas atividades das OS desta obra */
async function startupDosEquipamentos(empresaId: string, projetoId: string, ids: readonly string[]): Promise<Map<string, Startup>> {
  const r = new Map<string, Startup>();
  if (!ids.length) return r;
  const l = await prisma.atividadeEquipamento.findMany({
    // a OS do teste de pressão e vácuo (D-62) não é o start-up
    where: { equipamentoId: { in: [...ids] }, atividade: { empresaId, formulariosDaAtividade: { none: { finalidade: "TESTE" } }, ordemServico: { empresaId, projetoVinculo: { projetoId } } } },
    select: { equipamentoId: true, feito: true, atividade: { select: { status: true, concluidaEm: true, dataAgendada: true, criadoEm: true, ordemServico: { select: { numero: true, status: true } } } } },
  });
  const por = new Map<string, RegistroStartup[]>();
  for (const x of l) {
    const a = x.atividade;
    por.set(x.equipamentoId, [...(por.get(x.equipamentoId) ?? []), {
      osNumero: a.ordemServico.numero, osStatus: a.ordemServico.status, atividadeStatus: a.status, feito: x.feito,
      concluidaEm: a.concluidaEm?.toISOString() ?? null, referencia: (a.concluidaEm ?? a.dataAgendada ?? a.criadoEm).toISOString(),
    }]);
  }
  for (const id of ids) r.set(id, statusStartup(por.get(id) ?? [], (iso) => chaveDiaBR(iso)));
  return r;
}

/** Os equipamentos cadastrados em campo nas OS desta obra que ainda não são da obra (do cliente da obra) */
async function equipamentosDoCampo(empresaId: string, p: { id: string; clienteId: string }) {
  const l = await prisma.atividadeEquipamento.findMany({
    where: {
      atividade: { empresaId, ordemServico: { empresaId, projetoVinculo: { projetoId: p.id } } },
      equipamento: { empresaId, projetoId: null, ativo: true, unidade: { clienteId: p.clienteId } },
    },
    orderBy: { criadoEm: "asc" },
    select: { equipamento: { select: SELECT_EQUIP }, atividade: { select: { ordemServico: { select: { numero: true } } } } },
  });
  const vistos = new Map<string, { equipamento: (typeof l)[number]["equipamento"]; osNumero: string }>();
  for (const x of l) if (!vistos.has(x.equipamento.id)) vistos.set(x.equipamento.id, { equipamento: x.equipamento, osNumero: x.atividade.ordemServico.numero });
  return [...vistos.values()];
}

const equipamentoTela = (e: { id: string; nome: string | null; tipo: string; marca: string; modelo: string; capacidade: string | null; numeroSerie: string | null; patrimonio: string | null; setor: string | null; localizacao: string | null; garantiaAte: Date | null; tipoEquipamento: { nome: string } | null }) => ({
  // O NOME do equipamento (sem nome: tipo + marca + capacidade) e o fabricante sem repetir o nome no modelo
  id: e.id, nome: nomeDoEquipamento(e), fabricante: fabricanteDistinto(e), tipo: e.tipoEquipamento?.nome ?? null, marca: e.marca, modelo: e.modelo, capacidade: e.capacidade, numeroSerie: e.numeroSerie, patrimonio: e.patrimonio,
  setor: e.setor, localizacao: e.localizacao, garantiaAte: dataISO(e.garantiaAte),
});

/** Tudo da aba Entrega. Nunca custo: as linhas do contrato vão sem valor. */
/**
 * As OS da obra que ainda não terminaram, para a entrega avisar quais são (avisa, não trava). `total` conta todas;
 * `lista` traz só as que a pessoa pode ver ("Ver só os próprios" em OS).
 */
async function osAbertasDaObra(empresaId: string, projetoId: string, escopo: Prisma.OrdemServicoWhereInput) {
  const abertas = { empresaId, status: { in: [...STATUS_OS_EM_ABERTO] }, projetoVinculo: { projetoId } } satisfies Prisma.OrdemServicoWhereInput;
  const [total, l] = await Promise.all([
    prisma.ordemServico.count({ where: abertas }),
    prisma.ordemServico.findMany({
      where: comEscopo(abertas, escopo), orderBy: { criadoEm: "asc" },
      select: { id: true, numero: true, status: true, previsaoConclusao: true, atividades: { orderBy: { criadoEm: "asc" }, take: 1, select: { dataAgendada: true } } },
    }),
  ]);
  return { total, lista: l.map((o) => {
    const d = o.atividades[0]?.dataAgendada ?? o.previsaoConclusao;
    return { id: o.id, numero: o.numero, status: o.status as string, dia: d ? chaveDiaBR(d) : null };
  }) };
}

export async function carregarEntrega(empresaId: string, projetoId: string, agora = new Date(), escopoOs: Prisma.OrdemServicoWhereInput = {}) {
  const p = await obra(prisma, empresaId, projetoId, false);
  const hoje = hojeISO(agora);
  const [equipamentos, doCampo, itens, pendencias, termo, tipos, osAbertas] = await Promise.all([
    prisma.equipamento.findMany({ where: { empresaId, projetoId }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }], select: SELECT_EQUIP }),
    equipamentosDoCampo(empresaId, p),
    prisma.projetoItem.findMany({ where: { empresaId, projetoId, planilha: "CONTRATO", quantidade: { gte: 1 } }, orderBy: [{ capitulo: { ordem: "asc" } }, { ordem: "asc" }], select: { id: true, codigo: true, descricao: true, unidade: true, quantidade: true } }),
    prisma.projetoPendencia.findMany({ where: { empresaId, projetoId }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }], select: { id: true, descricao: true, responsavelId: true, prazo: true, situacao: true, justificativa: true, resolvidaPorNome: true, resolvidaEm: true, criadoPorNome: true, criadoEm: true, responsavel: { select: { nome: true } } } }),
    prisma.projetoTermoEntrega.findUnique({ where: { projetoId }, select: { situacao: true, assinadoEm: true, nome: true, documento: true, enviadoEm: true, documentoId: true, assinaturaUrl: true } }),
    prisma.tipoEquipamentoCustom.findMany({ where: { empresaId, ativo: true }, orderBy: { nome: "asc" }, select: { id: true, nome: true } }),
    osAbertasDaObra(empresaId, projetoId, escopoOs),
  ]);
  const startup = await startupDosEquipamentos(empresaId, projetoId, equipamentos.map((e) => e.id));
  const entrega = dataISO(p.dataEntrega);
  return {
    projeto: {
      id: p.id, numero: p.numero, situacao: p.situacao as Situacao, ativo: p.ativo, unidadeId: p.unidadeId, unidadeNome: p.unidade?.nome ?? null,
      garantiaMeses: p.garantiaMeses, dataEntrega: entrega, garantiaAte: garantiaDaObra(entrega, p.garantiaMeses)?.ate ?? null,
    },
    equipamentos: equipamentos.map((e) => ({ ...equipamentoTela(e), startup: startup.get(e.id)! })),
    doCampo: doCampo.map((x) => ({ ...equipamentoTela(x.equipamento), osNumero: x.osNumero })),
    linhasContrato: itens.map((i) => ({ id: i.id, descricao: [i.codigo, i.descricao].filter(Boolean).join(" "), unidade: i.unidade, quantidade: Number(i.quantidade) })),
    pendencias: pendencias.map((x) => {
      const prazo = dataISO(x.prazo);
      return {
        id: x.id, descricao: x.descricao, responsavelId: x.responsavelId, responsavelNome: x.responsavel?.nome ?? null, prazo, situacao: x.situacao,
        justificativa: x.justificativa, resolvidaPorNome: x.resolvidaPorNome, resolvidaEm: x.resolvidaEm?.toISOString() ?? null, criadoPorNome: x.criadoPorNome,
        criadoEm: x.criadoEm.toISOString(), vencida: pendenciaVencida({ situacao: x.situacao, prazo }, hoje),
      };
    }),
    termo: termo ? {
      situacao: termo.situacao, assinadoEm: termo.assinadoEm?.toISOString() ?? null, nome: termo.nome, documento: termo.documento,
      enviadoEm: termo.enviadoEm?.toISOString() ?? null, documentoId: termo.documentoId, comAssinatura: !!termo.assinaturaUrl,
    } : null,
    tiposEquipamento: tipos, osAbertas,
  };
}
export type EntregaTela = Awaited<ReturnType<typeof carregarEntrega>>;

/* ───────── a garantia ───────── */

export async function definirGarantia(empresaId: string, projetoId: string, meses: number | null, quem: QuemFez) {
  const mudou = await prisma.$transaction((tx) => gravarGarantiaTx(tx, empresaId, projetoId, meses, quem));
  return { mudou };
}

/* ───────── os equipamentos da obra na ficha do cliente ───────── */

/**
 * O cadastro em lote, numa transação só: os equipamentos novos nascem no local da obra (com a obra), os cadastrados em
 * campo nas OS da obra passam a ser da obra (nunca duplicados). Depois da entrega, os novos já ganham a garantia da obra.
 * O QR de cada novo sai quando o módulo QR Codes está ligado; a falha do QR não desfaz o equipamento.
 */
export async function cadastrarEquipamentos(empresaId: string, projetoId: string, d: { vincular: string[]; linhas: unknown[] }, quem: QuemFez) {
  const p = await obra(prisma, empresaId, projetoId);
  const vincular = [...new Set(d.vincular)];
  if (!vincular.length && !d.linhas.length) throw new ErroProjeto(null, MSG_LOTE_VAZIO);
  if (d.linhas.length && !p.unidadeId) throw new ErroProjeto("unidadeId", MSG_SEM_LOCAL);
  const { ok: linhas, campos } = validarLinhas(d.linhas);
  // O tipo de cada linha: desta empresa e ativo (a mesma regra do cadastro de equipamento)
  const tipos = new Map<string, { tipo: string; tipoEquipamentoId: string | null } | { erro: string }>();
  for (const id of new Set(linhas.map((l) => l.tipoEquipamentoId))) tipos.set(id, await resolverTipoEquipamento(empresaId, "", id));
  // O número de série que já existe neste cliente (ou repetido no lote) não vira outro equipamento
  const series = linhas.map((l) => l.numeroSerie).filter(Boolean);
  const existentes = series.length ? new Set((await prisma.equipamento.findMany({
    where: { empresaId, numeroSerie: { in: series, mode: "insensitive" }, unidade: { clienteId: p.clienteId } }, select: { numeroSerie: true },
  })).map((e) => (e.numeroSerie ?? "").toLowerCase())) : new Set<string>();
  let j = 0;
  const vistas = new Set<string>();
  d.linhas.forEach((_, i) => {
    if (Object.keys(campos).some((k) => k.startsWith(`linha:${i}.`))) return;
    const l = linhas[j++];
    const t = tipos.get(l.tipoEquipamentoId);
    if (t && "erro" in t) campos[`linha:${i}.tipoEquipamentoId`] = t.erro;
    const serie = l.numeroSerie.toLowerCase();
    if (serie && (existentes.has(serie) || vistas.has(serie))) campos[`linha:${i}.numeroSerie`] = MSG_SERIE_REPETIDA;
    if (serie) vistas.add(serie);
  });
  const comErro = new Set(Object.keys(campos).map((k) => k.split(".")[0])).size;
  if (comErro) throw new ErroLinhas(campos, comErro === 1 && Object.keys(campos).length === 1 ? Object.values(campos)[0] : MSG_LINHAS_COM_ERRO(comErro));

  // Os do campo: desta empresa, do cliente da obra, ativos, numa atividade das OS desta obra e ainda sem obra
  if (vincular.length) {
    const achados = await prisma.equipamento.findMany({
      where: {
        id: { in: vincular }, empresaId, ativo: true, projetoId: null, unidade: { clienteId: p.clienteId },
        atividades: { some: { atividade: { empresaId, ordemServico: { projetoVinculo: { projetoId } } } } },
      },
      select: { id: true },
    });
    if (achados.length !== vincular.length) throw new ErroProjeto(null, MSG_EQUIPAMENTO_NAO_ENCONTRADO, 404);
  }

  const criados = await prisma.$transaction(async (tx) => {
    const ids: string[] = [];
    for (const l of linhas) {
      const t = tipos.get(l.tipoEquipamentoId) as { tipo: string; tipoEquipamentoId: string | null };
      const e = await tx.equipamento.create({
        data: {
          empresaId, unidadeId: p.unidadeId!, projetoId, tipo: t.tipo as never, tipoEquipamentoId: t.tipoEquipamentoId, marca: l.marca, modelo: l.modelo,
          capacidade: l.capacidade || null, numeroSerie: l.numeroSerie || null, patrimonio: l.patrimonio || null, setor: l.setor || null, localizacao: l.localizacao || null,
        },
        select: { id: true },
      });
      ids.push(e.id);
    }
    if (vincular.length) {
      const n = await tx.equipamento.updateMany({ where: { id: { in: vincular }, empresaId, projetoId: null }, data: { projetoId } });
      if (n.count !== vincular.length) throw new ErroProjeto(null, MSG_EQUIPAMENTO_NAO_ENCONTRADO, 409);
    }
    // A obra já entregue: o equipamento que entra agora ganha a garantia da obra (só o que não tem garantia nenhuma)
    if (jaEntregue(p.situacao)) await aplicarGarantiaDaObra(tx, empresaId, projetoId, dataISO(p.dataEntrega), p.garantiaMeses, [...ids, ...vincular]);
    const partes = [
      ids.length ? `Cadastrou ${ids.length} ${ids.length === 1 ? "equipamento" : "equipamentos"} na ficha do cliente` : null,
      vincular.length ? `${ids.length ? "ligou" : "Ligou"} à obra ${vincular.length} ${vincular.length === 1 ? "equipamento cadastrado" : "equipamentos cadastrados"} em campo` : null,
    ].filter(Boolean);
    await registrar(tx, empresaId, projetoId, quem, "EQUIPAMENTOS", `${partes.join("; ")}.`);
    return ids;
  });

  let qrcodes = 0, avisoQr: string | null = null;
  if (criados.length && (await temModulo(empresaId, "qrcodes"))) {
    for (const id of criados) {
      try { await gerarQrCodeEquipamento(empresaId, id); qrcodes++; } catch (e) { console.error("Falha ao gerar QR do equipamento", e); }
    }
    if (qrcodes < criados.length) avisoQr = "Os equipamentos foram salvos, mas parte dos QR Codes não pôde ser gerada agora. Gere pela ficha do equipamento.";
  }
  return { criados: criados.length, vinculados: vincular.length, qrcodes, avisoQr };
}

/**
 * CE-08: o equipamento ligado à obra errada sai dela. A ficha do cliente continua com ele; a garantia que a obra deu
 * sai junto (a do fabricante fica).
 */
export async function removerEquipamentoDaObra(empresaId: string, projetoId: string, equipamentoId: string, quem: QuemFez) {
  const p = await obra(prisma, empresaId, projetoId);
  await prisma.$transaction(async (tx) => {
    const e = await tx.equipamento.findFirst({ where: { id: equipamentoId, empresaId, projetoId }, select: { nome: true, marca: true, modelo: true } });
    if (!e) throw new ErroProjeto(null, MSG_EQUIPAMENTO_NAO_ENCONTRADO, 404);
    await retirarGarantiaDaObra(tx, empresaId, projetoId, p.dataEntrega ? dataISO(p.dataEntrega) : null, p.garantiaMeses, [equipamentoId]);
    await tx.equipamento.updateMany({ where: { id: equipamentoId, empresaId, projetoId }, data: { projetoId: null } });
    await registrar(tx, empresaId, projetoId, quem, "EQUIPAMENTOS", `Removeu da obra ${nomeOuFabricante(e)}.`);
  });
  return { ok: true };
}

/* ───────── a OS de start-up ───────── */

/**
 * Uma OS para o cliente e o local da obra, ligada à obra, com UMA atividade do tipo de OS escolhido e os equipamentos
 * escolhidos. D-63: cada tipo de equipamento responde o formulário escolhido (o de instalação com start-up), sem a rotina
 * da preventiva; o tipo sem escolha segue a configuração de checklists e formulários do tipo de OS. Pelo caminho
 * de abertura de toda OS (número pelo contador, quem executa obrigatório, a 1ª atividade, o status pela Central).
 */
export async function gerarOsStartup(empresaId: string, projetoId: string, d: { tipoOsId: string; tecnicoId: string | null; dataAgendada: string | null; equipamentoIds: string[]; formularios?: Record<string, string> }, quem: QuemFez) {
  const p = await obra(prisma, empresaId, projetoId);
  const ids = [...new Set(d.equipamentoIds)];
  if (!ids.length) throw new ErroProjeto("equipamentoIds", MSG_EQUIPAMENTOS_STARTUP);
  const tipo = await prisma.tipoOs.findFirst({ where: { id: d.tipoOsId, empresaId }, select: { id: true, nome: true } });
  if (!tipo) throw new ErroProjeto("tipoOsId", "Tipo de OS não encontrado. Atualize a página.", 404);
  const equipamentos = await prisma.equipamento.findMany({ where: { id: { in: ids }, empresaId, projetoId, ativo: true }, select: { id: true, tipoEquipamentoId: true } });
  if (equipamentos.length !== ids.length) throw new ErroProjeto("equipamentoIds", MSG_EQUIPAMENTO_NAO_ENCONTRADO, 404);
  const prep = await prepararExecucao(empresaId, {
    // o dia escolhido na hora padrão da agenda da empresa (antes, 12:00 fixo)
    tipoOsId: tipo.id, dataAgendada: d.dataAgendada ? deLocalBR(`${d.dataAgendada}T${await horaPadraoDaEmpresa(empresaId)}`)?.toISOString() ?? null : null,
    tecnicoIds: d.tecnicoId ? [d.tecnicoId] : [], responsavelId: d.tecnicoId,
  });
  if ("erro" in prep) throw new ErroProjeto("tecnicoId", prep.erro);
  let atividadeStartup = "";
  const os = await prisma.$transaction(async (tx) => {
    const numero = await proximoNumeroOs(tx, empresaId);
    const criada = await tx.ordemServico.create({
      data: {
        empresaId, numero, clienteId: p.clienteId, unidadeId: p.unidadeId, responsavelId: quem.usuarioId, criadoPorId: quem.usuarioId,
        prioridade: "NORMAL", status: "ABERTA", descricao: `Start-up e comissionamento dos equipamentos da obra ${p.numero} ${p.titulo}.`,
        // O prazo padrão do tipo de OS, como na OS aberta à mão
        prazoExecucao: prazoAoCriar({ dataAgendada: prep.execucao.dataAgendada, diasDoTipo: prep.execucao.prazoExecucaoDias }),
      },
      select: { id: true, numero: true },
    });
    const atividadeId = await criarPrimeiraAtividade(tx, empresaId, criada.id, prep.execucao);
    await tx.atividadeEquipamento.createMany({ data: ids.map((equipamentoId) => ({ atividadeId, equipamentoId })) });
    atividadeStartup = atividadeId;
    await definirFormulariosDaAtividade(tx, { empresaId, usuarioId: quem.usuarioId }, atividadeId, d.formularios ?? {}, equipamentos.flatMap((e) => (e.tipoEquipamentoId ? [e.tipoEquipamentoId] : [])), "STARTUP");
    await tx.osHistorico.create({ data: { ordemServicoId: criada.id, usuarioId: quem.usuarioId, acao: "OS criada", detalhes: `Ordem de serviço ${numero} criada pela obra ${p.numero} (start-up de ${ids.length} ${ids.length === 1 ? "equipamento" : "equipamentos"}).` } });
    await tx.projetoOs.create({ data: { empresaId, projetoId, ordemServicoId: criada.id, origem: "VINCULADA", criadoPorId: quem.usuarioId } });
    await registrar(tx, empresaId, projetoId, quem, "STARTUP", `${numero} (${tipo.nome}): ${ids.length} ${ids.length === 1 ? "equipamento" : "equipamentos"}.`);
    return criada;
  }, { timeout: 20_000 }).catch((e: unknown) => { throw e instanceof FormularioInvalido ? new ErroProjeto("formularios", e.message, 409) : e; });
  await semChecklistGeral(empresaId, atividadeStartup);
  await sincronizarStatusOs(os.id, empresaId, quem.usuarioId);
  return os;
}

/** D-63: o formulário de cada tipo de equipamento da obra, para a janela do start-up */
export async function formulariosDoStartup(empresaId: string, projetoId: string) {
  await obra(prisma, empresaId, projetoId);
  const equipamentos = await prisma.equipamento.findMany({ where: { empresaId, projetoId, ativo: true }, select: { id: true, tipoEquipamentoId: true } });
  return {
    ...(await formulariosParaEscolher(empresaId, [...new Set(equipamentos.flatMap((e) => (e.tipoEquipamentoId ? [e.tipoEquipamentoId] : [])))], "STARTUP")),
    /** O tipo de cada equipamento (sem tipo = sem formulário) */ tipoDe: Object.fromEntries(equipamentos.map((e) => [e.id, e.tipoEquipamentoId])) as Record<string, string | null>,
  };
}
export type FormulariosDoStartup = Awaited<ReturnType<typeof formulariosDoStartup>>;

/* ───────── as pendências (punch list) ───────── */

async function validarResponsavel(empresaId: string, id: string | null) {
  if (!id) return null;
  const u = await prisma.usuario.findFirst({ where: { id, empresaId }, select: { nome: true } });
  if (!u) throw new ErroProjeto("responsavelId", "Responsável não encontrado. Atualize a página.", 404);
  return u.nome;
}
async function pendencia(db: Db, empresaId: string, projetoId: string, id: string) {
  const x = await db.projetoPendencia.findFirst({ where: { id, projetoId, empresaId }, select: { id: true, descricao: true, situacao: true, responsavelId: true, prazo: true } });
  if (!x) throw new ErroProjeto(null, MSG_PENDENCIA_NAO_ENCONTRADA, 404);
  return x;
}

export async function criarPendencia(empresaId: string, projetoId: string, d: PendenciaInput, quem: QuemFez) {
  await obra(prisma, empresaId, projetoId);
  const resp = await validarResponsavel(empresaId, d.responsavelId);
  return prisma.$transaction(async (tx) => {
    const x = await tx.projetoPendencia.create({
      data: { empresaId, projetoId, descricao: d.descricao, responsavelId: d.responsavelId, prazo: paraData(d.prazo), criadoPorNome: quem.usuarioNome },
      select: { id: true },
    });
    const extra = [resp ? `responsável ${resp}` : null, d.prazo ? `prazo ${dataBR(d.prazo)}` : null].filter(Boolean).join(", ");
    await registrar(tx, empresaId, projetoId, quem, "PENDENCIA", textoTrilhaPendencia("CRIOU", d.descricao, extra || null));
    return x;
  });
}

export async function editarPendencia(empresaId: string, projetoId: string, id: string, d: PendenciaInput, quem: QuemFez) {
  await obra(prisma, empresaId, projetoId);
  const x = await pendencia(prisma, empresaId, projetoId, id);
  const resp = await validarResponsavel(empresaId, d.responsavelId);
  const mudancas = [
    x.descricao !== d.descricao ? "descrição" : null,
    (x.responsavelId ?? null) !== d.responsavelId ? `responsável ${resp ?? "—"}` : null,
    dataISO(x.prazo) !== d.prazo ? `prazo ${d.prazo ? dataBR(d.prazo) : "—"}` : null,
  ].filter(Boolean);
  if (!mudancas.length) return { mudou: false };
  await prisma.$transaction(async (tx) => {
    await tx.projetoPendencia.update({ where: { id }, data: { descricao: d.descricao, responsavelId: d.responsavelId, prazo: paraData(d.prazo) } });
    await registrar(tx, empresaId, projetoId, quem, "PENDENCIA", textoTrilhaPendencia("EDITOU", d.descricao, mudancas.join(", ")));
  });
  return { mudou: true };
}

/** Resolver, justificar (com a justificativa) ou reabrir; a troca só vale da situação esperada (dois cliques não repetem) */
export async function acaoPendencia(empresaId: string, projetoId: string, id: string, acao: AcaoPendencia, justificativa: string | null, quem: QuemFez, agora = new Date()) {
  await obra(prisma, empresaId, projetoId);
  const x = await pendencia(prisma, empresaId, projetoId, id);
  const regra = DESTINO_ACAO[acao];
  if (!regra.de.includes(x.situacao as never)) throw new ErroProjeto(null, MSG_PENDENCIA_SITUACAO, 409);
  await prisma.$transaction(async (tx) => {
    const fecha = acao !== "REABRIR";
    const n = await tx.projetoPendencia.updateMany({
      where: { id, situacao: x.situacao },
      data: {
        situacao: regra.para, justificativa: acao === "JUSTIFICAR" ? justificativa : null,
        resolvidaPorNome: fecha ? quem.usuarioNome : null, resolvidaEm: fecha ? agora : null,
      },
    });
    if (!n.count) throw new ErroProjeto(null, MSG_PENDENCIA_SITUACAO, 409);
    await registrar(tx, empresaId, projetoId, quem, "PENDENCIA", textoTrilhaPendencia(acao, x.descricao, justificativa));
  });
  return { situacao: regra.para };
}

export async function excluirPendencia(empresaId: string, projetoId: string, id: string, quem: QuemFez) {
  await obra(prisma, empresaId, projetoId);
  const x = await pendencia(prisma, empresaId, projetoId, id);
  await prisma.$transaction(async (tx) => {
    await tx.projetoPendencia.delete({ where: { id: x.id } });
    await registrar(tx, empresaId, projetoId, quem, "PENDENCIA", `Pendência excluída: ${x.descricao.length > 120 ? `${x.descricao.slice(0, 117)}...` : x.descricao}`);
  });
}

/* ───────── a entrega e o termo ───────── */

/** "Entregar sem termo": a garantia (quando veio) e a obra para Entregue, travada pelas pendências abertas */
export async function entregarSemTermo(empresaId: string, projetoId: string, garantiaMeses: number | null | undefined, quem: QuemFez, agora = new Date()) {
  await prisma.$transaction(async (tx) => {
    if (garantiaMeses !== undefined) await gravarGarantiaTx(tx, empresaId, projetoId, garantiaMeses, quem);
    await mudarSituacaoTx(tx, empresaId, projetoId, "ENTREGUE", null, quem, agora);
  });
  return { ok: true };
}

/** O termo da obra (criado na primeira vez, com o link) */
async function garantirTermo(empresaId: string, projetoId: string) {
  const t = await prisma.projetoTermoEntrega.findUnique({ where: { projetoId }, select: { id: true, token: true, situacao: true } });
  if (t) return t;
  try {
    return await prisma.projetoTermoEntrega.create({ data: { empresaId, projetoId, token: novoToken() }, select: { id: true, token: true, situacao: true } });
  } catch {
    // Dois cliques ao mesmo tempo: o outro criou
    return prisma.projetoTermoEntrega.findUniqueOrThrow({ where: { projetoId }, select: { id: true, token: true, situacao: true } });
  }
}

/**
 * Envia o termo para o cliente assinar (WhatsApp, e-mail ou link), com a trilha. A obra precisa poder ser entregue e,
 * antes da entrega, sem pendência aberta. O termo já assinado não vai de novo.
 */
export async function enviarTermo(empresaId: string, projetoId: string, canal: CanalTermo, origem: string, quem: QuemFez, garantiaMeses?: number | null, agora = new Date()) {
  const p = await obra(prisma, empresaId, projetoId);
  conferirSituacao(p.situacao);
  if (!jaEntregue(p.situacao)) await conferirPendencias(prisma, empresaId, projetoId);
  const t = await garantirTermo(empresaId, projetoId);
  if (t.situacao === "ASSINADO") throw new ErroProjeto(null, MSG_TERMO_JA_ASSINADO, 409);
  if (garantiaMeses !== undefined) await prisma.$transaction((tx) => gravarGarantiaTx(tx, empresaId, projetoId, garantiaMeses, quem));
  const empresa = await prisma.empresa.findUniqueOrThrow({ where: { id: empresaId }, select: { nome: true, nomeFantasia: true } });
  const nomeObra = `${p.numero} ${p.titulo}`;
  const publicUrl = `${origem.replace(/\/+$/, "")}${caminhoPublicoTermo(t.token)}`;
  const mensagem = mensagemTermo({ obra: nomeObra, url: publicUrl, empresa: empresa.nomeFantasia || empresa.nome });
  const [telefone, email] = await Promise.all([whatsappContatoPrincipal(p.clienteId, p.cliente.celular), emailContatoPrincipal(p.clienteId, p.cliente.email)]);
  let emailEnviado = false, erroEmail: string | null = null, para: string | null = null;
  if (canal === "WHATSAPP") para = telefone;
  if (canal === "EMAIL") {
    para = email;
    if (await emailConfigAtiva(empresaId)) {
      if (!email) throw new ErroProjeto(null, "O cliente não tem e-mail no cadastro. Cadastre o e-mail ou envie por WhatsApp.", 422);
      const r = await enviarEmail(empresaId, {
        tipo: "PROJETO_TERMO_ENTREGA", para: email, referenciaId: p.id, referenciaTipo: "Projeto",
        variaveis: { cliente_nome: nomeExibido(p.cliente), obra: nomeObra, link_documento: publicUrl },
      }).catch(() => ({ ok: false, erro: "Não foi possível enviar. Tente de novo." }));
      emailEnviado = r.ok;
      if (!r.ok) erroEmail = r.erro ?? "Não foi possível enviar o e-mail. Tente de novo.";
    }
  }
  if (!erroEmail) {
    const destino = canal === "WHATSAPP" ? (telefone ? ` para ${telefone}` : "") : canal === "EMAIL" ? (email ? ` para ${email}` : "") : "";
    await prisma.$transaction(async (tx) => {
      await tx.projetoTermoEntrega.update({ where: { id: t.id }, data: { enviadoEm: agora } });
      await registrar(tx, empresaId, projetoId, quem, "TERMO", `Enviou o termo de entrega ${LABEL_CANAL_TERMO[canal]}${destino}.`);
    });
  }
  return {
    canal, publicUrl, emailEnviado, erroEmail, para,
    whatsappUrl: telefone ? whatsappLink(telefone, mensagem) : `https://wa.me/?text=${encodeURIComponent(mensagem)}`,
    mailtoUrl: `mailto:${encodeURIComponent(email ?? "")}?subject=${encodeURIComponent(`Termo de entrega da obra ${nomeObra}`)}&body=${encodeURIComponent(mensagem)}`,
  };
}

/** "Gerar novo link": troca o token; o link anterior deixa de abrir. Com a trilha. */
export async function novoLinkTermo(empresaId: string, projetoId: string, quem: QuemFez) {
  await obra(prisma, empresaId, projetoId);
  const t = await prisma.projetoTermoEntrega.findUnique({ where: { projetoId }, select: { id: true } });
  if (!t) throw new ErroProjeto(null, "O termo ainda não foi enviado.", 409);
  await prisma.$transaction(async (tx) => {
    await tx.projetoTermoEntrega.update({ where: { id: t.id }, data: { token: novoToken() } });
    await registrar(tx, empresaId, projetoId, quem, "TERMO", "Gerou novo link do termo de entrega: o anterior deixou de abrir.");
  });
  return { ok: true };
}

/**
 * O cliente assina pelo link: nome, documento opcional, a assinatura e o IP. Só o termo pendente da obra ativa; com uma
 * pendência aberta, o termo está em revisão. Assinado, a obra vai para Entregue (com a trilha, a data e a garantia) na
 * mesma transação; a obra já entregue só registra a assinatura.
 */
export async function assinarTermoPeloLink(token: string, d: { nome: string; documento: string | null; assinaturaUrl: string | null; ip?: string | null }, agora = new Date()) {
  if (!tokenTermoValido(token)) throw new ErroProjeto(null, MSG_TERMO_INDISPONIVEL, 404);
  const t = await prisma.projetoTermoEntrega.findUnique({ where: { token }, select: { id: true, empresaId: true, projetoId: true, situacao: true, projeto: { select: { ativo: true, situacao: true } } } });
  if (!t || !t.projeto.ativo) throw new ErroProjeto(null, MSG_TERMO_INDISPONIVEL, 404);
  if (await termoVencidoNoLink(token)) throw new ErroProjeto(null, MSG_LINK_VENCIDO, 410);
  if (t.situacao === "ASSINADO") throw new ErroProjeto(null, MSG_TERMO_JA_ASSINADO, 409);
  if (!jaEntregue(t.projeto.situacao) && !podeIrPara(t.projeto.situacao, "ENTREGUE")) throw new ErroProjeto(null, MSG_TERMO_INDISPONIVEL, 409);
  await prisma.$transaction(async (tx) => {
    if (!jaEntregue(t.projeto.situacao)) await conferirPendencias(tx, t.empresaId, t.projetoId, MSG_TERMO_EM_REVISAO);
    const n = await tx.projetoTermoEntrega.updateMany({
      where: { id: t.id, token, situacao: "PENDENTE" },
      data: { situacao: "ASSINADO", assinadoEm: agora, nome: d.nome, documento: d.documento, assinaturaUrl: d.assinaturaUrl, ip: d.ip ?? null },
    });
    if (!n.count) throw new ErroProjeto(null, MSG_TERMO_JA_ASSINADO, 409);
    const quem: Autor = { usuarioId: null, usuarioNome: d.nome };
    await registrar(tx, t.empresaId, t.projetoId, quem, "TERMO", `Termo de entrega assinado pelo cliente no link (${d.nome}${d.documento ? `, ${d.documento}` : ""})${d.ip ? `. IP ${d.ip}` : ""}.`);
    if (!jaEntregue(t.projeto.situacao)) await mudarSituacaoTx(tx, t.empresaId, t.projetoId, "ENTREGUE", null, quem, agora);
  });
  return { ok: true };
}

/**
 * O escritório anexa o termo assinado: vira documento "Termo de entrega" da obra (com quem assinou) e a obra vai para
 * Entregue (travada pelas pendências abertas). A obra já entregue só guarda o termo.
 */
export async function anexarTermoAssinado(empresaId: string, projetoId: string, d: { nome: string; garantiaMeses?: number | null }, arquivo: { nome: string; tipo: string; tamanho: number; conteudo: string }, quem: QuemFez, agora = new Date()) {
  const p = await obra(prisma, empresaId, projetoId);
  conferirSituacao(p.situacao);
  if (!jaEntregue(p.situacao)) await conferirPendencias(prisma, empresaId, projetoId);
  const atual = await prisma.projetoTermoEntrega.findUnique({ where: { projetoId }, select: { situacao: true } });
  if (atual?.situacao === "ASSINADO") throw new ErroProjeto(null, MSG_TERMO_JA_ASSINADO, 409);
  const doc = await enviarDocumento(empresaId, projetoId, { tipo: "TERMO_ENTREGA", descricao: `Termo de entrega assinado por ${d.nome}` }, arquivo, quem);
  await prisma.$transaction(async (tx) => {
    const dados = { situacao: "ASSINADO", assinadoEm: agora, nome: d.nome, documento: null, assinaturaUrl: null, ip: null, documentoId: doc.id };
    if (atual) {
      const n = await tx.projetoTermoEntrega.updateMany({ where: { projetoId, situacao: "PENDENTE" }, data: dados });
      if (!n.count) throw new ErroProjeto(null, MSG_TERMO_JA_ASSINADO, 409);
    } else await tx.projetoTermoEntrega.create({ data: { empresaId, projetoId, token: novoToken(), ...dados } });
    await registrar(tx, empresaId, projetoId, quem, "TERMO", `Anexou o termo de entrega assinado por ${d.nome} (${arquivo.nome}).`);
    if (d.garantiaMeses !== undefined) await gravarGarantiaTx(tx, empresaId, projetoId, d.garantiaMeses, quem);
    if (!jaEntregue(p.situacao)) await mudarSituacaoTx(tx, empresaId, projetoId, "ENTREGUE", null, quem, agora);
  });
  return { ok: true, documentoId: doc.id };
}

export const MSG_TERMO_ASSINADO_NO_LINK = "O cliente assinou o termo pelo link. A assinatura não se remove.";

/**
 * CE-09: o termo anexado errado se remove. O documento sai da lista e o termo volta a pendente, para anexar ou enviar
 * de novo. A situação da obra não muda. O que o cliente assinou pelo link fica.
 */
export async function removerTermoAnexado(empresaId: string, projetoId: string, quem: QuemFez) {
  await obra(prisma, empresaId, projetoId);
  await prisma.$transaction(async (tx) => {
    const t = await tx.projetoTermoEntrega.findFirst({ where: { projetoId, empresaId }, select: { id: true, situacao: true, documentoId: true, nome: true } });
    if (!t || t.situacao !== "ASSINADO") throw new ErroProjeto(null, "Não há termo assinado para remover.", 409);
    if (!t.documentoId) throw new ErroProjeto(null, MSG_TERMO_ASSINADO_NO_LINK, 409);
    const n = await tx.projetoTermoEntrega.updateMany({
      where: { id: t.id, situacao: "ASSINADO", documentoId: t.documentoId },
      data: { situacao: "PENDENTE", assinadoEm: null, nome: null, documento: null, assinaturaUrl: null, ip: null, documentoId: null },
    });
    if (!n.count) throw new ErroProjeto(null, "O termo mudou. Atualize a tela.", 409);
    await tx.projetoDocumento.updateMany({ where: { id: t.documentoId, projetoId, empresaId }, data: { ativo: false } });
    await registrar(tx, empresaId, projetoId, quem, "TERMO", `Removeu o termo de entrega anexado${t.nome ? ` (assinado por ${t.nome})` : ""}.`);
  });
  return { ok: true };
}

/* ───────── os dados do termo (o PDF e a página do link) ───────── */

export type ReferenciaTermo = { token: string } | { empresaId: string; projetoId: string };

/**
 * O termo de entrega: a empresa, a obra e o cliente, a data da entrega, os equipamentos (com a garantia e o start-up), as
 * pendências justificadas, a garantia da obra e a assinatura. NUNCA custos nem valores. Pelo token: só a obra ativa e o
 * token atual. Pelo escritório: a prévia, mesmo sem o termo ter sido enviado.
 */
export async function carregarTermo(ref: ReferenciaTermo, agora = new Date()) {
  let empresaId: string, projetoId: string;
  let termo: { token: string; situacao: string; assinadoEm: Date | null; nome: string | null; documento: string | null; assinaturaUrl: string | null; documentoId: string | null } | null;
  const SEL = { token: true, situacao: true, assinadoEm: true, nome: true, documento: true, assinaturaUrl: true, documentoId: true, empresaId: true, projetoId: true, projeto: { select: { ativo: true } } } as const;
  if ("token" in ref) {
    if (!tokenTermoValido(ref.token)) return null;
    const t = await prisma.projetoTermoEntrega.findUnique({ where: { token: ref.token }, select: SEL });
    if (!t || !t.projeto.ativo) return null;
    ({ empresaId, projetoId } = t); termo = t;
  } else {
    ({ empresaId, projetoId } = ref);
    termo = await prisma.projetoTermoEntrega.findFirst({ where: { projetoId, empresaId }, select: SEL });
  }
  const p = await prisma.projeto.findFirst({
    where: { id: projetoId, empresaId },
    select: {
      id: true, numero: true, titulo: true, situacao: true, ativo: true, dataEntrega: true, garantiaMeses: true,
      cliente: { select: { nome: true, nomeFantasia: true, cpfCnpj: true } },
      unidade: { select: { nome: true, logradouro: true, numero: true, bairro: true, cidade: true, estado: true } },
      empresa: { select: SELECT_EMPRESA_OBRA },
    },
  });
  if (!p) return null;
  const [equipamentos, justificadas, abertas] = await Promise.all([
    prisma.equipamento.findMany({ where: { empresaId, projetoId }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }], select: SELECT_EQUIP }),
    prisma.projetoPendencia.findMany({ where: { empresaId, projetoId, situacao: "JUSTIFICADA" }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }], select: { descricao: true, justificativa: true } }),
    prisma.projetoPendencia.count({ where: { empresaId, projetoId, situacao: "ABERTA" } }),
  ]);
  const idsEquip = equipamentos.map((e) => e.id);
  const [startup, testes] = await Promise.all([startupDosEquipamentos(empresaId, projetoId, idsEquip), testesDosEquipamentos(empresaId, projetoId, idsEquip)]);
  const hoje = hojeISO(agora);
  const entrega = dataISO(p.dataEntrega);
  // Antes da entrega, a garantia da obra prevista conta de hoje (o dia em que o cliente assina)
  const garantia = garantiaDaObra(entrega ?? hoje, p.garantiaMeses);
  const u = p.unidade, e = p.empresa;
  const situacao = (termo?.situacao ?? "PENDENTE") as "PENDENTE" | "ASSINADO";
  const entregavel = jaEntregue(p.situacao) || podeIrPara(p.situacao, "ENTREGUE");
  return {
    projetoId: p.id, empresaId, token: termo?.token ?? null, situacao,
    podeAssinar: !!termo && situacao === "PENDENTE" && p.ativo && entregavel && (jaEntregue(p.situacao) || abertas === 0),
    emRevisao: situacao === "PENDENTE" && !jaEntregue(p.situacao) && abertas > 0,
    assinatura: termo && situacao === "ASSINADO" ? {
      nome: termo.nome, documento: termo.documento, assinadoEm: termo.assinadoEm?.toISOString() ?? null, assinaturaUrl: termo.assinaturaUrl,
      origem: termo.documentoId ? "DOCUMENTO" as const : "LINK" as const,
    } : null,
    empresa: empresaDaObra(e),
    obra: {
      numero: p.numero, titulo: p.titulo, situacao: labelSituacao(p.situacao), cliente: p.cliente.nomeFantasia || p.cliente.nome, cpfCnpj: documentoDoCliente(p.cliente.cpfCnpj),
      local: u ? [u.nome, [[u.logradouro, u.numero].filter(Boolean).join(", "), u.bairro, [u.cidade, u.estado].filter(Boolean).join("/")].filter(Boolean).join(" — ")].filter(Boolean).join(" · ") : null,
      dataEntrega: entrega,
    },
    garantia: garantia ? { meses: p.garantiaMeses!, ate: garantia.ate, prevista: !entrega } : null,
    equipamentos: equipamentos.map((x) => ({
      nome: nomeDoEquipamento(x), fabricante: fabricanteDistinto(x),
      tipo: x.tipoEquipamento?.nome ?? null, marca: x.marca, modelo: x.modelo, capacidade: x.capacidade, numeroSerie: x.numeroSerie, tag: x.patrimonio,
      ambiente: setorESala(x),
      garantiaAte: dataISO(x.garantiaAte) ?? (garantia && !x.garantiaInicio ? garantia.ate : null),
      startup: startup.get(x.id)!.texto,
    })),
    /** D-62: a pressão, o vácuo e o dia do teste, de quem tem medida respondida nas OS da obra */
    testes: equipamentos.flatMap((x) => { const t = testes.get(x.id); return t ? [{ nome: nomeDoEquipamento(x), tag: x.patrimonio, dia: t.dia, medidas: t.medidas }] : []; }),
    pendenciasJustificadas: justificadas.map((x) => ({ descricao: x.descricao, justificativa: x.justificativa ?? "" })),
    emitidoEm: chaveDiaBR(agora),
    nomeArquivo: `${p.numero} - Termo de entrega.pdf`,
  };
}
export type TermoEntrega = NonNullable<Awaited<ReturnType<typeof carregarTermo>>>;

/* ───────── a garantia na ficha do cliente ───────── */

/** As obras entregues do cliente, com a garantia da obra e a situação dela (vigente, vencendo, vencida) */
export async function obrasEntreguesDoCliente(empresaId: string, clienteId: string, agora = new Date()) {
  const l = await prisma.projeto.findMany({
    where: { empresaId, clienteId, ativo: true, situacao: { in: ["ENTREGUE", "ENCERRADO"] }, dataEntrega: { not: null } },
    orderBy: [{ dataEntrega: "desc" }, { numero: "desc" }],
    select: { id: true, numero: true, titulo: true, dataEntrega: true, garantiaMeses: true },
  });
  // GER-05: "vencendo" nos dias de aviso da garantia da obra da empresa
  const avisoDias = l.length ? (await prazosAvisoDaEmpresa(empresaId)).garantiaObra : undefined;
  return l.map((p) => {
    const entrega = dataISO(p.dataEntrega)!;
    const ate = garantiaDaObra(entrega, p.garantiaMeses)?.ate ?? null;
    return { id: p.id, numero: p.numero, titulo: p.titulo, dataEntrega: entrega, garantiaMeses: p.garantiaMeses, garantiaAte: ate, situacaoGarantia: ate ? situacaoGarantia(ate, agora, avisoDias) : null };
  });
}
export type ObraEntregueFicha = Awaited<ReturnType<typeof obrasEntreguesDoCliente>>[number];
