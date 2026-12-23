/**
 * Financeiro › Histórico (lib/financeiro/historico.ts): monta as linhas a partir dos registros que já existem, sem
 * tabela de histórico própria. Tudo filtrado pela empresa de quem chama e pelo período ([gte, lt), instantes):
 *
 * | Linha | Registro | Quem |
 * |---|---|---|
 * | Adicionou a receita | contas_receber.criado_em | o evento CRIADA da receita, quando há |
 * | Editou, cancelou, boleto, cobrança… da receita | conta_receber_eventos (menos CRIADA e as baixas) | usuario_id |
 * | Informou / estornou o recebimento | conta_receber_recebimentos (criado_em / estornado_em) | usuario_id / estornado_por_id |
 * | Adicionou a despesa | contas_pagar.criado_em | criado_por_id |
 * | Editou / excluiu a despesa | conta_pagar_eventos | usuario_id |
 * | Informou / estornou o pagamento | pagamentos_conta_pagar (criado_em / estornado_em) | usuario_id / estornado_por_id |
 * | Conciliou / desfez a conciliação | conciliacoes (criado_em / desfeita_em) | criado_por_id / desfeita_por_id |
 * | Adicionou / excluiu a transferência | transferencias_contas (criado_em / excluida_em) | criado_por_id / excluida_por_id |
 *
 * Quem vazio é o próprio Frivo (USUARIO_FRIVO): geração automática, baixa pelo banco, registro de antes das colunas.
 * Sem janela, vêm todos os registros do período. Com janela (a página da tela), cada fonte traz só os `ate` primeiros na
 * ordem pedida: juntas, elas contêm as `ate` primeiras linhas do histórico inteiro. O total é contado no banco.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { hrefContaReceber } from "@/lib/financeiro/conta-receber-gestao";
import { hrefContaPagar } from "@/lib/financeiro/movimentos";
import { dinheiroDoRecebimento } from "@/lib/financeiro/boleto-situacao";
import {
  acaoDoEvento, entreAspas, ordenarHistorico, TIPOS_EVENTO_DESPESA, TIPOS_EVENTO_RECEITA,
  type LinhaHistorico,
} from "@/lib/financeiro/historico";
import { ROTULO_FOLHA } from "@/lib/financeiro/sigilo-folha";
import { folhaOculta } from "@/lib/financeiro/sigilo-folha-server";
import { linhaDaTrilha, nomesDaEmpresa } from "@/lib/auditoria/historico-server";

const nome = { select: { nome: true } } as const;
const num = (v: unknown) => Math.round(Number(v ?? 0) * 100) / 100;
const iso = (d: Date) => d.toISOString();

type Faixa = { gte?: Date | null; lt?: Date | null };

/** O filtro de cada fonte no período: o mesmo na leitura das linhas e na contagem */
function filtros(empresaId: string, faixa: Faixa, tiposTrilha: string[] = []) {
  const em = { ...(faixa.gte && { gte: faixa.gte }), ...(faixa.lt && { lt: faixa.lt }) };
  const quando = Object.keys(em).length ? em : undefined;
  return {
    receitas: { empresaId, criadoEm: quando } satisfies Prisma.ContaReceberWhereInput,
    eventosReceita: { empresaId, tipo: { in: TIPOS_EVENTO_RECEITA }, criadoEm: quando } satisfies Prisma.ContaReceberEventoWhereInput,
    recebimentos: { empresaId, criadoEm: quando } satisfies Prisma.ContaReceberRecebimentoWhereInput,
    estornosReceb: { empresaId, estornadoEm: quando ?? { not: null } } satisfies Prisma.ContaReceberRecebimentoWhereInput,
    despesas: { empresaId, criadoEm: quando } satisfies Prisma.ContaPagarWhereInput,
    eventosDespesa: { empresaId, tipo: { in: TIPOS_EVENTO_DESPESA }, criadoEm: quando } satisfies Prisma.ContaPagarEventoWhereInput,
    pagamentos: { contaPagar: { empresaId }, criadoEm: quando } satisfies Prisma.PagamentoContaPagarWhereInput,
    estornosPag: { contaPagar: { empresaId }, estornadoEm: quando ?? { not: null } } satisfies Prisma.PagamentoContaPagarWhereInput,
    conciliacoes: { empresaId, criadoEm: quando } satisfies Prisma.ConciliacaoWhereInput,
    desfeitas: { empresaId, desfeitaEm: quando ?? { not: null } } satisfies Prisma.ConciliacaoWhereInput,
    transferencias: { empresaId, criadoEm: quando } satisfies Prisma.TransferenciaContaWhereInput,
    excluidas: { empresaId, excluidaEm: quando ?? { not: null } } satisfies Prisma.TransferenciaContaWhereInput,
    trilha: { empresaId, tipo: { in: tiposTrilha }, criadoEm: quando } satisfies Prisma.EmpresaEventoWhereInput,
  };
}

