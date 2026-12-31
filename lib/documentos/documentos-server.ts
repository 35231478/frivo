/**
 * O MOTOR DOS DOCUMENTOS no servidor: gerar o papel a partir do modelo da empresa, assinar com a
 * prova, e guardar na seção Documentos da ficha do colaborador.
 *
 * Quem pode: "Documentos do colaborador › criar" para gerar e assinar; o tipo ADVERTÊNCIA exige
 * "› disciplinar", que também é o que deixa a pessoa VER esse papel na ficha. O escopo é sempre a
 * EMPRESA da sessão — documento de outra empresa é 404, nunca o arquivo.
 *
 * As duas garantias que valem para tudo aqui:
 *  • O TEXTO É CONGELADO na emissão. Mudar o modelo depois não altera o papel que já foi entregue,
 *    pela mesma razão que o contrato da admissão congela na assinatura.
 *  • O PAPEL SÓ VIRA ANEXO QUANDO ESTÁ PRONTO. Se o modelo pede assinatura, o arquivo entra na
 *    ficha depois que o colaborador assina; antes disso existe a prévia, marcada como prévia.
 *    Documento com cara de final e sem assinatura é pior do que documento nenhum.
 */

import { SELECT_EMPRESA_TIMBRE } from "@/lib/pdf/timbre";
import { formatarCep } from "@/lib/cep";
import { prisma } from "@/lib/prisma";
import { textoJornadaDoColaborador } from "@/lib/colaborador/jornada";
import { formatarData, formatarDataHora, formatarMoeda } from "@/lib/utils";
import { digitos, formatarDocumento } from "@/lib/documento";
import { formatarPis } from "@/lib/admissao/admissao";
import { validarFoto } from "@/lib/anexos-server";
import { CATEGORIA_PADRAO } from "@/lib/colaborador/documentos";
import { gerarDocumentoPdf } from "@/lib/documentos/documento-pdf";
import {
  CHAVE_OPCOES, ID_CAMPOS_AUTOMATICOS, acaoDoTipo, camposAPreencher, camposPreenchidos, ehSensivel, erroDosItens,
  limparItens, opcoesDoModelo, opcoesDoPapel, preencherModelo, tipoDe, tituloDoDocumento, tituloDosItens, valorNoTexto, valoresDoTipo, vencimentoDe,
  type ItemDocumento,
} from "@/lib/documentos/modelos";
import type { ArquivoGerado } from "@/lib/pdf/resposta";
import { randomBytes } from "node:crypto";
import { partesDoTexto, type ParteTexto } from "@/lib/assinatura-reforcada/partes";
import { MSG_CPF_NAO_CONFERE, linkVale, vencimentoDoLink, type CanalDaAssinatura, type LeituraDaAssinatura } from "@/lib/assinatura-reforcada/regras";
import { SELECT_PROVA, conferirReforco, configDaAssinatura, darVisto, leituraDe, type OrigemDaSequencia, type ReforcoDaAssinatura } from "@/lib/assinatura-reforcada/prova-server";
import { provaParaPdf } from "@/lib/assinatura-reforcada/pdf";
import { CAMPO_DO_DIA, MSG_OBRIGATORIO, MSG_RECUSADO, MSG_SEQUENCIA_VENCEU, RECUSA_MOTIVO_MAX, SEQUENCIA_MINUTOS, motivoForaDaFila, type DocumentoDaFila, type OpcaoDeModelo } from "@/lib/admissao/fila";
import { LOTE_MAX, MSG_LOTE_INDISPONIVEL, MSG_LOTE_MAX, MSG_LOTE_NINGUEM, MSG_LOTE_VAZIO, camposSemCadastro, motivoForaDoLote } from "@/lib/documentos/lote";
import { chaveHojeBR } from "@/lib/fuso";
import { agendarPush } from "@/lib/push/eventos";
import { notificarDocumento } from "@/lib/push/eventos-assinatura";
import type { Prisma } from "@prisma/client";

export class ErroDocumento extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = "ErroDocumento";
  }
}

export const MSG_NAO_ENCONTRADO = "Documento não encontrado. Atualize a página.";
export const MSG_MODELO_NAO_ENCONTRADO = "Modelo não encontrado. Atualize a página.";
export const MSG_SEM_SELFIE = "Tire a foto para concluir a assinatura.";
export const MSG_JA_ASSINADO = "Este documento já foi assinado. Atualize a página.";
export const MSG_CANCELADO = "Este documento foi cancelado.";
export const MSG_SEM_ASSINATURA = "Este documento não pede assinatura.";
export const DOCUMENTOS_POR_COLABORADOR_MAX = 300;

const limpo = (v: string | null | undefined) => (v ?? "").trim();
const navegador = (ua: string | null | undefined) => limpo(ua).slice(0, 300) || null;

export interface Origem { ip?: string | null; userAgent?: string | null }

/* ───────────────────────── o que o sistema preenche ───────────────────────── */

const SELECT_COLABORADOR = {
  id: true, nome: true, cpf: true, rg: true, pis: true, email: true, telefone: true,
  ctpsNumero: true, ctpsSerie: true, ctpsUf: true, dataNascimento: true, dataAdmissao: true,
  salario: true, jornadaEntrada: true, jornadaSaida: true, jornadaDias: true, jornadaFaixas: true, jornadaEscala: true,
  endereco: true, numero: true, complemento: true, bairro: true, cidade: true, estado: true, cep: true,
  cargo: { select: { nome: true, cbo: true } },
  empresa: { select: { nome: true, nomeFantasia: true, cnpj: true, cidade: true, estado: true } },
} as const;

type Colaborador = NonNullable<Awaited<ReturnType<typeof carregarColaborador>>>;

async function carregarColaborador(colaboradorId: string, empresaId: string) {
  return prisma.tecnico.findFirst({ where: { id: colaboradorId, empresaId }, select: SELECT_COLABORADOR });
}

/** Endereço numa linha só, como vai no papel. */
function enderecoDe(c: Colaborador): string {
  const rua = [c.endereco, c.numero].filter(Boolean).join(", ");
  const local = [c.bairro, [c.cidade, c.estado].filter(Boolean).join("/")].filter(Boolean).join(" — ");
  return [rua, c.complemento, local, limpo(c.cep) && `CEP ${formatarCep(limpo(c.cep))}`].filter((p) => limpo(p)).join(" — ");
}

/**
 * Os valores dos campos que o SISTEMA conhece — só do cadastro, nunca de palpite. Campo que o
 * cadastro não tem fica de fora do mapa, e o `{{campo}}` continua visível no papel: quem gera vê
 * na prévia que falta dado, em vez de receber um documento com um buraco silencioso.
 */
