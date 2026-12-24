/**
 * Fase 8 — QUANTO CUSTA CADA EMPRESA: a medição no banco e o painel do dono do Frivo (Admin › Assinaturas › Custos).
 *
 * Tudo por empresa e por mês de Brasília, numa consulta agrupada por fonte (não uma por empresa). A conta em si
 * (preço × quantidade, margem, aviso) mora em lib/custos/calculo.ts, sem banco; a lista do que custa, em itens.ts.
 */
import { prisma } from "@/lib/prisma";
import { painelDoDono } from "@/lib/assinatura/servidor";
import { registrarEvento } from "@/lib/assinatura/cupons-servidor";
import { LIMITE_MENSAL_PADRAO_USD, limitesDeTodas } from "@/lib/ia/limite-server";
import type { EstadoLimite } from "@/lib/ia/limite";
import {
  calcularCusto, calcularMargem, limitesDoMes, mesDeBrasilia, mesValido, ultimosMeses,
  type LinhaCusto, type Margem, type Medida, type Moeda, type ResultadoCusto,
} from "@/lib/custos/calculo";
import { ITENS, ORIGEM_EDITAL, PRECOS, PRECO_POR_CHAVE, PREFIXO_LER_DOCUMENTO, partesDosTokens, precosEmVigor, type ChaveItem, type Tokens } from "@/lib/custos/itens";

export class ErroCustos extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

/** A tabela nova ainda não existe (o SQL da Fase 8 não foi aplicado) */
export function faltaTabela(e: unknown): boolean {
  const err = e as { code?: string; message?: string; meta?: { message?: string } } | null;
  if (err?.code === "P2021") return true;
  const msg = `${err?.message ?? ""} ${err?.meta?.message ?? ""}`;
  return /(custos_frivo_precos|custos_frivo_config|uso_servicos_frivo).{0,40}does not exist|relation "(custos_frivo_precos|custos_frivo_config|uso_servicos_frivo)" does not exist/i.test(msg);
}

/* ───────────────────────── Armazenamento ───────────────────────── */

/**
 * Onde o tamanho de cada arquivo guardado fica gravado (tabela, coluna; e a data, quando não é criado_em). Ficam de fora o histórico do laudo (aponta
 * para arquivos que podem ser os mesmos do laudo) e os envios de relatório e do pacote do contador (o arquivo vai
 * no e-mail, não fica guardado). Fotos do equipamento, assinatura do técnico e foto de despesa não gravam tamanho.
 */
export const FONTES_ARQUIVO: [tabela: string, coluna: string, data?: string][] = [
  ["anexos_clientes", "tamanho"], ["anexos_contrato", "tamanho"], ["fotos_atendimento", "tamanho"],
  ["servicos_adicionais_fotos", "tamanho"], ["os_comentarios_fotos", "tamanho"], ["os_comentario_anexos", "tamanho"],
  ["orcamento_anexos", "tamanho"], ["orcamento_ia_documentos", "tamanho"], ["conta_receber_anexos", "tamanho"],
  ["conta_pagar_anexos", "tamanho"], ["fornecedor_anexos", "tamanho"], ["arts", "arquivo_tamanho"], ["art_itens", "arquivo_tamanho"],
  ["laudos_qualidade_ar", "arquivo_tamanho"], ["pmoc_ocorrencias", "anexo_tamanho"], ["anotacao_imagens", "tamanho"],
  ["projeto_documentos", "arquivo_tamanho"], ["whatsapp_mensagens", "midia_tamanho"], ["relatorio_pdfs", "tamanho"],
  ["relatorio_os_pdfs", "tamanho"], ["documentos_empresa", "arquivo_tamanho"], ["licitacoes", "arquivo_tamanho"],
  ["unidade_anexos", "tamanho"], ["produto_fotos", "tamanho"], ["transferencia_conta_anexos", "tamanho"], ["pedido_compra_anexos", "tamanho"],
  ["manuais_equipamento", "arquivo_tamanho"], ["documentos_importados", "tamanho"], ["exportacoes_dados_partes", "tamanho"],
  // O anexo excluído continua guardado (dá para desfazer) até a limpeza
  ["anexos_excluidos", "tamanho", "excluido_em"],
];

