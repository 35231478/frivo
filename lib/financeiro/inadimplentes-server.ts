import { prisma } from "@/lib/prisma";
import { enviarLembreteContasVencidas } from "@/lib/email";
import { resumoDoLancamento } from "@/lib/financeiro/parcelas";
import { SELECT_SERIE_RECEBER, serieDaConta } from "@/lib/financeiro/serie";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { condStatusVisualReceber } from "@/lib/listas/filtros";
import { registrarEventoCR } from "@/lib/financeiro/conta-receber-server";
import { ROTULO_EVENTO_CR } from "@/lib/financeiro/conta-receber-gestao";
import { inicioHojeBR } from "@/lib/fuso";
import {
  analisarInadimplentes, analisarResolvidas, JANELA_RESOLVIDAS_DIAS, TIPOS_HISTORICO_COBRANCA,
  type AnaliseInadimplentes, type ContaInadimplencia, type ContaResolvida, type EventoCobranca,
} from "@/lib/financeiro/inadimplentes";
import { nomeDoCliente } from "@/lib/financeiro/sem-cliente";
import { diaDaReceita } from "@/lib/financeiro/competencia";
import { ROTULO_ORIGEM_EXTRATO } from "@/lib/financeiro/extrato";
import { origemDaContaReceber, SELECT_ORIGEM_RECEBER } from "@/lib/financeiro/extrato-lancamento-server";
import { chaveDiaCivil } from "@/lib/fuso";
import { lerPeriodo, periodoTela, type PeriodoTela } from "@/lib/periodo";
import type { Base } from "@/lib/relatorios/fontes";
import { baseDaUrl, ROTULO_BASE } from "@/lib/relatorios/modelos";
import { filtrar, filtrosEmTexto, marcadosDaUrl, type Campo, type FiltroMontado, type Registro } from "@/lib/relatorios/montador";

type Db = Pick<typeof prisma, "contaReceber" | "contaReceberEvento">;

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
  return analisarInadimplentes(await contasVencidas(empresaId, agora, db), agora);
}

async function contasVencidas(empresaId: string, agora: Date, db: Db): Promise<ContaInadimplencia[]> {
  const contas = await db.contaReceber.findMany({
    where: { AND: [{ empresaId, excluidaEm: null }, condStatusVisualReceber("VENCIDO", agora) as object] },
    select: {
      id: true, numero: true, descricao: true, status: true, valor: true, valorRecebido: true, dataVencimento: true, clienteId: true,
      previsaoRecebimento: true, boletoStatus: true,
      cliente: { select: SELECT_CONTATO },
      // Número da parcela (18/12): o "2/3" na frente da descrição, como nas listas
      ...SELECT_SERIE_RECEBER,
    },
  });
  const ultimas = contas.length
    ? await db.contaReceberEvento.groupBy({
      // Caçada da cobrança K-7: só a cobrança feita por alguém (usuarioId) põe a parcela "Em andamento". O lembrete
      // automático da régua (D0 no dia do vencimento) deixava toda parcela da régua fora de Atrasadas para sempre.
      by: ["contaReceberId"], where: { empresaId, tipo: "COBRANCA_ENVIADA", usuarioId: { not: null }, contaReceberId: { in: contas.map((c) => c.id) } },
      _max: { criadoEm: true },
    })
    : [];
  const ultimaDe = new Map(ultimas.map((u) => [u.contaReceberId, u._max.criadoEm]));
  return contas.map((c) => ({
    id: c.id, numero: c.numero, descricao: resumoDoLancamento({ descricao: c.descricao, ...serieDaConta(c) }), status: c.status, valor: Number(c.valor), valorRecebido: Number(c.valorRecebido),
    dataVencimento: c.dataVencimento, clienteId: c.clienteId ?? "", clienteNome: nomeDoCliente(c.cliente),
    clienteWhatsapp: c.cliente && whatsappDe(c.cliente), clienteEmail: c.cliente && emailDe(c.cliente),
    ultimaCobrancaEm: ultimaDe.get(c.id) ?? null, previsaoRecebimento: c.previsaoRecebimento, boletoStatus: c.boletoStatus,
  }));
}

