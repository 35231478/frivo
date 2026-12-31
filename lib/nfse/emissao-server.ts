/**
 * NFS-e PR3 — emissão pelo PlugNotas a partir da MEDIÇÃO (a OS concluída emite pela medição dela).
 * Empresa SEMPRE a da sessão (quem chama passa). Nada de token/credencial aqui: o cliente HTTP
 * (lib/nfse/plugnotas.ts) é o único que fala com o PlugNotas, e toda mensagem que vem de lá é
 * limpa dos segredos antes de ir para o banco ou para a tela.
 *
 * Fluxo: preparar (pré-validação + prévia das notas, uma por código) → emitir (trava a medição,
 * grava as notas como ENVIANDO, envia uma a uma) → consultar (PROCESSANDO → CONCLUIDO/REJEITADO)
 * → autorizada: PDF/XML pelo nosso servidor, nº na medição, medição "NF emitida" e conta a receber
 * liberada. Rejeitada: o motivo fica na nota e os itens voltam a poder ser emitidos.
 */
import type { Prisma } from "@prisma/client";
import { rotuloNoConjunto } from "@/lib/financeiro/parcelas";
import { serieDoContrato } from "@/lib/financeiro/serie";
import { liberarCobrancasDaMedicao } from "@/lib/financeiro/parcelas-server";
import { referenciaDoOrgao, SELECT_REFERENCIA_ORGAO } from "@/lib/contratos/publico";
import { prisma } from "@/lib/prisma";
import { referenciaNota, rotuloMedicao } from "@/lib/faturamento/fatura";
import { emailCobranca } from "@/lib/cliente/cobranca-destino";
import { normalizarEmails } from "@/lib/nfse/emails";
import { emailsSugeridos } from "@/lib/nfse/emails-server";
import { digitos } from "@/lib/documento";
import { formatarData, LABELS_STATUS_MEDICAO } from "@/lib/utils";
import { chaveHojeBR } from "@/lib/fuso";
import { buscarMunicipio, normalizarNome } from "@/lib/nfse/municipio";
import { codigoCidadeTomador, type EnderecoTomador, type FiscalEmitente } from "@/lib/nfse/cidade-tomador";
import { codigoIbgeDaCidade } from "@/lib/municipios/municipios-server";
import { formatarNbs, hrefNbsPorItem, nbsDoServico, type NbsPorItem } from "@/lib/nfse/nbs";
import { descricaoDaNbs, envioNbs, envioNbsLigado, nbsPorItem } from "@/lib/nfse/nbs-server";
import { rotuloMunicipio, SELECT_REGRA_SERVICO, servicoNaIncidencia } from "@/lib/fiscal/iss-municipio";
import { locaisDasLinhas, municipioDoPrestador, municipiosDosLocais, regrasIss } from "@/lib/fiscal/iss-municipio-server";
import { detalharRetencoes } from "@/lib/financeiro/retencao-por-servico";
import type { Detalhamento } from "@/lib/financeiro/retencoes";
import { ambienteDisponivel, baixarNfse, consultarEmpresa, consultarNfse, emiteNoPadraoNacional, emitirNfse, ErroPlugNotas, mensagemLimpa, gravarNumeracaoRps } from "@/lib/nfse/plugnotas";
import { clienteRetem } from "@/lib/financeiro/regra-retencao";
import { baseRetencoes, calcularRetencoes, retencoesDaMedicao } from "@/lib/financeiro/retencoes";
import { erroRpsDaNota, lerNumeracaoRps, rpsNoEnvio, serieDaEmissao, type NumeracaoRps, type RpsDaNota } from "@/lib/nfse/numeracao-rps";
import { LABEL_AMBIENTE, type Ambiente, type Regime } from "@/lib/nfse/regras";
import { envioSimplesLigado, simplesNaNota } from "@/lib/nfse/ibscbs";
import { servicoUnico } from "@/lib/nfse/motivo";
import { motivoSemArquivo, ORIGEM_IMPORTADA } from "@/lib/nfse/central";
import { xmlGuardado } from "@/lib/nfse/importar-xml";
import { concluirSubstituicao, notaASubstituir } from "@/lib/nfse/cancelamento-server";
import {
  agruparNotas, aguardandoResposta, corpoNotaPlugNotas, levaIbsCbs, pendenciasIbsCbs, pendenciasSimplesIbsCbs, LABEL_STATUS_NOTA, lerConsulta, locaisDoGrupo, pendenciasEmitente, pendenciasItens,
  pendenciasMedicao, pendenciasNotas, pendenciasTomador, statusVivo,
  type GrupoNota, type ItemEmissao, type Pendencia, type ResultadoConsulta, type StatusNota, type TomadorEmissao,
} from "@/lib/nfse/nota";

/**
 * A nota nova que substitui outra leva o id da antiga no PlugNotas; no Padrão Nacional também o código (9 = outros) e
 * o motivo escrito por quem pediu a substituição
 */
async function camposDaSubstituicao(substituiNotaId: string | null, padraoNacional: boolean) {
  if (!substituiNotaId) return {};
  const antiga = await prisma.notaFiscal.findUnique({ where: { id: substituiNotaId }, select: { plugnotasId: true, cancelamentoMotivo: true } });
  if (!antiga?.plugnotasId) return {};
  return {
    idNotaSubstituida: antiga.plugnotasId,
    ...(padraoNacional ? { codigoMotivoNfseSubstituida: "9", motivoNfseSubstituida: antiga.cancelamentoMotivo ?? "Substituição a pedido do prestador" } : {}),
  };
}

export class ErroEmissao extends Error {
  constructor(message: string, public status = 400, public pendencias?: Pendencia[]) { super(message); }
}

/** Muitos pedidos ao mesmo tempo, e este não teve vez */
export const MSG_EMISSAO_SEM_VEZ = "Muitas emissões ao mesmo tempo. Nenhuma nota foi emitida. Tente de novo em instantes.";

/** Emissão em PRODUÇÃO: fechada nesta leva (começamos em homologação). Abre com NFSE_EMISSAO_PRODUCAO=liberada */
export const producaoLiberada = () => process.env.NFSE_EMISSAO_PRODUCAO === "liberada";
/** Intervalo mínimo entre duas consultas da mesma nota (a tela consulta sozinha enquanto processa) */
export const INTERVALO_CONSULTA_MS = 5_000;
/** Sem o id do PlugNotas e sem registro lá depois disto: o envio não chegou (pode emitir de novo) */
export const PRAZO_SEM_REGISTRO_MS = 2 * 60_000;