export async function dadosAutomaticos(
  colaboradorId: string, empresaId: string, agora: Date = new Date(),
): Promise<{ colaborador: Colaborador; valores: Record<string, string> }> {
  const c = await carregarColaborador(colaboradorId, empresaId);
  if (!c) throw new ErroDocumento("Colaborador não encontrado. Atualize a página.", 404);

  const contrato = await prisma.admissao.findFirst({
    where: { colaboradorId, empresaId, assinaturaEm: { not: null } },
    orderBy: { assinaturaEm: "desc" },
    select: { assinaturaEm: true },
  });
  return { colaborador: c, valores: valoresDoCadastro(c, contrato?.assinaturaEm ?? null, agora) };
}

function valoresDoCadastro(c: Colaborador, contratoEm: Date | null, agora: Date): Record<string, string> {
  const ctps = [c.ctpsNumero, c.ctpsSerie, c.ctpsUf].filter((p) => limpo(p)).join(" / ");
  const empresa = limpo(c.empresa.nomeFantasia) || c.empresa.nome;
  const bruto: Record<string, string | null> = {
    nome: c.nome,
    cpf: c.cpf ? formatarDocumento(c.cpf) : null,
    rg: c.rg,
    pis: c.pis ? formatarPis(c.pis) : null,
    ctps: ctps || null,
    nascimento: c.dataNascimento ? formatarData(c.dataNascimento) : null,
    telefone: c.telefone,
    email: c.email,
    endereco: enderecoDe(c) || null,
    cargo: c.cargo?.nome ?? null,
    cbo: c.cargo?.cbo ?? null,
    salario: c.salario === null || c.salario === undefined ? null : formatarMoeda(Number(c.salario)),
    jornada: textoJornadaDoColaborador(c) || null,
    admissao: c.dataAdmissao ? formatarData(c.dataAdmissao) : null,
    contratoEm: contratoEm ? formatarData(contratoEm) : null,
    empresa,
    razaoSocial: c.empresa.nome,
    empresaCnpj: c.empresa.cnpj,
    cidade: [c.empresa.cidade, c.empresa.estado].filter(Boolean).join("/") || null,
    data: formatarData(agora),
  };

  const valores: Record<string, string> = {};
  for (const id of ID_CAMPOS_AUTOMATICOS) {
    const v = limpo(bruto[id]);
    if (v) valores[id] = v;
  }
  return valores;
}

/* ───────────────────────── gerar ───────────────────────── */

const SELECT_MODELO = {
  id: true, nome: true, tipo: true, texto: true, categoria: true, temItens: true,
  validadeDias: true, exigeAssinatura: true, ativo: true,
} as const;

async function exigirModelo(modeloId: string, empresaId: string) {
  const m = await prisma.documentoModelo.findFirst({ where: { id: modeloId, empresaId }, select: SELECT_MODELO });
  if (!m) throw new ErroDocumento(MSG_MODELO_NAO_ENCONTRADO, 404);
  if (!m.ativo) throw new ErroDocumento("Este modelo está inativo.", 409);
  return m;
}

/** A permissão que o tipo do modelo exige de quem gera. */
export const exigeDisciplinar = (tipo: string) => acaoDoTipo(tipo) === "disciplinar";

export interface DadosGerar {
  modeloId: string;
  /** O que o usuário completou: { motivo: "…", entregaEm: "2026-11-16" } */
  valores?: Record<string, string> | null;
  itens?: Partial<ItemDocumento>[] | null;
}

export interface DocumentoPronto {
  titulo: string;
  texto: string;
  itens: ItemDocumento[];
  /** Campos do tipo que o modelo usa e o usuário deixou em branco */
  faltando: string[];
  /** Campos que o modelo usa e o sistema não conhece — ficam visíveis no texto */
  desconhecidos: string[];
}

/** Os campos do tipo que o modelo usa, como entram no texto, e os obrigatórios em branco */
function valoresDigitados(modelo: { texto: string; tipo: string }, valores: DadosGerar["valores"]): { doUsuario: Record<string, string>; faltando: string[] } {
  const campos = camposAPreencher(modelo.texto, modelo.tipo), doUsuario: Record<string, string> = {};
  for (const campo of campos) {
    const v = limpo(valores?.[campo.id]);
    if (v) doUsuario[campo.id] = valorNoTexto(campo, v.slice(0, 2000));
  }
  return { doUsuario, faltando: campos.filter((c) => c.obrigatorio && !doUsuario[c.id]).map((c) => c.rotulo) };
}

/**
 * Monta o papel sem gravar nada: é o que a tela mostra na prévia e o que `gerarDocumento` grava.
 * Campo em branco NÃO é preenchido com palpite — some do mapa e o `{{campo}}` fica à vista.
 */
export async function montarDocumento(
  colaboradorId: string, empresaId: string, dados: DadosGerar, agora: Date = new Date(),
): Promise<DocumentoPronto & { modelo: Awaited<ReturnType<typeof exigirModelo>>; colaborador: Colaborador }> {
  const modelo = await exigirModelo(dados.modeloId, empresaId);
  const { colaborador, valores: automaticos } = await dadosAutomaticos(colaboradorId, empresaId, agora);
  const { doUsuario, faltando } = valoresDigitados(modelo, dados.valores);

  const itens = modelo.temItens ? limparItens(dados.itens) : [];
  const erro = erroDosItens(itens, modelo.tipo);
  if (modelo.temItens && erro) throw new ErroDocumento(erro, 400);

  const juntos = { ...automaticos, ...doUsuario };
  const texto = preencherModelo(modelo.texto, juntos);
  const desconhecidos = [...texto.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]);

  return {
    modelo, colaborador,
    titulo: modelo.nome,
    texto,
    itens,
    faltando,
    desconhecidos: [...new Set(desconhecidos)],
  };
}

export interface EmitidoResumo {
  id: string;
  tipo: string;
  tipoRotulo: string;
  titulo: string;
  criadoEm: string;
  criadoPor: string | null;
  assinadoEm: string | null;
  assinadoPor: string | null;
  exigeAssinatura: boolean;
  canceladoEm: string | null;
  cancelamentoMotivo: string | null;
  documentoId: string | null;
  itens: number;
  /** A assinatura à distância está à disposição (assinatura reforçada ligada e documento por assinar) */
  aDistancia: boolean;
  /** Até quando o link vale. null = sem link */
  linkExpiraEm: string | null;
  /** A assinatura neste aparelho pede a prova reforçada */
  reforcada: boolean;
  /** O voluntário da admissão que a pessoa recusou */
  recusadoEm: string | null; recusaMotivo: string | null;
}

