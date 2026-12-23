/**
 * IMPORTAÇÕES (21/12, paridade com o Conta Azul) — a fila única dos documentos, no servidor.
 *
 *  - Receber: o arquivo (XML da NF-e, PDF ou imagem; tipo decidido pelos BYTES) vai para o armazenamento, como os
 *    anexos da conta a pagar, e vira uma linha Pendente. O mesmo arquivo (sha256) não entra duas vezes na empresa.
 *  - Ler: todos os lançamentos do arquivo, cada um com a página e o lado (despesa ou receita). XML sem IA; PDF e foto
 *    com a IA quando a empresa tem o módulo Frivo IA (o uso conta no mesmo limite por hora e fica em ia_uso). Sem
 *    leitura, a pessoa preenche à mão.
 *  - Lançar (um ou em lote): a despesa pelo caminho da Nova despesa (número CP-, o fornecedor pelo CNPJ lido, criado se
 *    não existir); a receita pelo da Nova receita (o cliente tem de estar no cadastro). A categoria vem da regra ou do
 *    histórico e o arquivo vira anexo da conta. O arquivo é travado na transação: duas chamadas ao mesmo tempo geram
 *    UMA conta só.
 *  - Transformar em receita ou em despesa, descartar e restaurar.
 *
 * O arquivo que entrou antes dos lançamentos (23/12) não tem linha neles: conta como uma despesa só, e a linha nasce
 * na primeira gravação (`travarDocumento`).
 * Empresa SEMPRE a da sessão (quem chama passa); documento, categoria e fornecedor de outra empresa nunca entram.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { formatarCpfCnpj } from "@/lib/utils";
import { sha256Hex } from "@/lib/arquivos/chave";
import { camposDoArquivo, criarComArquivo, guardar, lerBytes } from "@/lib/arquivos/servidor";
import { ErroRefEmpresa, categoriaParaGravar, centroCustoParaGravar, contaBancariaParaGravar } from "@/lib/ref-empresa";
import { contaPadraoDaEmpresa } from "@/lib/financeiro/conta-padrao";
import { criarDespesa } from "@/lib/financeiro/nova-despesa-server";
import { automacoesDaEmpresa } from "@/lib/financeiro/conciliacao-server";
import { ErroDocumento, tipoDoArquivo, type LeituraDocumento } from "@/lib/financeiro/documento-despesa";
import { TAMANHO_MAX_FOTO } from "@/lib/financeiro/documento-despesa-ia";
import { completarLeituraReceita, type LeituraReceitaCompleta } from "@/lib/financeiro/documento-receita-server";
import { criarReceita } from "@/lib/financeiro/nova-receita-server";
import { completarLeitura, type Duplicidade, type LeituraCompleta } from "@/lib/financeiro/documento-despesa-server";
import { ErroOcr } from "@/lib/ocr-ia";
import { LIMITE_POR_HORA, custoUsd, perguntasNaUltimaHora, registrarUso } from "@/lib/ia/assistente";
import type { Permissoes } from "@/lib/permissoes";
import {
  ABAS_FILA, MAX_ARQUIVOS_POR_ENVIO, MAX_LOTE, TAMANHO_MAX_DOCUMENTO, dadosIniciais, dadosIniciaisReceita, motivoNaoLancar, regraQueCasa,
  situacaoDaAba, textoReceitaDuplicada, tituloDoDocumento,
  type AbaFila, type DadosLancamento, type MaisCamposLancamento, type OrigemFila, type RegraFila, type SituacaoFila,
} from "@/lib/importacoes/fila";
import {
  MSG_SEM_RECEITA, contraparteLida, ehLado, ladoDoDocumento, lerXmlDosDoisLados, observacaoDaConta, receitaDaDespesa, situacaoDoDocumento,
  type LadoLancamento, type LancamentoLido, type LeiturasDoLancamento,
} from "@/lib/importacoes/lancamentos";
import { lerLancamentosComIa } from "@/lib/importacoes/ler-lancamentos-ia";

export class ErroFila extends Error {
  constructor(msg: string, public status = 400) { super(msg); }
}

/* ───────── Receber ───────── */

/** O MIME pelos bytes (o que o navegador diz não conta) */
function mimeDosBytes(b: Uint8Array): string | null {
  const t = tipoDoArquivo(b);
  if (t === "pdf") return "application/pdf";
  if (t === "xml") return "application/xml";
  if (t !== "imagem") return null;
  if (b[0] === 0xff) return "image/jpeg";
  if (b[0] === 0x89) return "image/png";
  return "image/webp";
}