/** Quem emite: a pessoa da sessão, ou a rotina dos contratos (id null = "pelo sistema") */
export interface Ator { id: string | null; empresaId: string }

const SELECT_SERVICO = {
  id: true, nome: true, codigoLc116: true, codigoMunicipal: true, aliquotaISS: true, nfseTributacao: true,
  issRetido: true, retInss: true, issDevidoNoLocal: true, cnae: true, discriminacaoPadrao: true,
  // Reforma tributária: a classificação do IBS/CBS própria do serviço (vazio = o padrão da empresa)
  ibscbsClassTrib: true, ibscbsIndOp: true, codigoNbs: true,
  // Frente F, item 7: a regra do serviço por cidade de prestação (alíquota, ISS retido, código municipal)
  municipios: { select: SELECT_REGRA_SERVICO },
} as const;

/* ───────── Código IBGE da cidade do cliente ───────── */
const cacheIbge = new Map<string, { codigo: string | null; ate: number }>();
const HORA = 3_600_000;

/** O código IBGE da cidade do cliente (ver lib/nfse/cidade-tomador.ts); a busca de fora fica em cache */
function codigoDoTomador(c: EnderecoTomador, fiscal: FiscalEmitente | null) {
  return codigoCidadeTomador(c, fiscal, {
    daLista: codigoIbgeDaCidade,
    deFora: async ({ cep, cidade, uf }) => {
      const chave = `${digitos(cep ?? "")}|${uf}|${normalizarNome(cidade)}`;
      const guardado = cacheIbge.get(chave);
      if (guardado && guardado.ate > Date.now()) return guardado.codigo;
      const m = await buscarMunicipio({ cep, cidade, uf });
      const codigo = m && m.uf === uf ? m.codigo : null;
      cacheIbge.set(chave, { codigo, ate: Date.now() + (codigo ? 24 * HORA : HORA / 12) });
      return codigo;
    },
  });
}

/* ───────── Carregar e preparar ───────── */
async function carregar(empresaId: string, medicaoId: string) {
  const [medicao, empresa, config] = await Promise.all([
    prisma.medicao.findFirst({
      where: { id: medicaoId, empresaId },
      include: {
        cliente: true,
        // Contratos PR2: a observação da nota do contrato vai no fim da discriminação
        contrato: { select: { observacaoNota: true, ...SELECT_REFERENCIA_ORGAO } },
        itens: { orderBy: { ordem: "asc" }, include: { servico: { select: SELECT_SERVICO }, orcamento: { select: { observacaoNota: true } }, ordemServico: { select: { id: true, numero: true, chamadoNumero: true, orcamentoOrigem: { select: { observacaoNota: true } } } } } },
        nfs: true,
        contasReceber: { where: { status: { not: "CANCELADO" } }, orderBy: { criadoEm: "asc" }, select: { id: true, eventos: { where: { tipo: "RETENCOES" }, take: 1, select: { id: true } }, contratoId: true, refAno: true, refMes: true, contrato: { select: { observacaoNota: true, numero: true, dataInicio: true, dataFim: true, periodicidade: true, intervaloMeses: true, ...SELECT_REFERENCIA_ORGAO } } } },
        notasFiscais: { select: { id: true, status: true, numero: true, cancelamentoStatus: true, itens: { select: { medicaoItemId: true } } } },
      },
    }),
    prisma.empresa.findUnique({ where: { id: empresaId }, select: { cnaePrincipal: true, fiscal: true } }),
    prisma.configuracao.findUnique({ where: { empresaId }, select: { issAliquota: true } }),
  ]);
  if (!medicao) throw new ErroEmissao("Fatura não encontrada. Atualize a página.", 404);
  // ISS por município (anotações 01/12, B): a regra da cidade de cada item (null = o serviço).
  // Teste de campo 05/12 (R3): o local de cada item também vai para a tela, com ou sem a cidade na tabela.
  // 17/12, item 2: o ISS segue o município de INCIDÊNCIA (padrão o do prestador, dos Dados fiscais; exceção marcada na
  // cidade ou no serviço, o local), e ele vai explícito na nota. Sempre calculado, com ou sem a tabela.
  const [tabela, locais, prestador, nbsDosItens] = await Promise.all([
    regrasIss(empresaId),
    locaisDasLinhas(empresaId, medicao.itens, { clienteId: medicao.clienteId, contratoId: medicao.contratoId }),
    municipioDoPrestador(empresaId, empresa?.fiscal ?? null),
    nbsPorItem(empresaId),
  ]);
  const municipios = await municipiosDosLocais(tabela, locais, prestador);
  return { medicao, municipios, locais, nbsPorItem: nbsDosItens, fiscal: empresa?.fiscal ?? null, cnaeEmpresa: empresa?.cnaePrincipal ?? null, aliquotaPadrao: config?.issAliquota != null ? Number(config.issAliquota) : null };
}
type Carga = Awaited<ReturnType<typeof carregar>>;

/**
 * Contratos PR2: a observação da nota do contrato da medição. Medição de vários contratos do mesmo cliente: as de cada
 * um (sem repetir), na ordem das cobranças. Nova venda (23/12): e a que foi escrita na venda faturada (direto ou pela OS).
 */
function observacaoDaNota(c: Carga): string | null {
  const textos = [c.medicao.contrato?.observacaoNota, ...c.medicao.contasReceber.map((cr) => cr.contrato?.observacaoNota),
    ...c.medicao.itens.map((i) => i.orcamento?.observacaoNota ?? i.ordemServico?.orcamentoOrigem?.observacaoNota)]
    .map((t) => t?.trim()).filter((t): t is string => !!t);
  return [...new Set(textos)].join(" ") || null;
}

/**
 * A referência da discriminação com o número da parcela do contrato (18/12): a fatura da competência diz qual cobrança
 * do contrato ela é ("Medição MED-17 · Contrato CT-41, parcela 7/12"; sem fim, "parcela 7"). Só entra a conta que ocupa
 * a competência do contrato (a fatura adicional não é parcela). A discriminação continua editável na tela.
 */