/** Quantas linhas o histórico do período tem ao todo */
export async function contarHistorico(empresaId: string, faixa: Faixa, tiposTrilha: string[] = []): Promise<number> {
  const f = filtros(empresaId, faixa, tiposTrilha);
  const n = await Promise.all([
    prisma.contaReceber.count({ where: f.receitas }),
    prisma.contaReceberEvento.count({ where: f.eventosReceita }),
    prisma.contaReceberRecebimento.count({ where: f.recebimentos }),
    prisma.contaReceberRecebimento.count({ where: f.estornosReceb }),
    prisma.contaPagar.count({ where: f.despesas }),
    prisma.contaPagarEvento.count({ where: f.eventosDespesa }),
    prisma.pagamentoContaPagar.count({ where: f.pagamentos }),
    prisma.pagamentoContaPagar.count({ where: f.estornosPag }),
    prisma.conciliacao.count({ where: f.conciliacoes }),
    prisma.conciliacao.count({ where: f.desfeitas }),
    prisma.transferenciaConta.count({ where: f.transferencias }),
    prisma.transferenciaConta.count({ where: f.excluidas }),
    tiposTrilha.length ? prisma.empresaEvento.count({ where: f.trilha }) : 0,
  ]);
  return n.reduce((a, b) => a + b, 0);
}

