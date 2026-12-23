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
 * `semFolha` = quem pede não tem a permissão Folha: o documento ligado a uma conta de folha não aparece nem baixa, e nada
 * é lançado numa categoria de folha (lib/financeiro/sigilo-folha).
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
import { ErroDocumento, lerDocumentoSemIa, tipoDoArquivo, type LeituraDocumento } from "@/lib/financeiro/documento-despesa";
import { TAMANHO_MAX_FOTO, lerDocumentoComIa } from "@/lib/financeiro/documento-despesa-ia";
import { categoriasDeFolha, condicoesDaFolha } from "@/lib/financeiro/sigilo-folha-server";
import { MSG_FOLHA } from "@/lib/financeiro/sigilo-folha";
import { completarLeitura, type Duplicidade } from "@/lib/financeiro/documento-despesa-server";
import { ErroOcr } from "@/lib/ocr-ia";
import { LIMITE_POR_HORA, custoUsd, perguntasNaUltimaHora, registrarUso } from "@/lib/ia/assistente";
import type { Permissoes } from "@/lib/permissoes";
import {
  ABAS_FILA, MAX_ARQUIVOS_POR_ENVIO, MAX_LOTE, TAMANHO_MAX_DOCUMENTO, dadosIniciais, motivoNaoLancar, regraQueCasa,
  situacaoDaAba, tituloDoDocumento, type AbaFila, type DadosLancamento, type MaisCamposLancamento, type OrigemFila, type RegraFila, type SituacaoFila,
} from "@/lib/importacoes/fila";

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
    if (!mime) { r.recusados.push({ nome, erro: "Envie o XML da NF-e, o PDF ou a foto do documento." }); continue; }
    if (mime === "application/xml" && !lerDocumentoSemIa({ bytes: a.bytes }).ok) { r.recusados.push({ nome, erro: "Este XML não é de uma NF-e." }); continue; }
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
 * Lê o documento e grava a leitura (ou o motivo de não ter lido). `comIa` = a empresa tem o módulo Frivo IA: só aí
 * PDF e foto são lidos. Nunca lança erro de leitura: ele fica na linha, e a pessoa preenche à mão.
 */
export async function lerDocumento(empresaId: string, usuarioId: string | null, id: string, o: { comIa: boolean }): Promise<{ lido: boolean; erro: string | null }> {
  const d = await prisma.documentoImportado.findFirst({ where: { id, empresaId }, select: { id: true, conteudo: true, chaveArquivo: true, tipo: true, situacao: true } });
  if (!d) throw new ErroFila("Documento não encontrado.", 404);
  if (d.situacao !== "PENDENTE") return { lido: false, erro: null };
  const gravar = async (leitura: LeituraDocumento | null, erro: string | null) => {
    await prisma.documentoImportado.updateMany({
      where: { id: d.id, empresaId, situacao: "PENDENTE" },
      data: { leitura: leitura ? (leitura as unknown as Prisma.InputJsonValue) : Prisma.DbNull, leituraErro: erro, lidoEm: new Date() },
    });
    return { lido: !!leitura, erro };
  };
  const bytes = await lerBytes(d);
  if (!bytes) return gravar(null, "Arquivo indisponível no momento. Tente ler de novo.");
  const r = lerDocumentoSemIa({ bytes });
  if (r.ok) return gravar(r.leitura, null);
  if (!r.precisaIa) return gravar(null, r.erro);
  if (!o.comIa) return gravar(null, MSG_SEM_LEITURA);
  // Chegou sem uma pessoa (e-mail): a foto e o PDF só são lidos quando alguém pede na fila (o uso da leitura é de quem pede)
  if (!usuarioId) return gravar(null, MSG_LER_NA_FILA);
  if (r.tipo === "imagem" && bytes.length > TAMANHO_MAX_FOTO) return gravar(null, "Foto maior que 5 MB. Preencha à mão.");
  if ((await perguntasNaUltimaHora(usuarioId)) >= LIMITE_POR_HORA) return gravar(null, "Limite de leituras por hora atingido. Tente mais tarde ou preencha à mão.");
  const ctx = { empresaId, usuarioId, permissoes: {} as Permissoes };
  const pergunta = `[importações] ler documento — ${r.tipo === "pdf" ? "PDF" : "foto"}`;
  const inicio = Date.now();
  try {
    const lida = await lerDocumentoComIa({ bytes, tipo: r.tipo });
    await registrarUso({
      ctx, pergunta, duracaoMs: Date.now() - inicio,
      resultado: { resposta: "", ferramentas: ["ler_documento"], uso: lida.uso, modelo: lida.modelo, custoUsd: custoUsd(lida.uso, lida.modelo) },
    });
    return gravar(lida.leitura, null);
  } catch (e) {
    const conhecido = e instanceof ErroOcr || e instanceof ErroDocumento;
    if (!conhecido) console.error("[importacoes] leitura falhou:", e);
    const status = conhecido ? e.status : 502;
    await registrarUso({ ctx, pergunta, erro: conhecido ? e.message : "falhou", duracaoMs: Date.now() - inicio });
    const naTela = e instanceof ErroDocumento ? e.message : MSG_LEITURA[status] ?? "Não foi possível ler o documento agora.";
    return gravar(null, status >= 500 && !naTela.includes("à mão") ? `${naTela} Preencha à mão ou leia de novo.` : naTela);
  }
}

