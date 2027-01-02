import { prisma } from "@/lib/prisma";
import { enviarLembreteContasVencidas, linkDoBoletoEmAberto } from "@/lib/email";
import { resumoDoLancamento } from "@/lib/financeiro/parcelas";
import { SELECT_SERIE_RECEBER, serieDaConta } from "@/lib/financeiro/serie";
import { MSG_JA_PAGA, semAsPagasNoBanco } from "@/lib/financeiro/conferir-antes-de-cobrar-server";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { condStatusVisualReceber } from "@/lib/listas/filtros";
import { registrarEventoCR } from "@/lib/financeiro/conta-receber-server";
import { ROTULO_EVENTO_CR } from "@/lib/financeiro/conta-receber-gestao";
import { chaveDiaBR, chaveDiaCivil, inicioHojeBR, periodoDiaCivil } from "@/lib/fuso";
import { feriadosDaEmpresa } from "@/lib/atendimento/prazo-server";
import { cobradaPorBoleto, textoSemJuros } from "@/lib/financeiro/dia-util-cobranca";
import type { Prisma } from "@prisma/client";
import { lerPeriodo, periodoTela, type PeriodoTela } from "@/lib/periodo";
import { lembretesNaoEnviados, TIPO_NAO_ENVIADO } from "@/lib/financeiro/lembrete-nao-enviado-server";
import type { ParamsUrl } from "@/lib/listagem";
import { baseDaAnalise, marcadosDaAnalise, pilulasDasContas } from "@/lib/financeiro/analise-base-server";
import type { Base } from "@/lib/relatorios/fontes";
import type { FiltroMontado } from "@/lib/relatorios/montador";
import {
  analisarInadimplentes, analisarResolvidas, JANELA_RESOLVIDAS_DIAS, TIPOS_HISTORICO_COBRANCA,
  BASE_INADIMPLENTES, type AnaliseInadimplentes, type ContaInadimplencia, type ContaResolvida, type ContaResolvidaBruta, type EventoCobranca,
} from "@/lib/financeiro/inadimplentes";
import { nomeDoCliente } from "@/lib/financeiro/sem-cliente";
import { contaDeFatura, contaDeObra } from "@/lib/financeiro-status";

type Db = Pick<typeof prisma, "contaReceber" | "contaReceberEvento" | "cobrancaLembrete">;

/** O WhatsApp e o e-mail de cobrança do cliente: a mesma regra das mensagens do Contas a receber */
const SELECT_CONTATO = { nome: true, nomeFantasia: true, email: true, telefone: true, celular: true, whatsappFaturamento: true, emailsFaturamento: true } as const;
type ClienteContato = { nome: string; nomeFantasia: string | null; email: string | null; telefone: string | null; celular: string | null; whatsappFaturamento: string | null; emailsFaturamento: string[] };
const whatsappDe = (c: ClienteContato) => c.whatsappFaturamento ?? c.celular ?? c.telefone ?? null;
const emailDe = (c: ClienteContato) => c.emailsFaturamento?.[0] ?? c.email ?? null;

/**
 * A Análise de inadimplentes da empresa (lib/financeiro/inadimplentes.ts): lê só as vencidas em aberto da empresa,
 * com a mesma condição do card "Vencidos" do Contas a receber (sem a excluída), e agrupa por cliente. C4: com a última
 * cobrança registrada de cada conta (o histórico) e a previsão de recebimento, que separam Atrasadas de Em andamento.
 */
export async function inadimplentesDaEmpresa(empresaId: string, agora: Date = new Date(), db: Db = prisma): Promise<AnaliseInadimplentes> {
  return analisarInadimplentes(await lerVencidas(empresaId, agora, db), agora);
}

/** As contas cujo último e-mail voltou (o envio seguinte, que não voltou, tira o aviso) */
async function contasComEmailDevolvido(empresaId: string, ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const ultimos = await prisma.emailLog.findMany({
    where: { empresaId, referenciaTipo: "ContaReceber", referenciaId: { in: ids } }, orderBy: { enviadoEm: "desc" }, distinct: ["referenciaId"],
    select: { referenciaId: true, devolvidoEm: true },
  });
  return new Set(ultimos.flatMap((e) => (e.devolvidoEm ? [e.referenciaId!] : [])));
}