function referenciaDaNota(c: Carga): string {
  const parcelas = c.medicao.contasReceber.map((cr) => {
    const s = serieDoContrato(cr);
    return s && cr.contrato ? `Contrato ${cr.contrato.numero}, parcela ${rotuloNoConjunto(s.contratoParcela, s.contratoParcelaTotal)}` : null;
  }).filter((t): t is string => !!t);
  // Contrato público: o número e o processo do órgão, que o fiscal confere na nota (não repete o que a observação já diz)
  const observacao = observacaoDaNota(c) ?? "";
  const doOrgao = [c.medicao.contrato, ...c.medicao.contasReceber.map((cr) => cr.contrato)]
    .filter((x) => !x?.numeroOrgao?.trim() || !observacao.includes(x.numeroOrgao.trim())).map(referenciaDoOrgao).filter((t): t is string => !!t);
  return [referenciaNota(c.medicao), ...new Set([...parcelas, ...doOrgao])].join(" · ");
}

const ambienteDe = (fiscal: Carga["fiscal"]): Ambiente => (fiscal?.ambiente === "PRODUCAO" ? "PRODUCAO" : "HOMOLOGACAO");

type ServicoDoItem = NonNullable<ItemEmissao["servico"]>;
/**
 * O ISS retido da nota é o que a fatura cobra: com cada serviço retendo o seu, a alíquota gravada no item; com as
 * retenções mudadas à mão na fatura, as dela. Nas demais, o cadastro do serviço, como sempre.
 */
function issDaFatura(c: Carga, retencoes: Detalhamento, k: number, s: ServicoDoItem): ServicoDoItem {
  const linha = retencoes.linhas.find((l) => l.chave === "iss");
  const mudadaAMao = c.medicao.contasReceber.some((cr) => cr.eventos.length > 0);
  // Pessoa física e estrangeiro não retêm (lib/financeiro/regra-retencao): a marca do serviço não vale, só a fatura
  if (!linha?.porItem && !mudadaAMao && clienteRetem(c.medicao.cliente)) return s;
  const aliquota = linha?.porItem ? linha.porItem[k]?.aliquota ?? null : linha?.aliquota ?? null;
  return { ...s, issRetido: aliquota != null, aliquotaISS: aliquota ?? s.aliquotaISS };
}

/** Itens da medição com o que a emissão precisa (e se já estão numa nota viva) */
function itensDe(c: Carga, retencoes: Detalhamento): ItemEmissao[] {
  // A nota que vai ser substituída (lib/nfse/cancelamento-server) solta os serviços para a nota nova
  const emNota = new Set(c.medicao.notasFiscais.filter((n) => statusVivo(n.status) && n.cancelamentoStatus !== "SUBSTITUINDO").flatMap((n) => n.itens.map((i) => i.medicaoItemId)));
  return c.medicao.itens.map((it, k) => ({
    id: it.id,
    tipo: it.tipo,
    descricao: it.descricao,
    quantidade: Number(it.quantidade),
    valorTotal: Number(it.valorTotal),
    servico: it.servico
      ? issDaFatura(c, retencoes, k, servicoNaIncidencia({ ...it.servico, aliquotaISS: it.servico.aliquotaISS != null ? Number(it.servico.aliquotaISS) : null }, c.municipios[k]))
      : null,
    emNota: emNota.has(it.id),
    local: c.locais[k] ? rotuloMunicipio(c.locais[k]) : null,
  }));
}

/** NF registrada à mão (Registrar NF) que não é uma nota emitida aqui */
function nfManual(c: Carga): string | null {
  const nossas = new Set(c.medicao.notasFiscais.flatMap((n) => [n.numero, n.id]).filter(Boolean));
  return c.medicao.nfs.find((nf) => !nossas.has(nf.numero))?.numero ?? null;
}

async function tomadorDe(c: { medicao: { cliente: Carga["medicao"]["cliente"] }; fiscal: Carga["fiscal"] }, codigoCidade: string | null): Promise<TomadorEmissao> {
  const cl = c.medicao.cliente;
  return {
    id: cl.id, nome: cl.nome, cpfCnpj: cl.cpfCnpj ?? "", email: await emailCobranca(cl),
    endereco: cl.endereco, numero: cl.numero, complemento: cl.complemento, bairro: cl.bairro,
    cidade: cl.cidade, estado: cl.estado, cep: cl.cep, codigoCidade, tipoPessoa: cl.tipoPessoa,
    orgaoPublico: cl.orgaoPublico, inscricaoMunicipal: codigoCidade && codigoCidade === c.fiscal?.codigoMunicipio ? cl.inscricaoMunicipal : null,
  };
}

/** Os números das OS que entraram na medição (para a referência da discriminação) */
const numerosOs = (c: Carga) => [...new Set(c.medicao.itens.map((i) => i.ordemServico?.chamadoNumero ?? i.ordemServico?.numero).filter(Boolean))] as string[];

const emitenteDe = (fiscal: Carga["fiscal"]) => {
  const ambiente = ambienteDe(fiscal);
  return {
    status: fiscal?.status ?? "NAO_CONFIGURADO", cnpj: fiscal?.emitenteCnpj ?? null, ambiente,
    emitenteAmbiente: fiscal?.emitenteAmbiente ?? null, certificadoValidoAte: fiscal?.certificadoValidoAte ?? null,
    tokenDisponivel: ambienteDisponivel(ambiente), producaoLiberada: producaoLiberada(),
  };
};

async function preparar(empresaId: string, medicaoId: string) {
  const c = await carregar(empresaId, medicaoId);
  const ambiente = ambienteDe(c.fiscal);
  const emitente = emitenteDe(c.fiscal);
  // As retenções da fatura (as mesmas da conta a receber): as federais vão para as notas, repartidas pelos itens
  const retencoes = detalharRetencoes({
    ...c.medicao, itens: c.medicao.itens.map((it, k) => ({ ...it, servico: it.servico ? servicoNaIncidencia({ ...it.servico, aliquotaISS: null }, c.municipios[k]) : null })),
  });
  const itens = itensDe(c, retencoes);
  const opcoes = { aliquotaPadrao: c.aliquotaPadrao, cnaeEmpresa: c.cnaeEmpresa, retencoes, ibscbsPadrao: c.fiscal, nbs: envioNbs(c.nbsPorItem) };
  const grupos = agruparNotas(itens, Number(c.medicao.valorTotal) - Number(c.medicao.valorLiquido), opcoes, { medicaoNumero: c.medicao.numero, osNumeros: numerosOs(c), referencia: referenciaDaNota(c), observacao: observacaoDaNota(c) });
  const tomador = await tomadorDe(c, await codigoDoTomador(c.medicao.cliente, c.fiscal));
  const pendencias = [
    ...pendenciasEmitente(emitente),
    ...pendenciasMedicao({ id: c.medicao.id, numero: c.medicao.numero, status: c.medicao.status, nfManual: nfManual(c) }, LABELS_STATUS_MEDICAO[c.medicao.status] ?? c.medicao.status),
    ...pendenciasTomador(tomador, c.medicao.id),
    ...pendenciasItens(itens, opcoes),
    ...pendenciasIncidencia(grupos),
  ];
  return { c, ambiente, itens, grupos, tomador, pendencias };
}