const SELECT_EMITIDO = {
  id: true, tipo: true, titulo: true, texto: true, itens: true, valores: true,
  empresaId: true, colaboradorId: true, documentoId: true,
  assinaturaNome: true, assinaturaEm: true, assinaturaIp: true, assinaturaUserAgent: true, selfie: true,
  canceladoEm: true, cancelamentoMotivo: true, criadoEm: true,
  linkToken: true, linkExpiraEm: true, prova: { select: SELECT_PROVA },
  admissaoId: true, obrigatorio: true, recusadoEm: true, recusaMotivo: true, recusaIp: true, recusaUserAgent: true,
  criadoPor: { select: { nome: true } },
  modelo: { select: { exigeAssinatura: true, validadeDias: true, categoria: true, nome: true } },
  colaborador: { select: { id: true, nome: true, cpf: true, telefone: true, empresa: { select: SELECT_EMPRESA_TIMBRE } } },
} as const;

type LinhaEmitido = NonNullable<Awaited<ReturnType<typeof carregarEmitido>>>;

async function carregarEmitido(id: string, empresaId: string) {
  return prisma.documentoEmitido.findFirst({ where: { id, empresaId }, select: SELECT_EMITIDO });
}

const porAssinar = (e: LinhaEmitido) => opcoesDoPapel(e).exigeAssinatura && !e.assinaturaEm && !e.canceladoEm && !e.recusadoEm;
/** O documento da admissão segue com a prova reforçada mesmo que a empresa desligue a chave depois */
const comReforco = (e: LinhaEmitido, reforcada: boolean) => reforcada || !!e.admissaoId;

const resumo = (e: LinhaEmitido, daEmpresa: boolean, reforcada = comReforco(e, daEmpresa)): EmitidoResumo => ({
  id: e.id,
  tipo: e.tipo,
  tipoRotulo: tipoDe(e.tipo).rotulo,
  titulo: e.titulo,
  criadoEm: e.criadoEm.toISOString(),
  criadoPor: e.criadoPor?.nome ?? null,
  assinadoEm: e.assinaturaEm ? e.assinaturaEm.toISOString() : null,
  assinadoPor: e.assinaturaNome,
  exigeAssinatura: opcoesDoPapel(e).exigeAssinatura,
  canceladoEm: e.canceladoEm ? e.canceladoEm.toISOString() : null,
  cancelamentoMotivo: e.cancelamentoMotivo,
  documentoId: e.documentoId,
  itens: Array.isArray(e.itens) ? e.itens.length : 0,
  aDistancia: reforcada && porAssinar(e),
  linkExpiraEm: e.linkToken && e.linkExpiraEm && porAssinar(e) ? e.linkExpiraEm.toISOString() : null,
  reforcada,
  recusadoEm: e.recusadoEm?.toISOString() ?? null, recusaMotivo: e.recusaMotivo,
});
const comResumo = async (e: LinhaEmitido) => resumo(e, (await configDaAssinatura(e.empresaId)).reforcada);

/**
 * Gera o papel e grava. O arquivo só entra nos Documentos da ficha quando o documento está pronto:
 * sem assinatura exigida, agora; com assinatura, depois que o colaborador assinar.
 */
export async function gerarDocumento(
  colaboradorId: string, empresaId: string, dados: DadosGerar,
  autor: { usuarioId: string; podeDisciplinar: boolean }, agora: Date = new Date(),
): Promise<EmitidoResumo> {
  const pronto = await montarDocumento(colaboradorId, empresaId, dados, agora);
  if (ehSensivel(pronto.modelo.tipo) && !autor.podeDisciplinar) {
    throw new ErroDocumento("Sem permissão para esta ação. Fale com o administrador.", 403);
  }
  if (pronto.faltando.length) {
    throw new ErroDocumento(`Preencha: ${pronto.faltando.join(", ")}.`, 400);
  }

  const quantos = await prisma.documentoEmitido.count({ where: { colaboradorId, canceladoEm: null } });
  if (quantos >= DOCUMENTOS_POR_COLABORADOR_MAX) {
    throw new ErroDocumento("Muitos documentos neste colaborador.", 409);
  }

  const criado = await prisma.documentoEmitido.create({
    data: {
      empresaId,
      colaboradorId,
      modeloId: pronto.modelo.id,
      tipo: pronto.modelo.tipo,
      titulo: pronto.titulo,
      texto: pronto.texto,
      // só os campos do tipo, aparados: o que vai ao banco é o que o documento usa, não o JSON
      // cru que a tela (ou um cliente da API) mandou
      // D5: com as opções do modelo de agora (assinatura, validade e gaveta), que ficam com o papel
      valores: { ...valoresDoTipo(pronto.modelo.tipo, dados.valores), [CHAVE_OPCOES]: { ...opcoesDoModelo(pronto.modelo.tipo, pronto.modelo) } },
      itens: pronto.itens as unknown as object,
      criadoPorId: autor.usuarioId,
      criadoEm: agora,
    },
    select: SELECT_EMITIDO,
  });

  // Sem assinatura a pedir, o papel já está pronto: vira anexo na hora.
  if (!pronto.modelo.exigeAssinatura) await guardarNosAnexos(criado, agora);
  const depois = (await carregarEmitido(criado.id, empresaId))!;
  return comResumo(depois);
}

/* ───────────────────────── assinar ───────────────────────── */

export interface DadosAssinatura extends ReforcoDaAssinatura { nome: string; selfie: string }

/**
 * A assinatura presencial, no aparelho de quem entrega: nome digitado, foto, e o sistema grava IP,
 * navegador e hora. É a MESMA prova da admissão digital — nenhum mecanismo novo.
 */
export async function assinarDocumento(
  id: string, empresaId: string, dados: DadosAssinatura,
  origem: Origem = {}, agora: Date = new Date(),
  // SEG-09: advertência e suspensão só com "› disciplinar", como gerar, ver, baixar e cancelar (o 404 é o mesmo do
  // documento que não existe: quem não pode nem fica sabendo que ele existe)
  autor: { podeDisciplinar: boolean } = { podeDisciplinar: false },
): Promise<EmitidoResumo> {
  const e = await emitidoDoRh(id, empresaId, autor.podeDisciplinar);
  return assinarEmitido(e, dados, origem, "PRESENCIAL", comReforco(e, (await configDaAssinatura(empresaId)).reforcada), agora);
}

/** O documento que quem está no escritório pode ver. O disciplinar, sem a permissão, é o mesmo 404 do que não existe. */
async function emitidoDoRh(id: string, empresaId: string, podeDisciplinar: boolean): Promise<LinhaEmitido> {
  const e = await carregarEmitido(id, empresaId);
  if (!e || (ehSensivel(e.tipo) && !podeDisciplinar)) throw new ErroDocumento(MSG_NAO_ENCONTRADO, 404);
  return e;
}

function exigirPorAssinar(e: LinhaEmitido) {
  if (e.canceladoEm) throw new ErroDocumento(MSG_CANCELADO, 409);
  if (!opcoesDoPapel(e).exigeAssinatura) throw new ErroDocumento(MSG_SEM_ASSINATURA, 409);
  if (e.assinaturaEm) throw new ErroDocumento(MSG_JA_ASSINADO, 409);
  if (e.recusadoEm) throw new ErroDocumento(MSG_RECUSADO, 409);
}