/** As linhas do período, da mais recente para a mais antiga */
export async function historicoDaEmpresa(
  empresaId: string, faixa: Faixa, semFolha = false, tiposTrilha: string[] = [], janela?: { ate: number; dir: "asc" | "desc" },
): Promise<LinhaHistorico[]> {
  const f = filtros(empresaId, faixa, tiposTrilha);
  const take = janela?.ate;
  const dir = janela?.dir ?? "desc";

  const [
    receitas, eventosReceita, recebimentos, estornosReceb,
    despesas, eventosDespesa, pagamentos, estornosPag,
    conciliacoes, desfeitas, transferencias, excluidas, trilha,
  ] = await Promise.all([
    prisma.contaReceber.findMany({
      where: f.receitas, orderBy: [{ criadoEm: dir }, { id: "asc" }], take,
      select: {
        id: true, descricao: true, valor: true, criadoEm: true,
        eventos: { where: { tipo: "CRIADA" }, orderBy: { criadoEm: "asc" }, take: 1, select: { usuario: nome } },
      },
    }),
    prisma.contaReceberEvento.findMany({
      where: f.eventosReceita, orderBy: [{ criadoEm: dir }, { id: "asc" }], take,
      select: { id: true, tipo: true, detalhe: true, criadoEm: true, usuario: nome, contaReceber: { select: { id: true, descricao: true, valor: true } } },
    }),
    prisma.contaReceberRecebimento.findMany({
      where: f.recebimentos, orderBy: [{ criadoEm: dir }, { id: "asc" }], take,
      select: { id: true, valor: true, jurosMulta: true, desconto: true, tarifa: true, criadoEm: true, origem: true, usuario: nome, contaReceber: { select: { id: true, descricao: true } } },
    }),
    prisma.contaReceberRecebimento.findMany({
      where: f.estornosReceb, orderBy: [{ estornadoEm: dir }, { id: "asc" }], take,
      select: { id: true, valor: true, estornadoEm: true, motivoEstorno: true, estornadoPor: nome, contaReceber: { select: { id: true, descricao: true } } },
    }),
    prisma.contaPagar.findMany({
      where: f.despesas, orderBy: [{ criadoEm: dir }, { id: "asc" }], take,
      select: { id: true, descricao: true, valorTotal: true, criadoEm: true, criadoPor: nome },
    }),
    prisma.contaPagarEvento.findMany({
      where: f.eventosDespesa, orderBy: [{ criadoEm: dir }, { id: "asc" }], take,
      select: { id: true, tipo: true, detalhe: true, criadoEm: true, usuario: nome, contaPagar: { select: { id: true, descricao: true, valorTotal: true } } },
    }),
    prisma.pagamentoContaPagar.findMany({
      where: f.pagamentos, orderBy: [{ criadoEm: dir }, { id: "asc" }], take,
      select: { id: true, valor: true, criadoEm: true, usuario: nome, contaPagar: { select: { id: true, descricao: true } } },
    }),
    prisma.pagamentoContaPagar.findMany({
      where: f.estornosPag, orderBy: [{ estornadoEm: dir }, { id: "asc" }], take,
      select: { id: true, valor: true, estornadoEm: true, motivoEstorno: true, estornadoPor: nome, contaPagar: { select: { id: true, descricao: true } } },
    }),
    prisma.conciliacao.findMany({
      where: f.conciliacoes, orderBy: [{ criadoEm: dir }, { id: "asc" }], take,
      select: { id: true, criadoEm: true, criadoPor: nome, ...ladosConciliacao },
    }),
    prisma.conciliacao.findMany({
      where: f.desfeitas, orderBy: [{ desfeitaEm: dir }, { id: "asc" }], take,
      select: { id: true, desfeitaEm: true, desfeitaPor: nome, ...ladosConciliacao },
    }),
    prisma.transferenciaConta.findMany({
      where: f.transferencias, orderBy: [{ criadoEm: dir }, { id: "asc" }], take,
      select: { id: true, descricao: true, valor: true, criadoEm: true, criadoPor: nome, contaOrigem: nome, contaDestino: nome },
    }),
    prisma.transferenciaConta.findMany({
      where: f.excluidas, orderBy: [{ excluidaEm: dir }, { id: "asc" }], take,
      select: { id: true, descricao: true, valor: true, excluidaEm: true, excluidaPor: nome, contaOrigem: nome, contaDestino: nome },
    }),
    tiposTrilha.length ? prisma.empresaEvento.findMany({
      where: f.trilha, orderBy: [{ criadoEm: dir }, { id: "asc" }], take,
      select: { id: true, tipo: true, detalhe: true, usuarioId: true, criadoEm: true },
    }) : [],
  ]);
  // empresa_eventos guarda só o id da pessoa: o nome sai da mesma empresa
  const pessoas = await nomesDaEmpresa(empresaId, trilha.map((t) => t.usuarioId));

  // Sem a permissão Folha: o lançamento de folha fica sem o nome, o detalhe, o valor e o link
  const folha = await folhaOculta(empresaId, semFolha);
  const daFolha = new Set<string>();
  for (const x of [...eventosDespesa, ...pagamentos, ...estornosPag, ...conciliacoes, ...desfeitas]) {
    const conta = "contaPagar" in x ? x.contaPagar : x.pagamento?.contaPagar;
    if (conta && folha.has(conta.id)) { conta.descricao = ROTULO_FOLHA; daFolha.add(hrefContaPagar(conta.id)); }
  }
  for (const d of despesas) if (folha.has(d.id)) { d.descricao = ROTULO_FOLHA; daFolha.add(hrefContaPagar(d.id)); }

  const linhas: LinhaHistorico[] = [];
  const receber = (id: string) => ({ href: hrefContaReceber(id), lado: "receber" as const });
  const pagar = (id: string) => ({ href: hrefContaPagar(id), lado: "pagar" as const });

  for (const r of receitas) linhas.push({
    id: `receita-criada:${r.id}`, fonte: "receita-criada", quando: iso(r.criadoEm), usuario: r.eventos[0]?.usuario?.nome ?? null,
    acao: `Adicionou a receita ${entreAspas(r.descricao)}`, detalhe: null, valor: num(r.valor), sentido: "ENTRADA", ...receber(r.id),
  });
  for (const e of eventosReceita) {
    const acao = acaoDoEvento("receber", e.tipo, e.contaReceber.descricao);
    if (acao) linhas.push({
      id: `receita-evento:${e.id}`, fonte: "receita-evento", quando: iso(e.criadoEm), usuario: e.usuario?.nome ?? null,
      acao, detalhe: e.detalhe, valor: num(e.contaReceber.valor), sentido: "ENTRADA", ...receber(e.contaReceber.id),
    });
  }
  for (const r of recebimentos) linhas.push({
    id: `recebimento:${r.id}`, fonte: "recebimento", quando: iso(r.criadoEm), usuario: r.usuario?.nome ?? null,
    acao: `Informou o recebimento da receita ${entreAspas(r.contaReceber.descricao)}`,
    detalhe: r.origem === "BOLETO" ? "Boleto pago, baixa automática pelo banco" : null,
    // O que entrou de fato: o valor da baixa, mais juros e multa, menos o desconto do boleto
    valor: num(dinheiroDoRecebimento(r)), sentido: "ENTRADA", ...receber(r.contaReceber.id),
  });
  for (const r of estornosReceb) linhas.push({
    id: `recebimento-estorno:${r.id}`, fonte: "recebimento-estorno", quando: iso(r.estornadoEm!), usuario: r.estornadoPor?.nome ?? null,
    acao: `Estornou o recebimento da receita ${entreAspas(r.contaReceber.descricao)}`, detalhe: r.motivoEstorno,
    valor: num(r.valor), sentido: "ENTRADA", ...receber(r.contaReceber.id),
  });
  for (const d of despesas) linhas.push({
    id: `despesa-criada:${d.id}`, fonte: "despesa-criada", quando: iso(d.criadoEm), usuario: d.criadoPor?.nome ?? null,
    acao: `Adicionou a despesa ${entreAspas(d.descricao)}`, detalhe: null, valor: num(d.valorTotal), sentido: "SAIDA", ...pagar(d.id),
  });
  for (const e of eventosDespesa) {
    const acao = acaoDoEvento("pagar", e.tipo, e.contaPagar.descricao);
    if (acao) linhas.push({
      id: `despesa-evento:${e.id}`, fonte: "despesa-evento", quando: iso(e.criadoEm), usuario: e.usuario?.nome ?? null,
      acao, detalhe: e.detalhe, valor: num(e.contaPagar.valorTotal), sentido: "SAIDA", ...pagar(e.contaPagar.id),
    });
  }
  for (const p of pagamentos) linhas.push({
    id: `pagamento:${p.id}`, fonte: "pagamento", quando: iso(p.criadoEm), usuario: p.usuario?.nome ?? null,
    acao: `Informou o pagamento da despesa ${entreAspas(p.contaPagar.descricao)}`, detalhe: null,
    valor: num(p.valor), sentido: "SAIDA", ...pagar(p.contaPagar.id),
  });
  for (const p of estornosPag) linhas.push({
    id: `pagamento-estorno:${p.id}`, fonte: "pagamento-estorno", quando: iso(p.estornadoEm!), usuario: p.estornadoPor?.nome ?? null,
    acao: `Estornou o pagamento da despesa ${entreAspas(p.contaPagar.descricao)}`, detalhe: p.motivoEstorno,
    valor: num(p.valor), sentido: "SAIDA", ...pagar(p.contaPagar.id),
  });
  for (const c of conciliacoes) linhas.push({
    id: `conciliacao:${c.id}`, fonte: "conciliacao", quando: iso(c.criadoEm), usuario: c.criadoPor?.nome ?? null,
    acao: `Conciliou ${oQueFoiConciliado(c)} com o extrato da conta ${entreAspas(c.extratoItem.contaBancaria.nome)}`,
    detalhe: c.extratoItem.descricao, ...valorDoExtrato(c.extratoItem.valor), ...linkConciliado(c),
  });
  for (const c of desfeitas) linhas.push({
    id: `conciliacao-desfeita:${c.id}`, fonte: "conciliacao-desfeita", quando: iso(c.desfeitaEm!), usuario: c.desfeitaPor?.nome ?? null,
    acao: `Desfez a conciliação ${daQueFoiConciliado(c)} com o extrato da conta ${entreAspas(c.extratoItem.contaBancaria.nome)}`,
    detalhe: c.extratoItem.descricao, ...valorDoExtrato(c.extratoItem.valor), ...linkConciliado(c),
  });
  for (const t of transferencias) linhas.push({
    id: `transferencia:${t.id}`, fonte: "transferencia", quando: iso(t.criadoEm), usuario: t.criadoPor?.nome ?? null,
    acao: `Adicionou a transferência ${entreAspas(t.descricao)}`, detalhe: `De ${t.contaOrigem.nome} para ${t.contaDestino.nome}`,
    valor: num(t.valor), sentido: null, href: null, lado: null,
  });
  for (const t of excluidas) linhas.push({
    id: `transferencia-excluida:${t.id}`, fonte: "transferencia-excluida", quando: iso(t.excluidaEm!), usuario: t.excluidaPor?.nome ?? null,
    acao: `Excluiu a transferência ${entreAspas(t.descricao)}`, detalhe: `De ${t.contaOrigem.nome} para ${t.contaDestino.nome}`,
    valor: num(t.valor), sentido: null, href: null, lado: null,
  });
  for (const t of trilha) linhas.push(linhaDaTrilha(t, pessoas));
  // A folha escondida perde o nome, o valor e o link só depois de montada: a ordem e a página são as mesmas
  const emOrdem = ordenarHistorico(linhas.map((l) => (l.href && daFolha.has(l.href) ? { ...l, detalhe: null, valor: null, href: null } : l)), dir);
  return take === undefined ? emOrdem : emOrdem.slice(0, take);
}