/** Nota com ISS devido fora do prestador sem o código IBGE da cidade: não dá para informar a incidência */
function pendenciasIncidencia(grupos: readonly GrupoNota[]): Pendencia[] {
  return grupos.flatMap((g) => g.incidencia && !g.incidencia.codigoIbge
    ? [{ area: "nota" as const, chave: g.chave, texto: `${g.rotulo}: não achamos o código IBGE de ${g.incidencia.cidade}/${g.incidencia.uf}, o município onde o ISS é devido. Confira a cidade em Dados fiscais.` }]
    : []);
}

/** A NBS dos serviços da nota, para a tela: o que está definido, se vai na nota (envio ligado e com IBS/CBS) e se falta */
const nbsParaTela = (g: GrupoNota, porItem: NbsPorItem) => {
  const doGrupo = g.itens.map(({ item }) => nbsDoServico(item.servico, porItem)?.codigo ?? null);
  return {
    codigos: [...new Set(doGrupo.filter((x): x is string => !!x))].map((codigo) => ({ codigo: formatarNbs(codigo), descricao: descricaoDaNbs(codigo) })),
    envio: !envioNbsLigado() ? "DESLIGADO" as const : g.ibscbs ? "LIGADO" as const : "SEM_IBSCBS" as const, falta: doGrupo.some((x) => !x), href: hrefNbsPorItem(),
  };
};

const grupoParaTela = (g: GrupoNota, porItem: NbsPorItem) => ({
  chave: g.chave, rotulo: g.rotulo, municipio: g.municipio ?? null,
  incidencia: g.incidencia ? { tipo: g.incidencia.tipo, cidade: g.incidencia.cidade, uf: g.incidencia.uf, motivo: g.incidencia.motivo ?? null } : null, locais: locaisDoGrupo(g), codigoLc116: g.codigoLc116, codigoTributacao: g.codigoTributacao,
  aliquota: g.aliquota, retido: g.retido, valorServicos: g.valorServicos, valorDesconto: g.valorDesconto, discriminacao: g.discriminacao,
  retencoes: g.retencoes, cnae: g.servico.cnae ?? null, nbs: nbsParaTela(g, porItem),
  itens: g.itens.map(({ item, desconto }) => ({ id: item.id, descricao: item.descricao, quantidade: item.quantidade, valorTotal: item.valorTotal, desconto })),
});

/** O que a tela "Emitir NFS-e" mostra: o que falta, as notas que vão sair e o que fica de fora */
/** O que já se sabe que impede a nota antes de a fatura existir: o emitente e o cadastro do cliente (só leitura) */
export async function pendenciasAntesDaFatura(empresaId: string, clienteId: string): Promise<{ ambiente: Ambiente; pendencias: Pendencia[] }> {
  const [cliente, empresa] = await Promise.all([
    prisma.cliente.findFirstOrThrow({ where: { id: clienteId, empresaId } }),
    prisma.empresa.findUnique({ where: { id: empresaId }, select: { fiscal: true } }),
  ]);
  const fiscal = empresa?.fiscal ?? null;
  const tomador = await tomadorDe({ medicao: { cliente }, fiscal }, await codigoDoTomador(cliente, fiscal));
  return { ambiente: ambienteDe(fiscal), pendencias: [...pendenciasEmitente(emitenteDe(fiscal)), ...pendenciasTomador(tomador)] };
}

export async function previaEmissao(empresaId: string, medicaoId: string) {
  const p = await preparar(empresaId, medicaoId);
  const produtos = p.itens.filter((i) => i.tipo === "PRODUTO");
  return {
    medicao: { id: p.c.medicao.id, numero: p.c.medicao.numero, status: p.c.medicao.status, rotulo: rotuloMedicao(p.c.medicao), clienteId: p.c.medicao.clienteId },
    ambiente: p.ambiente,
    ambienteLabel: LABEL_AMBIENTE[p.ambiente],
    // Para o bloco "Informações do Cliente" da emissão (o que vai como tomador na nota)
    tomador: {
      id: p.tomador.id, nome: p.tomador.nome, cpfCnpj: p.tomador.cpfCnpj, tipoPessoa: p.tomador.tipoPessoa ?? null, email: p.tomador.email ?? null, cep: p.tomador.cep ?? null, endereco: p.tomador.endereco ?? null,
      numero: p.tomador.numero ?? null, complemento: p.tomador.complemento ?? null, bairro: p.tomador.bairro ?? null,
      cidade: p.tomador.cidade ?? null, estado: p.tomador.estado ?? null,
      // Frente F, item 3b: os e-mails que vão receber a nota (não vão ao PlugNotas; o tomador leva só o `email`)
      emails: await emailsSugeridos(p.c.medicao.cliente),
    },
    pendencias: p.pendencias,
    grupos: p.grupos.map((g) => grupoParaTela(g, p.c.nbsPorItem)),
    itensSemServico: p.itens.filter((i) => i.tipo === "SERVICO" && !i.emNota && !i.servico && i.valorTotal > 0).map((i) => ({ id: i.id, descricao: i.descricao, valorTotal: i.valorTotal })),
    jaEmNota: p.itens.filter((i) => i.emNota).length,
    produtos: { quantidade: produtos.length, valor: produtos.reduce((s, i) => s + i.valorTotal, 0) },
  };
}

/* ───────── Item sem serviço do catálogo ───────── */

/**
 * Liga um item de serviço da medição (sem serviço do catálogo) ao serviço escolhido na tela de
 * emissão, de onde vêm os dados fiscais. Só PREENCHE: item que já tem serviço, de outra medição,
 * produto ou já numa nota viva não muda. O valor do item não muda (medição aprovada continua igual).
 */
export async function vincularServicoItem(empresaId: string, medicaoId: string, itemId: string, servicoId: string) {
  const servico = await prisma.servico.findFirst({ where: { id: servicoId, empresaId }, select: { id: true } });
  if (!servico) throw new ErroEmissao("Serviço não encontrado. Atualize a página.", 400);
  const emNota = await prisma.notaFiscalItem.count({ where: { medicaoItemId: itemId, nota: { status: { in: ["ENVIANDO", "PROCESSANDO", "CONCLUIDO"] } } } });
  if (emNota) throw new ErroEmissao("Este item já está numa nota.", 409);
  const { count } = await prisma.medicaoItem.updateMany({ where: { id: itemId, medicaoId, medicao: { empresaId }, tipo: "SERVICO", servicoId: null }, data: { servicoId } });
  if (!count) throw new ErroEmissao("Item não encontrado (ou já tem serviço).", 404);
}

