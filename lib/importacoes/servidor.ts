/**
 * IMPORTAÇÕES (21/12, paridade com o Conta Azul) — a fila única dos documentos de despesa, no servidor.
 *
 *  - Receber: o arquivo (XML da NF-e, PDF ou imagem; tipo decidido pelos BYTES) vai para o armazenamento, como os
 *    anexos da conta a pagar, e vira uma linha Pendente. O mesmo arquivo (sha256) não entra duas vezes na empresa.
 *  - Ler: o mesmo "Ler documento" da Nova despesa. XML sem IA; PDF e foto com a IA quando a empresa tem o módulo
 *    Frivo IA (o uso conta no mesmo limite por hora e fica em ia_uso). Sem leitura, a pessoa preenche à mão.
 *  - Lançar (um ou em lote): a conta a pagar pelo mesmo caminho da Nova despesa (número CP-), com o fornecedor pelo
 *    CNPJ lido (criado se não existir, como em Notas recebidas), a categoria da regra de automação ou do histórico do
 *    fornecedor, e o arquivo como anexo da conta. A linha é "pega" (Pendente → Lançado) na mesma transação: duas
 *    chamadas ao mesmo tempo geram UMA conta só.
 *  - Descartar e restaurar.
 *  - Auditoria de 23/12 (linhas 252 a 259): receita na mesma lista (Transformar em), um arquivo com vários lançamentos
 *    (as outras linhas apontam para a primeira, que guarda o arquivo), as regras próprias de Importações, que podem
 *    gravar sozinhas, e o parecido que já existe (Anexar fica em lib/importacoes/vincular-server.ts).
 * `semFolha` = quem pede não tem a permissão Folha: o documento ligado a uma conta de folha não aparece nem baixa, e nada
 * é lançado numa categoria de folha (lib/financeiro/sigilo-folha).
 * Empresa SEMPRE a da sessão (quem chama passa); documento, categoria e fornecedor de outra empresa nunca entram.
 */
import { Prisma } from "@prisma/client";
import { darDocumentoAoFornecedorPeloNome } from "@/lib/compras/fornecedor-pelo-nome-server";
import { prisma } from "@/lib/prisma";
import { formatarCpfCnpj } from "@/lib/utils";
import { sha256Hex } from "@/lib/arquivos/chave";
import { camposDoArquivo, criarComArquivo, guardar, lerBytes } from "@/lib/arquivos/servidor";
import { ErroRefEmpresa, categoriaParaGravar, centroCustoParaGravar } from "@/lib/ref-empresa";
import { contaPadraoDaEmpresa } from "@/lib/financeiro/conta-padrao";
import { criarDespesa } from "@/lib/financeiro/nova-despesa-server";
import { automacoesDaEmpresa } from "@/lib/financeiro/conciliacao-server";
import type { Automacao } from "@/lib/financeiro/conciliacao";
import { registrarEventoCR } from "@/lib/financeiro/conta-receber-server";
import { registrarEventoCP } from "@/lib/financeiro/conta-pagar-evento-server";
import { ErroDocumento, tipoDoArquivo, type LeituraDocumento } from "@/lib/financeiro/documento-despesa";
import { TAMANHO_MAX_FOTO } from "@/lib/financeiro/documento-despesa-ia";
import { lerDocumentosComIa } from "@/lib/financeiro/documentos-varios-ia";
import { categoriasDeFolha, condicoesDaFolha } from "@/lib/financeiro/sigilo-folha-server";
import { MSG_FOLHA } from "@/lib/financeiro/sigilo-folha";
import { completarLeitura, type LeituraCompleta } from "@/lib/financeiro/documento-despesa-server";
import { completarLeituraReceita, type LeituraReceitaCompleta } from "@/lib/financeiro/documento-receita-server";
import { descricaoDaLeituraReceita } from "@/lib/financeiro/documento-receita";
import { criarReceita } from "@/lib/financeiro/nova-receita-server";
import { ErroOcr } from "@/lib/ocr-ia";
import { LIMITE_POR_HORA, custoUsd, perguntasNaUltimaHora, registrarUso } from "@/lib/ia/assistente";
import { instrucoesNosDados } from "@/lib/ia/falhas";
import { AVISO_TEXTO_SUSPEITO_DOCUMENTO } from "@/lib/ia/falhas-mensagens";
import { conferirLimiteIa } from "@/lib/ia/limite-server";
import type { Permissoes } from "@/lib/permissoes";
import {
  ABAS_FILA, MAX_ARQUIVOS_POR_ENVIO, MAX_LOTE, MAX_LOTE_LINHAS, TAMANHO_MAX_DOCUMENTO, dadosIniciais, motivoNaoLancar, regraQueCasa,
  MSG_SEM_CLIENTE, situacaoDaAba, tituloDoDocumento, type AbaFila, type DadosLancamento, type OrigemFila, type RegraFila, type SituacaoFila,
} from "@/lib/importacoes/fila";
import {
  automacaoDoDocumento, contraparteDaLeitura, lerArquivoDaFila, leituraReceitaDe, motivoNaoGravarSozinha, tipoSugerido,
  type FiltroTipo, type TipoLancamentoFila,
} from "@/lib/importacoes/lancamentos";
import { boletoLido } from "@/lib/importacoes/boleto-lido";
import { boletosDoTexto } from "@/lib/importacoes/boleto-no-pdf";
import { observacaoDaConta, textosDoPdf } from "@/lib/importacoes/pagina-lancamento";
import { parecidos, type LancamentoParecido } from "@/lib/importacoes/parecidos-server";
import { recusaComo } from "@/lib/financeiro/mes-fechado-server";