/** A gravação da assinatura, igual no aparelho do RH, no link e no app. Quem chama já conferiu quem é. */
async function assinarEmitido(e: LinhaEmitido, dados: DadosAssinatura, origem: Origem, canal: CanalDaAssinatura, reforcada: boolean, agora: Date, sequencia: OrigemDaSequencia | null = null): Promise<EmitidoResumo> {
  exigirPorAssinar(e);
  const { id, empresaId } = e;
  const nome = limpo(dados.nome);
  if (nome.length < 3) throw new ErroDocumento("Digite o nome completo de quem assina.", 400);
  const selfie = limpo(dados.selfie);
  if (!selfie) throw new ErroDocumento(MSG_SEM_SELFIE, 400);
  const foto = validarFoto(selfie);
  if (!foto.ok) throw new ErroDocumento(foto.erro, 400);

  // Uma instrução só: quem decide se ainda dava para assinar é a contagem do próprio UPDATE —
  // dois toques ao mesmo tempo não escrevem a assinatura duas vezes.
  const reforco = reforcada ? await conferirReforco(alvoDaProva(e), partesDoEmitido(e), dados, canal, agora, sequencia) : null;
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.documentoEmitido.updateMany({
      where: { id: e.id, empresaId, assinaturaEm: null, canceladoEm: null, recusadoEm: null },
      data: {
        assinaturaNome: nome.slice(0, 120),
        assinaturaEm: agora,
        assinaturaIp: origem.ip ?? null,
        assinaturaUserAgent: navegador(origem.userAgent),
        selfie: foto.arquivo.conteudo,
      },
    });
    if (count !== 1) throw new ErroDocumento(MSG_JA_ASSINADO, 409);
    await reforco?.gravar(tx);
  });

  const assinado = (await carregarEmitido(id, empresaId))!;
  await guardarNosAnexos(assinado, agora);
  if (canal !== "PRESENCIAL") agendarPush(() => notificarDocumento(empresaId, id));
  return comResumo((await carregarEmitido(id, empresaId))!);
}

/* ───────────────────────── a assinatura reforçada e à distância ───────────────────────── */

const alvoDaProva = (e: LinhaEmitido) => ({ empresaId: e.empresaId, documentoEmitidoId: e.id });
const itensDe = (e: LinhaEmitido) => (Array.isArray(e.itens) ? e.itens : []) as unknown as ItemDocumento[];

/** O que a pessoa lê: o texto por cláusula e anexo e, como partes próprias, os dados e os itens que o papel mostra em quadro */
function partesDoEmitido(e: LinhaEmitido): ParteTexto[] {
  const partes = partesDoTexto(e.texto);
  const acrescentar = (titulo: string, linhas: string[]) => linhas.length && partes.push({ ordem: partes.length + 1, titulo, texto: `\n\n${titulo}\n${linhas.join("\n")}` });
  acrescentar("Dados do documento", camposPreenchidos(e.tipo, e.valores as Record<string, unknown> | null).map((c) => `${c.rotulo}: ${c.valor}`));
  acrescentar(tituloDosItens(e.tipo), itensDe(e).map((i) => [i.descricao, i.ca && `CA ${i.ca}`, `Quantidade: ${i.quantidade}`, i.entregaEm && `Entrega: ${i.entregaEm.split("-").reverse().join("/")}`].filter(Boolean).join(" · ")));
  return partes;
}

/** O documento para ler e assinar, no link, no app e no aparelho do RH */
export interface DocumentoParaAssinar {
  titulo: string; empresa: string; colaborador: string;
  assinadoEm: string | null; assinadoPor: string | null;
  /** null = já assinado */
  leitura: LeituraDaAssinatura | null;
}
async function paraAssinar(e: LinhaEmitido): Promise<DocumentoParaAssinar> {
  const emp = e.colaborador.empresa;
  return {
    titulo: e.titulo, empresa: limpo(emp.nomeFantasia) || emp.nome, colaborador: e.colaborador.nome,
    assinadoEm: e.assinaturaEm?.toISOString() ?? null, assinadoPor: e.assinaturaNome,
    leitura: porAssinar(e) ? await leituraDe(alvoDaProva(e), partesDoEmitido(e)) : null,
  };
}
type PedidoDeVisto = { ordem: number; hash: string };
const vistoNoEmitido = (e: LinhaEmitido, pedido: PedidoDeVisto, agora: Date) => { exigirPorAssinar(e); return darVisto(alvoDaProva(e), partesDoEmitido(e), pedido, agora); };

/* No aparelho do RH */
export const leituraNoRh = async (id: string, empresaId: string, podeDisciplinar: boolean) => {
  const e = await emitidoDoRh(id, empresaId, podeDisciplinar);
  exigirPorAssinar(e);
  return paraAssinar(e);
};
export const vistoNoRh = async (id: string, empresaId: string, podeDisciplinar: boolean, pedido: PedidoDeVisto, agora: Date = new Date()) =>
  vistoNoEmitido(await emitidoDoRh(id, empresaId, podeDisciplinar), pedido, agora);

export const MSG_SEM_REFORCADA = "Assinatura reforçada desligada. Ligue em Configurações › Admissão digital.";
export const MSG_SEM_CPF = "Colaborador sem CPF. Preencha o CPF na ficha para enviar o documento.";

/**
 * Libera a assinatura à distância: o link próprio e o documento no app do colaborador. O link que ainda vale é devolvido como
 * está (copiar de novo não derruba o que já foi enviado); vencido ou desativado, nasce outro.
 */
export async function enviarParaAssinar(id: string, empresaId: string, autor: { usuarioId: string; podeDisciplinar: boolean }, agora: Date = new Date()): Promise<{ token: string; telefone: string | null; empresa: string; documento: EmitidoResumo }> {
  const e = await emitidoDoRh(id, empresaId, autor.podeDisciplinar);
  exigirPorAssinar(e);
  if (!comReforco(e, (await configDaAssinatura(empresaId)).reforcada)) throw new ErroDocumento(MSG_SEM_REFORCADA, 409);
  if (!digitos(e.colaborador.cpf ?? "")) throw new ErroDocumento(MSG_SEM_CPF, 409);
  let atual = e;
  if (!e.linkToken || !linkVale(e.linkExpiraEm, agora)) {
    // Dois envios ao mesmo tempo: só troca o link que foi lido, e os dois devolvem o mesmo
    await prisma.documentoEmitido.updateMany({
      where: { id: e.id, empresaId, assinaturaEm: null, canceladoEm: null, recusadoEm: null, linkToken: e.linkToken },
      data: { linkToken: randomBytes(32).toString("base64url"), linkExpiraEm: vencimentoDoLink(agora), linkCriadoEm: agora, linkCriadoPorId: autor.usuarioId },
    });
    atual = (await carregarEmitido(id, empresaId))!;
    exigirPorAssinar(atual);
  }
  const emp = atual.colaborador.empresa;
  return { token: atual.linkToken!, telefone: atual.colaborador.telefone, empresa: limpo(emp.nomeFantasia) || emp.nome, documento: await comResumo(atual) };
}