/* ───────── Emitir ───────── */
export interface OpcoesEmitir {
  origem: "OS" | "MEDICAO";
  ordemServicoId?: string | null;
  /** Discriminação ajustada na tela, por nota (chave do grupo) */
  discriminacoes?: Record<string, string>;
  /** Frente F, item 3b: os e-mails que vão receber a nota (guardados na nota; NÃO vão ao PlugNotas) */
  emails?: string[];
  /** O número e a data do RPS mudados no editor (vazio = o próximo do emissor, com a data de hoje) */
  rps?: RpsDaNota;
}

/**
 * Confere o RPS mudado no editor e, com a numeração automática, põe o número escolhido na sequência do emissor antes do
 * envio (o mesmo de Dados fiscais › Série e numeração). Devolve a numeração lida.
 */
async function prepararRps(ambiente: Ambiente, cnpj: string, noEmissor: Record<string, unknown> | null, rps: RpsDaNota | undefined): Promise<NumeracaoRps> {
  const e = erroRpsDaNota(rps, chaveHojeBR());
  if (e) throw new ErroEmissao(`RPS: ${e.erro}`, 422);
  const numeracao = lerNumeracaoRps(noEmissor);
  if (rps?.numero === undefined) return numeracao;
  const serie = serieDaEmissao(numeracao);
  if (!serie) throw new ErroEmissao("Não foi possível conferir a série no emissor. Tente de novo, ou emita sem mudar o número do RPS.", 502);
  if (numeracao.automatica && rps.numero !== serie.numero) {
    await gravarNumeracaoRps(ambiente, cnpj, { serie: serie.serie, numero: rps.numero }).catch((x) => {
      throw new ErroEmissao(`O emissor não aceitou o número do RPS: ${(x as Error)?.message ?? "sem resposta"}`, 502);
    });
  }
  return numeracao;
}
/** O que foi mudado, no histórico da nota */
const textoRps = (rps: RpsDaNota | undefined, i: number) =>
  [rps?.numero !== undefined && ` RPS ${rps.numero + i}, escolhido na emissão.`, rps?.data && ` Data do RPS: ${formatarData(rps.data)}.`].filter(Boolean).join("");

export async function registrar(notaId: string, tipo: "ENVIO" | "CONSULTA" | "STATUS" | "ERRO", o: { usuarioId?: string | null; status?: string | null; mensagem?: string | null }) {
  await prisma.notaFiscalEvento.create({ data: { notaId, tipo, usuarioId: o.usuarioId ?? null, status: o.status ?? null, mensagem: o.mensagem ?? null } });
}

async function historicoOs(osIds: (string | null | undefined)[], usuarioId: string | null, acao: string, detalhes: string) {
  const ids = [...new Set(osIds.filter(Boolean))] as string[];
  if (!usuarioId || !ids.length) return;
  await prisma.osHistorico.createMany({ data: ids.map((ordemServicoId) => ({ ordemServicoId, usuarioId, acao, detalhes })) });
}

