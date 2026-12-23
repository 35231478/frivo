/**
 * LGPD: a PRÉVIA dos prazos de guarda. Só LÊ (contagem, data e tamanho) e só quando o dono do Frivo abre a tela: não há
 * rotina agendada nem comando de exclusão. O teste reprova os dois.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { nomeColuna, nomeTabela } from "@/lib/exportacao/completa";
import { tabelasDoEncerramento } from "@/lib/encerramento/classificacao";
import { ASSUNTOS, assuntoDe, corteDoPrazo, prazosEmVigor, type Assunto, type Prazos } from "@/lib/guarda/regras";

const ID_CONFIG = "frivo";
/** Quantas contagens ao mesmo tempo: não toma as conexões do banco */
const JUNTAS = 4;

export async function lerPrazosDeGuarda(): Promise<Prazos> {
  return prazosEmVigor((await prisma.plataformaConfig.findUnique({ where: { id: ID_CONFIG }, select: { prazosGuarda: true } }))?.prazosGuarda);
}

export async function salvarPrazosDeGuarda(prazos: Partial<Record<Assunto, number>>, autorId: string) {
  const dados = { prazosGuarda: prazos as Prisma.InputJsonValue, atualizadoPorId: autorId };
  await prisma.plataformaConfig.upsert({ where: { id: ID_CONFIG }, create: { id: ID_CONFIG, ...dados }, update: dados });
}

/* ───────── a data de cada registro ───────── */

type Modelo = (typeof Prisma.dmmf.datamodel.models)[number];
type Campo = Modelo["fields"][number];
const MODELOS = new Map(Prisma.dmmf.datamodel.models.map((m) => [m.name, m]));
const campo = (m: Modelo, nome: string) => m.fields.find((f) => f.name === nome);
const col = (alias: string, m: Modelo, nome: string) => `${alias}."${nomeColuna(campo(m, nome)!)}"`;

/** A data do registro, quando não é criadoEm */
const DATA: Record<string, string> = {
  EmailLog: "enviadoEm", ContratoHistoricoStatus: "createdAt", TecnicoPosicao: "registradoEm", OsEquipamentoRemovido: "removidoEm", SyncOperacao: "processadoEm",
  ConversaLeitura: "lidoEm", ConversaLeituraCanal: "lidoEm", OsComentarioLeitura: "lidoEm", RespostaFormularioEquipamento: "respondidoEm", MedicaoNf: "emitidaEm",
  ChecklistDiario: "dia", AppMetrica: "registradoEm", NotaCompraDescarte: "dataEmissao", EmpresaEncerramento: "solicitadoEm", WhatsappLeitura: "atualizadoEm",
  OsFormularioEstado: "atualizadoEm", RotinaExecucao: "iniciadaEm", PedidoClienteLembrete: "enviadoEm", OrcamentoPrecoCusto: "atualizadoEm",
};

/**
 * Quando o prazo COMEÇA nos registros que ficam abertos. Aberto, em vigor ou sem data de fim = nulo: não vence. A criação
 * antiga não basta (contrato de 2015 ainda ativo, conta em aberto, colaborador na empresa).
 */