/**
 * Bytes guardados por empresa, de tudo o que foi criado antes de `ate`. Só entram as tabelas e colunas que existem
 * no banco: uma tabela cujo SQL ainda não foi aplicado fica de fora em vez de derrubar a soma inteira. O mesmo arquivo
 * apontado por duas tabelas (o documento importado que virou anexo da conta) tem a mesma chave e conta uma vez só.
 */
async function bytesPorEmpresa(ate: Date): Promise<Map<string, number>> {
  const existentes = await prisma.$queryRawUnsafe<{ t: string; c: string }[]>(
    `SELECT table_name AS t, column_name AS c FROM information_schema.columns WHERE table_schema = current_schema()`);
  const tem = new Set(existentes.map((e) => `${e.t}.${e.c}`));
  const ok = (t: string, ...cols: string[]) => cols.every((c) => tem.has(`${t}.${c}`));
  /** O que identifica o arquivo: a chave no armazenamento ou, sem ela (bytes no banco), a própria linha */
  const chave = (t: string, a: string) => (ok(t, "chave_arquivo") ? `COALESCE(${a}.chave_arquivo, '${t}:' || ${a}.id)` : `'${t}:' || ${a}.id`);
  const partes = FONTES_ARQUIVO.filter(([t, c, data = "criado_em"]) => ok(t, c, "empresa_id", data)).map(([t, c, data = "criado_em"]) =>
    // As outras linhas do mesmo documento importado repetem o arquivo da primeira
    `SELECT f.empresa_id, ${chave(t, "f")} AS k, COALESCE(f."${c}", 0)::bigint AS b FROM "${t}" f WHERE f.${data} < $1${t === "documentos_importados" && ok(t, "documento_origem_id") ? " AND f.documento_origem_id IS NULL" : ""}`);
  // Os dois que chegam à empresa por outra tabela
  if (ok("os_anexos", "tamanho", "ordem_servico_id", "criado_em") && ok("ordens_servico", "id", "empresa_id"))
    partes.push(`SELECT o.empresa_id, ${chave("os_anexos", "a")} AS k, COALESCE(a.tamanho, 0)::bigint AS b FROM "os_anexos" a JOIN "ordens_servico" o ON o.id = a.ordem_servico_id WHERE a.criado_em < $1`);
  if (ok("colaborador_documentos", "tamanho", "colaborador_id", "criado_em") && ok("tecnicos", "id", "empresa_id"))
    partes.push(`SELECT t.empresa_id, ${chave("colaborador_documentos", "d")} AS k, COALESCE(d.tamanho, 0)::bigint AS b FROM "colaborador_documentos" d JOIN "tecnicos" t ON t.id = d.colaborador_id WHERE d.criado_em < $1`);
  if (!partes.length) return new Map();
  const sql = `SELECT empresa_id, SUM(b)::text AS bytes FROM (SELECT empresa_id, k, MAX(b) AS b FROM (${partes.join(" UNION ALL ")}) x GROUP BY empresa_id, k) y GROUP BY empresa_id`;
  const linhas = await prisma.$queryRawUnsafe<{ empresa_id: string; bytes: string }[]>(sql, ate);
  return new Map(linhas.map((l) => [l.empresa_id, Number(l.bytes)]));
}

/* ───────────────────────── A medição do mês ───────────────────────── */

const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const GB = 1024 ** 3;

interface UsoIa { usos: number; tokens: Tokens }
const somaIa = (a: UsoIa | undefined, b: UsoIa): UsoIa => a
  ? { usos: a.usos + b.usos, tokens: { entrada: a.tokens.entrada + b.tokens.entrada, saida: a.tokens.saida + b.tokens.saida, cacheLeitura: a.tokens.cacheLeitura + b.tokens.cacheLeitura, cacheEscrita: a.tokens.cacheEscrita + b.tokens.cacheEscrita } }
  : b;