/** O que a conciliação ligou à linha do banco (um dos três) e a conta da linha */
const ladosConciliacao = {
  extratoItem: { select: { descricao: true, valor: true, contaBancaria: { select: { nome: true } } } },
  recebimento: { select: { contaReceber: { select: { id: true, descricao: true } } } },
  pagamento: { select: { contaPagar: { select: { id: true, descricao: true } } } },
  transferencia: { select: { descricao: true } },
} as const;

type Conciliado = {
  recebimento: { contaReceber: { id: string; descricao: string } } | null;
  pagamento: { contaPagar: { id: string; descricao: string } } | null;
  transferencia: { descricao: string } | null;
};

function oQueFoiConciliado(c: Conciliado): string {
  if (c.recebimento) return `o recebimento da receita ${entreAspas(c.recebimento.contaReceber.descricao)}`;
  if (c.pagamento) return `o pagamento da despesa ${entreAspas(c.pagamento.contaPagar.descricao)}`;
  if (c.transferencia) return `a transferência ${entreAspas(c.transferencia.descricao)}`;
  return "um lançamento";
}
const daQueFoiConciliado = (c: Conciliado) => oQueFoiConciliado(c).replace(/^o /, "do ").replace(/^a /, "da ").replace(/^um /, "de um ");

function linkConciliado(c: Conciliado): Pick<LinhaHistorico, "href" | "lado"> {
  if (c.recebimento) return { href: hrefContaReceber(c.recebimento.contaReceber.id), lado: "receber" };
  if (c.pagamento) return { href: hrefContaPagar(c.pagamento.contaPagar.id), lado: "pagar" };
  return { href: null, lado: null };
}

/** A linha do banco: positiva entra, negativa sai; o valor da coluna é sempre positivo */
function valorDoExtrato(v: unknown): Pick<LinhaHistorico, "valor" | "sentido"> {
  const n = num(v);
  return { valor: Math.abs(n), sentido: n < 0 ? "SAIDA" : "ENTRADA" };
}