const INICIO: Record<string, (c: (nome: string) => string) => string> = {
  OrdemServico: (c) => `CASE WHEN ${c("status")}::text IN ('CONCLUIDA', 'CANCELADA') THEN COALESCE(${c("dataConclusao")}, ${c("atualizadoEm")}) END`,
  ContaReceber: (c) => `CASE WHEN ${c("status")}::text IN ('RECEBIDO', 'CANCELADO', 'PERDA', 'RENEGOCIADO') THEN GREATEST(${c("dataVencimento")}, ${c("dataRecebimento")}, ${c("canceladaEm")}, ${c("perdaEm")}) END`,
  ContaPagar: (c) => `CASE WHEN ${c("status")}::text IN ('PAGO_TOTAL', 'CANCELADO') THEN GREATEST(${c("dataVencimento")}, ${c("dataPagamento")}) END`,
  Contrato: (c) => `CASE WHEN ${c("status")}::text IN ('ENCERRADO', 'CANCELADO') THEN GREATEST(${c("dataFim")}, ${c("dataInicio")}) END`,
  Tecnico: (c) => `CASE WHEN NOT ${c("ativo")} THEN ${c("dataDemissao")} END`,
  Projeto: (c) => `CASE WHEN ${c("situacao")} IN ('ENTREGUE', 'CANCELADO', 'CANCELADA', 'CONCLUIDO', 'CONCLUIDA') OR NOT ${c("ativo")} THEN COALESCE(${c("dataEntrega")}, ${c("situacaoEm")}, ${c("atualizadoEm")}) END`,
  Licitacao: (c) => c("encerradaEm"),
  Pmoc: (c) => c("dataExpiracao"),
  Art: (c) => `COALESCE(${c("encerradaEm")}, ${c("termino")})`,
  LaudoQualidadeAr: (c) => c("validade"),
  NotaFiscal: (c) => `COALESCE(${c("autorizadaEm")}, ${c("criadoEm")})`,
  NotaFiscalProduto: (c) => `COALESCE(${c("autorizadaEm")}, ${c("criadoEm")})`,
  NotaCompra: (c) => `COALESCE(${c("dataEmissao")}, ${c("criadoEm")})`,
  NotaRecebida: (c) => `COALESCE(${c("dataEmissao")}, ${c("criadoEm")})`,
};
/** A quem a tabela se prende para saber se já fechou, na ordem */
const PRENDE: Partial<Record<Assunto, string[]>> = {
  OS: ["OrdemServico"], FOTOS: ["OrdemServico"], FINANCEIRO: ["ContaReceber", "ContaPagar"], FOLHA: ["Tecnico"], CONTRATOS: ["Contrato", "Projeto", "Licitacao"],
  TECNICA: ["Pmoc", "Art", "LaudoQualidadeAr"], NOTAS: ["NotaFiscal", "NotaFiscalProduto", "NotaCompra", "NotaRecebida"],
};

const pais = (m: Modelo) => m.fields.filter((f) => f.kind === "object" && !f.isList && f.relationFromFields?.length === 1);
const doPai = (alias: string, m: Modelo, f: Campo, expr: (alias: string, pai: Modelo) => string | null) => {
  const pai = MODELOS.get(f.type)!, p = `${alias}p`, e = expr(p, pai);
  return e && `(SELECT ${e} FROM "${nomeTabela(pai)}" ${p} WHERE ${col(p, pai, f.relationToFields![0])} = ${col(alias, m, f.relationFromFields![0])})`;
};

/** Desde quando o registro existe: a data dele ou a do pai (item → nota) */
function dataSql(alias: string, m: Modelo, vistos: string[] = []): string | null {
  const nome = DATA[m.name] ?? "criadoEm";
  if (campo(m, nome)) return col(alias, m, nome);
  for (const f of pais(m)) {
    if (!f.isRequired || f.type === "Empresa" || f.type === m.name || vistos.includes(f.type)) continue;
    const e = doPai(alias, m, f, (a, pai) => dataSql(a, pai, [...vistos, m.name]));
    if (e) return e;
  }
  return null;
}

/** De quando o prazo conta. Nulo = ainda em aberto (ou sem data conhecida): não vence. */
function inicioSql(alias: string, m: Modelo, assunto: Assunto, vistos: string[] = []): string | null {
  if (INICIO[m.name]) return INICIO[m.name]((n) => col(alias, m, n));
  const data = dataSql(alias, m);
  const presos = PRENDE[assunto] ?? [];
  const todos = pais(m).filter((f) => f.type !== m.name && !vistos.includes(f.type));
  // Direto no que abre e fecha (foto → OS)
  const raizes = presos.flatMap((r) => todos.filter((f) => f.type === r));
  // Ou pelo pai do mesmo assunto (resposta → atividade → OS)
  const mesmo = (f: Campo) => assuntoDe(f.type) === assunto || (assunto === "FOTOS" && assuntoDe(f.type) === "OS");
  const porPai = raizes.length ? raizes : todos.filter(mesmo).sort((a, b) => Number(b.isRequired) - Number(a.isRequired)).slice(0, 1);
  const partes = porPai.map((f) => ({ f, e: doPai(alias, m, f, (a, pai) => inicioSql(a, pai, assunto, [...vistos, m.name])) })).filter((x) => x.e);
  if (!partes.length) return data;
  // Preso a um registro aberto → nulo. Sem vínculo (a coluna vazia) → a própria data
  const casos = partes.map(({ f, e }) => `WHEN ${col(alias, m, f.relationFromFields![0])} IS NOT NULL THEN NULLIF(GREATEST(COALESCE(${e}, 'infinity'::timestamp), ${data ?? "NULL::timestamp"}), 'infinity'::timestamp)`).join(" ");
  return `CASE ${casos} ELSE ${data ?? "NULL::timestamp"} END`;
}