export interface MedicaoBruta {
  ia: Map<string, UsoIa>;
  leitura: Map<string, UsoIa>;
  /** A leitura do edital (Licitações): o PDF inteiro vai ao modelo */
  edital: Map<string, UsoIa>;
  bytes: Map<string, number>;
  emailFrivo: Map<string, number>;
  emailEmpresa: Map<string, number>;
  whatsapp: Map<string, number>;
  notas: Map<string, number>;
  notasRecebidas: Map<string, number>;
  /** Empresas ativas: o banco se divide entre elas */
  ativas: number;
  /** As tabelas da Fase 8 ainda não existem */
  faltaSql: boolean;
}

/** Contagem por empresa numa tabela, no mês (SQL fixo: só nomes desta lista, nada vindo de fora) */
async function contarPorEmpresa(sql: string, de: Date, ate: Date): Promise<Map<string, number>> {
  const linhas = await prisma.$queryRawUnsafe<{ empresa_id: string; total: string }[]>(sql, de, ate);
  return new Map(linhas.map((l) => [l.empresa_id, Number(l.total)]));
}

type LinhaTokens = { empresa_id: string; usos: string; e: string | null; s: string | null; cl: string | null; ce: string | null };
const tokensDaLinha = (l: LinhaTokens): UsoIa => ({ usos: Number(l.usos), tokens: { entrada: n(l.e), saida: n(l.s), cacheLeitura: n(l.cl), cacheEscrita: n(l.ce) } });

/**
 * Usos da IA e tokens por empresa no mês, em três itens que não se somam duas vezes: a leitura do edital (origem
 * "licitacao-edital"), o "Ler documento" da despesa (pelo começo da pergunta) e o resto (a Frivo IA)
 */
async function iaPorEmpresa(de: Date, ate: Date): Promise<Record<"ia" | "leitura" | "edital", Map<string, UsoIa>>> {
  const sql = `SELECT empresa_id,
      CASE WHEN COALESCE(origem, '') = $3 THEN 'edital' WHEN starts_with(COALESCE(pergunta, ''), $4) THEN 'leitura' ELSE 'ia' END AS item,
      COUNT(*)::text AS usos, SUM(tokens_entrada)::text AS e, SUM(tokens_saida)::text AS s,
      SUM(tokens_cache_leitura)::text AS cl, SUM(tokens_cache_escrita)::text AS ce
    FROM "ia_uso" WHERE criado_em >= $1 AND criado_em < $2 GROUP BY 1, 2`;
  const linhas = await prisma.$queryRawUnsafe<(LinhaTokens & { item: "ia" | "leitura" | "edital" })[]>(sql, de, ate, ORIGEM_EDITAL, PREFIXO_LER_DOCUMENTO);
  const r = { ia: new Map<string, UsoIa>(), leitura: new Map<string, UsoIa>(), edital: new Map<string, UsoIa>() };
  for (const l of linhas) r[l.item].set(l.empresa_id, tokensDaLinha(l));
  return r;
}