/** Desativa o link: ele para de abrir e o documento sai do app do colaborador */
export async function desativarLink(id: string, empresaId: string, podeDisciplinar: boolean): Promise<EmitidoResumo> {
  const e = await emitidoDoRh(id, empresaId, podeDisciplinar);
  await prisma.documentoEmitido.updateMany({ where: { id: e.id, empresaId, assinaturaEm: null }, data: { linkToken: null, linkExpiraEm: null } });
  return comResumo((await carregarEmitido(id, empresaId))!);
}

/* Pelo link próprio, sem login: o CPF é conferido em TODA chamada, antes de qualquer dado do documento */
export const MSG_LINK_DOCUMENTO = "Este link não vale mais. Peça outro à empresa.";

/** A empresa do link, para o topo da página pública. Nada do documento sai daqui: nem o título. */
export async function empresaDoLink(token: string, agora: Date = new Date()): Promise<{ nome: string; logo: string | null }> {
  const emp = (await emitidoDoLink(token, agora)).colaborador.empresa;
  return { nome: limpo(emp.nomeFantasia) || emp.nome, logo: emp.logo ?? null };
}
async function emitidoDoLink(token: string, agora: Date): Promise<LinhaEmitido> {
  const t = limpo(token);
  const e = t && t.length <= 200 ? await prisma.documentoEmitido.findUnique({ where: { linkToken: t }, select: SELECT_EMITIDO }) : null;
  if (!e || e.canceladoEm || e.recusadoEm || !linkVale(e.linkExpiraEm, agora)) throw new ErroDocumento(MSG_LINK_DOCUMENTO, 404);
  return e;
}
async function emitidoComCpf(token: string, cpf: string, agora: Date): Promise<LinhaEmitido> {
  const e = await emitidoDoLink(token, agora), d = digitos(cpf);
  if (d.length !== 11 || d !== digitos(e.colaborador.cpf ?? "")) throw new ErroDocumento(MSG_CPF_NAO_CONFERE, 403);
  return e;
}
export const leituraNoLink = async (token: string, cpf: string, agora: Date = new Date()) => paraAssinar(await emitidoComCpf(token, cpf, agora));
export const vistoNoLink = async (token: string, cpf: string, pedido: PedidoDeVisto, agora: Date = new Date()) => vistoNoEmitido(await emitidoComCpf(token, cpf, agora), pedido, agora);
export async function assinarNoLink(token: string, cpf: string, dados: DadosAssinatura, origem: Origem = {}, agora: Date = new Date()): Promise<DocumentoParaAssinar> {
  const e = await emitidoComCpf(token, cpf, agora);
  await assinarEmitido(e, dados, origem, "LINK", true, agora);
  return paraAssinar((await carregarEmitido(e.id, e.empresaId))!);
}
export async function viaNoLink(token: string, cpf: string, agora: Date = new Date()): Promise<ArquivoGerado> {
  const e = await emitidoComCpf(token, cpf, agora);
  if (!e.assinaturaEm) throw new ErroDocumento(MSG_NAO_ENCONTRADO, 409);
  return pdfDoEmitido(e, agora);
}

/* Pelo app: só o que a empresa enviou para a PRÓPRIA pessoa. Documento em preparo não aparece. */
export interface DocumentoNoApp { id: string; titulo: string; criadoEm: string; assinadoEm: string | null }
const doApp = (empresaId: string, colaboradorId: string) => ({ empresaId, colaboradorId, canceladoEm: null, recusadoEm: null, linkToken: { not: null } });

export async function documentosNoApp(empresaId: string, colaboradorId: string): Promise<DocumentoNoApp[]> {
  const linhas = await prisma.documentoEmitido.findMany({
    where: doApp(empresaId, colaboradorId), orderBy: { criadoEm: "desc" }, // sem corte: gerar já para em DOCUMENTOS_POR_COLABORADOR_MAX
    select: { id: true, titulo: true, criadoEm: true, assinaturaEm: true },
  });
  return linhas.map((l) => ({ id: l.id, titulo: l.titulo, criadoEm: l.criadoEm.toISOString(), assinadoEm: l.assinaturaEm?.toISOString() ?? null }))
    .sort((a, b) => Number(!!a.assinadoEm) - Number(!!b.assinadoEm));
}
/** Para a linha do Perfil: null = nada enviado para esta pessoa */
export async function contarDocumentosNoApp(empresaId: string, colaboradorId: string): Promise<{ paraAssinar: number } | null> {
  const where = doApp(empresaId, colaboradorId);
  const [total, paraAssinar] = await Promise.all([prisma.documentoEmitido.count({ where }), prisma.documentoEmitido.count({ where: { ...where, assinaturaEm: null } })]);
  return total ? { paraAssinar } : null;
}
async function emitidoDoApp(id: string, empresaId: string, colaboradorId: string): Promise<LinhaEmitido> {
  const e = await prisma.documentoEmitido.findFirst({ where: { id, ...doApp(empresaId, colaboradorId) }, select: SELECT_EMITIDO });
  if (!e) throw new ErroDocumento(MSG_NAO_ENCONTRADO, 404);
  return e;
}
export const leituraNoApp = async (id: string, empresaId: string, colaboradorId: string) => paraAssinar(await emitidoDoApp(id, empresaId, colaboradorId));
export const vistoNoApp = async (id: string, empresaId: string, colaboradorId: string, pedido: PedidoDeVisto, agora: Date = new Date()) =>
  vistoNoEmitido(await emitidoDoApp(id, empresaId, colaboradorId), pedido, agora);
export async function assinarNoApp(id: string, empresaId: string, colaboradorId: string, dados: DadosAssinatura, origem: Origem = {}, agora: Date = new Date()): Promise<DocumentoParaAssinar> {
  const e = await emitidoDoApp(id, empresaId, colaboradorId);
  await assinarEmitido(e, dados, origem, "APP", true, agora);
  return paraAssinar((await carregarEmitido(e.id, e.empresaId))!);
}
export async function viaNoApp(id: string, empresaId: string, colaboradorId: string, agora: Date = new Date()): Promise<ArquivoGerado> {
  const e = await emitidoDoApp(id, empresaId, colaboradorId);
  if (!e.assinaturaEm) throw new ErroDocumento(MSG_NAO_ENCONTRADO, 409);
  return pdfDoEmitido(e, agora);
}

/* ───────────────────────── os documentos da admissão ───────────────────────── */



