/**
 * Frivo IA, Fase 1 — as ferramentas novas (só leitura). Cada uma chama a MESMA função de cálculo da tela que o link
 * abre, para o número que a IA diz ser o número que a tela mostra:
 *  - contas_receber: o filtro da lista de Contas a receber (lib/financeiro/lista-receber-server › filtroListaReceber),
 *    com o card e o período da URL; por cliente, o mesmo filtro com `clienteId`;
 *  - contas_pagar: o filtro da lista de Contas a pagar (filtroListaPagar), card e período da URL;
 *  - fluxo_mes: o Fluxo de caixa diário do mês (fluxoDiarioDaEmpresa);
 *  - historico_cliente: o cliente com OS, equipamentos, avaliações, contratos e, conforme a permissão, faturas e o
 *    que está em aberto (o mesmo filtro da lista de Contas a receber);
 *  - agenda_semana: as atividades de cada dia pela regra da Linha do tempo (atividadesDoDia), por técnico;
 *  - equipe_hoje: os colaboradores de campo da Linha do tempo, com quem está disponível agora e as concluídas no mês;
 *  - pendencias_pmoc: os avisos de PMOC ativos (avisosAtivos), os mesmos do sino, do Painel e das Pendências.
 * As regras de lib/ia/ferramentas valem aqui: empresa e permissões só do contexto da sessão, nada de escrita, texto do
 * banco cortado. Valor em reais e contato do cliente só para quem o perfil deixa ver.
 */
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { acharClientesIA, rotulosDosClientes } from "@/lib/ia/nomes-server";
import { semAcento } from "@/lib/ia/entender";
import { comEscopo } from "@/lib/escopo/proprios";
import { filtroListaReceber } from "@/lib/financeiro/lista-receber-server";
import { filtroListaPagar, resumoDaFolha } from "@/lib/financeiro/lista-pagar-server";
import { LISTA_PAGAR, LISTA_RECEBER, hrefLista, type ParamsLista } from "@/lib/financeiro/painel-links";
import { saldoDoAgregado } from "@/lib/financeiro/parcelas-server";
import { fluxoDiarioDaEmpresa } from "@/lib/financeiro/fluxo-caixa-server";
import { hrefFluxoDiario } from "@/lib/financeiro/fluxo-diario";
import { atividadesDoDia, tecnicosDaOperacao } from "@/lib/operacao/atividades-do-dia-server";
import { avisosAtivos } from "@/lib/pmoc-avisos-server";
import { inicioMesBR } from "@/lib/fuso";
import { diaMais, hojeBR, lerPeriodo, mesAtual } from "@/lib/periodo";
import {
  clientesVisiveis, diaBR, dataBR, ehTecnico, escopoOs, lista, nomeCli, num, podeCtx, t, textoCurto,
  type ContextoIA, type Ferramenta, type ItemListaIA, type Unidade,
} from "@/lib/ia/base";
import { LABELS_STATUS_CONTRATO, LABELS_STATUS_OS, LABELS_TIPO_CONTRATO } from "@/lib/utils";
import { whereContratos } from "@/lib/listas/filtros";
import { contratoVencido } from "@/lib/contratos/vigencia";
import { passoCobranca, textoFrequencia } from "@/lib/financeiro/contrato-previsao";
import { SEM_AVALIACAO } from "@/lib/clientes/satisfacao";
import { satisfacaoDosClientes } from "@/lib/clientes/satisfacao-server";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { ROTULO_FOLHA } from "@/lib/financeiro/sigilo-folha";

const CONTAS: Unidade = ["conta", "contas"];

/** Itens que cada lista leva ao modelo e à tela (o resto abre pelo link da lista inteira) */
const MAX_ITENS = 15;

const DIA = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use AAAA-MM-DD");

const veValores = (ctx: ContextoIA) => !ehTecnico(ctx) && podeCtx(ctx, "financeiro", "visualizar");

const NOMES_DIA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/* ───────── os filtros das listas financeiras (os parâmetros de URL que a tela entende) ───────── */

export type SituacaoReceber = "vencidas" | "vence_hoje" | "a_vencer" | "em_aberto";
export type SituacaoPagar = SituacaoReceber;
type PeriodoIA = "mes" | "semana" | "hoje" | "todos";