export class ErroFila extends Error {
  constructor(msg: string, public status = 400) { super(msg); }
}
/** Criar em lote sem abrir o documento: já existe uma conta parecida, e a pessoa precisa confirmar */
class ErroParecido extends ErroFila {}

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
    if (!a.bytes.length) { r.recusados.push({ nome, erro: "Arquivo vazio. Envie outro." }); continue; }
    if (a.bytes.length > TAMANHO_MAX_DOCUMENTO) { r.recusados.push({ nome, erro: "Arquivo maior que 10 MB. Envie um arquivo menor." }); continue; }
    const mime = mimeDosBytes(a.bytes);
    if (!mime) { r.recusados.push({ nome, erro: "Envie o XML da NF-e, o PDF ou a foto do documento." }); continue; }
    if (mime === "application/xml" && !lerArquivoDaFila(a.bytes).ok) { r.recusados.push({ nome, erro: "Este XML não é de uma NF-e nem de uma NFS-e." }); continue; }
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
  400: "Não foi possível abrir este arquivo. Tente de novo.",
  413: "Arquivo grande demais para ler. Envie um menor ou preencha à mão.",
  422: "Não foi possível ler este documento. Preencha à mão.",
  429: "Muitas leituras ao mesmo tempo. Tente de novo em instantes.",
  503: "Leitura de foto e PDF indisponível.",
  504: "A leitura demorou demais.",
};
export const MSG_SEM_LEITURA = "Leitura de foto e PDF desligada nesta empresa. Preencha à mão.";
export const MSG_LER_NA_FILA = "Chegou por e-mail e ainda não foi lido. Use Ler de novo ou preencha à mão.";

export const MSG_SEM_FORNECEDOR = "O fornecedor não foi lido. Use Ler de novo ou escolha em Criar despesa.";

/**
 * O boleto em PDF pelo texto do arquivo (lib/importacoes/boleto-no-pdf), com o fornecedor do cadastro que está na página.
 * Vazio: o PDF não tem texto ou não é boleto.
 */
async function boletosDoPdf(empresaId: string, bytes: Uint8Array): Promise<LeituraDocumento[]> {
  const achados = boletosDoTexto((await textosDoPdf(bytes)).textos);
  if (!achados.length) return [];
  const cnpjs = [...new Set(achados.flatMap((a) => a.cnpjs))].slice(0, 200);
  const [cadastrados, empresa] = await Promise.all([
    cnpjs.length ? prisma.fornecedor.findMany({ where: { empresaId, documento: { in: cnpjs.flatMap((c) => [c, formatarCpfCnpj(c)]) } }, select: { nome: true, documento: true } }) : [],
    prisma.empresa.findUnique({ where: { id: empresaId }, select: { cnpj: true } }),
  ]);
  const nomes = new Map(cadastrados.map((f) => [f.documento!.replace(/\D/g, ""), f.nome]));
  return achados.map(({ leitura, cnpjs: daPagina }) => {
    const dele = daPagina.filter((c) => nomes.has(c) && c !== empresa?.cnpj?.replace(/\D/g, ""));
    // Dois fornecedores na mesma página: não dá para saber quem recebe
    return dele.length === 1 ? { ...leitura, fornecedorDocumento: dele[0], fornecedorNome: nomes.get(dele[0])! } : leitura;
  });
}

export interface ResultadoLeitura {
  lido: boolean;
  erro: string | null;
  /** Quantos lançamentos o arquivo trouxe (só quando mais de um) */
  lancamentos?: number;
  /** Quantos uma regra de Importações já gravou sozinha */
  gravados?: number;
}

/** O arquivo da linha: o da primeira linha, quando ele tem vários lançamentos */
const ARQUIVO = { id: true, nome: true, tipo: true, tamanho: true, conteudo: true, chaveArquivo: true, sha256: true, arquivoPendente: true } as const;
export async function arquivoDaLinha(empresaId: string, id: string, db: Prisma.TransactionClient | typeof prisma = prisma) {
  const d = await db.documentoImportado.findFirst({ where: { id, empresaId }, select: { ...ARQUIVO, documentoOrigem: { select: ARQUIVO } } });
  if (!d) return null;
  const { documentoOrigem, ...proprio } = d;
  return documentoOrigem ?? proprio;
}

/**
 * Lê o arquivo e grava a leitura (ou o motivo de não ter lido). `comIa` = a empresa tem o módulo Frivo IA: só aí PDF e
 * foto são lidos; sem ela, e no que chega por e-mail, o boleto em PDF é lido pelo código de barras escrito nele. Um arquivo com vários lançamentos vira uma linha por lançamento. Ler de novo refaz as linhas, e só
 * vale enquanto nenhuma virou conta. Nunca lança erro de leitura: ele fica na linha, e a pessoa preenche à mão.
 */