/**
 * A aba Resolvidas: as contas da empresa recebidas, marcadas como perda ou renegociadas nos últimos
 * JANELA_RESOLVIDAS_DIAS dias (com um dia de folga no corte por causa do fuso); a regra fina (estava vencida quando
 * foi resolvida?) é a de analisarResolvidas.
 */
export async function resolvidasDaEmpresa(empresaId: string, agora: Date = new Date(), db: Db = prisma): Promise<ContaResolvida[]> {
  const desde = inicioHojeBR(agora, -(JANELA_RESOLVIDAS_DIAS + 1));
  const contas = await db.contaReceber.findMany({
    where: {
      empresaId, excluidaEm: null, dataVencimento: { lt: agora },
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
  return analisarResolvidas(contas.map((c) => ({
    id: c.id, numero: c.numero, descricao: resumoDoLancamento({ descricao: c.descricao, ...serieDaConta(c) }), status: c.status,
    clienteId: c.clienteId ?? "", clienteNome: nomeDoCliente(c.cliente),
    valor: Number(c.valor), valorRecebido: Number(c.valorRecebido), valorPerda: c.valorPerda === null ? null : Number(c.valorPerda),
    dataVencimento: c.dataVencimento, dataRecebimento: c.dataRecebimento, perdaEm: c.perdaEm, renegociadaEm: c.renegociadaEm?.criadoEm ?? null,
  })), agora);
}

const PILULAS: readonly Campo[] = ([
  ["origem", "Origem do lançamento"], ["cliente", "Cliente"], ["categoria", "Categoria", "Sem categoria"], ["centro", "Centro de custo", "Sem centro de custo"], ["conta", "Conta", "Sem conta informada"],
] as const).map(([id, titulo, vazio]) => ({ id, titulo, papel: "grupo", tipo: "texto", filtro: true, ...(vazio && { vazio }) }));

export interface RecorteInadimplentes { periodo: PeriodoTela; base: Base; filtros: FiltroMontado[] }

/**
 * A tela e o Exportar: as vencidas e as resolvidas dentro do Filtrar período por (vencimento ou competência; sem período,
 * tudo) e das pílulas, como no Conta Azul. A conta com rateio entra
 * inteira quando uma das partes passa: aqui se cobra, renegocia e baixa a conta, não a parte. A
 * baixa não se escolhe: a conta em aberto não tem.
 */
export async function inadimplentesDoPedido(empresaId: string, sp: Record<string, string | undefined>, agora: Date = new Date(), db: typeof prisma = prisma):
  Promise<{ analise: AnaliseInadimplentes; resolvidas: ContaResolvida[]; recorte: RecorteInadimplentes }> {
  const periodo = lerPeriodo(sp, agora, { permitirTodos: true, padrao: "todos" });
  const base = baseDaUrl(sp.base) === "competencia" ? "competencia" as const : "vencimento" as const;
  const [vencidas, resolvidas] = await Promise.all([contasVencidas(empresaId, agora, db), resolvidasDaEmpresa(empresaId, agora, db)]);
  const nome = { nome: true } as const;
  const contas = await db.contaReceber.findMany({
    where: { empresaId, id: { in: [...vencidas, ...resolvidas].map((c) => c.id) } },
    select: {
      ...SELECT_ORIGEM_RECEBER, id: true, clienteId: true, contaBancariaId: true, categoriaId: true, centroCustoId: true, dataVencimento: true, dataCompetencia: true, refAno: true, refMes: true, criadoEm: true,
      cliente: { select: { nome: true, nomeFantasia: true } }, contaBancaria: { select: nome }, categoriaFinanceira: { select: nome }, centroCusto: { select: nome },
      rateios: { select: { categoriaId: true, categoria: { select: nome }, centros: { select: { centroCustoId: true, centroCusto: { select: nome } } } } },
    },
  });
  const registros: Registro[] = contas.flatMap((c) => {
    const dia = base === "competencia" ? diaDaReceita(c) : c.dataVencimento ? chaveDiaCivil(c.dataVencimento) : null;
    const dias = periodo.dias;
    if (dias && (!dia || (dias.de && dia < dias.de) || (dias.ate && dia > dias.ate))) return [];
    const partes = c.rateios.length ? c.rateios.flatMap((r) => (r.centros.length ? r.centros : [null]).map((k) => ({ categoriaId: r.categoriaId, categoria: r.categoria.nome, centroId: k?.centroCustoId ?? null, centro: k?.centroCusto.nome })))
      : [{ categoriaId: c.categoriaId, categoria: c.categoriaFinanceira?.nome, centroId: c.centroCustoId, centro: c.centroCusto?.nome }];
    return partes.map((x) => ({
      chave: c.id, ids: { cliente: c.clienteId, categoria: x.categoriaId, centro: x.centroId, conta: c.contaBancariaId },
      v: {
        origem: ROTULO_ORIGEM_EXTRATO[origemDaContaReceber(c)], cliente: nomeDoCliente(c.cliente),
        categoria: x.categoria ?? null, centro: x.centro ?? null, conta: c.contaBancaria?.nome ?? null,
      },
    }));
  });
  const { registros: passam, filtros } = filtrar(PILULAS, registros, marcadosDaUrl(sp));
  const ficam = new Set(passam.map((r) => r.chave));
  return {
    analise: analisarInadimplentes(vencidas.filter((c) => ficam.has(c.id)), agora), resolvidas: resolvidas.filter((c) => ficam.has(c.id)),
    recorte: { periodo: periodoTela(periodo), base, filtros },
  };
}

/** O período e as pílulas escritos no cabeçalho do Exportar */
export const recorteEmTexto = (r: RecorteInadimplentes): string[] => [
  ...(r.periodo.tipo === "todos" ? [] : [`${ROTULO_BASE[r.base]}: ${r.periodo.rotulo}`]), ...filtrosEmTexto(r.filtros),
];

/** O histórico de cobranças do cliente (só da empresa): os eventos de cobrança das contas dele, o mais novo primeiro */
export async function historicoCobrancaCliente(empresaId: string, clienteId: string, limite = 100, db: Db = prisma): Promise<EventoCobranca[]> {
  const eventos = await db.contaReceberEvento.findMany({
    where: { empresaId, tipo: { in: [...TIPOS_HISTORICO_COBRANCA] }, contaReceber: { empresaId, clienteId } },
    orderBy: [{ criadoEm: "desc" }, { id: "desc" }], take: limite,
    select: {
      id: true, tipo: true, detalhe: true, criadoEm: true, contaReceberId: true,
      contaReceber: { select: { numero: true } }, usuario: { select: { nome: true } },
    },
  });
  return eventos.map((e) => ({
    id: e.id, em: e.criadoEm.toISOString(), tipo: e.tipo, rotulo: ROTULO_EVENTO_CR[e.tipo] ?? e.tipo,
    contaId: e.contaReceberId, numero: e.contaReceber.numero, detalhe: e.detalhe, quem: e.usuario?.nome ?? "Frivo",
  }));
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
  const abertas = await db.contaReceber.findMany({
    where: { id: { in: p.contas }, empresaId: p.empresaId, clienteId: p.clienteId, excluidaEm: null, status: { in: ["A_RECEBER", "ATRASADO"] } },
    select: { id: true },
  });
  if (!abertas.length) return { registradas: 0 };
  let para: string | undefined;
  if (p.enviar && p.canal === "email") {
    const r = await enviarLembreteContasVencidas(p.empresaId, p.clienteId, abertas.map((c) => c.id));
    if (!r.ok) return { registradas: 0, erro: r.erro ?? "O e-mail não saiu." };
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