/** Os modelos da empresa para a configuração da admissão. O que não pode ir junto vem com o motivo; o inativo, só se `usados` */
export async function opcoesParaAdmissao(empresaId: string, usados: readonly string[] = []): Promise<OpcaoDeModelo[]> {
  const modelos = await prisma.documentoModelo.findMany({ where: { empresaId, OR: [{ ativo: true }, { id: { in: [...usados] } }] }, select: SELECT_MODELO, orderBy: { nome: "asc" } });
  return modelos.map((m) => ({ id: m.id, nome: m.nome, motivo: motivoForaDaFila(m) }));
}

/**
 * Os documentos que nascem com a assinatura do contrato, prontos para gravar na mesma transação. O texto sai do cadastro
 * de agora; dado que a ficha não tem some do texto, como no contrato (a pessoa não vê chaves).
 */
export async function documentosParaAdmissao(alvo: { empresaId: string; colaboradorId: string; admissaoId: string; autorId: string | null }, fila: readonly DocumentoDaFila[], agora: Date): Promise<Prisma.DocumentoEmitidoCreateManyInput[]> {
  if (!fila.length) return [];
  const [{ valores }, modelos] = await Promise.all([
    dadosAutomaticos(alvo.colaboradorId, alvo.empresaId, agora),
    prisma.documentoModelo.findMany({ where: { empresaId: alvo.empresaId, id: { in: fila.map((d) => d.modeloId) } }, select: SELECT_MODELO }),
  ]);
  return fila.flatMap((d, i): Prisma.DocumentoEmitidoCreateManyInput[] => {
    const m = modelos.find((x) => x.id === d.modeloId);
    // A configuração e o cadastro de modelos já impedem; aqui só não gera um papel pela metade
    if (!m || motivoForaDaFila(m)) { console.error("[admissão] modelo indisponível na lista", d.modeloId); return []; }
    const doTipo = camposAPreencher(m.texto, m.tipo).some((c) => c.id === CAMPO_DO_DIA) ? { [CAMPO_DO_DIA]: chaveHojeBR(0, agora) } : {};
    const campos = { ...Object.fromEntries(ID_CAMPOS_AUTOMATICOS.map((c) => [c, ""])), ...valores, contratoEm: formatarData(agora), ...(CAMPO_DO_DIA in doTipo && { [CAMPO_DO_DIA]: formatarData(agora) }) };
    return [{
      empresaId: alvo.empresaId, colaboradorId: alvo.colaboradorId, admissaoId: alvo.admissaoId, modeloId: m.id, tipo: m.tipo, titulo: m.nome,
      texto: preencherModelo(m.texto, campos), valores: { ...doTipo, [CHAVE_OPCOES]: { ...opcoesDoModelo(m.tipo, m) } }, itens: [],
      obrigatorio: d.obrigatorio, ordem: i + 1, criadoPorId: alvo.autorId, criadoEm: agora,
    }];
  });
}

async function emitidoDaAdmissao(id: string, admissaoId: string): Promise<LinhaEmitido> {
  const e = await prisma.documentoEmitido.findFirst({ where: { id, admissaoId, canceladoEm: null }, select: SELECT_EMITIDO });
  if (!e) throw new ErroDocumento(MSG_NAO_ENCONTRADO, 404);
  return e;
}

/** A última foto, desenho e localização colhidos no link desta admissão, dentro do prazo da sequência */
async function provaDaSequencia(empresaId: string, admissaoId: string, agora: Date) {
  const assinatura = { select: { assinaturaNome: true, selfie: true } };
  const p = await prisma.assinaturaProva.findFirst({
    where: {
      empresaId, canal: "LINK", sequenciaEm: null, assinadaEm: { gte: new Date(agora.getTime() - SEQUENCIA_MINUTOS * 60_000) },
      OR: [{ admissaoId }, { documentoEmitido: { admissaoId } }],
    },
    orderBy: { assinadaEm: "desc" },
    select: { assinadaEm: true, desenho: true, latitude: true, longitude: true, precisao: true, localizacaoEm: true, admissao: assinatura, documentoEmitido: assinatura },
  });
  const quem = p?.admissao ?? p?.documentoEmitido;
  if (!p?.assinadaEm || !p.desenho || !quem?.assinaturaNome || !quem.selfie) return null;
  return { em: p.assinadaEm, localizacaoEm: p.localizacaoEm, dados: { nome: quem.assinaturaNome, selfie: quem.selfie, desenho: p.desenho, localizacao: { latitude: p.latitude, longitude: p.longitude, precisao: p.precisao } } };
}

export interface DocumentoDaAdmissao extends DocumentoParaAssinar {
  obrigatorio: boolean;
  /** Quem assinou há pouco: a foto, o desenho e a localização dele valem aqui. null = pedir de novo */
  sequencia: { nome: string } | null;
}
export async function leituraNaAdmissao(id: string, admissaoId: string, agora: Date = new Date()): Promise<DocumentoDaAdmissao> {
  const e = await emitidoDaAdmissao(id, admissaoId);
  const s = porAssinar(e) ? await provaDaSequencia(e.empresaId, admissaoId, agora) : null;
  return { ...(await paraAssinar(e)), obrigatorio: e.obrigatorio, sequencia: s && { nome: s.dados.nome } };
}
export const vistoNaAdmissao = async (id: string, admissaoId: string, pedido: PedidoDeVisto, agora: Date = new Date()) => vistoNoEmitido(await emitidoDaAdmissao(id, admissaoId), pedido, agora);

/** Assina um documento da admissão. `sequencia`: com a foto, o desenho e a localização já colhidos, copiados aqui no servidor. */
export async function assinarNaAdmissao(id: string, admissaoId: string, dados: DadosAssinatura & { sequencia?: unknown }, origem: Origem = {}, agora: Date = new Date()): Promise<void> {
  const e = await emitidoDaAdmissao(id, admissaoId);
  const s = dados.sequencia === true ? await provaDaSequencia(e.empresaId, admissaoId, agora) : null;
  if (dados.sequencia === true && !s) throw new ErroDocumento(MSG_SEQUENCIA_VENCEU, 409);
  await assinarEmitido(e, s ? { ...s.dados, hash: dados.hash } : dados, origem, "LINK", true, agora, s);
}

/** O voluntário recusado: fica a hora, o IP, o navegador e o motivo, quando informado */
export async function recusarNaAdmissao(id: string, admissaoId: string, motivo: string, origem: Origem = {}, agora: Date = new Date()): Promise<void> {
  const e = await emitidoDaAdmissao(id, admissaoId);
  exigirPorAssinar(e);
  if (e.obrigatorio) throw new ErroDocumento(MSG_OBRIGATORIO, 409);
  const { count } = await prisma.documentoEmitido.updateMany({
    where: { id: e.id, obrigatorio: false, assinaturaEm: null, canceladoEm: null, recusadoEm: null },
    // O link próprio, se houver, sai junto: o recusado não volta a ser assinado
    data: { recusadoEm: agora, recusaMotivo: limpo(motivo).slice(0, RECUSA_MOTIVO_MAX) || null, recusaIp: origem.ip ?? null, recusaUserAgent: navegador(origem.userAgent), linkToken: null, linkExpiraEm: null },
  });
  if (count !== 1) throw new ErroDocumento(MSG_JA_ASSINADO, 409);
  agendarPush(() => notificarDocumento(e.empresaId, e.id));
}
export async function viaNaAdmissao(id: string, admissaoId: string, agora: Date = new Date()): Promise<ArquivoGerado> {
  const e = await emitidoDaAdmissao(id, admissaoId);
  if (!e.assinaturaEm) throw new ErroDocumento(MSG_NAO_ENCONTRADO, 409);
  return pdfDoEmitido(e, agora);
}