async function lerVencidas(empresaId: string, agora: Date, db: Db, onde: Prisma.ContaReceberWhereInput = {}): Promise<ContaInadimplencia[]> {
  const contas = await db.contaReceber.findMany({
    where: { AND: [{ empresaId, excluidaEm: null }, condStatusVisualReceber("VENCIDO", agora) as object, onde] },
    select: {
      id: true, numero: true, descricao: true, status: true, valor: true, valorRecebido: true, dataVencimento: true, clienteId: true,
      previsaoRecebimento: true, boletoStatus: true, formaPagamento: true, medicaoId: true, projetoId: true, lancamento: { select: { medicaoId: true, projetoId: true } },
      cliente: { select: SELECT_CONTATO },
      // Número da parcela (18/12): o "2/3" na frente da descrição, como nas listas
      ...SELECT_SERIE_RECEBER,
      boletoId: true, boletoPdfUrl: true, boletoUrl: true,
    },
  });
  const devolvidas = await contasComEmailDevolvido(empresaId, contas.map((c) => c.id));
  const ultimas = contas.length
    ? await db.contaReceberEvento.groupBy({
      // Caçada da cobrança K-7: só a cobrança feita por alguém (usuarioId) põe a parcela "Em andamento". O lembrete
      // automático da régua (D0 no dia do vencimento) deixava toda parcela da régua fora de Atrasadas para sempre.
      by: ["contaReceberId"], where: { empresaId, tipo: "COBRANCA_ENVIADA", usuarioId: { not: null }, contaReceberId: { in: contas.map((c) => c.id) } },
      _max: { criadoEm: true },
    })
    : [];
  const feriados = await feriadosDaEmpresa(prisma, empresaId), hoje = chaveDiaBR(agora);
  const ultimaDe = new Map(ultimas.map((u) => [u.contaReceberId, u._max.criadoEm]));
  return contas.map((c) => ({
    linkBoleto: linkDoBoletoEmAberto(c) || null,
    id: c.id, numero: c.numero, descricao: resumoDoLancamento({ descricao: c.descricao, ...serieDaConta(c) }), status: c.status, valor: Number(c.valor), valorRecebido: Number(c.valorRecebido),
    dataVencimento: c.dataVencimento, clienteId: c.clienteId ?? "", clienteNome: nomeDoCliente(c.cliente),
    ...(devolvidas.has(c.id) && { emailDevolvido: true }),
    clienteWhatsapp: c.cliente && whatsappDe(c.cliente), clienteEmail: c.cliente && emailDe(c.cliente),
    ultimaCobrancaEm: ultimaDe.get(c.id) ?? null, previsaoRecebimento: c.previsaoRecebimento, boletoStatus: c.boletoStatus, faturada: contaDeFatura(c), daObra: contaDeObra(c),
    semJuros: c.dataVencimento ? textoSemJuros(chaveDiaCivil(c.dataVencimento), hoje, cobradaPorBoleto(c), feriados) : null,
  }));
}

/**
 * A aba Resolvidas: as contas da empresa recebidas, marcadas como perda ou renegociadas nos últimos
 * JANELA_RESOLVIDAS_DIAS dias (com um dia de folga no corte por causa do fuso); a regra fina (estava vencida quando
 * foi resolvida?) é a de analisarResolvidas.
 */
export async function resolvidasDaEmpresa(empresaId: string, agora: Date = new Date(), db: Db = prisma): Promise<ContaResolvida[]> {
  return analisarResolvidas(await lerResolvidas(empresaId, agora, db), agora);
}