/* ───────── A fila na tela ───────── */

export interface ItemFila {
  id: string;
  titulo: string;
  nome: string;
  criadoEm: string;
  origem: string;
  /** NFE, NFSE, BOLETO, RECIBO ou OUTRO; null = não lido */
  tipoDocumento: string | null;
  valor: number | null;
  vencimento: string | null;
  lido: boolean;
  situacao: SituacaoFila;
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
  leitura: LeituraDocumento | null;
  leituraErro: string | null;
  /** O fornecedor do cadastro com o CNPJ lido (null = será criado no lançamento, ou o documento não trouxe o CNPJ) */
  fornecedor: { id: string; nome: string } | null;
  regra: { id: string; texto: string } | null;
  /** De onde saiu a categoria sugerida (null = sem sugestão) */
  categoriaDe: "regra" | "historico" | null;
  /** O que vale quando a pessoa não abre os Mais campos */
  padroes: { competencia: string | null; centroCustoId: string | null; contaBancariaId: string | null };
  dados: DadosLancamento;
  duplicadas: Duplicidade[];
  avisos: string[];
  conta: { id: string; numero: string } | null;
  bloqueio: string | null;
}

export interface TelaFila {
  aba: AbaFila;
  contagem: Record<AbaFila, number>;
  itens: ItemFila[];
  selecionado: DetalheFila | null;
}

const leituraDe = (v: Prisma.JsonValue | null): LeituraDocumento | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as unknown as LeituraDocumento) : null);

async function regrasDespesa(empresaId: string): Promise<RegraFila[]> {
  return (await automacoesDaEmpresa(empresaId)).filter((a) => a.tipo === "DESPESA").map((a) => ({
    id: a.id, tipo: a.tipo, texto: a.texto, ativo: a.ativo, categoriaId: a.categoriaId, fornecedorId: a.contraparteId,
    centroCustoId: a.centroCustoId, descricao: a.descricao,
  }));
}

/** Sem a permissão Folha: só os documentos que não estão ligados a uma conta de folha */
const foraDaFolha = async (empresaId: string, semFolha: boolean): Promise<Prisma.DocumentoImportadoWhereInput> =>
  semFolha ? { OR: [{ contaPagarId: null }, { contaPagar: (await condicoesDaFolha(empresaId)).semFolha }] } : {};