const CARD: Record<SituacaoReceber, string> = { vencidas: "VENCIDO", vence_hoje: "VENCE_HOJE", a_vencer: "A_VENCER", em_aberto: "EM_ABERTO" };
const TITULO_RECEBER: Record<SituacaoReceber, string> = {
  vencidas: "Contas a receber vencidas", vence_hoje: "Contas a receber que vencem hoje", a_vencer: "Contas a receber a vencer", em_aberto: "Contas a receber em aberto",
};
const TITULO_PAGAR: Record<SituacaoPagar, string> = {
  vencidas: "Contas a pagar vencidas", vence_hoje: "Contas a pagar que vencem hoje", a_vencer: "Contas a pagar a vencer", em_aberto: "Contas a pagar em aberto",
};

/**
 * Os parâmetros da lista (os mesmos do Painel financeiro): vencidas é sempre todo o período (card Vencidos); vence hoje
 * é o card do mês; a vencer e em aberto seguem o período pedido (sem período: o mês corrente, o padrão da lista).
 */
export function paramsFinanceiros(situacao: SituacaoReceber, o: { periodo?: PeriodoIA; de?: string; ate?: string } = {}): ParamsLista {
  const card = CARD[situacao];
  if (situacao === "vencidas") return { card, periodo: "todos" };
  if (situacao === "vence_hoje") return { card };
  if (o.de || o.ate) return { card, ...(o.de ? { de: o.de } : {}), ...(o.ate ? { ate: o.ate } : {}) };
  if (o.periodo && o.periodo !== "mes") return { card, periodo: o.periodo };
  return { card };
}

const entradaFinanceira = <S extends readonly [string, ...string[]]>(situacoes: S) => z.object({
  situacao: z.enum(situacoes),
  periodo: z.enum(["mes", "semana", "hoje", "todos"]).optional(),
  de: DIA.optional(),
  ate: DIA.optional(),
}).strict();

const schemaFinanceiro = (situacoes: readonly string[]) => ({
  type: "object",
  properties: {
    situacao: { type: "string", enum: [...situacoes] },
    periodo: { type: "string", enum: ["mes", "semana", "hoje", "todos"] },
    de: { type: "string", description: "Início pelo vencimento, AAAA-MM-DD" },
    ate: { type: "string", description: "Fim pelo vencimento, AAAA-MM-DD" },
  },
  required: ["situacao"],
  additionalProperties: false,
});

/** Contas a receber de um filtro de lista, por cliente: o total e a quantidade da tela, e cada cliente com o link dele */
export async function receberPorCliente(ctx: ContextoIA, sp: ParamsLista, titulo: string) {
  const agora = ctx.agora ?? new Date();
  const f = await filtroListaReceber(ctx.empresaId, sp, agora);
  const [total, grupos] = await Promise.all([
    prisma.contaReceber.aggregate({ where: f.where, _sum: { valor: true, valorRecebido: true }, _count: { _all: true } }),
    prisma.contaReceber.groupBy({
      by: ["clienteId"], where: f.where, _sum: { valor: true, valorRecebido: true }, _count: { _all: true }, _min: { dataVencimento: true },
    }),
  ]);
  const ids = grupos.map((g) => g.clienteId).filter((x): x is string => !!x);
  const clientes = ids.length
    ? await prisma.cliente.findMany({ where: { empresaId: ctx.empresaId, id: { in: ids } }, select: { id: true, nome: true, nomeFantasia: true } })
    : [];
  const nome = new Map(clientes.map((c) => [c.id, nomeCli(c)!]));
  const porCliente = grupos
    .map((g) => ({ id: g.clienteId, saldo: saldoDoAgregado(g), quantidade: g._count._all, maisAntigo: g._min.dataVencimento }))
    .sort((a, b) => b.saldo - a.saldo);
  const itens: ItemListaIA[] = porCliente.map((g) => ({
    rotulo: g.id ? nome.get(g.id) ?? "Cliente" : "Sem cliente",
    detalhe: [plural(g.quantidade, "conta", "contas"), g.maisAntigo ? `vencimento mais antigo ${diaBR(g.maisAntigo)}` : null].filter(Boolean).join(" · "),
    valor: g.saldo,
    href: hrefLista(LISTA_RECEBER, g.id ? { ...sp, clienteId: g.id } : sp),
  }));
  const l = lista(titulo, hrefLista(LISTA_RECEBER, sp), total._count._all, itens, MAX_ITENS, saldoDoAgregado(total), CONTAS);
  return { periodo: f.periodo.rotulo, clientes: porCliente.length, ...l, restantes: Math.max(0, porCliente.length - l.itens.length) };
}

/* ───────── as ferramentas ───────── */