/** Tudo o que dá para medir no mês, por empresa */
export async function medirMes(mes: string): Promise<MedicaoBruta> {
  const { de, ate } = limitesDoMes(mes);
  const contar = (tabela: string, data: string, filtro: string) =>
    contarPorEmpresa(`SELECT empresa_id, COUNT(*)::text AS total FROM "${tabela}" WHERE ${data} >= $1 AND ${data} < $2 AND ${filtro} GROUP BY empresa_id`, de, ate);
  const [{ ia, leitura, edital }, bytes, emailEmpresa, whatsapp, notas, notasRecebidas, ativas] = await Promise.all([
    iaPorEmpresa(de, ate),
    bytesPorEmpresa(ate),
    contar("email_logs", "enviado_em", `status = 'ENVIADO'`),
    contar("whatsapp_mensagens", "criado_em", `direcao = 'SAIDA'`),
    // A NFS-e e a NF-e de produto: as duas saem pelo PlugNotas do Frivo
    Promise.all(["notas_fiscais", "notas_fiscais_produto"].map((t) => contar(t, "criado_em", `ambiente = 'PRODUCAO'`))).then(([nfse, nfe]) => {
      for (const [e, q] of nfe) nfse.set(e, (nfse.get(e) ?? 0) + q);
      return nfse;
    }),
    contar("notas_recebidas", "criado_em", `ambiente = 'PRODUCAO'`),
    prisma.empresa.count({ where: { ativo: true } }),
  ]);

  // O que só a Fase 8 grava: sem a tabela, o resto do painel segue
  const emailFrivo = new Map<string, number>();
  let faltaSql = false;
  try {
    const usos = await prisma.$queryRawUnsafe<(LinhaTokens & { item: string; qtd: string })[]>(
      `SELECT empresa_id, item, COUNT(*)::text AS usos, SUM(quantidade)::text AS qtd, SUM(tokens_entrada)::text AS e, SUM(tokens_saida)::text AS s,
        SUM(tokens_cache_leitura)::text AS cl, SUM(tokens_cache_escrita)::text AS ce
        FROM "uso_servicos_frivo" WHERE criado_em >= $1 AND criado_em < $2 GROUP BY empresa_id, item`, de, ate);
    for (const u of usos) {
      if (u.item === "leitura-foto") leitura.set(u.empresa_id, somaIa(leitura.get(u.empresa_id), tokensDaLinha(u)));
      else if (u.item === "email-frivo") emailFrivo.set(u.empresa_id, (emailFrivo.get(u.empresa_id) ?? 0) + n(u.qtd));
    }
  } catch (e) {
    if (!faltaTabela(e)) throw e;
    faltaSql = true;
  }
  return { ia, leitura, edital, bytes, emailFrivo, emailEmpresa, whatsapp, notas, notasRecebidas, ativas, faltaSql };
}

/** As medidas de uma empresa, na ordem de ITENS */
export function medidasDaEmpresa(m: MedicaoBruta, empresaId: string, ativa: boolean): Medida[] {
  const ia = m.ia.get(empresaId), leitura = m.leitura.get(empresaId), edital = m.edital.get(empresaId);
  const gb = (m.bytes.get(empresaId) ?? 0) / GB;
  const porItem: Record<ChaveItem, Medida> = {
    ia: { item: "ia", quantidade: ia?.usos ?? 0, partes: ia ? partesDosTokens(ia.tokens) : [] },
    leitura: { item: "leitura", quantidade: leitura?.usos ?? 0, partes: leitura ? partesDosTokens(leitura.tokens) : [] },
    transcricao: { item: "transcricao", quantidade: null, fora: "gratis", partes: [] },
    edital: { item: "edital", quantidade: edital?.usos ?? 0, partes: edital ? partesDosTokens(edital.tokens) : [] },
    armazenamento: { item: "armazenamento", quantidade: Math.round(gb * 1000) / 1000, partes: [{ preco: "armazenamento-gb", quantidade: gb }] },
    "email-frivo": { item: "email-frivo", quantidade: m.faltaSql ? null : m.emailFrivo.get(empresaId) ?? 0, partes: [{ preco: "email-frivo", quantidade: m.emailFrivo.get(empresaId) ?? 0 }] },
    "email-empresa": { item: "email-empresa", quantidade: m.emailEmpresa.get(empresaId) ?? 0, fora: "empresa", partes: [] },
    whatsapp: { item: "whatsapp", quantidade: m.whatsapp.get(empresaId) ?? 0, fora: "empresa", partes: [] },
    notas: { item: "notas", quantidade: m.notas.get(empresaId) ?? 0, partes: [{ preco: "nota-enviada", quantidade: m.notas.get(empresaId) ?? 0 }] },
    "notas-recebidas": { item: "notas-recebidas", quantidade: m.notasRecebidas.get(empresaId) ?? 0, partes: [{ preco: "nota-recebida", quantidade: m.notasRecebidas.get(empresaId) ?? 0 }] },
    consultas: { item: "consultas", quantidade: null, fora: "gratis", partes: [] },
    // O plano do banco é um valor por mês: cada empresa ativa leva uma parte igual
    banco: { item: "banco", quantidade: ativa && m.ativas > 0 ? 1 / m.ativas : 0, partes: [{ preco: "banco-mes", quantidade: ativa && m.ativas > 0 ? 1 / m.ativas : 0 }] },
  };
  return ITENS.map((i) => porItem[i.chave]);
}

