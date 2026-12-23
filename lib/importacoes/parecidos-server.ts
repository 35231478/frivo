/**
 * IMPORTAÇÕES (auditoria de 23/12, linha 255) — os lançamentos que já existem e parecem ser o documento da fila: o
 * "Encontramos" da tela e a lista do Pesquisar lançamento. Só leitura, só da empresa. Conta de folha fica de fora para quem
 * não tem a permissão Folha (e do Encontramos, sempre: documento de fora não é folha).
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { STATUS_PAGAR_ABERTA, STATUS_RECEBER_ABERTA } from "@/lib/financeiro/conciliacao-server";
import { condicoesDaFolha } from "@/lib/financeiro/sigilo-folha-server";
import { BUSCA_SEM_ACENTO, idsSemAcento } from "@/lib/busca-sem-acento";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { chaveDiaCivil } from "@/lib/fuso";
import type { TipoLancamentoFila } from "@/lib/importacoes/lancamentos";

export type MotivoParecido = "chave" | "boleto" | "numero" | "valor" | "busca";

export interface LancamentoParecido {
  id: string;
  tipo: TipoLancamentoFila;
  numero: string;
  descricao: string;
  /** Fornecedor ou cliente; "" = sem */
  nome: string;
  valor: number;
  emAberto: number;
  vencimento: string | null;
  motivo: MotivoParecido;
}

const dia = (d: Date | null) => (d ? chaveDiaCivil(d) : null);
const reais = (n: number) => Math.round(n * 100) / 100;
/** O vencimento lido e o do lançamento podem diferir: até 10 dias com o mesmo fornecedor ou cliente; sem ele, até 3 */
export const DIAS_PARECIDO = 10;
const DIAS_SEM_CADASTRO = 3;
const MAX_PARECIDOS = 3;
const TETO_BUSCA = 50;

const SELECT_PAGAR = {
  id: true, numero: true, descricao: true, fornecedor: true, valorTotal: true, saldoRestante: true, dataVencimento: true, status: true,
  fornecedorCadastro: { select: { nome: true } },
} as const;
const SELECT_RECEBER = {
  id: true, numero: true, descricao: true, valor: true, valorRecebido: true, dataVencimento: true, status: true,
  cliente: { select: { nome: true, nomeFantasia: true } },
} as const;
type LinhaPagar = Prisma.ContaPagarGetPayload<{ select: typeof SELECT_PAGAR }>;
type LinhaReceber = Prisma.ContaReceberGetPayload<{ select: typeof SELECT_RECEBER }>;

const daPagar = (c: LinhaPagar, motivo: MotivoParecido): LancamentoParecido => ({
  id: c.id, tipo: "DESPESA", numero: c.numero, descricao: c.descricao, nome: c.fornecedorCadastro?.nome ?? c.fornecedor ?? "",
  valor: Number(c.valorTotal), emAberto: Number(c.saldoRestante), vencimento: dia(c.dataVencimento), motivo,
});
const daReceber = (c: LinhaReceber, motivo: MotivoParecido): LancamentoParecido => ({
  id: c.id, tipo: "RECEITA", numero: c.numero, descricao: c.descricao, nome: c.cliente ? nomeExibido(c.cliente) : "",
  valor: Number(c.valor), emAberto: (STATUS_RECEBER_ABERTA as readonly string[]).includes(c.status) ? reais(Math.max(0, Number(c.valor) - Number(c.valorRecebido))) : 0,
  vencimento: dia(c.dataVencimento), motivo,
});

/** O vencimento ± dias, com um dia de folga para o fuso */
function faixaDoVencimento(vencimento: string, dias: number) {
  const meio = new Date(`${vencimento}T12:00:00Z`).getTime(), UM_DIA = 86_400_000;
  return { gte: new Date(meio - (dias + 1) * UM_DIA), lte: new Date(meio + (dias + 1) * UM_DIA) };
}

/**
 * "Encontramos": os que a leitura já reconheceu (a mesma chave, boleto ou número: `certos`) e, depois, os em aberto de
 * mesmo valor, do mesmo fornecedor ou cliente, com vencimento perto. No máximo 3.
 */
export async function parecidos(empresaId: string, p: {
  tipo: TipoLancamentoFila; contraparteId: string | null; valor: number | null; vencimento: string | null;
  certos: { id: string; motivo: MotivoParecido }[];
}): Promise<LancamentoParecido[]> {
  const ids = p.certos.map((c) => c.id);
  const porValor = p.valor != null && p.valor > 0 && (p.contraparteId || p.vencimento);
  if (!ids.length && !porValor) return [];
  const vencimento = p.vencimento ? { dataVencimento: faixaDoVencimento(p.vencimento, p.contraparteId ? DIAS_PARECIDO : DIAS_SEM_CADASTRO) } : {};
  const motivoDe = (id: string) => p.certos.find((c) => c.id === id)?.motivo ?? "valor";
  let achados: LancamentoParecido[];
  if (p.tipo === "RECEITA") {
    const cs = await prisma.contaReceber.findMany({
      where: {
        empresaId, excluidaEm: null,
        OR: [
          ...(ids.length ? [{ id: { in: ids } }] : []),
          ...(porValor ? [{ status: { in: [...STATUS_RECEBER_ABERTA] }, valor: p.valor!, ...(p.contraparteId && { clienteId: p.contraparteId }), ...vencimento }] : []),
        ],
      },
      select: SELECT_RECEBER, orderBy: { dataVencimento: "asc" }, take: 9,
    });
    achados = cs.map((c) => daReceber(c, motivoDe(c.id)));
  } else {
    const { semFolha } = await condicoesDaFolha(empresaId);
    const cs = await prisma.contaPagar.findMany({
      where: {
        empresaId, AND: [semFolha],
        OR: [
          ...(ids.length ? [{ id: { in: ids } }] : []),
          ...(porValor ? [{
            status: { in: [...STATUS_PAGAR_ABERTA] }, OR: [{ valorTotal: p.valor! }, { saldoRestante: p.valor! }],
            ...(p.contraparteId && { fornecedorId: p.contraparteId }), ...vencimento,
          }] : []),
        ],
      },
      select: SELECT_PAGAR, orderBy: { dataVencimento: "asc" }, take: 9,
    });
    achados = cs.map((c) => daPagar(c, motivoDe(c.id)));
  }
  const peso = (l: LancamentoParecido) => (l.motivo === "valor" ? 1 : 0);
  return achados.sort((a, b) => peso(a) - peso(b)).slice(0, MAX_PARECIDOS);
}