/** A fila da aba (os mais novos primeiro, até 200) e o documento aberto (`doc`, ou o primeiro da aba) */
export async function carregarFila(empresaId: string, o: { aba: AbaFila; doc?: string | null; semFolha?: boolean }): Promise<TelaFila> {
  const semFolha = !!o.semFolha, visiveis = await foraDaFolha(empresaId, semFolha);
  const situacao = situacaoDaAba(o.aba);
  const [linhas, porSituacao] = await Promise.all([
    prisma.documentoImportado.findMany({
      where: { empresaId, situacao, ...visiveis }, orderBy: { criadoEm: "desc" }, take: 200,
      select: { id: true, nome: true, criadoEm: true, origem: true, leitura: true, situacao: true },
    }),
    prisma.documentoImportado.groupBy({ by: ["situacao"], where: { empresaId, ...visiveis }, _count: { _all: true } }),
  ]);
  const conta = (s: SituacaoFila) => porSituacao.find((p) => p.situacao === s)?._count._all ?? 0;
  const contagem = Object.fromEntries(ABAS_FILA.map((a) => [a.id, conta(a.situacao)])) as Record<AbaFila, number>;
  const itens: ItemFila[] = linhas.map((l) => {
    const leitura = leituraDe(l.leitura);
    return {
      id: l.id, titulo: tituloDoDocumento(l.nome, leitura), nome: l.nome, criadoEm: l.criadoEm.toISOString(), origem: l.origem,
      tipoDocumento: leitura?.tipo ?? null, valor: leitura?.valor ?? null, vencimento: leitura?.vencimento ?? null, lido: !!leitura, situacao: l.situacao as SituacaoFila,
    };
  });
  const alvo = (o.doc && itens.find((i) => i.id === o.doc)?.id) || o.doc || itens[0]?.id;
  const selecionado = alvo ? await detalheDoDocumento(empresaId, alvo, semFolha) : null;
  return { aba: o.aba, contagem, itens, selecionado };
}