/** O nome do arquivo sem caminho nem caracteres de controle, até 120 letras */
const nomeSeguro = (n: string) => (n.split(/[\\/]/).pop() ?? "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, 120) || "documento";

export interface ArquivoRecebido { nome: string; bytes: Uint8Array }
export interface ResultadoReceber {
  recebidos: { id: string; nome: string }[];
  repetidos: { id: string; nome: string }[];
  recusados: { nome: string; erro: string }[];
}

/**
 * Põe os arquivos na fila (Pendentes). Recusa o que não é XML de NF-e, PDF ou imagem, e o que passa de 10 MB; o que já
 * está na fila (o mesmo arquivo) volta em `repetidos`, sem linha nova. Não lê: a leitura é `lerDocumento`, depois.
 */
export async function receberArquivos(
  empresaId: string, usuarioId: string | null, arquivos: ArquivoRecebido[], o: { origem?: OrigemFila; remetente?: string | null } = {},
): Promise<ResultadoReceber> {
  if (!arquivos.length) throw new ErroFila("Nenhum arquivo enviado.");
  if (arquivos.length > MAX_ARQUIVOS_POR_ENVIO) throw new ErroFila(`Envie até ${MAX_ARQUIVOS_POR_ENVIO} arquivos por vez.`);
  const r: ResultadoReceber = { recebidos: [], repetidos: [], recusados: [] };
  for (const a of arquivos) {
    const nome = nomeSeguro(a.nome);
    if (!a.bytes.length) { r.recusados.push({ nome, erro: "Arquivo vazio." }); continue; }
    if (a.bytes.length > TAMANHO_MAX_DOCUMENTO) { r.recusados.push({ nome, erro: "Arquivo maior que 10 MB." }); continue; }
    const mime = mimeDosBytes(a.bytes);
    if (!mime) { r.recusados.push({ nome, erro: "Envie o XML da nota, o PDF ou a foto do documento." }); continue; }
    if (mime === "application/xml" && !lerXmlDosDoisLados(a.bytes).ok) { r.recusados.push({ nome, erro: "Este XML não é de uma NF-e nem de uma NFS-e." }); continue; }
    const sha256 = sha256Hex(a.bytes);
    const ja = await prisma.documentoImportado.findFirst({ where: { empresaId, sha256 }, select: { id: true } });
    if (ja) { r.repetidos.push({ id: ja.id, nome }); continue; }
    const g = await guardar(empresaId, "conta-pagar-anexo", a.bytes, mime);
    try {
      const linha = await criarComArquivo([g.ok ? g : null], () => prisma.documentoImportado.create({
        data: {
          empresaId, origem: o.origem ?? "UPLOAD", remetente: o.remetente?.slice(0, 200) || null, nome, tipo: mime, tamanho: a.bytes.length,
          ...camposDoArquivo(g, `data:${mime};base64,${Buffer.from(a.bytes).toString("base64")}`), sha256, criadoPorId: usuarioId,
        },
        select: { id: true },
      }));
      r.recebidos.push({ id: linha.id, nome });
    } catch (e) {
      // O mesmo arquivo chegou ao mesmo tempo por outro caminho (chave única por empresa e sha256)
      if ((e as { code?: string })?.code === "P2002") {
        const outro = await prisma.documentoImportado.findFirst({ where: { empresaId, sha256 }, select: { id: true } });
        if (outro) { r.repetidos.push({ id: outro.id, nome }); continue; }
      }
      throw e;
    }
  }
  return r;
}

/* ───────── Ler ───────── */

/** O que a tela mostra para cada falha do leitor de imagem (sem falar de IA: regra "sem cara de IA") */
const MSG_LEITURA: Record<number, string> = {
  400: "Não foi possível abrir este arquivo.",
  413: "Arquivo grande demais para ler.",
  422: "Não foi possível ler este documento. Preencha à mão.",
  429: "Muitas leituras ao mesmo tempo. Tente de novo em instantes.",
  503: "A leitura de foto e PDF está indisponível agora.",
  504: "A leitura demorou demais.",
};
export const MSG_SEM_LEITURA = "Leitura de foto e PDF desligada nesta empresa. Preencha à mão.";
export const MSG_LER_NA_FILA = "Chegou por e-mail e ainda não foi lido. Use Ler de novo ou preencha à mão.";

/**
 * Lê o arquivo e grava os lançamentos dele (ou o motivo de não ter lido). `comIa` = a empresa tem o módulo Frivo IA: só
 * aí PDF e foto são lidos. Nunca lança erro de leitura: ele fica na linha, e a pessoa preenche à mão. Ler de novo troca
 * os lançamentos ainda pendentes; com algum já lançado, o arquivo não é lido outra vez.
 */
export async function lerDocumento(empresaId: string, usuarioId: string | null, id: string, o: { comIa: boolean }): Promise<{ lido: boolean; erro: string | null; lancamentos?: number }> {
  const d = await prisma.documentoImportado.findFirst({
    where: { id, empresaId }, select: { id: true, conteudo: true, chaveArquivo: true, tipo: true, situacao: true, empresa: { select: { cnpj: true } } },
  });
  if (!d) throw new ErroFila("Documento não encontrado.", 404);
  if (d.situacao !== "PENDENTE") return { lido: false, erro: null };
  const falhou = async (erro: string) => {
    await gravarLeitura(empresaId, d.id, [], erro);
    return { lido: false, erro };
  };
  const lidos = async (lancamentos: LancamentoLido[]) => {
    if (!(await gravarLeitura(empresaId, d.id, lancamentos, null))) return { lido: false, erro: MSG_JA_TEM_CONTA };
    return { lido: true, erro: null, ...(lancamentos.length > 1 && { lancamentos: lancamentos.length }) };
  };
  const bytes = await lerBytes(d);
  if (!bytes) return falhou("Arquivo indisponível no momento. Tente ler de novo.");
  const r = lerXmlDosDoisLados(bytes);
  if (r.ok) {
    const { despesa, receita } = r.leituras;
    const lado = ladoDoDocumento({ emitente: receita.emitenteDocumento, destinatario: despesa.destinatarioDocumento ?? receita.clienteDocumento, empresa: d.empresa.cnpj });
    return lidos([{ lado, pagina: null, leituras: r.leituras }]);
  }
  if (!r.precisaIa) return falhou(r.erro);
  if (!o.comIa) return falhou(MSG_SEM_LEITURA);
  // Chegou sem uma pessoa (e-mail): a foto e o PDF só são lidos quando alguém pede na fila (o uso da leitura é de quem pede)
  if (!usuarioId) return falhou(MSG_LER_NA_FILA);
  if (r.tipo === "imagem" && bytes.length > TAMANHO_MAX_FOTO) return falhou("Foto maior que 5 MB. Preencha à mão.");
  if ((await perguntasNaUltimaHora(usuarioId)) >= LIMITE_POR_HORA) return falhou("Limite de leituras por hora atingido. Tente mais tarde ou preencha à mão.");
  const ctx = { empresaId, usuarioId, permissoes: {} as Permissoes };
  const pergunta = `[importações] ler documento — ${r.tipo === "pdf" ? "PDF" : "foto"}`;
  const inicio = Date.now();
  try {
    const lida = await lerLancamentosComIa(bytes, { empresaCnpj: d.empresa.cnpj });
    await registrarUso({
      ctx, pergunta, duracaoMs: Date.now() - inicio,
      resultado: { resposta: "", ferramentas: ["ler_documento"], uso: lida.uso, modelo: lida.modelo, custoUsd: custoUsd(lida.uso, lida.modelo) },
    });
    return lidos(lida.lancamentos);
  } catch (e) {
    const conhecido = e instanceof ErroOcr || e instanceof ErroDocumento;
    if (!conhecido) console.error("[importacoes] leitura falhou:", e);
    const status = conhecido ? e.status : 502;
    await registrarUso({ ctx, pergunta, erro: conhecido ? e.message : "falhou", duracaoMs: Date.now() - inicio });
    const naTela = e instanceof ErroDocumento ? e.message : MSG_LEITURA[status] ?? "Não foi possível ler o documento agora.";
    return falhou(status >= 500 && !naTela.includes("à mão") ? `${naTela} Preencha à mão ou leia de novo.` : naTela);
  }
}

const MSG_JA_TEM_CONTA = "Este arquivo já tem lançamento criado. Preencha os outros à mão.";
const json = (v: unknown) => v as Prisma.InputJsonValue;

/** Troca os lançamentos do arquivo pelos lidos agora. false = algum já virou conta, e nada mudou */
async function gravarLeitura(empresaId: string, documentoId: string, lidos: LancamentoLido[], erro: string | null): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    await travar(tx, empresaId, documentoId);
    if (await tx.documentoImportadoLancamento.count({ where: { documentoId, situacao: "LANCADO" } })) return false;
    await tx.documentoImportadoLancamento.deleteMany({ where: { documentoId, empresaId } });
    if (lidos.length) {
      await tx.documentoImportadoLancamento.createMany({
        data: lidos.map((l, i) => ({ empresaId, documentoId, ordem: i + 1, pagina: l.pagina, lado: l.lado, leitura: json(l.leituras) })),
      });
    }
    await tx.documentoImportado.updateMany({
      where: { id: documentoId, empresaId, situacao: "PENDENTE" },
      data: { leitura: lidos[0] ? json(lidos[0].leituras.despesa) : Prisma.DbNull, leituraErro: erro, lidoEm: new Date() },
    });
    return true;
  }, TEMPO_TX);
}

