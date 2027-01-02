/**
 * Frivo IA, tarefas pelo chat (grupo 1): achar a CONTA de que a pessoa fala ("a conta da Enel", "os 2750 do Bom Preço",
 * "a CP-12"), a pagar ou a receber. Sempre na empresa da sessão; a folha some para quem não tem a permissão Folha.
 * Nunca escolhe entre parecidas: devolve as opções com número, valor e vencimento, e o link de cada uma.
 */
import { SEM_DESPESA_EXCLUIDA } from "@/lib/financeiro/despesa-excluida";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { falaNoNome, semAcento } from "@/lib/ia/entender";
import { diaBR, lista, nomeCli, t, type ContextoIA, type ItemListaIA, type ListaIA } from "@/lib/ia/base";
import { condicoesDaFolha, semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { hrefDetalhePagar } from "@/lib/financeiro/movimentos";
import { hrefContaReceber } from "@/lib/financeiro/conta-receber-gestao";
import { LISTA_PAGAR, LISTA_RECEBER } from "@/lib/financeiro/painel-links";
import { saldoDaConta } from "@/lib/financeiro/parcelas";
import type { ContaPagarLote, ContaReceberLote } from "@/lib/financeiro/acoes-lote";
import { formatarMoeda } from "@/lib/utils";

export const LADOS = ["pagar", "receber"] as const;
export type Lado = (typeof LADOS)[number];
/** Quantas contas a busca olha (as de vencimento mais recente) */
const MAX_CONTAS = 3000;
const MAX_OPCOES = 6;

export interface ContaAchada {
  lado: Lado;
  id: string;
  numero: string;
  /** Fornecedor, colaborador ou cliente */
  quem: string;
  descricao: string;
  total: number;
  saldo: number;
  /** AAAA-MM-DD */
  vencimento: string | null;
  status: string;
  contaBancariaId: string | null;
  formaPagamento: string | null;
  boletoEmitido: boolean;
  /** As baixas que valem (não estornadas), da mais nova para a mais antiga */
  baixas: { id: string; valor: number; dia: string | null; origem?: string | null }[];
  /** A linha como as regras do financeiro leem (lib/financeiro/acoes-lote) */
  regra: ContaPagarLote & ContaReceberLote;
  /** Os nomes que valem na busca, do mais certo (cadastro) para o texto da conta */
  nomes: string[];
}

export type Situacao = "aberta" | "baixada" | "todas";
export type Pendencia = { faltando: string } | { escolher: string; opcoes: string[]; listas?: ListaIA[] } | { erro: string; listas?: ListaIA[] };

const dia = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const cent = (n: number) => Math.round(n * 100);

export const hrefConta = (c: Pick<ContaAchada, "lado" | "id">) => (c.lado === "pagar" ? hrefDetalhePagar(c.id) : hrefContaReceber(c.id));
const ROTA = { pagar: LISTA_PAGAR, receber: LISTA_RECEBER } as const;

/** "CP-12, Enel Energia, R$ 640,00, vence 15/12/2026" */
export const rotuloConta = (c: ContaAchada, valor = c.saldo > 0 ? c.saldo : c.total) =>
  [c.numero, t(c.quem || c.descricao, 60), formatarMoeda(valor), c.vencimento ? `vence ${diaBR(c.vencimento)}` : null].filter(Boolean).join(", ");

export const itemDaConta = (c: ContaAchada): ItemListaIA => ({
  rotulo: t(c.quem || c.descricao, 80) || c.numero,
  detalhe: [c.numero, c.vencimento ? `vence ${diaBR(c.vencimento)}` : null, c.quem ? t(c.descricao, 80) : null].filter(Boolean).join(" · "),
  valor: c.saldo > 0 ? c.saldo : c.total,
  href: hrefConta(c),
});

export function listaDeContas(titulo: string, contas: ContaAchada[], href?: string): ListaIA {
  return lista(titulo, href ?? `${ROTA[contas[0]?.lado ?? "pagar"]}?periodo=todos`, contas.length, contas.map(itemDaConta), 15, contas.reduce((s, c) => s + (c.saldo > 0 ? c.saldo : c.total), 0), ["conta", "contas"]);
}

export async function carregarContas(ctx: ContextoIA, lado: Lado, situacao: Situacao): Promise<ContaAchada[]> {
  if (lado === "pagar") {
    const folha = semFolhaPara(ctx) ? [(await condicoesDaFolha(ctx.empresaId)).semFolha] : [];
    const where: Prisma.ContaPagarWhereInput = {
      empresaId: ctx.empresaId, AND: [...folha, SEM_DESPESA_EXCLUIDA],
      ...(situacao === "aberta" && { status: { in: ["PENDENTE", "VENCIDO", "PAGO_PARCIAL"] } }),
      ...(situacao === "baixada" && { status: { not: "CANCELADO" }, pagamentos: { some: { estornadoEm: null } } }),
    };
    const linhas = await prisma.contaPagar.findMany({
      where, take: MAX_CONTAS, orderBy: [{ dataVencimento: { sort: "desc", nulls: "last" } }, { numero: "desc" }],
      select: {
        id: true, numero: true, fornecedor: true, descricao: true, valorTotal: true, valorPago: true, saldoRestante: true, status: true,
        dataVencimento: true, previsaoPagamento: true, agendadoEm: true, contaBancariaId: true, formaPagamento: true,
        fornecedorCadastro: { select: { nome: true } }, despesaCampo: { select: { id: true } }, _count: { select: { despesasReembolso: true } },
        pagamentos: { where: { estornadoEm: null }, orderBy: [{ dataPagamento: "desc" }, { criadoEm: "desc" }], select: { id: true, valor: true, dataPagamento: true, estornadoEm: true } },
      },
    });
    return linhas.map((c) => ({
      lado, id: c.id, numero: c.numero, quem: c.fornecedorCadastro?.nome || c.fornecedor, descricao: c.descricao,
      total: Number(c.valorTotal), saldo: c.status === "CANCELADO" ? 0 : Number(c.saldoRestante), vencimento: dia(c.dataVencimento), status: c.status,
      contaBancariaId: c.contaBancariaId, formaPagamento: c.formaPagamento, boletoEmitido: false,
      baixas: c.pagamentos.map((p) => ({ id: p.id, valor: Number(p.valor), dia: dia(p.dataPagamento) })),
      regra: c as unknown as ContaAchada["regra"],
      nomes: [c.fornecedorCadastro?.nome, c.fornecedor].filter((x): x is string => !!x?.trim()),
    }));
  }
  const linhas = await prisma.contaReceber.findMany({
    where: {
      empresaId: ctx.empresaId, excluidaEm: null,
      ...(situacao === "aberta" && { status: { in: ["PREVISTO", "A_RECEBER", "ATRASADO"] } }),
      ...(situacao === "baixada" && { status: { not: "CANCELADO" }, OR: [{ recebimentos: { some: { estornadoEm: null } } }, { status: "RECEBIDO" }] }),
    },
    take: MAX_CONTAS, orderBy: [{ dataVencimento: { sort: "desc", nulls: "last" } }, { numero: "desc" }],
    select: {
      id: true, numero: true, descricao: true, valor: true, valorRecebido: true, valorBruto: true, status: true, excluidaEm: true, lancamentoId: true, medicaoId: true,
      dataVencimento: true, previsaoRecebimento: true, contaBancariaId: true, formaPagamento: true, boletoStatus: true,
      cliente: { select: { nome: true, nomeFantasia: true } },
      recebimentos: { where: { estornadoEm: null }, orderBy: [{ data: "desc" }, { criadoEm: "desc" }], select: { id: true, valor: true, data: true, origem: true, estornadoEm: true } },
    },
  });
  return linhas.map((c) => ({
    lado, id: c.id, numero: c.numero ?? "", quem: nomeCli(c.cliente) ?? "", descricao: c.descricao,
    total: Number(c.valor), saldo: saldoDaConta({ valor: Number(c.valor), valorRecebido: Number(c.valorRecebido ?? 0), status: c.status }),
    vencimento: dia(c.dataVencimento), status: c.status, contaBancariaId: c.contaBancariaId, formaPagamento: c.formaPagamento,
    boletoEmitido: c.boletoStatus === "EMITIDO",
    baixas: c.recebimentos.map((r) => ({ id: r.id, valor: Number(r.valor), dia: dia(r.data), origem: r.origem })),
    regra: c as unknown as ContaAchada["regra"],
    nomes: [c.cliente?.nomeFantasia, c.cliente?.nome].filter((x): x is string => !!x?.trim()),
  }));
}

/* ───────── o nome falado ───────── */

// quem acha conta, orçamento e peça usa o mesmo parecido
export { falaNoNome };

const plano = (s: string) => semAcento(s.toLowerCase()).replace(/\s+/g, " ").trim().replace(/\bst([ao])\b/g, "sant$1");

/** "itua" por "itaú", "obars" por "obras": a mesma palavra com duas letras vizinhas trocadas */
function letrasTrocadas(dita: string, palavra: string): boolean {
  if (dita.length < 3 || dita.length !== palavra.length || dita === palavra) return false;
  const i = [...dita].findIndex((l, k) => l !== palavra[k]);
  return dita.slice(0, i) + dita[i + 1] + dita[i] + dita.slice(i + 2) === palavra;
}

/** Entre vários, os que a pessoa citou: primeiro o nome que contém o texto, depois o parecido */
export function citados<T>(fala: string, itens: T[], nomes: (x: T) => string[]): T[] {
  const alvo = plano(fala);
  if (!alvo) return [];
  const iguais = itens.filter((x) => nomes(x).some((n) => plano(n) === alvo));
  if (iguais.length) return iguais;
  const contem = itens.filter((x) => nomes(x).some((n) => plano(n).includes(alvo)));
  if (contem.length) return contem;
  const parecidos = itens.filter((x) => nomes(x).some((n) => falaNoNome(fala, n)));
  if (parecidos.length) return parecidos;
  const ditas = alvo.split(" ").filter((p) => p.length > 2);
  return itens.filter((x) => ditas.length > 0 && nomes(x).some((n) => ditas.every((d) => falaNoNome(d, n) || plano(n).split(" ").some((p) => letrasTrocadas(d, p)))));
}

/* ───────── o número da conta ───────── */

const compacto = (n: string) => semAcento(n.toLowerCase()).replace(/[^a-z0-9/]/g, "");
function partesDoNumero(n: string) {
  const m = /^([a-z]*)[^a-z0-9]*(?:\d{4}-)?0*(\d+)(\/\d+)?$/.exec(semAcento(n.toLowerCase()).trim().replace(/\s+/g, "-"));
  return m ? { letras: m[1], seq: m[2], parcela: m[3] ?? "" } : null;
}
/** "CP-0012", "cp 12" e "12" são a mesma conta; "CR-12/1" é a parcela, não a 121 */
export function mesmoNumero(dito: string, numero: string): boolean {
  if (compacto(dito) === compacto(numero)) return true;
  const a = partesDoNumero(dito), b = partesDoNumero(numero);
  return !!a && !!b && a.seq === b.seq && a.parcela === b.parcela && (!a.letras || a.letras === b.letras);
}

/* ───────── a busca ───────── */

export interface BuscaConta {
  lado: Lado;
  /** Os números, quando a pessoa disse */
  contas?: string[];
  /** Fornecedor, cliente ou o que está escrito na conta */
  quem?: string;
  /** O valor que a pessoa disse: separa as parecidas e acha a conta sem nome */
  valor?: number;
  /** Do que é a conta ("mensalidade de novembro"): separa as do mesmo nome e acha a conta sem nome */
  descricao?: string;
}

const ROTULO_LADO = { pagar: "a pagar", receber: "a receber" } as const;
const temValor = (c: ContaAchada, valor: number) => [c.total, c.saldo, ...c.baixas.map((b) => b.valor)].some((v) => v > 0 && cent(v) === cent(valor));

function opcoesDe(contas: ContaAchada[], titulo: string): Pendencia {
  const ordenadas = [...contas].sort((a, b) => (a.vencimento ?? "9").localeCompare(b.vencimento ?? "9"));
  return { escolher: "conta", opcoes: ordenadas.slice(0, MAX_OPCOES).map((c) => rotuloConta(c)), listas: [listaDeContas(titulo, ordenadas)] };
}

export async function acharContas(b: BuscaConta, ctx: ContextoIA, situacao: Exclude<Situacao, "todas">): Promise<{ contas: ContaAchada[] } | Pendencia> {
  const lado = ROTULO_LADO[b.lado];
  if (b.contas?.length) {
    const todas = await carregarContas(ctx, b.lado, "todas");
    const contas: ContaAchada[] = [];
    for (const n of b.contas) {
      const mesmas = todas.filter((c) => mesmoNumero(n, c.numero));
      if (!mesmas.length) return { erro: `Conta ${lado} ${t(n, 30)} não encontrada.` };
      if (mesmas.length > 1) return opcoesDe(mesmas, `Contas com o número ${t(n, 30)}`);
      if (!contas.some((c) => c.id === mesmas[0].id)) contas.push(mesmas[0]);
    }
    return { contas };
  }
  if (!b.quem && !b.valor && !b.descricao) return { faltando: `qual conta ${lado}: o ${b.lado === "pagar" ? "fornecedor" : "cliente"}, o valor ou o número` };

  const contas = await carregarContas(ctx, b.lado, situacao);
  const palavra = situacao === "aberta" ? "em aberto" : b.lado === "pagar" ? "com pagamento" : "com recebimento";
  let achadas = contas;
  if (b.quem) {
    achadas = citados(b.quem, contas, (c) => c.nomes);
    if (!achadas.length) achadas = citados(b.quem, contas, (c) => [c.descricao]);
    if (!achadas.length) {
      const doValor = b.valor ? contas.filter((c) => temValor(c, b.valor!)) : [];
      return {
        erro: `Nenhuma conta ${lado} ${palavra} com "${t(b.quem, 60)}".${doValor.length ? ` Com esse valor há: ${doValor.slice(0, 3).map((c) => rotuloConta(c)).join("; ")}.` : ""}`,
        ...(doValor.length && { listas: [listaDeContas(`Contas ${lado} de ${formatarMoeda(b.valor!)}`, doValor)] }),
      };
    }
  }
  if (b.descricao && (achadas.length > 1 || !b.quem)) {
    const doTexto = citados(b.descricao, achadas, (c) => [c.descricao]);
    if (doTexto.length) achadas = doTexto;
    else if (!b.quem && !b.valor) return { erro: `Nenhuma conta ${lado} ${palavra} com "${t(b.descricao, 60)}".` };
  }
  if (b.valor && (achadas.length > 1 || (!b.quem && achadas.length === contas.length))) {
    const iguais = achadas.filter((c) => temValor(c, b.valor!));
    if (iguais.length) achadas = iguais;
    else if (!b.quem) return { erro: `Nenhuma conta ${lado} ${palavra} de ${formatarMoeda(b.valor)}.` };
  }
  return achadas.length === 1 ? { contas: achadas } : opcoesDe(achadas, `Contas ${lado} ${palavra}`);
}