export async function lerDocumento(empresaId: string, usuarioId: string | null, id: string, o: { comIa: boolean }): Promise<ResultadoLeitura> {
  const pedido = await prisma.documentoImportado.findFirst({ where: { id, empresaId }, select: { id: true, documentoOrigemId: true } });
  if (!pedido) throw new ErroFila("Documento não encontrado. Atualize a página.", 404);
  const d = await prisma.documentoImportado.findFirst({
    where: { id: pedido.documentoOrigemId ?? pedido.id, empresaId },
    select: { id: true, nome: true, origem: true, remetente: true, criadoPorId: true, criadoEm: true, conteudo: true, chaveArquivo: true, sha256: true, tipo: true, tamanho: true, situacao: true, _count: { select: { partes: { where: { situacao: { not: "PENDENTE" } } } } } },
  });
  if (!d) throw new ErroFila("Documento não encontrado. Atualize a página.", 404);
  if (d.situacao !== "PENDENTE" || d._count.partes) return { lido: false, erro: null };
  const gravar = async (leituras: LeituraDocumento[], erro: string | null): Promise<ResultadoLeitura> => {
    const cnpj = leituras.length ? (await prisma.empresa.findUnique({ where: { id: empresaId }, select: { cnpj: true } }))?.cnpj : null;
    const campos = (l: LeituraDocumento | undefined) => ({
      leitura: l ? (l as unknown as Prisma.InputJsonValue) : Prisma.DbNull, leituraErro: erro, lidoEm: new Date(),
      ...(l && { tipoLancamento: tipoSugerido(l, cnpj) }),
    });
    const ids = await prisma.$transaction(async (tx) => {
      const pegou = await tx.documentoImportado.updateMany({ where: { id: d.id, empresaId, situacao: "PENDENTE" }, data: campos(leituras[0]) });
      if (!pegou.count) return [];
      await tx.documentoImportado.deleteMany({ where: { empresaId, documentoOrigemId: d.id, situacao: "PENDENTE" } });
      const novos = [d.id];
      for (const [i, l] of leituras.slice(1).entries()) {
        const parte = i + 2;
        // O arquivo fica na primeira linha; o "#2" só deixa a chave (empresa, arquivo) única em cada lançamento
        novos.push((await tx.documentoImportado.create({
          data: {
            empresaId, origem: d.origem, remetente: d.remetente, nome: d.nome, tipo: d.tipo, tamanho: d.tamanho, chaveArquivo: d.chaveArquivo,
            sha256: `${d.sha256}#${parte}`, criadoPorId: d.criadoPorId, criadoEm: d.criadoEm, documentoOrigemId: d.id, parte, ...campos(l),
          },
          select: { id: true },
        })).id);
      }
      return novos;
    }, { timeout: 20_000 });
    const gravados = ids.length && leituras.length ? await gravarSozinhas(empresaId, ids) : 0;
    return { lido: leituras.length > 0, erro, ...(leituras.length > 1 && { lancamentos: leituras.length }), ...(gravados && { gravados }) };
  };
  const bytes = await lerBytes(d);
  if (!bytes) return gravar([], "Arquivo indisponível no momento. Tente ler de novo.");
  const r = lerArquivoDaFila(bytes);
  if (r.ok) return gravar([r.leitura], null);
  if (!r.precisaIa) return gravar([], r.erro);
  // Sem a leitura de PDF, ou sem uma pessoa pedindo (e-mail): o boleto ainda é lido pelo código de barras escrito nele
  if (r.tipo === "pdf" && (!o.comIa || !usuarioId)) {
    const boletos = await boletosDoPdf(empresaId, bytes);
    if (boletos.length) return gravar(boletos, o.comIa && boletos.some((b) => !b.fornecedorDocumento) ? MSG_SEM_FORNECEDOR : null);
  }
  if (!o.comIa) return gravar([], MSG_SEM_LEITURA);
  // Chegou sem uma pessoa (e-mail): a foto e o PDF só são lidos quando alguém pede na fila (o uso da leitura é de quem pede)
  if (!usuarioId) return gravar([], MSG_LER_NA_FILA);
  if (r.tipo === "imagem" && bytes.length > TAMANHO_MAX_FOTO) return gravar([], "Foto maior que 5 MB. Preencha à mão.");
  const limite = await conferirLimiteIa(empresaId);
  if (limite) return gravar([], limite);
  if ((await perguntasNaUltimaHora(usuarioId)) >= LIMITE_POR_HORA) return gravar([], "Limite de leituras por hora atingido. Tente mais tarde ou preencha à mão.");
  const ctx = { empresaId, usuarioId, permissoes: {} as Permissoes };
  const pergunta = `[importações] ler documento — ${r.tipo === "pdf" ? "PDF" : "foto"}`;
  const inicio = Date.now();
  let lida: Awaited<ReturnType<typeof lerDocumentosComIa>>;
  try {
    lida = await lerDocumentosComIa({ bytes, tipo: r.tipo });
  } catch (e) {
    const conhecido = e instanceof ErroOcr || e instanceof ErroDocumento;
    if (!conhecido) console.error("[importacoes] leitura falhou:", e);
    const status = conhecido ? e.status : 502;
    await registrarUso({ ctx, pergunta, erro: conhecido ? e.message : "falhou", gasto: e instanceof ErroOcr || e instanceof ErroDocumento ? e.gasto : undefined, duracaoMs: Date.now() - inicio });
    const naTela = e instanceof ErroDocumento ? e.message : MSG_LEITURA[status] ?? `Não foi possível ler o documento agora.${status >= 500 ? "" : " Tente de novo."}`;
    return gravar([], status >= 500 && !naTela.includes("à mão") ? `${naTela} Preencha à mão ou leia de novo.` : naTela);
  }
  await registrarUso({
    ctx, pergunta, duracaoMs: Date.now() - inicio,
    resultado: { resposta: "", ferramentas: ["ler_documento"], uso: lida.uso, modelo: lida.modelo, custoUsd: custoUsd(lida.uso, lida.modelo) },
  });
  return gravar(lida.leituras, null);
}

/**
 * As regras de Importações com "Criar a conta sozinha": só o lançamento inteiro, sem campo lido com dúvida, sem aviso e
 * sem um parecido já lançado. O que não passa continua em Pendentes, já preenchido pela regra. Falha não desfaz a leitura.
 */
async function gravarSozinhas(empresaId: string, ids: string[]): Promise<number> {
  const regras = await regrasDaFila(empresaId);
  if (!regras.documento.some((r) => r.ativo && r.conciliar)) return 0;
  let gravados = 0;
  for (const id of ids) {
    try {
      const det = await detalheDoDocumento(empresaId, id, { regras });
      if (!det?.regra?.sozinha) continue;
      if (motivoNaoGravarSozinha({ bloqueio: det.bloqueio, duplicadas: det.encontrados.length + det.duplicadas.length, avisos: det.avisos.length, duvidosos: det.leitura?.duvidosos.length ?? 0 })) continue;
      await lancarDocumento(empresaId, null, id, {}, { podeReceber: true, regra: det.regra.texto });
      gravados++;
    } catch (e) {
      if (!(e instanceof ErroFila)) console.error("[importacoes] regra que grava sozinha:", id, e instanceof Error ? e.message : e);
    }
  }
  return gravados;
}