const TAMANHO = /^(tamanho(Bytes)?|arquivoTamanho|artArquivoTamanho|anexoTamanho|midiaTamanho)$/;

export interface ConsultaDaTabela { modelo: string; assunto: Assunto; sql: string; temData: boolean; vence: boolean }

/** Uma consulta por tabela: quanto há, desde quando e quanto já passou do corte ($2). Só SELECT. */
export function consultasDaPrevia(): ConsultaDaTabela[] {
  return tabelasDoEncerramento().map((t) => {
    const m = MODELOS.get(t.modelo)!, assunto = assuntoDe(t.modelo);
    const data = dataSql("t", m), inicio = assunto === "CADASTROS" ? null : inicioSql("t", m, assunto);
    const bytes = m.fields.filter((f) => TAMANHO.test(f.name)).map((f) => `COALESCE(sum(${col("t", m, f.name)}), 0)`).join(" + ") || "0";
    const arquivos = t.arquivos.map((c) => `count(NULLIF(t."${c}", ''))`).join(" + ") || "0";
    const vencidos = inicio ? `count(*) FILTER (WHERE (${inicio}) < $2::timestamp)` : "0";
    return {
      modelo: t.modelo, assunto, temData: !!data, vence: !!inicio,
      sql: `SELECT count(*)::int AS registros, (${arquivos})::int AS arquivos, (${bytes})::float8 AS bytes, min(${data ?? "NULL::timestamp"}) AS desde, (${vencidos})::int AS vencidos FROM "${t.tabela}" t WHERE ${t.condicao.replace(/^"/, 't."')}`,
    };
  });
}

export interface LinhaDaPrevia { assunto: Assunto; registros: number; arquivos: number; bytes: number; desde: string | null; vencidos: number }

/** O que a empresa guarda, por assunto, e o que venceria hoje com os prazos em vigor. Só lê. */
export async function previaDaGuarda(empresaId: string, prazos: Prazos, agora: Date = new Date()): Promise<LinhaDaPrevia[]> {
  const soma = new Map<Assunto, LinhaDaPrevia>(ASSUNTOS.map((a) => [a, { assunto: a, registros: 0, arquivos: 0, bytes: 0, desde: null, vencidos: 0 }]));
  const consultas = consultasDaPrevia();
  for (let i = 0; i < consultas.length; i += JUNTAS) {
    await Promise.all(consultas.slice(i, i + JUNTAS).map(async (c) => {
      const [r] = await prisma.$queryRawUnsafe<{ registros: number; arquivos: number; bytes: number; vencidos: number; desde: Date | null }[]>(c.sql, empresaId, ...(c.vence ? [corteDoPrazo(c.assunto, prazos[c.assunto], agora)] : []));
      const l = soma.get(c.assunto)!;
      l.registros += r.registros; l.arquivos += r.arquivos; l.bytes += r.bytes; l.vencidos += r.vencidos;
      const d = r.desde?.toISOString() ?? null;
      if (d && (!l.desde || d < l.desde)) l.desde = d;
    }));
  }
  return ASSUNTOS.map((a) => soma.get(a)!);
}

export const empresasDaGuarda = async () =>
  (await prisma.empresa.findMany({ select: { id: true, nome: true, nomeFantasia: true, ativo: true }, orderBy: { nome: "asc" } }))
    .map((e) => ({ id: e.id, nome: `${e.nomeFantasia || e.nome}${e.ativo ? "" : " (inativa)"}` }));