/* ───────────────────────── Preços e configuração ───────────────────────── */

export interface PrecoTela {
  chave: string; nome: string; unidade: string; moeda: Moeda;
  /** null = A definir */
  valor: number | null;
  fonte: string | null;
  /** O valor ainda é o de partida (o dono não salvou) */
  dePartida: boolean;
  atualizadoEm: string | null;
}

export interface ConfigTela { cotacaoDolar: number | null; limiteParte: number | null }

async function lerPrecosSalvos() {
  try {
    const rows = await prisma.custoFrivoPreco.findMany();
    return { rows: rows.map((r) => ({ item: r.item, valor: r.valor === null ? null : Number(r.valor), moeda: r.moeda, fonte: r.fonte, atualizadoEm: r.atualizadoEm })), faltaSql: false };
  } catch (e) {
    if (!faltaTabela(e)) throw e;
    return { rows: [], faltaSql: true };
  }
}

async function lerConfig(): Promise<ConfigTela & { faltaSql: boolean }> {
  try {
    const c = await prisma.custoFrivoConfig.findUnique({ where: { id: 1 } });
    return { cotacaoDolar: c?.cotacaoDolar == null ? null : Number(c.cotacaoDolar), limiteParte: c?.limiteParte == null ? null : Number(c.limiteParte), faltaSql: false };
  } catch (e) {
    if (!faltaTabela(e)) throw e;
    return { cotacaoDolar: null, limiteParte: null, faltaSql: true };
  }
}

function precosDaTela(salvos: Awaited<ReturnType<typeof lerPrecosSalvos>>["rows"]): PrecoTela[] {
  const porChave = new Map(salvos.map((s) => [s.item, s]));
  return PRECOS.map((d) => {
    const s = porChave.get(d.chave);
    return s
      ? { chave: d.chave, nome: d.nome, unidade: d.unidade, moeda: s.moeda === "BRL" ? "BRL" : "USD", valor: s.valor, fonte: s.fonte, dePartida: false, atualizadoEm: s.atualizadoEm.toISOString() }
      : { chave: d.chave, nome: d.nome, unidade: d.unidade, moeda: d.moeda, valor: d.padrao, fonte: d.fontePadrao, dePartida: true, atualizadoEm: null };
  });
}

/** Número digitado na tela ("1.234,56", "0,2", "5.5") → número; vazio → null; inválido → NaN */
export function numeroDoTexto(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : NaN;
  const s = String(v).trim().replace(/\s/g, "");
  if (!s) return null;
  const normal = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
  return /^\d+(\.\d+)?$/.test(normal) ? Number(normal) : NaN;
}

export type ErrosPreco = Partial<Record<"valor" | "moeda" | "fonte", string>>;

/** Confere o preço digitado. Valor preenchido pede a fonte: no painel não entra preço inventado. */
export function lerPreco(corpo: { valor?: unknown; moeda?: unknown; fonte?: unknown }): { ok: true; valor: number | null; moeda: Moeda; fonte: string | null } | { ok: false; erros: ErrosPreco } {
  const erros: ErrosPreco = {};
  const valor = numeroDoTexto(corpo.valor);
  if (Number.isNaN(valor) || (valor !== null && valor < 0)) erros.valor = "Informe um número igual ou maior que zero.";
  else if (valor !== null && valor > 1_000_000) erros.valor = "Valor alto demais para um preço por unidade.";
  const moeda = corpo.moeda === "BRL" || corpo.moeda === "USD" ? corpo.moeda : null;
  if (!moeda) erros.moeda = "Escolha real ou dólar.";
  const fonte = typeof corpo.fonte === "string" ? corpo.fonte.trim().slice(0, 300) : "";
  if (valor !== null && !Number.isNaN(valor) && !fonte) erros.fonte = "Informe de onde veio o preço.";
  if (Object.keys(erros).length) return { ok: false, erros };
  return { ok: true, valor: valor as number | null, moeda: moeda!, fonte: fonte || null };
}