/* ───────── Os lançamentos do arquivo ───────── */

type Tx = Prisma.TransactionClient;
const TEMPO_TX = { timeout: 20_000, maxWait: 10_000 } as const;

const SELECT_LANCAMENTO = {
  id: true, ordem: true, pagina: true, lado: true, leitura: true, situacao: true,
  contaPagar: { select: { id: true, numero: true } }, contaReceber: { select: { id: true, numero: true } },
} as const;
const SELECT_DOCUMENTO = {
  id: true, nome: true, tipo: true, tamanho: true, origem: true, remetente: true, criadoEm: true, situacao: true, leitura: true, leituraErro: true,
  contaPagar: { select: { id: true, numero: true } }, lancamentos: { orderBy: { ordem: "asc" as const }, select: SELECT_LANCAMENTO },
} as const;
type LinhaDocumento = Prisma.DocumentoImportadoGetPayload<{ select: typeof SELECT_DOCUMENTO }>;

interface Lancamento {
  /** null = o arquivo ainda não tem linha de lançamento (entrou antes, ou não foi lido) */
  id: string | null;
  pagina: number | null;
  lado: LadoLancamento;
  leituras: LeiturasDoLancamento | null;
  situacao: SituacaoFila;
  conta: { id: string; numero: string; lado: LadoLancamento } | null;
}

const objeto = <T,>(v: Prisma.JsonValue | null): T | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as unknown as T) : null);
const dosDoisLados = (l: LeituraDocumento | null): LeiturasDoLancamento | null => (l ? { despesa: l, receita: receitaDaDespesa(l) } : null);

/** Os lançamentos do arquivo; sem linha nenhuma, a despesa única que ele sempre foi */
function lancamentosDe(d: Pick<LinhaDocumento, "leitura" | "situacao" | "contaPagar" | "lancamentos">): Lancamento[] {
  if (!d.lancamentos.length) {
    return [{ id: null, pagina: null, lado: "DESPESA", leituras: dosDoisLados(objeto<LeituraDocumento>(d.leitura)), situacao: d.situacao as SituacaoFila, conta: d.contaPagar && { ...d.contaPagar, lado: "DESPESA" } }];
  }
  return d.lancamentos.map((l) => ({
    id: l.id, pagina: l.pagina, lado: ehLado(l.lado) ? l.lado : "DESPESA", leituras: objeto<LeiturasDoLancamento>(l.leitura), situacao: l.situacao as SituacaoFila,
    conta: l.contaPagar ? { ...l.contaPagar, lado: "DESPESA" } : l.contaReceber ? { ...l.contaReceber, lado: "RECEITA" } : null,
  }));
}