async function lerResolvidas(empresaId: string, agora: Date, db: Db, onde: Prisma.ContaReceberWhereInput = {}): Promise<ContaResolvidaBruta[]> {
  const desde = inicioHojeBR(agora, -(JANELA_RESOLVIDAS_DIAS + 1));
  const contas = await db.contaReceber.findMany({
    where: {
      empresaId, excluidaEm: null, dataVencimento: { lt: agora }, AND: [onde],
      OR: [
        { status: "RECEBIDO", dataRecebimento: { gte: desde } },
        { status: "PERDA", perdaEm: { gte: desde } },
        { status: "RENEGOCIADO", renegociadaEm: { criadoEm: { gte: desde } } },
      ],
    },
    select: {
      id: true, numero: true, descricao: true, status: true, valor: true, valorRecebido: true, valorPerda: true, clienteId: true,
      dataVencimento: true, dataRecebimento: true, perdaEm: true, renegociadaEm: { select: { criadoEm: true } },
      cliente: { select: { nome: true, nomeFantasia: true } },
      ...SELECT_SERIE_RECEBER,
    },
  });
  return contas.map((c) => ({
    id: c.id, numero: c.numero, descricao: resumoDoLancamento({ descricao: c.descricao, ...serieDaConta(c) }), status: c.status,
    clienteId: c.clienteId ?? "", clienteNome: nomeDoCliente(c.cliente),
    valor: Number(c.valor), valorRecebido: Number(c.valorRecebido), valorPerda: c.valorPerda === null ? null : Number(c.valorPerda),
    dataVencimento: c.dataVencimento, dataRecebimento: c.dataRecebimento, perdaEm: c.perdaEm, renegociadaEm: c.renegociadaEm?.criadoEm ?? null,
  }));
}

export interface RelatorioInadimplentes {
  analise: AnaliseInadimplentes;
  resolvidas: ContaResolvida[];
  periodo: PeriodoTela;
  base: Base;
  filtros: FiltroMontado[];
}

/**
 * O relatório da tela e do Exportar: as vencidas e as resolvidas no período pela data de "Filtrar período por" e pelas
 * pílulas (Conta Azul, linhas 160 e 161). Sem período, todas. Pela baixa: a vencida que recebeu uma parte no período e a
 * resolvida pelo dia em que se resolveu.
 */
export async function relatorioInadimplentes(empresaId: string, sp: ParamsUrl, agora: Date = new Date(), db: Db = prisma): Promise<RelatorioInadimplentes> {
  const periodo = lerPeriodo(sp, agora, { permitirTodos: true, padrao: "todos" }), dias = periodo.dias;
  const base = baseDaAnalise(sp, BASE_INADIMPLENTES);
  const faixa = dias ? periodoDiaCivil(dias.de, dias.ate) : null;
  const onde: Prisma.ContaReceberWhereInput = !faixa ? {}
    : base === "competencia" ? { OR: [{ dataCompetencia: faixa }, { dataCompetencia: null, dataVencimento: faixa }] } : { dataVencimento: faixa };
  const [vencidas, resolvidas] = await Promise.all([
    lerVencidas(empresaId, agora, db, faixa && base === "baixa" ? { recebimentos: { some: { estornadoEm: null, data: faixa } } } : onde),
    lerResolvidas(empresaId, agora, db, base === "baixa" ? {} : onde),
  ]);
  const noDia = (d: string) => base !== "baixa" || ((!dias?.de || d >= dias.de) && (!dias?.ate || d <= dias.ate));
  // As pílulas oferecem só o que está nas abas: a resolvida que não entra na aba também não entra na lista
  const naAba = new Set(analisarResolvidas(resolvidas, agora).filter((r) => noDia(r.resolvidaEm)).map((r) => r.id));
  const daAba = resolvidas.filter((r) => naAba.has(r.id));
  const { partes, filtros } = await pilulasDasContas(empresaId, [...vencidas, ...daAba].map((c) => c.id), marcadosDaAnalise(sp));
  const comParte = <T extends { id: string }>(l: T[]) => l.flatMap((c) => { const parte = partes.get(c.id); return parte ? [{ ...c, parte }] : []; });
  return { analise: analisarInadimplentes(comParte(vencidas), agora), resolvidas: analisarResolvidas(comParte(daAba), agora), periodo: periodoTela(periodo), base, filtros };
}