/* ───────────────────────── o envio em lote ───────────────────────── */

type Digitado = DadosGerar["valores"];
export interface PedidoDeLote { modeloId: string; valores?: Digitado; colaboradorIds: string[] }
export interface ForaDoLote { id: string; nome: string; motivo: string }

/**
 * O que o envio em lote geraria agora, sem gravar: o texto de cada pessoa e quem fica de fora, com o motivo. Em lote ninguém
 * confere papel por papel, então dado que falta no cadastro tira a pessoa do envio, em vez de sair {{campo}} no texto.
 */
export async function montarLote(empresaId: string, dados: PedidoDeLote, agora: Date = new Date()) {
  const modelo = await exigirModelo(dados.modeloId, empresaId), motivo = motivoForaDoLote(modelo);
  if (motivo) throw new ErroDocumento(`Modelo indisponível para envio em lote: ${motivo}.`, 409);
  if (!(await configDaAssinatura(empresaId)).reforcada) throw new ErroDocumento(MSG_SEM_REFORCADA, 409);
  const { doUsuario, faltando } = valoresDigitados(modelo, dados.valores);
  if (faltando.length) throw new ErroDocumento(`Preencha: ${faltando.join(", ")}.`, 400);
  const ids = [...new Set(dados.colaboradorIds)];
  if (!ids.length) throw new ErroDocumento(MSG_LOTE_VAZIO, 400);
  if (ids.length > LOTE_MAX) throw new ErroDocumento(MSG_LOTE_MAX, 400);

  const daEmpresa = { empresaId, colaboradorId: { in: ids } };
  const [pessoas, contratos, emitidos, pendentes] = await Promise.all([
    // Só quem já foi contratado: na admissão o cadastro ainda é inativo
    prisma.tecnico.findMany({ where: { id: { in: ids }, empresaId, ativo: true }, select: SELECT_COLABORADOR, orderBy: { nome: "asc" } }),
    prisma.admissao.findMany({ where: { ...daEmpresa, assinaturaEm: { not: null } }, orderBy: { assinaturaEm: "asc" }, select: { colaboradorId: true, assinaturaEm: true } }),
    prisma.documentoEmitido.groupBy({ by: ["colaboradorId"], where: { ...daEmpresa, canceladoEm: null }, _count: { _all: true } }),
    prisma.documentoEmitido.findMany({ where: { ...daEmpresa, modeloId: modelo.id, assinaturaEm: null, canceladoEm: null, recusadoEm: null }, select: { colaboradorId: true, valores: true } }),
  ]);
  if (pessoas.length !== ids.length) throw new ErroDocumento(MSG_LOTE_INDISPONIVEL, 409);

  const contratoDe = new Map(contratos.map((a) => [a.colaboradorId, a.assinaturaEm])), quantos = new Map(emitidos.map((e) => [e.colaboradorId, e._count._all]));
  const guardados = valoresDoTipo(modelo.tipo, dados.valores), igual = (v: unknown) => JSON.stringify(valoresDoTipo(modelo.tipo, v as Record<string, unknown> | null)) === JSON.stringify(guardados);
  const repetidos = new Set(pendentes.filter((p) => igual(p.valores)).map((p) => p.colaboradorId));
  const emBranco = Object.fromEntries(camposAPreencher(modelo.texto, modelo.tipo).map((c) => [c.id, ""]));

  const prontos: { colaborador: Colaborador; texto: string }[] = [], fora: ForaDoLote[] = [];
  for (const c of pessoas) {
    const automaticos = valoresDoCadastro(c, contratoDe.get(c.id) ?? null, agora), falta = camposSemCadastro(modelo.texto, automaticos);
    const porque = !digitos(c.cpf ?? "") ? "Sem CPF no cadastro"
      : falta.length ? `Falta no cadastro: ${falta.join(", ")}`
      : repetidos.has(c.id) ? "Já tem este documento por assinar"
      : (quantos.get(c.id) ?? 0) >= DOCUMENTOS_POR_COLABORADOR_MAX ? "Muitos documentos neste colaborador" : null;
    if (porque) fora.push({ id: c.id, nome: c.nome, motivo: porque });
    else prontos.push({ colaborador: c, texto: preencherModelo(modelo.texto, { ...automaticos, ...emBranco, ...doUsuario }) });
  }
  return { modelo, valores: guardados, prontos, fora };
}

/** Grava o envio e os documentos de uma vez, cada um com o seu link. A mesma `chave` devolve o envio que já existe. */
export async function criarLote(ator: { empresaId: string; usuarioId: string }, dados: PedidoDeLote & { chave: string }, agora: Date = new Date()): Promise<{ id: string }> {
  const { empresaId, usuarioId } = ator, chave = limpo(dados.chave);
  if (!/^[\w-]{8,64}$/.test(chave)) throw new ErroDocumento(MSG_LOTE_INDISPONIVEL, 400);
  const existente = () => prisma.documentoLote.findUnique({ where: { empresaId_chave: { empresaId, chave } }, select: { id: true } });
  const ja = await existente();
  if (ja) return ja;
  const { modelo, valores, prontos } = await montarLote(empresaId, dados, agora);
  if (!prontos.length) {
    // O primeiro clique terminou durante a conferência: todos já têm o documento, e é este envio
    const outro = await existente();
    if (outro) return outro;
    throw new ErroDocumento(MSG_LOTE_NINGUEM, 409);
  }
  try {
    return await prisma.$transaction(async (tx) => {
      const lote = await tx.documentoLote.create({ data: { empresaId, modeloId: modelo.id, titulo: modelo.nome, chave, criadoPorId: usuarioId, criadoEm: agora }, select: { id: true } });
      await tx.documentoEmitido.createMany({ data: prontos.map(({ colaborador, texto }) => ({
        empresaId, colaboradorId: colaborador.id, modeloId: modelo.id, loteId: lote.id, tipo: modelo.tipo, titulo: modelo.nome, texto,
        valores: { ...valores, [CHAVE_OPCOES]: { ...opcoesDoModelo(modelo.tipo, modelo) } }, itens: [], criadoPorId: usuarioId, criadoEm: agora,
        linkToken: randomBytes(32).toString("base64url"), linkExpiraEm: vencimentoDoLink(agora), linkCriadoEm: agora, linkCriadoPorId: usuarioId,
      })) });
      return lote;
    }, { timeout: 30_000 });
  } catch (e) {
    // Dois cliques ao mesmo tempo: o segundo devolve o envio do primeiro
    const outro = (e as { code?: string })?.code === "P2002" ? await existente() : null;
    if (outro) return outro;
    throw e;
  }
}