export type SituacaoBusca = "TODAS" | "ABERTAS" | "BAIXADAS";
export interface FiltroBuscaDocumento {
  tipo: TipoLancamentoFila;
  q?: string | null;
  situacao?: SituacaoBusca;
  /** O valor lido: os de mesmo valor vêm primeiro */
  valor?: number | null;
}

/**
 * Pesquisar lançamento de um documento: as receitas ou as despesas da empresa, em aberto ou já baixadas, pela descrição, pelo
 * fornecedor ou cliente e pelo número. Os de mesmo valor primeiro, depois os de vencimento mais novo. Até 50; `total` diz
 * quantas são.
 */
export async function buscarParaDocumento(empresaId: string, f: FiltroBuscaDocumento, semFolha: boolean): Promise<{ total: number; lancamentos: LancamentoParecido[] }> {
  const q = f.q?.trim().slice(0, 100) || null, situacao = f.situacao ?? "TODAS";
  const contem = q ? { contains: q, mode: "insensitive" as const } : null;
  if (f.tipo === "RECEITA") {
    const [porDescricao, clientes] = q ? await Promise.all([idsSemAcento("ContaReceber", ["descricao"], empresaId, q), BUSCA_SEM_ACENTO.clientes(empresaId, q)]) : [[], []];
    const where: Prisma.ContaReceberWhereInput = {
      empresaId, excluidaEm: null,
      status: situacao === "ABERTAS" ? { in: [...STATUS_RECEBER_ABERTA] } : situacao === "BAIXADAS" ? "RECEBIDO" : { notIn: ["CANCELADO", "PARCELADO", "RENEGOCIADO"] },
      ...(contem && { OR: [
        { descricao: contem }, { numero: contem }, { codigoReferencia: contem }, { cliente: { OR: [{ nome: contem }, { nomeFantasia: contem }, ...clientes] } },
        ...(porDescricao.length ? [{ id: { in: porDescricao } }] : []),
      ] }),
    };
    const ler = (extra: Prisma.ContaReceberWhereInput) => prisma.contaReceber.findMany({ where: { AND: [where, extra] }, select: SELECT_RECEBER, orderBy: { dataVencimento: "desc" }, take: TETO_BUSCA });
    const [total, iguais, demais] = await Promise.all([prisma.contaReceber.count({ where }), f.valor ? ler({ valor: f.valor }) : [], ler({})]);
    return { total, lancamentos: juntar(iguais, demais).map((c) => daReceber(c, "busca")) };
  }
  const [porTexto, fornecedores] = q ? await Promise.all([idsSemAcento("ContaPagar", ["descricao", "fornecedor"], empresaId, q), idsSemAcento("Fornecedor", ["nome"], empresaId, q)]) : [[], []];
  const where: Prisma.ContaPagarWhereInput = {
    empresaId, ...(semFolha && { AND: [(await condicoesDaFolha(empresaId)).semFolha] }),
    status: situacao === "ABERTAS" ? { in: [...STATUS_PAGAR_ABERTA] } : situacao === "BAIXADAS" ? "PAGO_TOTAL" : { not: "CANCELADO" },
    ...(contem && { OR: [
      { descricao: contem }, { numero: contem }, { codigoReferencia: contem }, { fornecedor: contem }, { fornecedorCadastro: { nome: contem } },
      ...(fornecedores.length ? [{ fornecedorId: { in: fornecedores } }] : []), ...(porTexto.length ? [{ id: { in: porTexto } }] : []),
    ] }),
  };
  const ler = (extra: Prisma.ContaPagarWhereInput) => prisma.contaPagar.findMany({ where: { AND: [where, extra] }, select: SELECT_PAGAR, orderBy: { dataVencimento: "desc" }, take: TETO_BUSCA });
  const [total, iguais, demais] = await Promise.all([prisma.contaPagar.count({ where }), f.valor ? ler({ OR: [{ valorTotal: f.valor }, { saldoRestante: f.valor }] }) : [], ler({})]);
  return { total, lancamentos: juntar(iguais, demais).map((c) => daPagar(c, "busca")) };
}

/** Os de mesmo valor na frente, sem repetir */
function juntar<T extends { id: string }>(iguais: T[], demais: T[]): T[] {
  const vistos = new Set(iguais.map((c) => c.id));
  return [...iguais, ...demais.filter((c) => !vistos.has(c.id))].slice(0, TETO_BUSCA);
}