/** O histórico de cobranças do cliente (só da empresa): os eventos de cobrança das contas dele e os lembretes que não saíram, o mais novo primeiro */
export async function historicoCobrancaCliente(empresaId: string, clienteId: string, limite = 100, db: Db = prisma): Promise<EventoCobranca[]> {
  const [eventos, naoEnviados] = await Promise.all([db.contaReceberEvento.findMany({
    where: { empresaId, tipo: { in: [...TIPOS_HISTORICO_COBRANCA] }, contaReceber: { empresaId, clienteId } },
    orderBy: [{ criadoEm: "desc" }, { id: "desc" }], take: limite,
    select: {
      id: true, tipo: true, detalhe: true, criadoEm: true, contaReceberId: true,
      contaReceber: { select: { numero: true } }, usuario: { select: { nome: true } },
    },
  }), lembretesNaoEnviados(empresaId, { clienteId }, limite, db)]);
  const lista: EventoCobranca[] = eventos.map((e) => ({
    id: e.id, em: e.criadoEm.toISOString(), tipo: e.tipo, rotulo: ROTULO_EVENTO_CR[e.tipo] ?? e.tipo,
    contaId: e.contaReceberId, numero: e.contaReceber.numero, detalhe: e.detalhe, quem: e.usuario?.nome ?? "Frivo",
  }));
  for (const l of naoEnviados) lista.push({
    id: l.id, em: l.em.toISOString(), tipo: TIPO_NAO_ENVIADO, rotulo: ROTULO_EVENTO_CR[TIPO_NAO_ENVIADO], contaId: l.contaId, numero: l.numero, detalhe: l.detalhe, quem: "Frivo",
  });
  return lista.sort((a, b) => b.em.localeCompare(a.em)).slice(0, limite);
}

export type CanalLembrete = "whatsapp" | "email";

/**
 * Enviar lembrete (o WhatsApp ou o e-mail abertos à mão, como a cobrança da conta): registra a cobrança em cada conta
 * escolhida, do cliente e da empresa, que ainda está em aberto (a que foi paga no meio do caminho fica de fora).
 * `enviar` (só no e-mail): o Frivo manda a mensagem pelo e-mail da empresa e só registra se ela saiu; a falha volta em
 * `erro`. Sem ele, quem envia é a pessoa, no programa que a tela abriu. Devolve quantas foram registradas.
 */
export async function registrarLembreteCliente(p: {
  empresaId: string; clienteId: string; contas: string[]; canal: CanalLembrete; usuarioId: string; enviar?: boolean;
}, db: typeof prisma = prisma): Promise<{ registradas: number; para?: string; erro?: string }> {
  let abertas = await db.contaReceber.findMany({
    where: { id: { in: p.contas }, empresaId: p.empresaId, clienteId: p.clienteId, excluidaEm: null, OR: [{ status: { in: ["A_RECEBER", "ATRASADO"] } }, condStatusVisualReceber("VENCIDO") as object] },
    select: { id: true },
  });
  if (!abertas.length) return { registradas: 0 };
  let para: string | undefined;
  if (p.enviar && p.canal === "email") {
    const emAberto = new Set(await semAsPagasNoBanco(p.empresaId, abertas.map((c) => c.id)));
    abertas = abertas.filter((c) => emAberto.has(c.id));
    if (!abertas.length) return { registradas: 0, erro: MSG_JA_PAGA };
    const r = await enviarLembreteContasVencidas(p.empresaId, p.clienteId, abertas.map((c) => c.id));
    if (!r.ok) return { registradas: 0, erro: r.erro ?? "O e-mail não saiu. Tente de novo." };
    para = [r.para, ...(r.cc ?? [])].filter(Boolean).join(", ");
  }
  const agora = new Date();
  const detalhe = `${p.canal === "whatsapp" ? "WhatsApp" : "E-mail"}${para ? ` para ${para}` : ""} (lembrete pelos Inadimplentes${abertas.length > 1 ? `, ${abertas.length} contas` : ""})`;
  for (const c of abertas) {
    await db.contaReceber.update({ where: { id: c.id }, data: { notificacaoEnviadaEm: agora } });
    await registrarEventoCR({ empresaId: p.empresaId, contaReceberId: c.id, tipo: "COBRANCA_ENVIADA", usuarioId: p.usuarioId, detalhe }, db);
  }
  return { registradas: abertas.length, ...(para && { para }) };
}