/* ───────────────────────── o anexo na ficha ───────────────────────── */

/**
 * O papel vira anexo na seção Documentos da pessoa — a mesma lista do contrato, do ASO e do RG,
 * sem lista paralela. A validade do modelo vira a data de vencimento, e é ela que alimenta os
 * avisos de "vencido" e "vence em breve" que a ficha e a lista de colaboradores já mostram.
 *
 * Idempotente: se o anexo já existe, devolve o que está lá.
 */
export async function guardarNosAnexos(e: LinhaEmitido, agora: Date = new Date()): Promise<{ id: string }> {
  if (e.documentoId) {
    const existente = await prisma.colaboradorDocumento.findFirst({
      where: { id: e.documentoId, excluidoEm: null }, select: { id: true },
    });
    if (existente) return existente;
  }

  const pdf = await pdfDoEmitido(e, agora);
  const opcoes = opcoesDoPapel(e);
  const categoria = opcoes.categoria || CATEGORIA_PADRAO;
  const base = e.assinaturaEm ?? e.criadoEm;

  const criado = await prisma.colaboradorDocumento.create({
    data: {
      colaboradorId: e.colaboradorId,
      tipo: categoria,
      categoria,
      nome: tituloDoDocumento(e.titulo, e.colaborador.nome),
      arquivoUrl: `data:application/pdf;base64,${Buffer.from(pdf.bytes).toString("base64")}`,
      arquivoTipo: "application/pdf",
      tamanho: pdf.bytes.length,
      origem: "GERADO",
      dataVencimento: vencimentoDe(opcoes.validadeDias, base),
      criadoEm: agora,
    },
    select: { id: true },
  });
  await prisma.documentoEmitido.update({ where: { id: e.id }, data: { documentoId: criado.id } });
  return criado;
}

/* ───────────────────────── o PDF ───────────────────────── */

async function pdfDoEmitido(e: LinhaEmitido, agora: Date): Promise<ArquivoGerado & { paginas: number }> {
  return gerarDocumentoPdf({
    empresa: e.colaborador.empresa,
    colaborador: { nome: e.colaborador.nome, cpf: e.colaborador.cpf ? formatarDocumento(e.colaborador.cpf) : "—" },
    titulo: e.titulo,
    geradoEm: formatarDataHora(agora),
    texto: e.texto,
    tipo: e.tipo,
    valores: (e.valores ?? null) as Record<string, unknown> | null,
    itens: (Array.isArray(e.itens) ? e.itens : []) as unknown as ItemDocumento[],
    assinatura: e.assinaturaEm
      ? {
          nome: e.assinaturaNome,
          em: formatarDataHora(e.assinaturaEm),
          ip: e.assinaturaIp,
          navegador: e.assinaturaUserAgent,
        }
      : null,
    selfie: e.selfie,
    exigeAssinatura: opcoesDoPapel(e).exigeAssinatura,
    reforcada: provaParaPdf(e.prova),
    previaReforcada: !e.assinaturaEm && comReforco(e, (await configDaAssinatura(e.empresaId)).reforcada),
    recusa: e.recusadoEm ? { em: formatarDataHora(e.recusadoEm), motivo: e.recusaMotivo, ip: e.recusaIp, navegador: e.recusaUserAgent } : null,
  });
}

/** O PDF do documento — a prévia enquanto não assinado, o papel final depois. */
export async function pdfDoDocumento(
  id: string, empresaId: string, podeDisciplinar: boolean, agora: Date = new Date(),
): Promise<ArquivoGerado & { paginas: number }> {
  const e = await carregarEmitido(id, empresaId);
  if (!e) throw new ErroDocumento(MSG_NAO_ENCONTRADO, 404);
  // Papel sensível some para quem não tem a permissão: 404, e não 403 — quem não pode ver não
  // precisa nem saber que ele existe.
  if (ehSensivel(e.tipo) && !podeDisciplinar) throw new ErroDocumento(MSG_NAO_ENCONTRADO, 404);
  return pdfDoEmitido(e, agora);
}

/* ───────────────────────── histórico e cancelamento ───────────────────────── */

/** O histórico da pessoa: o que foi gerado, quando, por quem, e assinado ou não. */
export async function documentosDoColaborador(
  colaboradorId: string, empresaId: string, podeDisciplinar: boolean,
): Promise<EmitidoResumo[]> {
  const linhas = await prisma.documentoEmitido.findMany({
    where: {
      colaboradorId, empresaId,
      ...(podeDisciplinar ? {} : { tipo: { not: "ADVERTENCIA" } }),
    },
    orderBy: { criadoEm: "desc" },
    select: SELECT_EMITIDO,
  });
  const { reforcada } = await configDaAssinatura(empresaId);
  return linhas.map((e) => resumo(e, reforcada));
}

/**
 * Cancelar não apaga: guarda quem, quando e por quê, e tira o anexo da ficha (que já é exclusão
 * com rastro). Advertência errada se cancela — não se faz sumir.
 */
export async function cancelarDocumento(
  id: string, empresaId: string, motivo: string,
  autor: { usuarioId: string; podeDisciplinar: boolean }, agora: Date = new Date(),
): Promise<EmitidoResumo> {
  const e = await carregarEmitido(id, empresaId);
  if (!e) throw new ErroDocumento(MSG_NAO_ENCONTRADO, 404);
  if (ehSensivel(e.tipo) && !autor.podeDisciplinar) throw new ErroDocumento(MSG_NAO_ENCONTRADO, 404);
  if (e.canceladoEm) throw new ErroDocumento(MSG_CANCELADO, 409);
  const razao = limpo(motivo);
  if (razao.length < 3) throw new ErroDocumento("Diga por que está cancelando.", 400);

  const { count } = await prisma.documentoEmitido.updateMany({
    where: { id: e.id, empresaId, canceladoEm: null },
    data: { canceladoEm: agora, canceladoPorId: autor.usuarioId, cancelamentoMotivo: razao.slice(0, 500) },
  });
  if (count !== 1) throw new ErroDocumento(MSG_CANCELADO, 409);

  // O arquivo sai da ficha com o mesmo rastro de qualquer exclusão de documento
  if (e.documentoId) {
    await prisma.colaboradorDocumento.updateMany({
      where: { id: e.documentoId, excluidoEm: null },
      data: { excluidoEm: agora, excluidoPorId: autor.usuarioId },
    });
  }
  return comResumo((await carregarEmitido(id, empresaId))!);
}