/* ───────── A fila na tela ───────── */

export interface ItemFila {
  id: string;
  titulo: string;
  nome: string;
  criadoEm: string;
  origem: string;
  valor: number | null;
  vencimento: string | null;
  lido: boolean;
  situacao: SituacaoFila;
  tipoLancamento: TipoLancamentoFila;
  /** Os lançamentos do arquivo nesta aba (mais de um: a fatura, o PDF com várias notas). O id do item é o do primeiro */
  ids: string[];
}

export interface DetalheFila {
  id: string;
  nome: string;
  tipo: string;
  tamanho: number;
  origem: string;
  remetente: string | null;
  criadoEm: string;
  situacao: SituacaoFila;
  tipoLancamento: TipoLancamentoFila;
  /** A posição do lançamento no arquivo (1 = o primeiro) */
  parte: number;
  leitura: LeituraDocumento | null;
  leituraErro: string | null;
  /** A leitura com o cadastro, os avisos e a categoria: o que o formulário inteiro usa para abrir preenchido */
  completa: LeituraCompleta | LeituraReceitaCompleta | null;
  /** O fornecedor do cadastro com o CNPJ lido (null = será criado no lançamento, ou o documento não trouxe o CNPJ) */
  fornecedor: { id: string; nome: string } | null;
  /** O cliente do cadastro, na receita */
  cliente: { id: string; nome: string } | null;
  regra: { id: string; texto: string; sozinha?: boolean; contraparteId?: string | null; centroCustoId?: string | null } | null;
  dados: DadosLancamento;
  /** A NF-e que já está em Notas de compra: só avisa (não há conta para anexar) */
  duplicadas: { tipo: "conta" | "nota"; numero: string; valor: number | null; vencimento: string | null; motivo: "chave" | "boleto" | "valor" }[];
  /** Os lançamentos que já existem e parecem ser este documento: "Encontramos", com Anexar */
  encontrados: LancamentoParecido[];
  avisos: string[];
  conta: { id: string; numero: string; tipo?: TipoLancamentoFila } | null;
  /** O arquivo foi para uma conta que já existia */
  anexado: boolean;
  gravadoPorRegra: string | null;
  bloqueio: string | null;
}

export interface TelaFila {
  aba: AbaFila;
  contagem: Record<AbaFila, number>;
  itens: ItemFila[];
  selecionado: DetalheFila | null;
  /** Todos os lançamentos do arquivo aberto, na ordem do arquivo (um só na maioria) */
  lancamentos: DetalheFila[];
  filtro: FiltroTipo | null;
}

const leituraDe = (v: Prisma.JsonValue | null): LeituraDocumento | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as unknown as LeituraDocumento) : null);

interface RegrasDaFila { documento: Automacao[]; extrato: RegraFila[] }
/** As regras de Importações e, como reserva, as de despesa da conciliação (que só preenchem) */
async function regrasDaFila(empresaId: string): Promise<RegrasDaFila> {
  const [documento, extrato] = await Promise.all([automacoesDaEmpresa(empresaId, prisma, "DOCUMENTO"), automacoesDaEmpresa(empresaId)]);
  return {
    documento,
    extrato: extrato.filter((a) => a.tipo === "DESPESA").map((a) => ({
      id: a.id, tipo: a.tipo, texto: a.texto, ativo: a.ativo, categoriaId: a.categoriaId, fornecedorId: a.contraparteId,
      centroCustoId: a.centroCustoId, descricao: a.descricao,
    })),
  };
}

/** A regra que vale para o lançamento: a de Importações primeiro; sem ela, na despesa, a da conciliação */
function regraDoLancamento(regras: RegrasDaFila, l: LeituraDocumento | null, tipo: TipoLancamentoFila, descricao: string) {
  const a = automacaoDoDocumento(regras.documento, l, tipo, descricao);
  if (a) return { id: a.id, texto: a.nome || a.texto, sozinha: a.conciliar, categoriaId: a.categoriaId, contraparteId: a.contraparteId, centroCustoId: a.centroCustoId, descricao: a.descricao };
  const r = tipo === "DESPESA" ? regraQueCasa(regras.extrato, l) : null;
  return r ? { id: r.id, texto: r.texto, sozinha: false, categoriaId: r.categoriaId, contraparteId: r.fornecedorId, centroCustoId: r.centroCustoId, descricao: r.descricao } : null;
}

/**
 * Sem a permissão Folha: os arquivos com algum lançamento ligado a uma conta de folha (o arquivo é um só: some inteiro,
 * também quando só uma das linhas dele é folha)
 */
async function arquivosDeFolha(empresaId: string, semFolha: boolean | undefined): Promise<string[]> {
  if (!semFolha) return [];
  const linhas = await prisma.documentoImportado.findMany({ where: { empresaId, contaPagar: (await condicoesDaFolha(empresaId)).folha }, select: { id: true, documentoOrigemId: true } });
  return [...new Set(linhas.map((l) => l.documentoOrigemId ?? l.id))];
}
const foraDaFolha = (ocultos: string[]): Prisma.DocumentoImportadoWhereInput[] =>
  ocultos.length ? [{ id: { notIn: ocultos } }, { OR: [{ documentoOrigemId: null }, { documentoOrigemId: { notIn: ocultos } }] }] : [];

/** Em quantos arquivos cada situação aparece (o arquivo com vários lançamentos conta uma vez) */
async function contarArquivos(empresaId: string, ocultos: string[]): Promise<Map<string, number>> {
  const rs = await prisma.$queryRaw<{ situacao: string; n: number }[]>`
    SELECT "situacao", COUNT(DISTINCT COALESCE("documento_origem_id", "id"))::int AS n FROM "documentos_importados" WHERE "empresa_id" = ${empresaId} AND COALESCE("documento_origem_id", "id") <> ALL(${ocultos}::text[]) GROUP BY "situacao"`;
  return new Map(rs.map((r) => [r.situacao, r.n]));
}