/** Um documento da empresa, com a leitura completa (fornecedor do cadastro, regra, duplicadas) e o que vai para a conta */
export async function detalheDoDocumento(empresaId: string, id: string, semFolha = false): Promise<DetalheFila | null> {
  const d = await prisma.documentoImportado.findFirst({
    where: { id, empresaId, ...(await foraDaFolha(empresaId, semFolha)) },
    select: {
      id: true, nome: true, tipo: true, tamanho: true, origem: true, remetente: true, criadoEm: true, situacao: true,
      leitura: true, leituraErro: true, contaPagar: { select: { id: true, numero: true } },
    },
  });
  if (!d) return null;
  const leitura = leituraDe(d.leitura);
  const [completa, regras, contaPadrao] = await Promise.all([leitura ? completarLeitura(empresaId, leitura, semFolha) : null, regrasDespesa(empresaId), contaPadraoDaEmpresa(empresaId)]);
  const regra = regraQueCasa(regras, leitura);
  const dados = dadosIniciais(leitura, { nomeFornecedor: completa?.fornecedor?.nome, regra, categoriaHistorico: completa?.categoria?.id ?? null });
  const situacao = d.situacao as SituacaoFila;
  return {
    id: d.id, nome: d.nome, tipo: d.tipo, tamanho: d.tamanho, origem: d.origem, remetente: d.remetente, criadoEm: d.criadoEm.toISOString(),
    situacao, leitura, leituraErro: d.leituraErro,
    fornecedor: completa?.fornecedor ? { id: completa.fornecedor.id, nome: completa.fornecedor.nome } : null,
    regra: regra ? { id: regra.id, texto: regra.texto } : null,
    categoriaDe: !dados.categoriaId ? null : regra?.categoriaId ? "regra" : "historico",
    padroes: { competencia: leitura?.dataEmissao ?? null, centroCustoId: regra?.centroCustoId ?? null, contaBancariaId: contaPadrao },
    dados, duplicadas: situacao === "PENDENTE" ? completa?.duplicadas ?? [] : [], avisos: completa?.avisos ?? [],
    conta: d.contaPagar ? { id: d.contaPagar.id, numero: d.contaPagar.numero } : null,
    bloqueio: motivoNaoLancar({ situacao, ...dados }),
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

/** O arquivo da fila como anexo da conta (a mesma chave no armazenamento; sem ele, o conteúdo pendente) */
export const anexoDoDocumento = (
  empresaId: string, contaPagarId: string, criadoPorId: string | null,
  a: { nome: string; tipo: string; tamanho: number; conteudo: string; chaveArquivo: string | null; sha256: string; arquivoPendente: boolean },
): Prisma.ContaPagarAnexoUncheckedCreateInput => ({
  empresaId, contaPagarId, nome: a.nome, tipo: a.tipo, tamanho: a.tamanho, criadoPorId,
  conteudo: a.conteudo, chaveArquivo: a.chaveArquivo, sha256: a.chaveArquivo ? a.sha256 : null, arquivoPendente: a.arquivoPendente,
});

export interface ResultadoLancar { id: string; ok: boolean; contaId?: string; numero?: string; erro?: string }

/**
 * Lança um documento: os dados da tela (`ajuste`) por cima do que a leitura e a regra trouxeram. Recusa o que não
 * está Pendente e o que falta valor, vencimento ou descrição. Fornecedor fora da transação (a chave única recusada lá
 * dentro desfaria tudo); a linha é "pega" e a conta nasce na mesma transação.
 */
export async function lancarDocumento(empresaId: string, usuarioId: string | null, id: string, ajuste: Partial<DadosLancamento> & MaisCamposLancamento = {}, semFolha = false): Promise<ResultadoLancar> {
  const det = await detalheDoDocumento(empresaId, id, semFolha);
  if (!det) throw new ErroFila("Documento não encontrado.", 404);
  const dados: DadosLancamento = {
    descricao: (ajuste.descricao ?? det.dados.descricao).trim().slice(0, 500),
    valor: ajuste.valor !== undefined ? ajuste.valor : det.dados.valor,
    vencimento: ajuste.vencimento !== undefined ? ajuste.vencimento : det.dados.vencimento,
    categoriaId: ajuste.categoriaId !== undefined ? ajuste.categoriaId : det.dados.categoriaId,
  };
  const motivo = motivoNaoLancar({ situacao: det.situacao, ...dados });
  if (motivo) throw new ErroFila(motivo, 409);
  const regra = det.regra ? (await regrasDespesa(empresaId)).find((r) => r.id === det.regra!.id) ?? null : null;
  let categoriaId: string | null, centroCustoId: string | null, contaBancariaId: string | null | undefined;
  try {
    categoriaId = (await categoriaParaGravar(dados.categoriaId || null, empresaId, null, "DESPESA")).categoriaId ?? null;
    centroCustoId = (await centroCustoParaGravar(ajuste.centroCustoId !== undefined ? ajuste.centroCustoId || null : regra?.centroCustoId || null, empresaId)).centroCustoId ?? null;
    if (ajuste.contaBancariaId !== undefined) contaBancariaId = (await contaBancariaParaGravar(ajuste.contaBancariaId || null, empresaId)).contaBancariaId ?? null;
  } catch (e) {
    if (e instanceof ErroRefEmpresa) throw new ErroFila(e.message, 400);
    throw e;
  }
  // O fornecedor da regra vale quando o documento não trouxe o CNPJ
  const f = (await fornecedorDoDocumento(empresaId, det.leitura))
    ?? (regra?.fornecedorId ? await prisma.fornecedor.findFirst({ where: { id: regra.fornecedorId, empresaId }, select: { id: true, nome: true, documento: true, ...PADROES } }) : null);
  if (!categoriaId && f?.categoriaPadrao?.ativo) categoriaId = f.categoriaPadrao.id;
  // A categoria da pessoa, da regra, do histórico ou a padrão do fornecedor: folha só com a permissão
  if (semFolha && categoriaId && (await categoriasDeFolha(empresaId)).includes(categoriaId)) throw new ErroFila(MSG_FOLHA, 403);
  const arquivo = await prisma.documentoImportado.findFirst({ where: { id, empresaId }, select: { nome: true, tipo: true, tamanho: true, conteudo: true, chaveArquivo: true, sha256: true, arquivoPendente: true } });
  if (!arquivo) throw new ErroFila("Documento não encontrado.", 404);
  return prisma.$transaction(async (tx) => {
    const pegou = await tx.documentoImportado.updateMany({
      where: { id, empresaId, situacao: "PENDENTE" }, data: { situacao: "LANCADO", resolvidoEm: new Date(), resolvidoPorId: usuarioId },
    });
    if (pegou.count !== 1) throw new ErroFila("Este documento já virou conta a pagar.", 409);
    const conta = await criarDespesa(tx, {
      empresaId,
      entrada: {
        fornecedorId: f?.id ?? null, favorecido: f?.nome ?? det.leitura?.fornecedorNome?.trim() ?? "", fornecedorCnpj: f?.documento ?? det.leitura?.fornecedorDocumento ?? null,
        descricao: dados.descricao, valor: dados.valor!, dataVencimento: dados.vencimento, dataCompetencia: ajuste.competencia || (det.leitura?.dataEmissao ?? dados.vencimento), formaPagamento: ajuste.formaPagamento || null,
        contaBancariaId: contaBancariaId !== undefined ? contaBancariaId : await contaPadraoDaEmpresa(empresaId, tx), categoriaId, centroCustoId,
        observacao: `Importado de ${arquivo.nome}.`, criadoPorId: usuarioId,
      },
    });
    // O arquivo vira o anexo da conta (a mesma chave no armazenamento; sem ele, o conteúdo pendente)
    await tx.contaPagarAnexo.create({ data: anexoDoDocumento(empresaId, conta.id, usuarioId, arquivo) });
    await tx.documentoImportado.update({ where: { id }, data: { contaPagarId: conta.id } });
    return { id, ok: true, contaId: conta.id, numero: conta.numero };
  }, { timeout: 20_000, maxWait: 10_000 });
}

/** Lança vários (a revisão em lote): cada um com o que a leitura e a regra trouxeram; o que falha não para os outros */
export async function lancarEmLote(empresaId: string, usuarioId: string | null, ids: string[], semFolha = false): Promise<ResultadoLancar[]> {
  const unicos = [...new Set(ids)];
  if (!unicos.length) throw new ErroFila("Escolha pelo menos um documento.");
  if (unicos.length > MAX_LOTE) throw new ErroFila(`Escolha até ${MAX_LOTE} documentos por vez.`);
  const r: ResultadoLancar[] = [];
  for (const id of unicos) {
    try {
      r.push(await lancarDocumento(empresaId, usuarioId, id, {}, semFolha));
    } catch (e) {
      if (!(e instanceof ErroFila)) console.error("[importacoes] lançar em lote", e instanceof Error ? e.message : e);
      r.push({ id, ok: false, erro: e instanceof ErroFila ? e.message : "Não foi possível lançar agora." });
    }
  }
  return r;
}

/* ───────── Descartar e restaurar ───────── */

export async function descartar(empresaId: string, usuarioId: string | null, ids: string[]): Promise<number> {
  const unicos = [...new Set(ids)].slice(0, MAX_LOTE);
  if (!unicos.length) throw new ErroFila("Escolha pelo menos um documento.");
  return (await prisma.documentoImportado.updateMany({
    where: { id: { in: unicos }, empresaId, situacao: "PENDENTE" }, data: { situacao: "DESCARTADO", resolvidoEm: new Date(), resolvidoPorId: usuarioId },
  })).count;
}

export async function restaurar(empresaId: string, ids: string[]): Promise<number> {
  const unicos = [...new Set(ids)].slice(0, MAX_LOTE);
  if (!unicos.length) throw new ErroFila("Escolha pelo menos um documento.");
  return (await prisma.documentoImportado.updateMany({
    where: { id: { in: unicos }, empresaId, situacao: "DESCARTADO" }, data: { situacao: "PENDENTE", resolvidoEm: null, resolvidoPorId: null },
  })).count;
}

/** O arquivo do documento (para ver na tela e baixar): só da empresa */
export async function arquivoDoDocumento(empresaId: string, id: string, semFolha = false) {
  return prisma.documentoImportado.findFirst({ where: { id, empresaId, ...(await foraDaFolha(empresaId, semFolha)) }, select: { nome: true, tipo: true, tamanho: true, conteudo: true, chaveArquivo: true } });
}