export async function salvarPreco(chave: string, corpo: Record<string, unknown>, autor: string | null) {
  if (!PRECO_POR_CHAVE.has(chave)) throw new ErroCustos("Item não encontrado. Atualize a página.", 404);
  const lido = lerPreco(corpo);
  if (!lido.ok) return lido;
  try {
    await prisma.custoFrivoPreco.upsert({
      where: { item: chave },
      create: { item: chave, valor: lido.valor, moeda: lido.moeda, fonte: lido.fonte, atualizadoPor: autor },
      update: { valor: lido.valor, moeda: lido.moeda, fonte: lido.fonte, atualizadoPor: autor },
    });
  } catch (e) {
    if (faltaTabela(e)) throw new ErroCustos(MSG_FALTA_SQL, 503);
    throw e;
  }
  return { ok: true as const };
}

export type ErrosConfig = Partial<Record<"cotacaoDolar" | "limitePct", string>>;

/** A cotação do dólar (R$) e o aviso em % da mensalidade (1 a 100); vazio = A definir */
export function lerConfigDigitada(corpo: { cotacaoDolar?: unknown; limitePct?: unknown }): { ok: true; cotacaoDolar: number | null; limiteParte: number | null } | { ok: false; erros: ErrosConfig } {
  const erros: ErrosConfig = {};
  const cot = numeroDoTexto(corpo.cotacaoDolar);
  if (Number.isNaN(cot) || (cot !== null && (cot <= 0 || cot > 100))) erros.cotacaoDolar = "Informe a cotação em reais, maior que zero.";
  const pct = numeroDoTexto(corpo.limitePct);
  if (Number.isNaN(pct) || (pct !== null && (pct <= 0 || pct > 100))) erros.limitePct = "Informe de 1 a 100.";
  if (Object.keys(erros).length) return { ok: false, erros };
  return { ok: true, cotacaoDolar: cot as number | null, limiteParte: pct === null ? null : Math.round((pct as number) * 100) / 10_000 };
}

export async function salvarConfig(corpo: Record<string, unknown>, autor: string | null) {
  const lido = lerConfigDigitada(corpo);
  if (!lido.ok) return lido;
  try {
    await prisma.custoFrivoConfig.upsert({
      where: { id: 1 },
      create: { id: 1, cotacaoDolar: lido.cotacaoDolar, limiteParte: lido.limiteParte, atualizadoPor: autor },
      update: { cotacaoDolar: lido.cotacaoDolar, limiteParte: lido.limiteParte, atualizadoPor: autor },
    });
  } catch (e) {
    if (faltaTabela(e)) throw new ErroCustos(MSG_FALTA_SQL, 503);
    throw e;
  }
  return { ok: true as const };
}

/** O limite de gasto da IA de uma empresa, em US$ por mês; vazio = o padrão do sistema; zero = a IA não gasta */
export async function salvarLimiteIa(empresaId: string, corpo: Record<string, unknown>, autor: string | null) {
  const valor = numeroDoTexto(corpo.valor);
  if (Number.isNaN(valor) || (valor !== null && (valor < 0 || valor > 10_000))) return { ok: false as const, erros: { valor: "Informe de 0 a 10.000." } };
  if (!(await prisma.empresa.findUnique({ where: { id: empresaId }, select: { id: true } }))) throw new ErroCustos("Empresa não encontrada. Atualize a página.", 404);
  const dados = { iaLimiteMensalUsd: valor === null ? null : Math.round(valor * 100) / 100 };
  await prisma.configuracao.upsert({ where: { empresaId }, create: { empresaId, ...dados }, update: dados });
  const texto = (dados.iaLimiteMensalUsd ?? LIMITE_MENSAL_PADRAO_USD).toFixed(2).replace(".", ",");
  await registrarEvento(prisma, empresaId, "LIMITE_IA", `Limite da Frivo IA: US$ ${texto} por mês${valor === null ? " (padrão)" : ""}.`, autor);
  return { ok: true as const };
}

export const MSG_FALTA_SQL = "Falta aplicar o SQL dos custos (2027-07-02_custos_por_empresa.sql) para salvar.";

/* ───────────────────────── O painel ───────────────────────── */