/** A fila da aba (os mais novos primeiro, até 200) e o arquivo aberto (`doc`, ou o primeiro da aba) */
export async function carregarFila(empresaId: string, o: { aba: AbaFila; doc?: string | null; filtro?: FiltroTipo | null; soContagem?: boolean; semFolha?: boolean }): Promise<TelaFila> {
  const ocultos = await arquivosDeFolha(empresaId, o.semFolha);
  const situacao = situacaoDaAba(o.aba), filtro = o.filtro ?? null;
  const [linhas, porSituacao] = await Promise.all([
    o.soContagem ? [] : prisma.documentoImportado.findMany({
      where: { empresaId, situacao, AND: foraDaFolha(ocultos), ...(filtro === "NAO_LIDO" ? { leitura: { equals: Prisma.DbNull } } : filtro ? { leitura: { path: ["tipo"], equals: filtro } } : {}) },
      orderBy: [{ criadoEm: "desc" }, { parte: "asc" }], take: 200,
      select: { id: true, nome: true, criadoEm: true, origem: true, leitura: true, situacao: true, tipoLancamento: true, documentoOrigemId: true },
    }),
    contarArquivos(empresaId, ocultos),
  ]);
  const contagem = Object.fromEntries(ABAS_FILA.map((a) => [a.id, porSituacao.get(a.situacao) ?? 0])) as Record<AbaFila, number>;
  const porArquivo = new Map<string, ItemFila>();
  for (const l of linhas) {
    const leitura = leituraDe(l.leitura), tipoLancamento = l.tipoLancamento as TipoLancamentoFila, arquivo = l.documentoOrigemId ?? l.id;
    const ja = porArquivo.get(arquivo);
    if (ja) {
      ja.ids.push(l.id);
      // Vários lançamentos: o nome do arquivo e o total deles
      ja.titulo = l.nome;
      ja.valor = leitura?.valor != null ? Math.round(((ja.valor ?? 0) + leitura.valor) * 100) / 100 : ja.valor;
      continue;
    }
    porArquivo.set(arquivo, {
      id: l.id, titulo: tituloDoDocumento(l.nome, leitura && { ...leitura, fornecedorNome: contraparteDaLeitura(leitura, tipoLancamento).nome }), nome: l.nome,
      criadoEm: l.criadoEm.toISOString(), origem: l.origem, valor: leitura?.valor ?? null, vencimento: leitura?.vencimento ?? null, lido: !!leitura,
      situacao: l.situacao as SituacaoFila, tipoLancamento, ids: [l.id],
    });
  }
  const itens = [...porArquivo.values()];
  const alvo = o.soContagem ? null : (o.doc && itens.find((i) => i.ids.includes(o.doc!)) ? o.doc : null) || o.doc || itens[0]?.id;
  const lancamentos = alvo ? await lancamentosDoArquivo(empresaId, alvo, o.semFolha) : [];
  return { aba: o.aba, contagem, itens, selecionado: lancamentos.find((l) => l.id === alvo) ?? null, lancamentos, filtro };
}

/** Todos os lançamentos do arquivo em que a linha está, na ordem dele */
async function lancamentosDoArquivo(empresaId: string, id: string, semFolha?: boolean): Promise<DetalheFila[]> {
  const d = await prisma.documentoImportado.findFirst({ where: { id, empresaId }, select: { id: true, documentoOrigemId: true } });
  if (!d) return [];
  const origem = d.documentoOrigemId ?? d.id;
  const [linhas, regras] = await Promise.all([
    prisma.documentoImportado.findMany({ where: { empresaId, OR: [{ id: origem }, { documentoOrigemId: origem }] }, orderBy: { parte: "asc" }, select: { id: true } }),
    regrasDaFila(empresaId),
  ]);
  const r: DetalheFila[] = [];
  // De 5 em 5: cada um confere o cadastro, a categoria do histórico e os parecidos
  for (let i = 0; i < linhas.length; i += 5) {
    const parte = await Promise.all(linhas.slice(i, i + 5).map((l) => detalheDoDocumento(empresaId, l.id, { regras, semFolha })));
    r.push(...parte.filter((x): x is DetalheFila => !!x));
  }
  return r;
}