const entradaReceber = entradaFinanceira(["vencidas", "vence_hoje", "a_vencer", "em_aberto"] as const);
const entradaPagar = entradaFinanceira(["vencidas", "vence_hoje", "a_vencer", "em_aberto"] as const);
const entradaFluxo = z.object({ mes: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use AAAA-MM").optional() }).strict();
const entradaCliente = z.object({ cliente: textoCurto(80) }).strict();
const entradaAgenda = z.object({ semana: z.enum(["atual", "proxima"]).optional() }).strict();
const entradaPmoc = z.object({}).strict();
const entradaEquipe = z.object({}).strict();

export const FERRAMENTAS_FASE1: Ferramenta[] = [
  {
    nome: "contas_receber",
    descricao:
      "Contas a receber por cliente (inadimplência e o que vai entrar), com o mesmo número da lista de Contas a receber. "
      + "situacao: 'vencidas' (todas as vencidas, de qualquer data), 'vence_hoje', 'a_vencer' (a partir de amanhã) ou 'em_aberto' "
      + "(vencidas, de hoje e a vencer, no período). periodo: 'mes' (padrão), 'semana', 'hoje' ou 'todos'; ou de/ate pelo vencimento. "
      + "Para 'o que entra esta semana' use situacao 'em_aberto' e periodo 'semana'.",
    entrada: entradaReceber,
    schema: schemaFinanceiro(["vencidas", "vence_hoje", "a_vencer", "em_aberto"]),
    exige: [["financeiro", "visualizar"], ["financeiro", "contasReceber"]],
    mostraValores: true,
    executar: async (i: z.infer<typeof entradaReceber>, ctx) => ({
      ...(await receberPorCliente(ctx, paramsFinanceiros(i.situacao, i), TITULO_RECEBER[i.situacao])),
      observacao: "Valores em reais, pelo que falta receber (a baixa parcial já entrou). É o mesmo número da lista que o link abre.",
    }),
  },
  {
    nome: "contas_pagar",
    descricao:
      "Contas a pagar com o mesmo número da lista de Contas a pagar. situacao: 'vencidas' (de qualquer data), 'vence_hoje', 'a_vencer' "
      + "(a partir de amanhã) ou 'em_aberto' (vencidas, de hoje e a vencer, no período). periodo: 'mes' (padrão), 'semana', 'hoje' ou 'todos'; ou de/ate pelo vencimento.",
    entrada: entradaPagar,
    schema: schemaFinanceiro(["vencidas", "vence_hoje", "a_vencer", "em_aberto"]),
    exige: [["financeiro", "visualizar"]],
    mostraValores: true,
    executar: async (i: z.infer<typeof entradaPagar>, ctx) => {
      const agora = ctx.agora ?? new Date();
      const sp = paramsFinanceiros(i.situacao, i);
      const f = await filtroListaPagar(ctx.empresaId, sp, agora, semFolhaPara(ctx));
      const [folha, total, contas] = await Promise.all([
        resumoDaFolha(f),
        prisma.contaPagar.aggregate({ where: f.where, _sum: { saldoRestante: true }, _count: { _all: true } }),
        prisma.contaPagar.findMany({
          where: f.where, orderBy: [{ dataVencimento: "asc" }, { numero: "asc" }], take: MAX_ITENS,
          select: { id: true, numero: true, fornecedor: true, descricao: true, saldoRestante: true, dataVencimento: true },
        }),
      ]);
      const itens: ItemListaIA[] = contas.map((c) => ({
        rotulo: t(c.fornecedor, 80) || t(c.descricao, 80) || c.numero,
        detalhe: [c.numero, t(c.descricao, 80), c.dataVencimento ? `vence ${diaBR(c.dataVencimento)}` : null].filter(Boolean).join(" · "),
        valor: Number(c.saldoRestante),
        href: `${LISTA_PAGAR}/${c.id}`,
      }));
      // Sem a permissão Folha: a folha numa linha só, dentro do limite de itens e no total
      if (folha) {
        itens.splice(MAX_ITENS - 1);
        itens.push({ rotulo: ROTULO_FOLHA, detalhe: `${folha.quantidade} ${folha.quantidade === 1 ? "lançamento" : "lançamentos"}`, valor: folha.aberto, href: hrefLista(LISTA_PAGAR, sp) });
      }
      const falta = (Math.round(Number(total._sum.saldoRestante ?? 0) * 100) + Math.round((folha?.aberto ?? 0) * 100)) / 100;
      return {
        periodo: f.periodo.rotulo,
        ...lista(TITULO_PAGAR[i.situacao], hrefLista(LISTA_PAGAR, sp), total._count._all + (folha?.quantidade ?? 0), itens, MAX_ITENS, falta, CONTAS),
        observacao: "Valores em reais, pelo saldo que falta pagar. É o mesmo número da lista que o link abre.",
      };
    },
  },
  {
    nome: "fluxo_mes",
    descricao:
      "Fluxo de caixa de um mês (o mesmo da tela Fluxo de caixa): saldo no início do mês, recebimentos (entra), pagamentos (sai), "
      + "transferências e o saldo no fim do mês (projetado, se o mês ainda não acabou). mes: AAAA-MM (padrão: o mês corrente).",
    entrada: entradaFluxo,
    schema: { type: "object", properties: { mes: { type: "string", description: "AAAA-MM" } }, additionalProperties: false },
    exige: [["financeiro", "visualizar"], ["financeiro", "fluxoCaixa"]],
    mostraValores: true,
    executar: async (i: z.infer<typeof entradaFluxo>, ctx) => {
      const agora = ctx.agora ?? new Date();
      const f = await fluxoDiarioDaEmpresa(ctx.empresaId, { mes: i.mes ?? mesAtual(agora) }, agora);
      const href = hrefFluxoDiario(f.mes);
      const r2 = (n: number) => Math.round(n * 100) / 100;
      const entra = r2(f.totais.recebimentos), sai = r2(f.totais.pagamentos);
      return {
        mes: f.mes,
        mesEncerrado: f.mes < f.hoje.slice(0, 7),
        saldoInicial: r2(f.saldoAnterior),
        entra, sai,
        transferenciasEntrada: r2(f.totais.transferenciasEntrada), transferenciasSaida: r2(f.totais.transferenciasSaida),
        resultado: r2(entra - sai),
        saldoFinal: r2(f.saldoFinal),
        semMovimento: f.vazio,
        ...lista(`Fluxo de caixa de ${f.mes.slice(5)}/${f.mes.slice(0, 4)}`, href, 3, [
          { rotulo: "Entra (recebimentos)", valor: entra, href },
          { rotulo: "Sai (pagamentos)", valor: sai, href },
          { rotulo: f.mes < f.hoje.slice(0, 7) ? "Saldo no fim do mês" : "Saldo previsto no fim do mês", valor: r2(f.saldoFinal), href },
        ], 3),
        observacao: "Valores em reais, de todas as contas bancárias, como a tela Fluxo de caixa abre sem filtro de conta.",
      };
    },
  },
  {
    nome: "historico_cliente",
    descricao:
      "Histórico completo de UM cliente (por nome, nome fantasia ou CPF/CNPJ): últimas OS, equipamentos, avaliações do serviço, "
      + "contratos e, conforme a permissão, as faturas e o que está em aberto e vencido. Com mais de um cliente "
      + "parecido, devolve os candidatos para o usuário escolher.",
    entrada: entradaCliente,
    schema: { type: "object", properties: { cliente: { type: "string" } }, required: ["cliente"], additionalProperties: false },
    exige: [["clientes", "visualizar"]],
    executar: async (i: z.infer<typeof entradaCliente>, ctx) => historicoCliente(i.cliente, ctx),
  },
  {
    nome: "agenda_semana",
    descricao:
      "Agenda da semana (segunda a domingo) por técnico: as atividades de cada dia pela mesma regra da Linha do tempo. "
      + "semana: 'atual' (padrão) ou 'proxima'.",
    entrada: entradaAgenda,
    schema: { type: "object", properties: { semana: { type: "string", enum: ["atual", "proxima"] } }, additionalProperties: false },
    exige: [["ordens", "visualizar"], ["calendario", "visualizar"]],
    executar: async (i: z.infer<typeof entradaAgenda>, ctx) => agendaSemana(i.semana ?? "atual", ctx),
  },
  {
    nome: "equipe_hoje",
    descricao:
      "Os colaboradores de campo hoje: quem está disponível agora (sem visita em andamento nem a caminho), quantas atividades ainda "
      + "tem no dia e quantas atividades cada um concluiu no mês, do maior para o menor (o destaque do mês é o primeiro).",
    entrada: entradaEquipe,
    schema: { type: "object", properties: {}, additionalProperties: false },
    exige: [["ordens", "visualizar"], ["calendario", "visualizar"]],
    executar: async (_i, ctx) => equipeHoje(ctx),
  },
  {
    nome: "pendencias_pmoc",
    descricao: "Pendências de PMOC: os planos vencendo ou vencidos que ainda não tiveram ciência (os mesmos avisos do sino e das Pendências).",
    entrada: entradaPmoc,
    schema: { type: "object", properties: {}, additionalProperties: false },
    exige: [["pmoc", "visualizar"]],
    executar: async (_i, ctx) => {
      const avisos = await avisosAtivos(ctx.empresaId, ctx.agora ?? new Date());
      const itens: ItemListaIA[] = avisos.map((a) => ({
        rotulo: t(a.nome, 100)!, detalhe: [t(a.cliente, 80), t(a.texto, 120)].filter(Boolean).join(" · "), href: `/pmoc/${a.pmocId}`,
      }));
      return {
        vencidos: avisos.filter((a) => a.tipo !== "VENCENDO").length,
        vencendo: avisos.filter((a) => a.tipo === "VENCENDO").length,
        ...lista("Pendências de PMOC", "/pendencias", avisos.length, itens, MAX_ITENS, undefined, ["pendência", "pendências"]),
      };
    },
  },
];

/* ───────── histórico do cliente ───────── */

const ABERTAS = ["ABERTA", "AGUARDANDO_ATENDIMENTO", "AGENDADA", "EM_ANDAMENTO", "PAUSADA", "AGUARDANDO_PECA"] as const;

async function historicoCliente(termo: string, ctx: ContextoIA) {
  // Fase 7: sem acento, com erro de digitação, CNPJ com ou sem pontos; parecidos voltam para escolher
  const candidatos = await acharClientesIA(termo, ctx.empresaId, { take: 6, visiveis: clientesVisiveis(ctx), memoria: ctx.memoria });
  if (candidatos.length === 0) return { encontrado: false, mensagem: `Nenhum cliente com "${t(termo, 80)}" nesta empresa.` };
  const igual = (n: string | null) => !!n && semAcento(n.trim().toLowerCase()) === semAcento(termo.trim().toLowerCase());
  const exato = candidatos.filter((c) => igual(c.nome) || igual(c.nomeFantasia));
  if (candidatos.length > 1 && exato.length !== 1) {
    const rotulos = rotulosDosClientes(candidatos);
    return {
      encontrado: false,
      escolher: "cliente", opcoes: rotulos, mensagem: "Há mais de um cliente com esse nome. Pergunte qual.",
      ...lista("Clientes encontrados", `/clientes?busca=${encodeURIComponent(termo)}`, candidatos.length,
        candidatos.map((c, k) => ({ rotulo: rotulos[k], detalhe: c.nomeFantasia && c.nomeFantasia !== c.nome ? c.nome : undefined, href: `/clientes/${c.id}` })), MAX_ITENS,
        undefined, ["cliente", "clientes"]),
    };
  }
  const id = (exato[0] ?? candidatos[0]).id;
  const valores = veValores(ctx);
  const contato = !ehTecnico(ctx);
  const verEquip = podeCtx(ctx, "equipamentos", "visualizar");
  const verContratos = podeCtx(ctx, "contratos", "visualizar");
  const verReceber = valores && podeCtx(ctx, "financeiro", "contasReceber");
  const verOs = podeCtx(ctx, "ordens", "visualizar");
  const osDoCliente = comEscopo({ empresaId: ctx.empresaId, clienteId: id }, escopoOs(ctx));
  // A mesma regra das listas que os links abrem: OS cancelada fica fora da lista de OS, contrato cancelado da de Contratos
  const osDaLista = { AND: [osDoCliente, { status: { not: "CANCELADA" as const } }] };
  const contratosDaLista = whereContratos(ctx.empresaId, { clienteId: id });

  const [cli, os, osTotal, osAbertas, equipamentos, equipTotal, avaliacoes, contratos, contratosTotal, faturas, satisfacao] = await Promise.all([
    prisma.cliente.findFirst({
      where: { id, empresaId: ctx.empresaId },
      select: {
        id: true, nome: true, nomeFantasia: true, cpfCnpj: true, ativo: true, email: true, telefone: true, celular: true,
        unidades: { where: { ativo: true }, take: 5, select: { nome: true, cidade: true, estado: true } },
      },
    }),
    verOs ? prisma.ordemServico.findMany({
      where: osDaLista, orderBy: { criadoEm: "desc" }, take: 10,
      select: { id: true, numero: true, status: true, descricao: true, criadoEm: true, dataConclusao: true },
    }) : [],
    verOs ? prisma.ordemServico.count({ where: osDaLista }) : 0,
    verOs ? prisma.ordemServico.count({ where: { AND: [osDoCliente, { status: { in: [...ABERTAS] } }] } }) : 0,
    verEquip ? prisma.equipamento.findMany({
      where: { empresaId: ctx.empresaId, unidade: { clienteId: id }, ativo: true }, take: 10, orderBy: { criadoEm: "desc" },
      select: { id: true, nome: true, marca: true, modelo: true, setor: true, localizacao: true, garantiaAte: true },
    }) : [],
    verEquip ? prisma.equipamento.count({ where: { empresaId: ctx.empresaId, unidade: { clienteId: id }, ativo: true } }) : 0,
    // as últimas para citar; a média e a quantidade são as da ficha do cliente (satisfacaoDosClientes)
    verOs ? prisma.osAceite.findMany({
      where: { empresaId: ctx.empresaId, situacao: "CONFIRMADO", avaliacao: { not: null }, ordemServico: osDaLista }, orderBy: { confirmadoEm: "desc" }, take: 5,
      select: { avaliacao: true, avaliacaoComentario: true, confirmadoEm: true, ordemServico: { select: { id: true, numero: true } } },
    }) : [],
    verContratos ? prisma.contrato.findMany({
      where: contratosDaLista, orderBy: { dataInicio: "desc" }, take: 5,
      select: { id: true, numero: true, status: true, tipo: true, dataInicio: true, dataFim: true, periodicidade: true, intervaloMeses: true, valorMensal: true },
    }) : [],
    // o mesmo filtro da lista de Contratos com ?clienteId= (lib/listas/filtros › whereContratos)
    verContratos ? prisma.contrato.count({ where: contratosDaLista }) : 0,
    valores ? prisma.medicao.findMany({
      where: { empresaId: ctx.empresaId, clienteId: id }, orderBy: { criadoEm: "desc" }, take: 5,
      select: { id: true, numero: true, status: true, valorLiquido: true, criadoEm: true },
    }) : [],
    verOs ? satisfacaoDosClientes(ctx.empresaId, [id], { id: ctx.usuarioId, role: ctx.role, permissoes: ctx.permissoes }) : null,
  ]);
  if (!cli) return { encontrado: false, mensagem: "Cliente não encontrado nesta empresa." };

  const [vencido, emAberto] = verReceber
    ? await Promise.all([
      receberPorCliente(ctx, { ...paramsFinanceiros("vencidas"), clienteId: id }, "Vencido"),
      receberPorCliente(ctx, { card: "EM_ABERTO", periodo: "todos", clienteId: id }, "Em aberto"),
    ])
    : [null, null];

  const notas = satisfacao?.get(id) ?? SEM_AVALIACAO;
  const listas = [
    verOs ? lista("Ordens de serviço", `/ordens?clienteId=${cli.id}&periodo=todos`, osTotal, os.map((o) => ({
      rotulo: o.numero, detalhe: [LABELS_STATUS_OS[o.status] ?? o.status, dataBR(o.criadoEm), t(o.descricao, 80)].filter(Boolean).join(" · "), href: `/ordens/${o.id}`,
    })), 10, undefined, ["OS", "OS"]) : null,
    verEquip ? lista("Equipamentos", `/clientes/${cli.id}`, equipTotal, equipamentos.map((e) => ({
      rotulo: e.nome || [e.marca, e.modelo].filter(Boolean).join(" ") || "Equipamento",
      // setor e local costumam vir iguais ("Restaurante"): aparece uma vez
      detalhe: [...new Set([e.setor, e.localizacao, e.garantiaAte ? `garantia até ${diaBR(e.garantiaAte)}` : null].filter(Boolean))].join(" · ") || undefined,
      href: `/equipamentos/${e.id}`,
    })), 10, undefined, ["equipamento", "equipamentos"]) : null,
    verContratos ? lista("Contratos", `/contratos?clienteId=${cli.id}&status=TODOS`, contratosTotal, contratos.map((c) => ({
      rotulo: c.numero,
      detalhe: [contratoVencido(c, ctx.agora) ? "Vencido" : LABELS_STATUS_CONTRATO[c.status] ?? c.status, LABELS_TIPO_CONTRATO[c.tipo] ?? c.tipo, `${diaBR(c.dataInicio) ?? "?"} a ${diaBR(c.dataFim) ?? "sem fim"}`,
        ...(passoCobranca(c) > 1 ? [`cobrança ${textoFrequencia(passoCobranca(c))}`] : [])].join(" · "),
      ...(valores && c.valorMensal != null ? { valor: Number(c.valorMensal) } : {}), href: `/contratos/${c.id}`,
    })), 5, undefined, ["contrato", "contratos"]) : null,
  ].filter(Boolean);

  return {
    encontrado: true,
    cliente: {
      nome: nomeCli(cli), razaoSocial: cli.nome, documento: cli.cpfCnpj, ativo: cli.ativo, href: `/clientes/${cli.id}`,
      locais: cli.unidades.map((u) => [u.nome, u.cidade && `${u.cidade}/${u.estado ?? ""}`].filter(Boolean).join(" · ")),
      ...(contato ? { email: cli.email, telefone: cli.telefone, celular: cli.celular } : {}),
    },
    os: verOs ? { total: osTotal, abertas: osAbertas } : undefined,
    avaliacoes: verOs ? {
      quantidade: notas.avaliacoes,
      media: notas.media,
      ultimas: avaliacoes.map((a) => ({ nota: a.avaliacao, comentario: t(a.avaliacaoComentario, 200), os: a.ordemServico.numero, data: dataBR(a.confirmadoEm), href: `/ordens/${a.ordemServico.id}` })),
    } : undefined,
    faturas: valores ? faturas.map((m) => ({ numero: m.numero, status: m.status, valor: num(m.valorLiquido), data: dataBR(m.criadoEm), href: `/financeiro/faturas/${m.id}` })) : undefined,
    financeiro: verReceber ? {
      vencido: { quantidade: vencido!.quantidade, total: vencido!.total, href: vencido!.href },
      emAberto: { quantidade: emAberto!.quantidade, total: emAberto!.total, href: emAberto!.href },
    } : undefined,
    listas,
    observacaoPermissao: [
      valores ? null : "Valores omitidos: o perfil do usuário não vê o financeiro.",
      contato ? null : "Telefone e e-mail do cliente omitidos para o perfil técnico.",
    ].filter(Boolean).join(" ") || undefined,
  };
}

/* ───────── agenda da semana ───────── */

async function equipeHoje(ctx: ContextoIA) {
  const agora = ctx.agora ?? new Date();
  const hoje = hojeBR(agora);
  const quem = { id: ctx.usuarioId, role: ctx.role, permissoes: ctx.permissoes };
  // Quem vê só as próprias OS não vê a visita do colega: a disponibilidade sairia errada
  if (Object.keys(escopoOs(ctx)).length) return { mensagem: "O perfil vê só as próprias OS: a disponibilidade da equipe não está liberada." };
  const [{ tecnicos: equipe }, atividades, doMes] = await Promise.all([
    tecnicosDaOperacao(ctx.empresaId), atividadesDoDia(ctx.empresaId, quem, hoje, agora),
    prisma.atividadeOs.groupBy({
      by: ["tecnicoId"], _count: { _all: true },
      where: { empresaId: ctx.empresaId, status: "CONCLUIDA", tecnicoId: { not: null }, concluidaEm: { gte: inicioMesBR(agora), lt: inicioMesBR(agora, 1) }, ordemServico: comEscopo({ empresaId: ctx.empresaId }, escopoOs(ctx)) },
    }),
  ]);
  const concluidas = new Map(doMes.map((x) => [x.tecnicoId, x._count._all]));
  const linhas = equipe.map((x) => {
    const minhas = atividades.filter((a) => a.tecnicoIds.includes(x.id));
    const emCampo = minhas.find((a) => a.situacao === "EM_ANDAMENTO" || a.situacao === "EM_DESLOCAMENTO");
    return { nome: x.nome, emCampo: emCampo?.cliente ?? null, restantes: minhas.filter((a) => a.situacao === "AGENDADA" || a.situacao === "PENDENTE").length, noMes: concluidas.get(x.id) ?? 0 };
  });
  const livres = linhas.filter((l) => !l.emCampo).sort((a, b) => a.restantes - b.restantes || a.nome.localeCompare(b.nome, "pt-BR"));
  return {
    equipe: linhas.length,
    emAtendimento: linhas.filter((l) => l.emCampo).map((l) => ({ nome: t(l.nome, 80), cliente: t(l.emCampo, 80) })),
    concluidasNoMes: linhas.filter((l) => l.noMes > 0).sort((a, b) => b.noMes - a.noMes || a.nome.localeCompare(b.nome, "pt-BR")).slice(0, MAX_ITENS).map((l) => ({ nome: t(l.nome, 80), atividades: l.noMes })),
    ...lista("Colaboradores disponíveis agora", `/linha-do-tempo?dia=${hoje}`, livres.length, livres.map((l) => ({
      rotulo: t(l.nome, 80)!, detalhe: l.restantes ? `${plural(l.restantes, "atividade agendada", "atividades agendadas")} hoje` : "sem atividade agendada hoje", href: `/linha-do-tempo?dia=${hoje}`,
    })), MAX_ITENS, undefined, ["colaborador", "colaboradores"]),
  };
}

async function agendaSemana(semana: "atual" | "proxima", ctx: ContextoIA) {
  const agora = ctx.agora ?? new Date();
  const base = lerPeriodo({ periodo: "semana" }, agora);
  const ini = semana === "atual" ? base.dias!.de! : diaMais(base.dias!.de!, 7);
  const dias = Array.from({ length: 7 }, (_, k) => diaMais(ini, k));
  const quem = { id: ctx.usuarioId, role: ctx.role, permissoes: ctx.permissoes };
  // No app, a agenda é a da pessoa: nem a visita do colega nem o nome de quem não está com ela
  const campo = ehTecnico(ctx);
  const porDia = (await Promise.all(dias.map((d) => atividadesDoDia(ctx.empresaId, quem, d, agora))))
    .map((xs) => (campo ? xs.filter((a) => a.tecnicoIds.includes(ctx.tecnicoId ?? "")).map((a) => ({ ...a, tecnicoIds: [ctx.tecnicoId!] })) : xs));

  const tecIds = [...new Set(porDia.flat().flatMap((a) => a.tecnicoIds))];
  const tecnicos = tecIds.length ? await prisma.tecnico.findMany({ where: { empresaId: ctx.empresaId, id: { in: tecIds } }, select: { id: true, nome: true } }) : [];
  const nome = new Map(tecnicos.map((x) => [x.id, x.nome]));

  type Linha = { id: string | null; total: number; porDia: number[] };
  const linhas = new Map<string, Linha>();
  porDia.forEach((atividades, k) => {
    for (const a of atividades) {
      const donos = a.tecnicoIds.length ? a.tecnicoIds : [null];
      for (const id of donos) {
        const chave = id ?? "-";
        const l = linhas.get(chave) ?? { id, total: 0, porDia: Array(7).fill(0) };
        l.total += 1; l.porDia[k] += 1;
        linhas.set(chave, l);
      }
    }
  });
  const rotuloDia = (d: string) => `${NOMES_DIA[new Date(`${d}T12:00:00Z`).getUTCDay()]} ${d.slice(8, 10)}/${d.slice(5, 7)}`;
  const ordenadas = [...linhas.values()].sort((a, b) => b.total - a.total || (nome.get(a.id ?? "") ?? "").localeCompare(nome.get(b.id ?? "") ?? "", "pt-BR"));
  const itens: ItemListaIA[] = ordenadas.map((l) => {
    const primeiro = l.porDia.findIndex((n) => n > 0);
    return {
      rotulo: l.id ? nome.get(l.id) ?? "Técnico" : "Sem técnico",
      detalhe: `${plural(l.total, "atividade", "atividades")} · ${l.porDia.map((n, k) => (n ? `${rotuloDia(dias[k])}: ${n}` : null)).filter(Boolean).join(" · ")}`,
      href: `/linha-do-tempo?dia=${dias[primeiro]}`,
    };
  });
  const total = porDia.reduce((s, xs) => s + xs.length, 0);
  return {
    semana: `${diaBR(dias[0])} a ${diaBR(dias[6])}`,
    hoje: hojeBR(agora),
    porDia: dias.map((d, k) => ({ dia: rotuloDia(d), atividades: porDia[k].length, href: `/linha-do-tempo?dia=${d}` })),
    ...lista(`Agenda de ${diaBR(dias[0])} a ${diaBR(dias[6])}`, `/linha-do-tempo?dia=${dias[0]}`, total, itens, MAX_ITENS, undefined, ["atividade", "atividades"]),
    // A lista é por técnico: a atividade com dois técnicos aparece nos dois (o total conta a atividade uma vez)
    restantes: Math.max(0, ordenadas.length - Math.min(itens.length, MAX_ITENS)),
    observacao: "Atividades agendadas por dia, pela regra da Linha do tempo. Uma atividade com mais de um técnico conta para cada um deles.",
  };
}