/** Trava a linha do arquivo até o fim da transação: quem mexe nos lançamentos dele espera a vez */
async function travar(tx: Tx, empresaId: string, documentoId: string) {
  const r = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "documentos_importados" WHERE "id" = ${documentoId} AND "empresa_id" = ${empresaId} FOR UPDATE`;
  if (!r.length) throw new ErroFila("Documento não encontrado.", 404);
}

/** Trava o arquivo e devolve os lançamentos dele, criando a linha do que ainda não tem */
async function travarDocumento(tx: Tx, empresaId: string, documentoId: string) {
  await travar(tx, empresaId, documentoId);
  const d = await tx.documentoImportado.findUniqueOrThrow({
    where: { id: documentoId },
    select: { leitura: true, situacao: true, contaPagarId: true, resolvidoEm: true, resolvidoPorId: true, lancamentos: { orderBy: { ordem: "asc" }, select: { id: true, lado: true, situacao: true, pagina: true } } },
  });
  if (d.lancamentos.length) return d.lancamentos;
  const leituras = dosDoisLados(objeto<LeituraDocumento>(d.leitura));
  return [await tx.documentoImportadoLancamento.create({
    data: {
      empresaId, documentoId, ordem: 1, situacao: d.situacao, contaPagarId: d.contaPagarId, resolvidoEm: d.resolvidoEm, resolvidoPorId: d.resolvidoPorId,
      ...(leituras && { leitura: json(leituras) }),
    },
    select: { id: true, lado: true, situacao: true, pagina: true },
  })];
}

/** Depois de mexer nos lançamentos: a situação do arquivo acompanha */
async function atualizarDocumento(tx: Tx, documentoId: string, usuarioId: string | null) {
  const itens = await tx.documentoImportadoLancamento.findMany({ where: { documentoId }, orderBy: { ordem: "asc" }, select: { situacao: true, contaPagarId: true } });
  const situacao = situacaoDoDocumento(itens);
  await tx.documentoImportado.update({
    where: { id: documentoId },
    data: {
      situacao, contaPagarId: itens.find((i) => i.contaPagarId)?.contaPagarId ?? null,
      ...(situacao === "PENDENTE" ? { resolvidoEm: null, resolvidoPorId: null } : { resolvidoEm: new Date(), resolvidoPorId: usuarioId }),
    },
  });
}

const SELECT_ARQUIVO = { nome: true, tipo: true, tamanho: true, conteudo: true, chaveArquivo: true, sha256: true, arquivoPendente: true } as const;

/** O lançamento do arquivo que vira conta: de qual arquivo e qual deles (null = o arquivo só tem um) */
export interface RefLancamento { documentoId: string; lancamentoId?: string | null }

/**
 * Liga a conta que acabou de nascer (na MESMA transação) ao lançamento do arquivo, com o arquivo como anexo dela. Recusa
 * o lançamento que já virou conta ou foi descartado, e a transação de quem chamou se desfaz: nunca duas contas. Usam: o
 * Criar despesa e o Criar receita da fila e o Salvar da Nova despesa e da Nova receita abertas por ela.
 */
export async function ligarContaAoLancamento(tx: Tx, p: { empresaId: string; usuarioId: string | null; ref: RefLancamento; lado: LadoLancamento; contaId: string }): Promise<void> {
  const itens = await travarDocumento(tx, p.empresaId, p.ref.documentoId);
  const item = p.ref.lancamentoId ? itens.find((i) => i.id === p.ref.lancamentoId) : itens.length === 1 ? itens[0] : null;
  if (!item) throw p.ref.lancamentoId ? new ErroFila("Lançamento não encontrado neste documento.", 404) : new ErroFila("Este arquivo tem mais de um lançamento. Escolha qual.", 409);
  if (item.situacao !== "PENDENTE") throw new ErroFila(motivoNaoLancar({ situacao: item.situacao, valor: 1, vencimento: null, lado: item.lado as LadoLancamento })!, 409);
  await tx.documentoImportadoLancamento.update({
    where: { id: item.id },
    data: { situacao: "LANCADO", lado: p.lado, resolvidoEm: new Date(), resolvidoPorId: p.usuarioId, ...(p.lado === "RECEITA" ? { contaReceberId: p.contaId } : { contaPagarId: p.contaId }) },
  });
  const a = await tx.documentoImportado.findUniqueOrThrow({ where: { id: p.ref.documentoId }, select: SELECT_ARQUIVO });
  const anexo = {
    empresaId: p.empresaId, nome: a.nome, tipo: a.tipo, tamanho: a.tamanho, criadoPorId: p.usuarioId,
    // A mesma chave no armazenamento; sem ele, o conteúdo pendente
    conteudo: a.conteudo, chaveArquivo: a.chaveArquivo, sha256: a.chaveArquivo ? a.sha256 : null, arquivoPendente: a.arquivoPendente,
  };
  if (p.lado === "RECEITA") await tx.contaReceberAnexo.create({ data: { ...anexo, contaReceberId: p.contaId } });
  else await tx.contaPagarAnexo.create({ data: { ...anexo, contaPagarId: p.contaId } });
  await atualizarDocumento(tx, p.ref.documentoId, p.usuarioId);
}

/* ───────── A fila na tela ───────── */

export interface ItemFila {
  id: string;
  titulo: string;
  nome: string;
  criadoEm: string;
  origem: string;
  /** NFE, NFSE, BOLETO, RECIBO ou OUTRO (o do 1º lançamento); null = não lido */
  tipoDocumento: string | null;
  /** Com vários lançamentos: a soma, quando são todos do mesmo lado */
  valor: number | null;
  vencimento: string | null;
  lido: boolean;
  situacao: SituacaoFila;
  /** Quantos lançamentos o arquivo tem e quantos ainda esperam */
  lancamentos: number;
  pendentes: number;
  /** null = o arquivo tem dos dois lados */
  lado: LadoLancamento | null;
}

/** Um lançamento na lista do arquivo aberto */
export interface LancamentoFila {
  id: string | null;
  lado: LadoLancamento;
  pagina: number | null;
  situacao: SituacaoFila;
  titulo: string;
  numero: string | null;
  valor: number | null;
  vencimento: string | null;
  conta: { id: string; numero: string; lado: LadoLancamento } | null;
}

/** O arquivo com um lançamento aberto (os campos de baixo são os dele) */
export interface DetalheFila {
  id: string;
  nome: string;
  tipo: string;
  tamanho: number;
  origem: string;
  remetente: string | null;
  criadoEm: string;
  /** Todos os lançamentos do arquivo, na ordem dele */
  lancamentos: LancamentoFila[];
  leituraErro: string | null;
  /** O lançamento aberto (null = o arquivo não tem linha de lançamento ainda) */
  lancamentoId: string | null;
  lado: LadoLancamento;
  pagina: number | null;
  situacao: SituacaoFila;
  leitura: LeituraDocumento | null;
  /** Quem está do outro lado, como o documento o chama */
  contraparte: { nome: string | null; documento: string | null };
  /** O número e a emissão do documento */
  documento: { numero: string | null; emissao: string | null };
  /** O fornecedor do cadastro com o CNPJ lido (null = será criado no lançamento, ou o documento não trouxe o CNPJ) */
  fornecedor: { id: string; nome: string } | null;
  regra: { id: string; texto: string } | null;
  /** De onde saiu a categoria sugerida (null = sem sugestão) */
  categoriaDe: "regra" | "historico" | null;
  /** O que vale quando a pessoa não abre os Mais campos */
  padroes: { competencia: string | null; centroCustoId: string | null; contaBancariaId: string | null };
  dados: DadosLancamento;
  duplicadas: Duplicidade[];
  /** As contas a receber que parecem ser o mesmo documento, já em texto */
  receitasDuplicadas: string[];
  avisos: string[];
  conta: { id: string; numero: string; lado: LadoLancamento } | null;
  bloqueio: string | null;
}

export interface TelaFila {
  aba: AbaFila;
  contagem: Record<AbaFila, number>;
  itens: ItemFila[];
  selecionado: DetalheFila | null;
}

async function regrasDaEmpresa(empresaId: string): Promise<RegraFila[]> {
  return (await automacoesDaEmpresa(empresaId)).map((a) => ({
    id: a.id, tipo: a.tipo, texto: a.texto, ativo: a.ativo, categoriaId: a.categoriaId, contraparteId: a.contraparteId,
    centroCustoId: a.centroCustoId, descricao: a.descricao,
  }));
}

const valorDe = (l: Lancamento) => (l.lado === "RECEITA" ? l.leituras?.receita.valor : l.leituras?.despesa.valor) ?? null;
const vencimentoDe = (l: Lancamento) => (l.lado === "RECEITA" ? l.leituras?.receita.vencimento : l.leituras?.despesa.vencimento) ?? null;

/** A fila da aba (os mais novos primeiro, até 200) e o arquivo aberto (`doc`, ou o primeiro da aba) */
export async function carregarFila(empresaId: string, o: { aba: AbaFila; doc?: string | null; lancamento?: string | null }): Promise<TelaFila> {
  const situacao = situacaoDaAba(o.aba);
  const [linhas, porSituacao] = await Promise.all([
    prisma.documentoImportado.findMany({
      where: { empresaId, situacao }, orderBy: { criadoEm: "desc" }, take: 200,
      select: { id: true, nome: true, criadoEm: true, origem: true, leitura: true, situacao: true, contaPagar: { select: { id: true, numero: true } }, lancamentos: SELECT_DOCUMENTO.lancamentos },
    }),
    prisma.documentoImportado.groupBy({ by: ["situacao"], where: { empresaId }, _count: { _all: true } }),
  ]);
  const conta = (s: SituacaoFila) => porSituacao.find((p) => p.situacao === s)?._count._all ?? 0;
  const contagem = Object.fromEntries(ABAS_FILA.map((a) => [a.id, conta(a.situacao)])) as Record<AbaFila, number>;
  const itens: ItemFila[] = linhas.map((l) => {
    const ls = lancamentosDe(l);
    const valores = ls.map(valorDe).filter((v): v is number => v != null);
    const lado = ls.every((x) => x.lado === ls[0].lado) ? ls[0].lado : null;
    return {
      id: l.id, titulo: tituloDoDocumento(l.nome, ls), nome: l.nome, criadoEm: l.criadoEm.toISOString(), origem: l.origem,
      tipoDocumento: ls[0].leituras?.despesa.tipo ?? null, valor: lado && valores.length ? Math.round(valores.reduce((s, v) => s + v, 0) * 100) / 100 : null,
      vencimento: ls.length === 1 ? vencimentoDe(ls[0]) : null, lido: ls.some((x) => !!x.leituras), situacao: l.situacao as SituacaoFila,
      lancamentos: ls.length, pendentes: ls.filter((x) => x.situacao === "PENDENTE").length, lado,
    };
  });
  const alvo = (o.doc && itens.find((i) => i.id === o.doc)?.id) || o.doc || itens[0]?.id;
  const selecionado = alvo ? await detalheDoDocumento(empresaId, alvo, o.lancamento) : null;
  return { aba: o.aba, contagem, itens, selecionado };
}

/** A categoria da última receita do cliente (a que ainda pode ser escolhida) */
async function categoriaDoCliente(empresaId: string, clienteId: string): Promise<string | null> {
  const c = await prisma.contaReceber.findFirst({
    where: { empresaId, clienteId, status: { not: "CANCELADO" }, categoriaFinanceira: { ativo: true, grupo: false, OR: [{ tipo: "RECEITA" }, { tipo: null }] } },
    orderBy: [{ criadoEm: "desc" }, { id: "desc" }], select: { categoriaId: true },
  });
  return c?.categoriaId ?? null;
}

/** O que a leitura e a regra trazem para um lançamento, com o cadastro da empresa */
async function completar(empresaId: string, l: Lancamento) {
  const [regras, contaPadrao] = await Promise.all([regrasDaEmpresa(empresaId), contaPadraoDaEmpresa(empresaId)]);
  const quem = contraparteLida(l.leituras, l.lado);
  const regra = regraQueCasa(regras, l.leituras && quem, l.lado);
  const base = { quem, regra, contaPadrao };
  if (l.lado === "RECEITA") {
    const receita = l.leituras ? await completarLeituraReceita(empresaId, l.leituras.receita) : null;
    // A regra só aponta o cliente quando o documento não trouxe um do cadastro
    const cliente = receita?.cliente ?? null;
    const alvo = cliente?.id ?? regra?.contraparteId ?? null;
    const dados = dadosIniciaisReceita(l.leituras?.receita ?? null, { cliente, regra, categoriaHistorico: alvo ? await categoriaDoCliente(empresaId, alvo) : null });
    return { ...base, dados, despesa: null, receita };
  }
  const despesa = l.leituras ? await completarLeitura(empresaId, l.leituras.despesa) : null;
  const dados = dadosIniciais(l.leituras?.despesa ?? null, { nomeFornecedor: despesa?.fornecedor?.nome, regra, categoriaHistorico: despesa?.categoria?.id ?? null });
  return { ...base, dados, despesa, receita: null };
}

/**
 * Um arquivo da empresa com um lançamento aberto: o pedido (`lancamentoId`), senão o 1º pendente, senão o 1º. O pedido
 * que não é deste arquivo cai no mesmo caminho.
 */
export async function detalheDoDocumento(empresaId: string, id: string, lancamentoId?: string | null): Promise<DetalheFila | null> {
  const d = await prisma.documentoImportado.findFirst({ where: { id, empresaId }, select: SELECT_DOCUMENTO });
  if (!d) return null;
  const todos = lancamentosDe(d);
  const l = (lancamentoId && todos.find((x) => x.id === lancamentoId)) || todos.find((x) => x.situacao === "PENDENTE") || todos[0];
  const { quem, regra, contaPadrao, dados, despesa, receita } = await completar(empresaId, l);
  const lida = l.lado === "RECEITA" ? l.leituras?.receita : l.leituras?.despesa;
  const pendente = l.situacao === "PENDENTE";
  return {
    id: d.id, nome: d.nome, tipo: d.tipo, tamanho: d.tamanho, origem: d.origem, remetente: d.remetente, criadoEm: d.criadoEm.toISOString(),
    lancamentos: todos.map((x) => ({
      id: x.id, lado: x.lado, pagina: x.pagina, situacao: x.situacao, titulo: contraparteLida(x.leituras, x.lado).nome ?? "Sem nome no documento",
      numero: (x.lado === "RECEITA" ? x.leituras?.receita.numeroDocumento : x.leituras?.despesa.numeroDocumento) ?? null, valor: valorDe(x), vencimento: vencimentoDe(x), conta: x.conta,
    })),
    leituraErro: d.leituraErro, lancamentoId: l.id, lado: l.lado, pagina: l.pagina, situacao: l.situacao, leitura: l.leituras?.despesa ?? null,
    contraparte: quem, documento: { numero: lida?.numeroDocumento ?? null, emissao: lida?.dataEmissao ?? null },
    fornecedor: despesa?.fornecedor ? { id: despesa.fornecedor.id, nome: despesa.fornecedor.nome } : null,
    regra: regra ? { id: regra.id, texto: regra.texto } : null,
    categoriaDe: !dados.categoriaId ? null : regra?.categoriaId ? "regra" : "historico",
    padroes: { competencia: lida?.dataEmissao ?? null, centroCustoId: regra?.centroCustoId ?? null, contaBancariaId: contaPadrao },
    dados, duplicadas: pendente ? despesa?.duplicadas ?? [] : [], receitasDuplicadas: pendente ? (receita?.duplicadas ?? []).map(textoReceitaDuplicada) : [],
    avisos: pendente ? despesa?.avisos ?? receita?.avisos ?? [] : [],
    conta: l.conta, bloqueio: motivoNaoLancar({ situacao: l.situacao, lado: l.lado, ...dados }),
  };
}

/* ───────── A Nova despesa e a Nova receita abertas pela fila ───────── */

/** O lançamento da fila que abre no formulário completo (parcelar, ratear, repetir, reter impostos) */
export interface ImportadoNoFormulario {
  documentoId: string;
  lancamentoId: string | null;
  nome: string;
  pagina: number | null;
  despesa: LeituraCompleta | null;
  receita: LeituraReceitaCompleta | null;
  /** O arquivo tem outros lançamentos esperando (o Salvar volta para ele) */
  outrosPendentes: boolean;
  categoriaDe: "regra" | "historico" | null;
  /** O que a regra e o histórico sugerem, por cima da leitura */
  sugestao: { descricao: string; valor: number | null; vencimento: string | null; categoriaId: string | null; centroCustoId: string | null; clienteId: string | null };
}

/** O lançamento Pendente para o formulário; null = não existe, é de outra empresa ou já saiu da fila */
export async function importadoParaFormulario(empresaId: string, ref: RefLancamento, lado: LadoLancamento): Promise<ImportadoNoFormulario | null> {
  const d = await prisma.documentoImportado.findFirst({ where: { id: ref.documentoId, empresaId }, select: SELECT_DOCUMENTO });
  if (!d) return null;
  const todos = lancamentosDe(d);
  const l = ref.lancamentoId ? todos.find((x) => x.id === ref.lancamentoId) : todos.length === 1 ? todos[0] : undefined;
  if (!l || l.situacao !== "PENDENTE") return null;
  const { dados, despesa, receita, regra } = await completar(empresaId, { ...l, lado });
  return {
    documentoId: d.id, lancamentoId: l.id, nome: d.nome, pagina: todos.length > 1 ? l.pagina : null, despesa, receita,
    outrosPendentes: todos.some((x) => x !== l && x.situacao === "PENDENTE"), categoriaDe: !dados.categoriaId ? null : regra?.categoriaId ? "regra" : "historico",
    sugestao: { descricao: dados.descricao, valor: dados.valor, vencimento: dados.vencimento, categoriaId: dados.categoriaId, clienteId: dados.clienteId ?? null, centroCustoId: regra?.centroCustoId ?? null },
  };
}

/* ───────── Lançar ───────── */

const PADROES = { categoriaPadrao: { select: { id: true, ativo: true } } } as const;

/** O fornecedor pelo CNPJ/CPF lido (gravado com ou sem máscara); sem ele, cria. Sem documento lido: nenhum. */
async function fornecedorDoDocumento(empresaId: string, l: LeituraDocumento | null) {
  const doc = l?.fornecedorDocumento?.replace(/\D/g, "");
  if (!doc || (doc.length !== 11 && doc.length !== 14)) return null;
  const docs = [...new Set([doc, formatarCpfCnpj(doc)])];
  const achar = () => prisma.fornecedor.findFirst({ where: { empresaId, documento: { in: docs } }, select: { id: true, nome: true, documento: true, ...PADROES } });
  const existente = await achar();
  if (existente) return existente;
  try {
    return await prisma.fornecedor.create({
      data: { empresaId, nome: l?.fornecedorNome?.trim().slice(0, 200) || formatarCpfCnpj(doc), documento: doc },
      select: { id: true, nome: true, documento: true, ...PADROES },
    });
  } catch (e) {
    if ((e as { code?: string })?.code === "P2002") { const f = await achar(); if (f) return f; }
    throw e;
  }
}

export interface ResultadoLancar { id: string; ok: boolean; lado?: LadoLancamento; contaId?: string; numero?: string; erro?: string }
export type AjusteLancamento = Partial<DadosLancamento> & MaisCamposLancamento;
/** `podeReceita`: quem lança também pode criar conta a receber (Financeiro › contas a receber) */
export interface OpcoesLancar { lancamentoId?: string | null; podeReceita: boolean }

/**
 * Lança UM lançamento do arquivo: os dados da tela (`ajuste`) por cima do que a leitura e a regra trouxeram. Recusa o
 * que não está Pendente e o que falta valor, vencimento, descrição ou (na receita) cliente. Fornecedor fora da
 * transação (a chave única recusada lá dentro desfaria tudo); a conta nasce e o lançamento sai da fila na mesma.
 */
export async function lancarDocumento(empresaId: string, usuarioId: string | null, id: string, ajuste: AjusteLancamento = {}, o: OpcoesLancar = { podeReceita: false }): Promise<ResultadoLancar> {
  const det = await detalheDoDocumento(empresaId, id, o.lancamentoId);
  if (!det) throw new ErroFila("Documento não encontrado.", 404);
  if (o.lancamentoId && det.lancamentoId !== o.lancamentoId) throw new ErroFila("Lançamento não encontrado neste documento.", 404);
  if (!o.lancamentoId && det.lancamentos.length > 1) throw new ErroFila("Este arquivo tem mais de um lançamento. Escolha qual.", 409);
  const receita = det.lado === "RECEITA";
  if (receita && !o.podeReceita) throw new ErroFila(MSG_SEM_RECEITA, 403);
  const dados: DadosLancamento = {
    descricao: (ajuste.descricao ?? det.dados.descricao).trim().slice(0, 500),
    valor: ajuste.valor !== undefined ? ajuste.valor : det.dados.valor,
    vencimento: ajuste.vencimento !== undefined ? ajuste.vencimento : det.dados.vencimento,
    categoriaId: ajuste.categoriaId !== undefined ? ajuste.categoriaId : det.dados.categoriaId,
    ...(receita && { clienteId: ajuste.clienteId !== undefined ? ajuste.clienteId : det.dados.clienteId }),
  };
  const motivo = motivoNaoLancar({ situacao: det.situacao, lado: det.lado, ...dados });
  if (motivo) throw new ErroFila(motivo, 409);
  const regra = det.regra ? (await regrasDaEmpresa(empresaId)).find((r) => r.id === det.regra!.id) ?? null : null;
  let categoria: Awaited<ReturnType<typeof categoriaParaGravar>>, centroCustoId: string | null, conta: Awaited<ReturnType<typeof contaBancariaParaGravar>>;
  try {
    categoria = await categoriaParaGravar(dados.categoriaId || null, empresaId, null, det.lado);
    centroCustoId = (await centroCustoParaGravar(ajuste.centroCustoId !== undefined ? ajuste.centroCustoId || null : regra?.centroCustoId || null, empresaId)).centroCustoId ?? null;
    conta = await contaBancariaParaGravar(ajuste.contaBancariaId !== undefined ? ajuste.contaBancariaId || null : await contaPadraoDaEmpresa(empresaId), empresaId);
  } catch (e) {
    if (e instanceof ErroRefEmpresa) throw new ErroFila(e.message, 400);
    throw e;
  }
  const observacao = observacaoDaConta(det.nome, det.pagina, det.lancamentos.length > 1);
  const competencia = ajuste.competencia || (det.documento.emissao ?? dados.vencimento);
  const ref: RefLancamento = { documentoId: id, lancamentoId: det.lancamentoId };
  if (receita) {
    const cliente = await prisma.cliente.findFirst({ where: { id: dados.clienteId!, empresaId }, select: { id: true, cpfCnpj: true, perfilCliente: true } });
    if (!cliente) throw new ErroFila("Cliente não encontrado.", 400);
    if (!cliente.perfilCliente) throw new ErroFila("O cadastro escolhido não é cliente. Marque o tipo Cliente no cadastro.", 400);
    return prisma.$transaction(async (tx) => {
      const c = await criarReceita(tx, {
        empresaId, usuarioId, detalhe: "Importações",
        entrada: {
          clienteId: cliente.id, clienteCnpj: cliente.cpfCnpj, descricao: dados.descricao, valor: dados.valor!, dataVencimento: new Date(dados.vencimento!),
          dataCompetencia: competencia ? new Date(competencia) : null, categoriaId: categoria.categoriaId ?? null, categoria: categoria.nome ?? null, centroCustoId,
          contaBancariaId: conta.contaBancariaId ?? null, banco: conta.banco ?? null, formaPagamento: ajuste.formaPagamento || null, observacao,
          // O número do documento: é por ele que a próxima leitura avisa que a nota já está lançada
          codigoReferencia: det.documento.numero, nsu: null,
        },
      });
      await ligarContaAoLancamento(tx, { empresaId, usuarioId, ref, lado: "RECEITA", contaId: c.id });
      return { id, ok: true, lado: "RECEITA" as const, contaId: c.id, numero: c.numero };
    }, TEMPO_TX);
  }
  // O fornecedor da regra vale quando o documento não trouxe o CNPJ
  const f = (await fornecedorDoDocumento(empresaId, det.leitura))
    ?? (regra?.contraparteId ? await prisma.fornecedor.findFirst({ where: { id: regra.contraparteId, empresaId }, select: { id: true, nome: true, documento: true, ...PADROES } }) : null);
  const categoriaId = categoria.categoriaId ?? (f?.categoriaPadrao?.ativo ? f.categoriaPadrao.id : null);
  return prisma.$transaction(async (tx) => {
    const c = await criarDespesa(tx, {
      empresaId,
      entrada: {
        fornecedorId: f?.id ?? null, favorecido: f?.nome ?? det.leitura?.fornecedorNome?.trim() ?? "", fornecedorCnpj: f?.documento ?? det.leitura?.fornecedorDocumento ?? null,
        descricao: dados.descricao, valor: dados.valor!, dataVencimento: dados.vencimento, dataCompetencia: competencia, formaPagamento: ajuste.formaPagamento || null,
        contaBancariaId: conta.contaBancariaId ?? null, categoriaId, centroCustoId, observacao, criadoPorId: usuarioId,
      },
    });
    await ligarContaAoLancamento(tx, { empresaId, usuarioId, ref, lado: "DESPESA", contaId: c.id });
    return { id, ok: true, lado: "DESPESA" as const, contaId: c.id, numero: c.numero };
  }, TEMPO_TX);
}

/** Lança cada par (arquivo, lançamento) com o que a leitura e a regra trouxeram; o que falha não para os outros */
async function lancarTodos(empresaId: string, usuarioId: string | null, refs: RefLancamento[], podeReceita: boolean): Promise<ResultadoLancar[]> {
  const r: ResultadoLancar[] = [];
  for (const ref of refs) {
    try {
      r.push(await lancarDocumento(empresaId, usuarioId, ref.documentoId, {}, { lancamentoId: ref.lancamentoId, podeReceita }));
    } catch (e) {
      if (!(e instanceof ErroFila)) console.error("[importacoes] lançar em lote", e instanceof Error ? e.message : e);
      r.push({ id: ref.documentoId, ok: false, erro: e instanceof ErroFila ? e.message : "Não foi possível lançar agora." });
    }
  }
  return r;
}

/** A revisão em lote: todos os lançamentos pendentes de cada arquivo */
export async function lancarEmLote(empresaId: string, usuarioId: string | null, ids: string[], podeReceita: boolean): Promise<ResultadoLancar[]> {
  const unicos = idsDoLote(ids);
  const docs = await prisma.documentoImportado.findMany({ where: { id: { in: unicos }, empresaId }, select: { id: true, lancamentos: { where: { situacao: "PENDENTE" }, orderBy: { ordem: "asc" }, select: { id: true } } } });
  const refs = unicos.flatMap((id): RefLancamento[] => {
    const ls = docs.find((d) => d.id === id)?.lancamentos ?? [];
    return ls.length ? ls.map((l) => ({ documentoId: id, lancamentoId: l.id })) : [{ documentoId: id }];
  });
  return lancarTodos(empresaId, usuarioId, refs, podeReceita);
}

/** Os lançamentos marcados de UM arquivo */
export const lancarMarcados = (empresaId: string, usuarioId: string | null, documentoId: string, lancamentoIds: string[], podeReceita: boolean) =>
  lancarTodos(empresaId, usuarioId, idsDoLote(lancamentoIds).map((lancamentoId) => ({ documentoId, lancamentoId })), podeReceita);

function idsDoLote(ids: string[]): string[] {
  const unicos = [...new Set(ids)];
  if (!unicos.length) throw new ErroFila("Escolha pelo menos um documento.");
  if (unicos.length > MAX_LOTE) throw new ErroFila(`Escolha até ${MAX_LOTE} documentos por vez.`);
  return unicos;
}

/* ───────── Transformar, descartar e restaurar ───────── */

/**
 * Muda os lançamentos de um arquivo que estão em `de` (os marcados; sem marcar, todos) e acerta a situação do arquivo.
 * Devolve quantos mudaram; o que já virou conta nunca muda.
 */
async function mudarLancamentos(empresaId: string, usuarioId: string | null, documentoId: string, lancamentoIds: string[] | null, de: "PENDENTE" | "DESCARTADO", data: Prisma.DocumentoImportadoLancamentoUncheckedUpdateManyInput) {
  return prisma.$transaction(async (tx) => {
    const itens = await travarDocumento(tx, empresaId, documentoId);
    const alvo = itens.filter((i) => i.situacao === de && (!lancamentoIds?.length || lancamentoIds.includes(i.id))).map((i) => i.id);
    if (!alvo.length) return 0;
    const r = await tx.documentoImportadoLancamento.updateMany({ where: { id: { in: alvo }, empresaId }, data });
    await atualizarDocumento(tx, documentoId, usuarioId);
    return r.count;
  }, TEMPO_TX);
}

const paraDescartar = (usuarioId: string | null) => ({ situacao: "DESCARTADO", resolvidoEm: new Date(), resolvidoPorId: usuarioId });
const PARA_RESTAURAR = { situacao: "PENDENTE", resolvidoEm: null, resolvidoPorId: null };

/** "Transformar em receita" e "Transformar em despesa": só troca o lado dos pendentes, nada é lido de novo */
export const transformar = (empresaId: string, usuarioId: string | null, documentoId: string, lancamentoIds: string[] | null, lado: LadoLancamento) =>
  mudarLancamentos(empresaId, usuarioId, documentoId, lancamentoIds, "PENDENTE", { lado });

export const descartarMarcados = (empresaId: string, usuarioId: string | null, documentoId: string, lancamentoIds: string[] | null) =>
  mudarLancamentos(empresaId, usuarioId, documentoId, lancamentoIds, "PENDENTE", paraDescartar(usuarioId));
export const restaurarMarcados = (empresaId: string, usuarioId: string | null, documentoId: string, lancamentoIds: string[] | null) =>
  mudarLancamentos(empresaId, usuarioId, documentoId, lancamentoIds, "DESCARTADO", PARA_RESTAURAR);

/** Os arquivos da empresa que mudaram: cada um leva junto os lançamentos que ainda esperam (ou os descartados) */
async function mudarArquivos(empresaId: string, ids: string[], situacao: "PENDENTE" | "DESCARTADO", mudar: (id: string) => Promise<number>) {
  const alvo = await prisma.documentoImportado.findMany({ where: { id: { in: idsDoLote(ids) }, empresaId, situacao }, select: { id: true } });
  let mudaram = 0;
  for (const { id } of alvo) if (await mudar(id)) mudaram++;
  return mudaram;
}

export const descartar = (empresaId: string, usuarioId: string | null, ids: string[]): Promise<number> =>
  mudarArquivos(empresaId, ids, "PENDENTE", (id) => descartarMarcados(empresaId, usuarioId, id, null));
export const restaurar = (empresaId: string, ids: string[]): Promise<number> =>
  mudarArquivos(empresaId, ids, "DESCARTADO", (id) => restaurarMarcados(empresaId, null, id, null));

/** O arquivo do documento (para ver na tela e baixar): só da empresa */
export async function arquivoDoDocumento(empresaId: string, id: string) {
  return prisma.documentoImportado.findFirst({ where: { id, empresaId }, select: { nome: true, tipo: true, tamanho: true, conteudo: true, chaveArquivo: true } });
}