export async function emitirNotas(ator: Ator, medicaoId: string, o: OpcoesEmitir) {
  const { empresaId } = ator;
  if (o.ordemServicoId) {
    const daMedicao = await prisma.medicaoItem.count({ where: { medicaoId, ordemServicoId: o.ordemServicoId, medicao: { empresaId } } });
    if (!daMedicao) throw new ErroEmissao("A OS não faz parte desta fatura.", 400);
  }

  const p = await preparar(empresaId, medicaoId);
  const grupos = p.grupos.map((g) => ({ ...g, discriminacao: (o.discriminacoes?.[g.chave] ?? g.discriminacao).trim() }));
  const pendencias = [...p.pendencias, ...pendenciasNotas(grupos)];
  if (pendencias.length) throw new ErroEmissao("Falta corrigir alguns dados antes de emitir.", 409, pendencias);
  if (!grupos.length) throw new ErroEmissao("Nada a emitir: os serviços desta fatura já estão em notas (ou não há serviço com valor).", 409);

  const prestadorCnpj = p.c.fiscal!.emitenteCnpj!;
  const contaReceberId = p.c.medicao.contasReceber[0]?.id ?? null;
  // Padrão Nacional (o emitente no PlugNotas diz): os códigos do serviço vão no formato nacional e a classificação do
  // IBS/CBS vai na nota (nota.ts). Sem resposta da consulta, fica o formato de antes; o envio diz se o emissor está fora.
  // Consultado ANTES de gravar as notas: no Padrão Nacional, a classificação incompleta é pendência (nada é enviado)
  const noEmissor = await consultarEmpresa(p.ambiente, prestadorCnpj).catch(() => null);
  const padraoNacional = emiteNoPadraoNacional(noEmissor);
  // Reforma tributária: os dois dados do Simples Nacional só vão com a chave ligada (desligada, a nota é a de sempre)
  const comSimples = padraoNacional && envioSimplesLigado();
  if (padraoNacional) {
    const faltaIbsCbs = [...pendenciasIbsCbs(grupos), ...(comSimples ? pendenciasSimplesIbsCbs(grupos, p.c.fiscal) : [])];
    if (faltaIbsCbs.length) throw new ErroEmissao("Falta corrigir alguns dados antes de emitir.", 409, faltaIbsCbs);
  }
  const simples = comSimples ? simplesNaNota(p.c.fiscal!.regimeTributario as Regime | null, p.c.fiscal) : null;
  const numeracao = await prepararRps(p.ambiente, prestadorCnpj, noEmissor, o.rps);
  // Trava a medição: duas emissões ao mesmo tempo (clique duplo, duas abas) não geram nota em dobro
  const notas = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM medicoes WHERE id = ${medicaoId} FOR UPDATE`;
    const ocupados = await tx.notaFiscalItem.findMany({
      where: {
        medicaoItemId: { in: grupos.flatMap((g) => g.itens.map(({ item }) => item.id)) },
        nota: { status: { in: ["ENVIANDO", "PROCESSANDO", "CONCLUIDO"] }, OR: [{ cancelamentoStatus: null }, { cancelamentoStatus: { not: "SUBSTITUINDO" } }] },
      },
      select: { id: true },
    });
    if (ocupados.length) throw new ErroEmissao("Outra emissão desta fatura acabou de começar. Atualize a tela.", 409);
    // Emitir desfaz o "Excluir nota" da linha pronta: se a nota falhar, a fatura volta a contar como "em aberto"
    await tx.nfseRascunho.updateMany({ where: { medicaoId, empresaId, excluidaEm: { not: null } }, data: { excluidaEm: null, excluidaPorId: null } });
    const criadas = [];
    for (const g of grupos) {
      const substitui = await notaASubstituir(tx, medicaoId, g.itens.map(({ item }) => item.id));
      criadas.push(await tx.notaFiscal.create({
        data: {
          empresaId, medicaoId, ordemServicoId: o.ordemServicoId ?? null, clienteId: p.c.medicao.clienteId, contaReceberId,
          substituiNotaId: substitui?.id ?? null,
          origem: o.origem, ambiente: p.ambiente, status: "ENVIANDO", grupo: g.chave,
          codigoLc116: g.codigoLc116, codigoTributacao: g.codigoTributacao, aliquotaIss: g.aliquota, issRetido: g.retido,
          // a classificação do IBS/CBS que vai na nota (só no Padrão Nacional)
          ...(levaIbsCbs({ padraoNacional, ibscbs: g.ibscbs }) ? { ibscbsClassTrib: g.ibscbs!.classTrib, ibscbsIndOp: g.ibscbs!.indOp, codigoNbs: g.ibscbs!.nbs?.codigo ?? null } : {}),
          valorServicos: g.valorServicos, valorDesconto: g.valorDesconto, discriminacao: g.discriminacao,
          tomadorCpfCnpj: digitos(p.tomador.cpfCnpj ?? ""), tomadorNome: p.tomador.nome.trim(), emitidaPorId: ator.id,
          emailsEnvio: normalizarEmails(o.emails),
          itens: {
            create: g.itens.map(({ item, desconto }) => ({
              medicaoItemId: item.id, servicoId: item.servico?.id ?? null, descricao: item.descricao,
              quantidade: item.quantidade, valorTotal: item.valorTotal, valorDesconto: desconto,
            })),
          },
        },
      }));
    }
    return criadas;
  }, { timeout: 20_000, maxWait: 10_000 }).catch((e) => {
    // Sem vez no banco a tempo: a transação voltou inteira e nada foi ao PlugNotas (o envio vem depois dela)
    if (["P2024", "P2028"].includes((e as { code?: string })?.code ?? "")) throw new ErroEmissao(MSG_EMISSAO_SEM_VEZ, 503);
    throw e;
  });

  const osIds = [o.ordemServicoId, ...p.c.medicao.itens.map((i) => i.ordemServicoId)];
  const resultado = [];
  for (const [i, nota] of notas.entries()) {
    const g = grupos[i];
    const corpo = {
      ...corpoNotaPlugNotas({
        id: nota.id, prestadorCnpj, tomador: p.tomador, servico: g.servico, discriminacao: g.discriminacao,
        valorServicos: g.valorServicos, valorDesconto: g.valorDesconto, retencoes: g.retencoes, padraoNacional, ibscbs: g.ibscbs, simples,
      }),
      ...(await camposDaSubstituicao(nota.substituiNotaId, padraoNacional)),
      ...rpsNoEnvio(o.rps, numeracao, i),
    };
    try {
      const r = await emitirNfse(p.ambiente, corpo);
      await prisma.notaFiscal.update({ where: { id: nota.id }, data: { plugnotasId: r.id, protocolo: r.protocolo, status: "PROCESSANDO", motivo: null } });
      await registrar(nota.id, "ENVIO", { usuarioId: ator.id, status: "PROCESSANDO", mensagem: `Enviada ao PlugNotas (${LABEL_AMBIENTE[p.ambiente]})${r.protocolo ? ` · protocolo ${r.protocolo}` : ""}.${textoRps(o.rps, i)}` });
      resultado.push({ id: nota.id, status: "PROCESSANDO" as StatusNota });
    } catch (e) {
      const incerto = !(e instanceof ErroPlugNotas) || e.incerto;
      const msg = e instanceof ErroPlugNotas ? e.message : "Não foi possível enviar. Tente de novo.";
      // Sem resposta: pode ter chegado. Fica ENVIANDO e a consulta pelo nosso id decide
      const status: StatusNota = incerto ? "ENVIANDO" : "REJEITADO";
      await prisma.notaFiscal.update({ where: { id: nota.id }, data: { status, motivo: incerto ? `${msg} Consultando o status…` : msg } });
      await registrar(nota.id, "ERRO", { usuarioId: ator.id, status, mensagem: msg });
      if (!(e instanceof ErroPlugNotas)) console.error("[nfse] erro inesperado no envio", nota.id, (e as Error)?.name);
      resultado.push({ id: nota.id, status });
    }
  }
  await historicoOs(osIds, ator.id, "NFS-e enviada",
    `${notas.length} ${notas.length === 1 ? "nota" : "notas"} da ${rotuloMedicao(p.c.medicao).replace(/^\w/, (l) => l.toLowerCase())} (${LABEL_AMBIENTE[p.ambiente]}): ${grupos.map((g) => g.rotulo).join("; ")}`);
  return resultado;
}

/* ───────── Consultar e aplicar a situação ───────── */
type NotaBanco = NonNullable<Awaited<ReturnType<typeof prisma.notaFiscal.findFirst>>>;

/** Aplica o que o PlugNotas devolveu. Mudou de status = evento; autorizada = efeitos na medição */
export async function aplicarSituacao(nota: NotaBanco, r: ResultadoConsulta, usuarioId: string | null) {
  const novo: StatusNota = r.status ?? (nota.status === "ENVIANDO" && r.id ? "PROCESSANDO" : (nota.status as StatusNota));
  const rejeitada = novo === "REJEITADO" || novo === "INTERROMPIDO";
  const data = {
    plugnotasId: nota.plugnotasId ?? r.id,
    status: novo,
    numero: r.numero ?? nota.numero,
    rpsNumero: r.rpsNumero ?? nota.rpsNumero,
    rpsSerie: r.rpsSerie ?? nota.rpsSerie,
    codigoVerificacao: r.codigoVerificacao ?? nota.codigoVerificacao,
    pdfUrl: r.pdf ?? nota.pdfUrl,
    xmlUrl: r.xml ?? nota.xmlUrl,
    autorizadaEm: novo === "CONCLUIDO" ? (nota.autorizadaEm ?? r.autorizadaEm ?? new Date()) : nota.autorizadaEm,
    motivo: rejeitada ? mensagemLimpa(r.mensagem || "A prefeitura não aceitou a nota (o PlugNotas não informou o motivo).") : novo === "CONCLUIDO" ? null : nota.motivo,
  };
  // Só grava se ninguém mudou a nota no meio (consulta e webhook ao mesmo tempo). Rotinas: virou CONCLUIDO com medição,
  // os efeitos ficam marcados como pendentes NA MESMA gravação; se falharem no meio, a reconciliação retoma
  const comEfeitos = novo === "CONCLUIDO" && nota.status !== "CONCLUIDO" && !!nota.medicaoId;
  const gravar: Prisma.NotaFiscalUpdateManyMutationInput = { ...data, efeitosPendentes: comEfeitos ? true : undefined };
  const { count } = await prisma.notaFiscal.updateMany({ where: { id: nota.id, status: nota.status }, data: gravar });
  if (!count || novo === nota.status) return { ...nota, ...data };
  await registrar(nota.id, "STATUS", {
    usuarioId, status: novo,
    mensagem: novo === "CONCLUIDO" ? `Autorizada${data.numero ? `: NFS-e nº ${data.numero}` : ""}.` : rejeitada ? data.motivo : LABEL_STATUS_NOTA[novo],
  });
  if (novo === "CONCLUIDO") await aplicarEfeitosAutorizacao(nota.id, usuarioId);
  if (rejeitada) {
    const os = await osDaNota(nota.id);
    await historicoOs([nota.ordemServicoId, ...os], usuarioId, "NFS-e rejeitada", data.motivo ?? "");
    // Lacunas 22/12: o e-mail a quem enviou, se ligou o aviso (Meu perfil). Falha no e-mail não derruba a consulta
    await import("@/lib/notificacoes-email/avisos-financeiros-server")
      .then((m) => m.avisarNotaRejeitada(nota.id))
      .catch((e) => console.error("[nfse-rejeitada] e-mail", nota.id, (e as Error)?.message));
  }
  // PR3-B: a rotina do contrato segue na hora (autorizada → boleto; não aceita → pendência no sino).
  // Import dinâmico: a rotina usa a emissão (evita o ciclo). Falha aqui não derruba o aviso/consulta.
  if ((novo === "CONCLUIDO" || rejeitada) && nota.medicaoId) {
    const medicaoId = nota.medicaoId;
    await import("@/lib/faturamento/rotina-contratos-server")
      .then((m) => m.avancarPelaMedicao(medicaoId))
      .catch((e) => console.error("[faturamento-contratos] após a nota", medicaoId, (e as Error)?.message));
  }
  return { ...nota, ...data };
}

async function osDaNota(notaId: string) {
  const itens = await prisma.notaFiscalItem.findMany({ where: { notaId }, select: { medicaoItem: { select: { ordemServicoId: true } } } });
  return itens.map((i) => i.medicaoItem?.ordemServicoId);
}

/**
 * Nota autorizada: o nº entra na medição (e na lista de NFs dela). Quando TODOS os serviços da
 * medição estão em notas autorizadas e a medição esperava a NF (PC recebido), ela vira "NF emitida"
 * e a conta a receber passa a "A receber" — o mesmo que o "Registrar NF" manual faz.
 */
/**
 * Rotinas: os efeitos da autorização e a baixa da marca de pendente. Falhou no meio: a marca fica e a
 * reconciliação (retomarEfeitosPendentes) aplica de novo; os efeitos não duplicam (a NF na medição é conferida
 * pelo número, a liberação só pega a cobrança PREVISTO).
 */
export async function aplicarEfeitosAutorizacao(notaId: string, usuarioId: string | null) {
  await efeitosAutorizacao(notaId, usuarioId);
  await prisma.notaFiscal.updateMany({ where: { id: notaId, efeitosPendentes: true }, data: { efeitosPendentes: false } });
}

async function efeitosAutorizacao(notaId: string, usuarioId: string | null) {
  // Substituta autorizada: a antiga sai antes (cancelada, e o nº dela fora da fatura) para a conta abaixo não a contar
  await concluirSubstituicao(notaId, usuarioId);
  const nota = await prisma.notaFiscal.findUnique({ where: { id: notaId } });
  if (!nota?.medicaoId) return;
  const medicao = await prisma.medicao.findUnique({
    where: { id: nota.medicaoId },
    include: {
      itens: { where: { tipo: "SERVICO", valorTotal: { gt: 0 } }, select: { id: true } },
      nfs: { select: { numero: true } },
      // em ordem de emissão: sem o orderBy o banco devolve em qualquer ordem e o nº da NF na medição saía "2, 1"
      notasFiscais: { where: { status: "CONCLUIDO" }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }], select: { numero: true, id: true, itens: { select: { medicaoItemId: true } } } },
    },
  });
  if (!medicao) return;
  const numeroNf = nota.numero ?? nota.id;
  if (!medicao.nfs.some((nf) => nf.numero === numeroNf)) {
    await prisma.medicaoNf.create({ data: { medicaoId: medicao.id, numero: numeroNf, url: `/api/fiscal/notas/${nota.id}/arquivo?tipo=${nota.origem === ORIGEM_IMPORTADA ? "xml" : "pdf"}` } });
  }
  const cobertos = new Set(medicao.notasFiscais.flatMap((n) => n.itens.map((i) => i.medicaoItemId)));
  const completa = medicao.itens.every((i) => cobertos.has(i.id));
  const numeros = medicao.notasFiscais.map((n) => n.numero ?? n.id).join(", ");
  await prisma.medicao.update({
    where: { id: medicao.id },
    data: { nfNumero: numeros || numeroNf, ...(completa && medicao.status === "PC_RECEBIDO" ? { status: "NF_EMITIDA" as const } : {}) },
  });
  if (completa) {
    await liberarCobrancasDaMedicao(medicao.id);
  }
  const os = await osDaNota(nota.id);
  await historicoOs([nota.ordemServicoId, ...os], usuarioId, "NFS-e autorizada", `NFS-e nº ${numeroNf} da ${rotuloMedicao(medicao).replace(/^\w/, (l) => l.toLowerCase())}`);
}

/**
 * Consulta a situação da nota no PlugNotas (só enquanto espera resposta; no máximo uma vez a cada
 * 5 s por nota). Sem o id do PlugNotas (o envio ficou sem resposta), consulta pelo nosso id: se lá
 * não existe registro depois de 2 min, a nota fica INTERROMPIDA e pode ser emitida de novo.
 */
export async function consultarNota(
  ator: Ator | { id: null; empresaId: string }, notaId: string, agora = new Date(),
  /** O aviso do PlugNotas consulta mesmo logo depois da tela (só não repete no mesmo segundo) */
  opcoes: { intervaloMs?: number } = {},
) {
  const nota = await prisma.notaFiscal.findFirst({ where: { id: notaId, empresaId: ator.empresaId } });
  if (!nota) throw new ErroEmissao("Nota não encontrada. Atualize a página.", 404);
  if (!aguardandoResposta(nota.status)) return nota;
  const intervalo = opcoes.intervaloMs ?? INTERVALO_CONSULTA_MS;
  if (nota.ultimaConsultaEm && agora.getTime() - nota.ultimaConsultaEm.getTime() < intervalo) return nota;
  const fiscal = await prisma.empresaFiscal.findUnique({ where: { empresaId: ator.empresaId }, select: { emitenteCnpj: true } });
  await prisma.notaFiscal.update({ where: { id: nota.id }, data: { consultas: { increment: 1 }, ultimaConsultaEm: agora } });
  let corpo: unknown;
  try {
    corpo = await consultarNfse(nota.ambiente as Ambiente, { id: nota.plugnotasId, idIntegracao: nota.id, cnpj: fiscal?.emitenteCnpj ?? "" });
  } catch (e) {
    if (!(e instanceof ErroPlugNotas)) throw e;
    await registrar(nota.id, "CONSULTA", { usuarioId: ator.id, status: nota.status, mensagem: e.message });
    throw new ErroEmissao(e.message, e.status >= 500 ? 502 : 422);
  }
  const r = corpo == null ? null : lerConsulta(corpo, { id: nota.plugnotasId, idIntegracao: nota.id });
  if (!r) {
    if (!nota.plugnotasId && agora.getTime() - nota.criadoEm.getTime() > PRAZO_SEM_REGISTRO_MS) {
      return aplicarSituacao(nota, {
        id: null, situacao: "INTERROMPIDO", status: "INTERROMPIDO", numero: null, codigoVerificacao: null, pdf: null, xml: null, autorizadaEm: null,
        mensagem: "O PlugNotas não tem registro desta nota (o envio não chegou lá). Pode emitir de novo.",
      }, ator.id);
    }
    return nota;
  }
  return aplicarSituacao(nota, r, ator.id);
}

/* ───────── Listar e baixar ───────── */
const SELECT_NOTA = {
  id: true, status: true, origem: true, ambiente: true, codigoLc116: true, codigoTributacao: true, aliquotaIss: true, issRetido: true,
  valorServicos: true, valorDesconto: true, discriminacao: true, tomadorNome: true, tomadorCpfCnpj: true, protocolo: true,
  numero: true, codigoVerificacao: true, autorizadaEm: true, motivo: true, criadoEm: true, medicaoId: true, ordemServicoId: true, clienteId: true, cancelamentoStatus: true,
  contaReceber: { select: { id: true, numero: true } },
  medicao: { select: { id: true, numero: true, avulsa: true } },
  emitidaPor: { select: { nome: true } },
  itens: { select: { servicoId: true, descricao: true, valorTotal: true } },
  eventos: { orderBy: { criadoEm: "desc" as const }, select: { tipo: true, status: true, mensagem: true, criadoEm: true, usuario: { select: { nome: true } } } },
} as const;

export async function listarNotas(empresaId: string, filtro: { medicaoId?: string; ordemServicoId?: string; /** A fatura que cobre a OS: a do orçamento aprovado não tem a OS nos itens */ faturaDaOs?: string | null }) {
  const where = filtro.medicaoId
    ? { empresaId, medicaoId: filtro.medicaoId }
    : { empresaId, OR: [{ ordemServicoId: filtro.ordemServicoId }, { itens: { some: { medicaoItem: { ordemServicoId: filtro.ordemServicoId } } } }, ...(filtro.faturaDaOs ? [{ medicaoId: filtro.faturaDaOs }] : [])] };
  const notas = await prisma.notaFiscal.findMany({ where, orderBy: { criadoEm: "desc" }, select: SELECT_NOTA });
  return notas.map((n) => ({
    ...n,
    medicao: n.medicao ? { id: n.medicao.id, numero: n.medicao.numero, rotulo: rotuloMedicao(n.medicao) } : null,
    statusLabel: LABEL_STATUS_NOTA[n.status as StatusNota] ?? n.status,
    valorServicos: Number(n.valorServicos), valorDesconto: Number(n.valorDesconto), aliquotaIss: n.aliquotaIss != null ? Number(n.aliquotaIss) : null,
    servicoId: servicoUnico(n.itens),
    itens: n.itens.map((i) => ({ descricao: i.descricao, valorTotal: Number(i.valorTotal) })),
  }));
}

/** O PDF (DANFSE) ou o XML da nota autorizada, buscado no PlugNotas com o token (que nunca vai para a tela) */
export async function arquivoNota(empresaId: string, notaId: string, tipo: "pdf" | "xml") {
  const nota = await prisma.notaFiscal.findFirst({ where: { id: notaId, empresaId }, select: { status: true, plugnotasId: true, ambiente: true, numero: true, origem: true, xmlUrl: true } });
  if (!nota) throw new ErroEmissao("Nota não encontrada. Atualize a página.", 404);
  const nome = `nfse-${(nota.numero ?? notaId).replace(/[^\w.-]+/g, "")}.${tipo}`;
  // Importada: o XML está na própria nota; o PDF, no portal da prefeitura
  if (nota.origem === ORIGEM_IMPORTADA) {
    const bytes = tipo === "xml" ? xmlGuardado(nota.xmlUrl) : null;
    if (!bytes) throw new ErroEmissao(motivoSemArquivo(nota.status, "pdf", nota.origem), 409);
    return { bytes, contentType: "application/xml", nome };
  }
  if ((nota.status !== "CONCLUIDO" && nota.status !== "CANCELADO") || !nota.plugnotasId) {
    throw new ErroEmissao("O PDF e o XML só existem depois que a nota é autorizada.", 409);
  }
  try {
    const a = await baixarNfse(nota.ambiente as Ambiente, tipo, nota.plugnotasId);
    return { ...a, nome };
  } catch (e) {
    if (e instanceof ErroPlugNotas) throw new ErroEmissao(e.message, 502);
    throw e;
  }
}