/** Um lançamento da fila, com a leitura completa (cadastro, regra, parecidos) e o que vai para a conta */
export async function detalheDoDocumento(empresaId: string, id: string, o: { regras?: RegrasDaFila; semFolha?: boolean } = {}): Promise<DetalheFila | null> {
  const d = await prisma.documentoImportado.findFirst({
    where: { id, empresaId, AND: foraDaFolha(await arquivosDeFolha(empresaId, o.semFolha)) },
    select: {
      id: true, nome: true, tipo: true, tamanho: true, origem: true, remetente: true, criadoEm: true, situacao: true,
      leitura: true, leituraErro: true, tipoLancamento: true, parte: true, anexado: true, gravadoPorRegra: true,
      contaPagar: { select: { id: true, numero: true } }, contaReceber: { select: { id: true, numero: true } },
    },
  });
  if (!d) return null;
  const leitura = leituraDe(d.leitura), tipoLancamento = d.tipoLancamento as TipoLancamentoFila, situacao = d.situacao as SituacaoFila;
  const receita = tipoLancamento === "RECEITA";
  const [despesaLida, receitaLida, regras] = await Promise.all([
    leitura && !receita ? completarLeitura(empresaId, leitura, o.semFolha) : null,
    leitura && receita ? completarLeituraReceita(empresaId, leituraReceitaDe(leitura)) : null,
    o.regras ?? regrasDaFila(empresaId),
  ]);
  const fornecedor = despesaLida?.fornecedor ?? null, cliente = receitaLida?.cliente ?? null;
  const base = dadosIniciais(leitura, { nomeFornecedor: fornecedor?.nome });
  const descricaoLida = receitaLida ? descricaoDaLeituraReceita(receitaLida.leitura, cliente?.nome) : base.descricao;
  const regra = regraDoLancamento(regras, leitura, tipoLancamento, descricaoLida);
  const dados: DadosLancamento = {
    ...base, descricao: (regra?.descricao?.trim() || descricaoLida).slice(0, 500), categoriaId: regra?.categoriaId ?? despesaLida?.categoria?.id ?? null,
  };
  const pendente = situacao === "PENDENTE";
  const contaPagar = despesaLida?.duplicadas ?? [];
  const encontrados = !pendente || !leitura ? [] : await parecidos(empresaId, {
    tipo: tipoLancamento, contraparteId: fornecedor?.id ?? cliente?.id ?? regra?.contraparteId ?? null, valor: leitura.valor, vencimento: leitura.vencimento,
    boleto: leitura.linhaDigitavel ? { numero: leitura.numeroDocumento } : null,
    certos: receita ? (receitaLida?.duplicadas ?? []).map((x) => ({ id: x.id, motivo: "numero" as const }))
      : contaPagar.filter((x) => x.tipo === "conta").map((x) => ({ id: x.id, motivo: x.motivo })),
  });
  return {
    id: d.id, nome: d.nome, tipo: d.tipo, tamanho: d.tamanho, origem: d.origem, remetente: d.remetente, criadoEm: d.criadoEm.toISOString(),
    situacao, tipoLancamento, parte: d.parte, leitura, leituraErro: d.leituraErro, completa: despesaLida ?? receitaLida,
    fornecedor: fornecedor ? { id: fornecedor.id, nome: fornecedor.nome } : null, cliente: cliente ? { id: cliente.id, nome: cliente.nome } : null,
    regra: regra ? { id: regra.id, texto: regra.texto, sozinha: regra.sozinha, contraparteId: regra.contraparteId, centroCustoId: regra.centroCustoId } : null,
    dados, encontrados, duplicadas: pendente ? contaPagar.filter((x) => x.tipo === "nota") : [],
    // O documento é dado de terceiro: texto com cara de comando segura a regra que grava sozinha (motivoNaoGravarSozinha)
    avisos: [...(despesaLida?.avisos ?? receitaLida?.avisos ?? []), ...(pendente && instrucoesNosDados(leitura).length ? [AVISO_TEXTO_SUSPEITO_DOCUMENTO] : [])],
    conta: d.contaPagar ? { ...d.contaPagar, tipo: "DESPESA" } : d.contaReceber ? { ...d.contaReceber, tipo: "RECEITA" } : null,
    anexado: d.anexado, gravadoPorRegra: d.gravadoPorRegra,
    bloqueio: motivoNaoLancar({ situacao, tipoLancamento, contraparteId: receita ? cliente?.id ?? regra?.contraparteId ?? null : undefined, ...dados }),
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
  // Cadastrado só com o nome: ganha o documento lido, em vez de nascer outro igual
  if (await darDocumentoAoFornecedorPeloNome(prisma, empresaId, doc, [l?.fornecedorNome])) { const f = await achar(); if (f) return f; }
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

/** O arquivo da linha trouxe mais de um lançamento? */
async function temVariosLancamentos(empresaId: string, id: string): Promise<boolean> {
  const d = await prisma.documentoImportado.findFirst({ where: { id, empresaId }, select: { documentoOrigemId: true, _count: { select: { partes: true } } } });
  return !!d && (!!d.documentoOrigemId || d._count.partes > 0);
}

/** `parecido`: ficou na fila porque já existe uma conta parecida; criar mesmo assim pede a confirmação da pessoa */
export interface ResultadoLancar { id: string; ok: boolean; contaId?: string; numero?: string; erro?: string; parecido?: boolean }

/** O arquivo vira o anexo da conta (a mesma chave no armazenamento; sem ele, o conteúdo pendente) */
export async function anexarArquivo(tx: Prisma.TransactionClient, p: { empresaId: string; usuarioId: string | null; documentoId: string; conta: { id: string; tipo: TipoLancamentoFila } }) {
  const a = await arquivoDaLinha(p.empresaId, p.documentoId, tx);
  if (!a) throw new ErroFila("Documento não encontrado. Atualize a página.", 404);
  const dados = {
    empresaId: p.empresaId, nome: a.nome, tipo: a.tipo, tamanho: a.tamanho, criadoPorId: p.usuarioId,
    conteudo: a.conteudo, chaveArquivo: a.chaveArquivo, sha256: a.chaveArquivo ? a.sha256 : null, arquivoPendente: a.arquivoPendente,
  };
  // Dois lançamentos do mesmo arquivo na mesma conta: um anexo só
  const igual = { empresaId: p.empresaId, nome: a.nome, tamanho: a.tamanho, chaveArquivo: a.chaveArquivo };
  const ja = p.conta.tipo === "RECEITA" ? await tx.contaReceberAnexo.findFirst({ where: { ...igual, contaReceberId: p.conta.id }, select: { id: true } })
    : await tx.contaPagarAnexo.findFirst({ where: { ...igual, contaPagarId: p.conta.id }, select: { id: true } });
  if (ja) return;
  if (p.conta.tipo === "RECEITA") {
    await tx.contaReceberAnexo.create({ data: { ...dados, contaReceberId: p.conta.id } });
    await registrarEventoCR({ empresaId: p.empresaId, contaReceberId: p.conta.id, tipo: "ANEXO_ADICIONADO", detalhe: a.nome, usuarioId: p.usuarioId }, tx);
  } else {
    await tx.contaPagarAnexo.create({ data: { ...dados, contaPagarId: p.conta.id } });
    await registrarEventoCP({ empresaId: p.empresaId, contaPagarId: p.conta.id, tipo: "ANEXO_ADICIONADO", detalhe: a.nome, usuarioId: p.usuarioId }, tx);
  }
}

/**
 * Lança um documento: os dados da tela (`ajuste`) por cima do que a leitura e a regra trouxeram. Recusa o que não
 * está Pendente e o que falta valor, vencimento ou descrição. A receita pede um cliente do cadastro e a permissão de
 * Contas a receber (`podeReceber`). Fornecedor fora da transação (a chave única recusada lá dentro desfaria tudo); a
 * linha é "pega" e a conta nasce na mesma transação. `regra`: gravado sozinho por ela, e o nome fica na linha.
 */
type OpcoesLancar = { podeReceber?: boolean; regra?: string; semFolha?: boolean; /** Recusa quando já existe conta parecida, fora estas */ recusarParecido?: ReadonlySet<string> };
export function lancarDocumento(empresaId: string, usuarioId: string | null, id: string, ajuste: Partial<DadosLancamento> = {}, o: OpcoesLancar = {}): Promise<ResultadoLancar> {
  return recusaComo((m) => new ErroFila(m, 409), () => lancarDocumentoSemTrava(empresaId, usuarioId, id, ajuste, o));
}

async function lancarDocumentoSemTrava(empresaId: string, usuarioId: string | null, id: string, ajuste: Partial<DadosLancamento> = {}, o: OpcoesLancar = {}): Promise<ResultadoLancar> {
  const det = await detalheDoDocumento(empresaId, id, { semFolha: o.semFolha });
  if (!det) throw new ErroFila("Documento não encontrado. Atualize a página.", 404);
  const receita = det.tipoLancamento === "RECEITA", regra = det.regra;
  const dados: DadosLancamento = {
    descricao: (ajuste.descricao ?? det.dados.descricao).trim().slice(0, 500),
    valor: ajuste.valor !== undefined ? ajuste.valor : det.dados.valor,
    vencimento: ajuste.vencimento !== undefined ? ajuste.vencimento : det.dados.vencimento,
    categoriaId: ajuste.categoriaId !== undefined ? ajuste.categoriaId : det.dados.categoriaId,
  };
  const motivo = motivoNaoLancar({ situacao: det.situacao, tipoLancamento: det.tipoLancamento, contraparteId: receita ? det.cliente?.id ?? regra?.contraparteId ?? null : undefined, ...dados });
  if (motivo) throw new ErroFila(motivo, 409);
  if (receita && !o.podeReceber) throw new ErroFila("Para criar receita, é preciso a permissão de Contas a receber.", 403);
  if (o.recusarParecido) {
    if (det.encontrados.some((x) => !o.recusarParecido!.has(x.id))) throw new ErroParecido("Já existe conta parecida.", 409);
    if (det.duplicadas.length) throw new ErroParecido("A nota já está em Notas de compras.", 409);
  }
  let categoria: Awaited<ReturnType<typeof categoriaParaGravar>>, centroCustoId: string | null;
  try {
    categoria = await categoriaParaGravar(dados.categoriaId || null, empresaId, null, det.tipoLancamento);
    centroCustoId = (await centroCustoParaGravar(regra?.centroCustoId || null, empresaId)).centroCustoId ?? null;
  } catch (e) {
    if (e instanceof ErroRefEmpresa) throw new ErroFila(e.message, 400);
    throw e;
  }
  let categoriaId = categoria.categoriaId ?? null;
  // O fornecedor (ou o cliente) da regra vale quando o documento não trouxe o CNPJ
  const f = receita ? null : (await fornecedorDoDocumento(empresaId, det.leitura))
    ?? (regra?.contraparteId ? await prisma.fornecedor.findFirst({ where: { id: regra.contraparteId, empresaId }, select: { id: true, nome: true, documento: true, ...PADROES } }) : null);
  if (!receita && !categoriaId && f?.categoriaPadrao?.ativo) categoriaId = f.categoriaPadrao.id;
  // A categoria da pessoa, da regra, do histórico ou a padrão do fornecedor: folha só com a permissão
  if (!receita && o.semFolha && categoriaId && (await categoriasDeFolha(empresaId)).includes(categoriaId)) throw new ErroFila(MSG_FOLHA, 403);
  const cliente = receita ? await prisma.cliente.findFirst({ where: { id: det.cliente?.id ?? regra?.contraparteId ?? "", empresaId }, select: { id: true, cpfCnpj: true } }) : null;
  if (receita && !cliente) throw new ErroFila(MSG_SEM_CLIENTE, 409);
  // O boleto lido fica na conta, para copiar na hora de pagar e para o mesmo boleto ser reconhecido se chegar de novo
  const boleto = receita ? null : boletoLido(det.leitura, dados.valor);
  const varios = det.leitura?.pagina ? await temVariosLancamentos(empresaId, id) : false;
  const observacao = observacaoDaConta(det.nome, det.leitura?.pagina, varios), competencia = det.leitura?.dataEmissao ?? dados.vencimento;
  return prisma.$transaction(async (tx) => {
    const pegou = await tx.documentoImportado.updateMany({
      where: { id, empresaId, situacao: "PENDENTE", tipoLancamento: det.tipoLancamento },
      data: { situacao: "LANCADO", resolvidoEm: new Date(), resolvidoPorId: usuarioId, gravadoPorRegra: o.regra?.slice(0, 120) ?? null },
    });
    if (pegou.count !== 1) throw new ErroFila("Este documento já foi lançado.", 409);
    const contaBancariaId = await contaPadraoDaEmpresa(empresaId, tx);
    const conta = receita ? await criarReceita(tx, {
      empresaId, usuarioId,
      entrada: {
        clienteId: cliente!.id, clienteCnpj: cliente!.cpfCnpj, descricao: dados.descricao, categoriaId, categoria: categoria.nome ?? null, valor: dados.valor!,
        dataVencimento: new Date(dados.vencimento!), dataCompetencia: competencia ? new Date(competencia) : null, contaBancariaId, centroCustoId, banco: null, formaPagamento: null, nsu: null,
        codigoReferencia: det.leitura?.numeroDocumento ?? null, observacao,
      },
    }) : await criarDespesa(tx, {
      empresaId,
      entrada: {
        fornecedorId: f?.id ?? null, favorecido: f?.nome ?? det.leitura?.fornecedorNome?.trim() ?? "", fornecedorCnpj: f?.documento ?? det.leitura?.fornecedorDocumento ?? null,
        descricao: dados.descricao, valor: dados.valor!, dataVencimento: dados.vencimento, dataCompetencia: competencia,
        contaBancariaId, categoriaId, centroCustoId, observacao, criadoPorId: usuarioId, codigoReferencia: det.leitura?.numeroDocumento ?? null,
        boleto, chaveNfe: det.leitura?.chaveNfe ?? null, formaPagamento: boleto ? "BOLETO" : null,
      },
    });
    await anexarArquivo(tx, { empresaId, usuarioId, documentoId: id, conta: { id: conta.id, tipo: det.tipoLancamento } });
    await tx.documentoImportado.update({ where: { id }, data: receita ? { contaReceberId: conta.id } : { contaPagarId: conta.id } });
    return { id, ok: true, contaId: conta.id, numero: conta.numero };
  }, { timeout: 20_000, maxWait: 10_000 });
}

/**
 * Lança vários (a revisão em lote): cada um com o que a leitura e a regra trouxeram; o que falha não para os outros. O que
 * já tem conta parecida fica na fila (`parecido`) até a pessoa confirmar (`mesmoAssim`): sem abrir o documento, ela não viu
 * o "Encontramos". Também vale entre os escolhidos: a foto e o PDF da mesma conta. As linhas de um mesmo arquivo não contam
 * entre si (a fatura pode ter dois lançamentos iguais).
 */
export async function lancarEmLote(empresaId: string, usuarioId: string | null, ids: string[], opcoes: { podeReceber?: boolean; semFolha?: boolean; mesmoAssim?: boolean } = {}): Promise<ResultadoLancar[]> {
  const { mesmoAssim, ...o } = opcoes;
  const unicos = [...new Set(ids)];
  if (!unicos.length) throw new ErroFila("Escolha pelo menos um documento.");
  if (unicos.length > MAX_LOTE) throw new ErroFila(`Escolha até ${MAX_LOTE} lançamentos por vez.`);
  const r: ResultadoLancar[] = [];
  const linhas = mesmoAssim ? [] : await prisma.documentoImportado.findMany({ where: { empresaId, id: { in: unicos } }, select: { id: true, documentoOrigemId: true } });
  const arquivoDe = new Map(linhas.map((l) => [l.id, l.documentoOrigemId ?? l.id]));
  const criadasDoArquivo = new Map<string, Set<string>>();
  for (const id of unicos) {
    const arquivo = arquivoDe.get(id) ?? id;
    const irmas = criadasDoArquivo.get(arquivo) ?? new Set<string>();
    try {
      const feito = await lancarDocumento(empresaId, usuarioId, id, {}, { ...o, ...(!mesmoAssim && { recusarParecido: irmas }) });
      if (feito.contaId) criadasDoArquivo.set(arquivo, irmas.add(feito.contaId));
      r.push(feito);
    } catch (e) {
      if (!(e instanceof ErroFila)) console.error("[importacoes] lançar em lote", e instanceof Error ? e.message : e);
      r.push({ id, ok: false, erro: e instanceof ErroFila ? e.message : "Não foi possível lançar agora. Tente de novo.", ...(e instanceof ErroParecido && { parecido: true }) });
    }
  }
  return r;
}

/* ───────── Descartar e restaurar ───────── */

export async function descartar(empresaId: string, usuarioId: string | null, ids: string[]): Promise<number> {
  const unicos = [...new Set(ids)].slice(0, MAX_LOTE_LINHAS);
  if (!unicos.length) throw new ErroFila("Escolha pelo menos um documento.");
  return (await prisma.documentoImportado.updateMany({
    where: { id: { in: unicos }, empresaId, situacao: "PENDENTE" }, data: { situacao: "DESCARTADO", resolvidoEm: new Date(), resolvidoPorId: usuarioId },
  })).count;
}

/** Transformar em ▾: a despesa vira receita, ou o contrário. Só o que ainda está Pendente */
export async function transformar(empresaId: string, ids: string[], para: TipoLancamentoFila): Promise<number> {
  const unicos = [...new Set(ids)].slice(0, MAX_LOTE_LINHAS);
  if (!unicos.length) throw new ErroFila("Escolha pelo menos um lançamento.");
  return (await prisma.documentoImportado.updateMany({ where: { id: { in: unicos }, empresaId, situacao: "PENDENTE" }, data: { tipoLancamento: para } })).count;
}

/**
 * Volta para Pendentes: o descartado e o lançado cuja conta foi excluída depois (ninguém mais aponta para ela). Os dois
 * minutos de folga são de quem ainda está salvando a conta a partir do documento.
 */
export async function restaurar(empresaId: string, ids: string[]): Promise<number> {
  const unicos = [...new Set(ids)].slice(0, MAX_LOTE_LINHAS);
  if (!unicos.length) throw new ErroFila("Escolha pelo menos um documento.");
  return (await prisma.documentoImportado.updateMany({
    where: {
      id: { in: unicos }, empresaId,
      OR: [{ situacao: "DESCARTADO" }, { situacao: "LANCADO", contaPagarId: null, contaReceberId: null, resolvidoEm: { lt: new Date(Date.now() - 120_000) } }],
    },
    data: { situacao: "PENDENTE", resolvidoEm: null, resolvidoPorId: null, anexado: false, gravadoPorRegra: null },
  })).count;
}

/** O arquivo do documento (para ver na tela e baixar): só da empresa */
export async function arquivoDoDocumento(empresaId: string, id: string, semFolha = false) {
  if (semFolha && !(await prisma.documentoImportado.count({ where: { id, empresaId, AND: foraDaFolha(await arquivosDeFolha(empresaId, true)) } }))) return null;
  return arquivoDaLinha(empresaId, id);
}