export interface LinhaCustos {
  empresaId: string; nome: string; ativa: boolean; rotulo: string; planoNome: string | null;
  /** A mensalidade que entra (pagante); 0 no teste, isenta ou sem assinatura */
  receita: number;
  /** A base do aviso: a mensalidade de quem paga ou o valor do plano no teste; null sem base */
  mensalidade: number | null;
  custo: ResultadoCusto;
  margem: Margem;
  itens: LinhaCusto[];
  /** O gasto com a IA contra o limite da empresa; só no mês corrente */
  limiteIa: EstadoLimite | null;
}

export interface PainelCustos {
  mes: string; meses: string[];
  faltaSql: boolean;
  config: ConfigTela;
  precos: PrecoTela[];
  linhas: LinhaCustos[];
  totais: { custo: number; receita: number; margem: number; parcial: boolean; dolares: number; avisos: number; precosADefinir: number };
}

export async function painelCustos(mesPedido: unknown, agora: Date = new Date()): Promise<PainelCustos> {
  const meses = ultimosMeses(agora, 6);
  const mes = mesValido(mesPedido) ? mesPedido : mesDeBrasilia(agora);
  const [dono, medicao, salvos, config] = await Promise.all([painelDoDono(agora), medirMes(mes), lerPrecosSalvos(), lerConfig()]);
  const limites = mes === mesDeBrasilia(agora) ? await limitesDeTodas(dono.linhas.map((l) => l.empresaId), agora) : null;
  const precos = precosEmVigor(salvos.rows);
  const valorDoPlano = new Map(dono.planos.map((p) => [p.id, p.valorCentavos]));
  const linhas: LinhaCustos[] = dono.linhas.map((l) => {
    // Receita: a mesma regra do "Receita por mês" do painel (assinou e está em dia ou em atraso)
    const pagante = !!l.formaPagamento && (l.fase === "EM_DIA" || l.fase === "CARENCIA" || l.fase === "LEITURA");
    const receita = pagante ? (l.valorCentavos ?? 0) / 100 : 0;
    const planoCentavos = l.planoId ? valorDoPlano.get(l.planoId) ?? null : null;
    const mensalidade = pagante ? receita : l.fase === "TESTE" && planoCentavos ? planoCentavos / 100 : null;
    const custo = calcularCusto(medidasDaEmpresa(medicao, l.empresaId, l.ativa), precos, config.cotacaoDolar);
    return {
      empresaId: l.empresaId, nome: l.nome, ativa: l.ativa, rotulo: l.rotulo, planoNome: l.planoNome,
      receita, mensalidade, custo, margem: calcularMargem(receita, custo.totalReais, mensalidade, config.limiteParte, custo.parcial), itens: custo.linhas,
      limiteIa: limites?.get(l.empresaId) ?? null,
    };
  });
  linhas.sort((a, b) => Number(b.margem.aviso) - Number(a.margem.aviso) || b.custo.totalReais - a.custo.totalReais || b.custo.totalDolares - a.custo.totalDolares || a.nome.localeCompare(b.nome, "pt-BR"));
  const r2 = (x: number) => Math.round(x * 100) / 100;
  const custoTotal = linhas.reduce((s, l) => s + l.custo.totalReais, 0);
  const receitaTotal = linhas.reduce((s, l) => s + l.receita, 0);
  const precosTela = precosDaTela(salvos.rows);
  return {
    mes, meses: meses.includes(mes) ? meses : [mes, ...meses],
    faltaSql: medicao.faltaSql || salvos.faltaSql || config.faltaSql,
    config: { cotacaoDolar: config.cotacaoDolar, limiteParte: config.limiteParte },
    precos: precosTela,
    linhas,
    totais: {
      custo: r2(custoTotal), receita: r2(receitaTotal), margem: r2(receitaTotal - custoTotal),
      parcial: linhas.some((l) => l.custo.parcial), dolares: Math.round(linhas.reduce((s, l) => s + l.custo.totalDolares, 0) * 10_000) / 10_000,
      avisos: linhas.filter((l) => l.margem.aviso).length,
      precosADefinir: precosTela.filter((p) => p.valor === null).length,
    },
  };
}

