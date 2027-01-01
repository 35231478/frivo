/**
 * Frivo IA, Fase 6: SUA SEMANA, o lado do servidor. Seis cartões, cada um com a consulta da tela que o link abre:
 *  - OS do PMOC a gerar: o mesmo plano do cronograma (planejarCronograma), o que falta criar nos planos publicados;
 *  - Contratos vencendo: a mesma condição das Pendências (condContratoVencendo, com os dias de aviso da empresa);
 *  - Quem está devendo: a mesma análise dos Inadimplentes (inadimplentesDaEmpresa);
 *  - Faturamento do mês: o mesmo "A faturar" da competência padrão (aFaturarDoMes), o que já pode ir para a fatura;
 *  - Técnicos com agenda vazia: dias úteis dos próximos 7 dias sem visita (as atividades, como no calendário);
 *  - Equipamento com problema repetido: Atenção no checklist em 2 visitas ou mais nos últimos 90 dias.
 *
 * Regras de sempre: empresa e permissões da sessão (o técnico não vê valor nem telefone; sem a permissão da área, o
 * cartão não vem); módulo da área desligado, idem; o nível de autonomia 0 tira o cartão, o 1 tira a ação. A ação vem
 * assinada (lib/ia/acoes-token) e só grava pelo Confirmar. Um cartão que falha não derruba os outros.
 */
import { EXECUTA_EM_CAMPO } from "@/lib/colaborador/funcao";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR, chaveDiaCivil, inicioDiaBR } from "@/lib/fuso";
import { comEscopo } from "@/lib/escopo/proprios";
import { formatarMoeda, whatsappLink } from "@/lib/utils";
import { assinarProposta, type TipoAcao } from "@/lib/ia/acoes-token";
import type { PropostaIA } from "@/lib/ia/proposta";
import { REQUISITOS_ACAO } from "@/lib/ia/requisitos-acao";
import { autonomiaDaEmpresa } from "@/lib/ia/autonomia-server";
import type { NivelAutonomia } from "@/lib/ia/autonomia";
import { porNome } from "@/lib/ia/nomes-server";
import { ehTecnico, escopoOs, lista, nomeCli, podeCtx, t, type ContextoIA, type ItemListaIA } from "@/lib/ia/base";
import { permissaoDeModuloDesligado } from "@/lib/modulos/catalogo";
import {
  CARTOES, DIAS_AGENDA, IDS_CARTAO, JANELA_REPETIDO_DIAS, MAX_ITENS_CARTAO, SEM_ACAO, cabecaDoItem, detalheLivre, diasUteis,
  equipamentosRepetidos, plural, rotuloDia, selecaoProntaDoCliente, tecnicosLivres, textoRegistro, type CartaoSemana, type IdCartao,
} from "@/lib/ia/semana";
import { carregarCronograma } from "@/lib/pmoc-cronograma-server";
import { planejarCronograma } from "@/lib/pmoc-cronograma";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { condContratoVencendo } from "@/lib/contratos/vigencia";
import { diasAvisoContratoDaEmpresa } from "@/lib/contratos/renovacao-server";
import { fimMaisMeses } from "@/lib/contratos/renovacao";
import { inadimplentesDaEmpresa } from "@/lib/financeiro/inadimplentes-server";
import { URL_INADIMPLENTES, hrefVencidasDoCliente, mensagemLembreteCliente } from "@/lib/financeiro/inadimplentes";
import { aFaturarDoMes } from "@/lib/faturamento/faturar-mes-server";
import { competenciaPadraoDaEmpresa } from "@/lib/faturamento/faturar-mes-auto-server";
import { rotuloCompetencia } from "@/lib/faturamento/faturar-mes";
import { horaPadraoDaEmpresa } from "@/lib/calendario/hora-padrao-server";
import { naHora } from "@/lib/calendario/hora-padrao";
import { prepararExecucao } from "@/lib/os/abertura";
import { agendaDoDia } from "@/lib/ia/ferramentas-acoes";
import { ultimoFeitoPelaRotina } from "@/lib/ia/autonomia-rotina-server";
import { formatarDataHora } from "@/lib/utils";

export const ORIGEM_SEMANA = "sua_semana";
/** Quantos planos de PMOC uma confirmação gera (a rota para em 30 s): com mais, o cartão diz e volta com os que faltam */
const PLANOS_POR_VEZ = 50;
/** A leitura de Sua semana entra no registro no máximo uma vez por hora por pessoa (o Painel abre muitas vezes) */
const REGISTRO_A_CADA_MS = 60 * 60_000;

/** A mesma conta de lib/ia/ferramentas › podeUsar (aqui sem importar o registro das ferramentas, que importa este arquivo) */
const podeUsar = (r: { exige: [string, Parameters<typeof podeCtx>[2]][]; mostraValores?: boolean }, ctx: ContextoIA) =>
  !(r.mostraValores && ehTecnico(ctx)) && r.exige.every(([m, a]) => podeVer(ctx, m, a));
const veValores = (ctx: ContextoIA) => !ehTecnico(ctx) && podeCtx(ctx, "financeiro", "visualizar");
const podeVer = (ctx: ContextoIA, modulo: string, acao: Parameters<typeof podeCtx>[2] = "visualizar") =>
  podeCtx(ctx, modulo, acao) && !permissaoDeModuloDesligado(ctx.desligados, modulo, acao);

type Base = Omit<CartaoSemana, "nivel" | "acao" | "semAcao" | "titulo" | "unidade" | "id">;
type Preparo = { acao: PropostaIA | null; semAcao?: string | null };
interface Montado { base: Base; preparar?: () => Promise<Preparo> }

function selar(ctx: ContextoIA, tipo: TipoAcao, dados: Record<string, unknown>, titulo: string, linhas: string[], avisos: string[] = []): Preparo {
  const token = assinarProposta({ tipo, dados, empresaId: ctx.empresaId, usuarioId: ctx.usuarioId }, (ctx.agora ?? new Date()).getTime());
  if (!token) return { acao: null, semAcao: "As ações não estão disponíveis neste servidor." };
  return { acao: { tipo, titulo, linhas, avisos, token } };
}

const itens = (titulo: string, href: string, n: number, xs: ItemListaIA[], total?: number) => {
  const l = lista(titulo, href, n, xs, MAX_ITENS_CARTAO, total);
  return { href: l.href, itens: l.itens, restantes: l.restantes, ...(l.total !== undefined && { total: l.total }) };
};

/* ───────── OS do PMOC a gerar ───────── */

/** Os planos publicados com OS a gerar ou equipamento a incluir, e o dia de cada OS que falta */
async function pmocPendentes(ctx: ContextoIA) {
  const agora = ctx.agora ?? new Date();
  const planos = await prisma.pmoc.findMany({
    where: { empresaId: ctx.empresaId, status: "PUBLICADO", dataExpiracao: { gte: new Date(`${chaveDiaBR(agora)}T00:00:00Z`) } },
    orderBy: { nome: "asc" },
    select: { id: true, nome: true, cliente: { select: { nome: true, nomeFantasia: true } } },
  });
  const pendentes: { id: string; nome: string; cliente: string | null; criar: number; incluir: number; dias: string[] }[] = [];
  for (const p of planos) {
    const c = await carregarCronograma(prisma, p.id, ctx.empresaId);
    if (!c) continue;
    const plano = planejarCronograma(c.estado, agora);
    if (plano.criar.length || plano.incluir.length) {
      pendentes.push({ id: p.id, nome: p.nome, cliente: nomeCli(p.cliente), criar: plano.criar.length, incluir: plano.incluir.length, dias: plano.criar.map((o) => chaveDiaBR(o.data)) });
    }
  }
  return pendentes;
}

/** Tarefas pelo chat, grupo 2: "gera as OS do PMOC desse mês". O mesmo cartão de Sua semana, com o período que vai nascer */
export async function prepararOsPmoc(ctx: ContextoIA) {
  if (!podeVer(ctx, "pmoc")) return { erro: "O perfil não tem acesso ao PMOC." };
  const pendentes = await pmocPendentes(ctx);
  if (!pendentes.length) return { erro: "Nada a gerar: os cronogramas do PMOC estão em dia." };
  const agoraVao = pendentes.slice(0, PLANOS_POR_VEZ);
  const dias = agoraVao.flatMap((p) => p.dias).sort();
  const incluir = agoraVao.reduce((s, p) => s + p.incluir, 0);
  const br = (k: string) => k.split("-").reverse().join("/");
  const mes = chaveDiaBR(ctx.agora ?? new Date()).slice(0, 7);
  const noMes = dias.filter((d) => d.slice(0, 7) === mes).length;
  const linhas = [
    ...agoraVao.slice(0, 5).map((p) => `${p.nome}: ${p.criar} OS${p.incluir ? `, ${plural(p.incluir, ["equipamento a incluir", "equipamentos a incluir"])}` : ""}`),
    ...(agoraVao.length > 5 ? [`Outros planos: ${agoraVao.length - 5}`] : []),
    `OS a gerar: ${dias.length}${dias.length ? ` (${noMes} neste mês)` : ""}`,
    ...(dias.length ? [`Período: ${dias[0] === dias.at(-1) ? br(dias[0]) : `de ${br(dias[0])} a ${br(dias.at(-1)!)}`}`] : []),
    ...(incluir ? [`Equipamentos a incluir em OS que já existem: ${incluir}`] : []),
  ];
  const avisos = [
    ...(dias.length > noMes ? ["O cronograma gera todas as OS que faltam até o fim do plano, não só as deste mês."] : []),
    ...(pendentes.length > PLANOS_POR_VEZ ? [`Entram os primeiros ${PLANOS_POR_VEZ} de ${pendentes.length} planos. Os outros ficam para a próxima confirmação.`] : []),
  ];
  const token = assinarProposta({ tipo: "gerar_os_pmoc", dados: { pmocIds: agoraVao.map((p) => p.id) }, empresaId: ctx.empresaId, usuarioId: ctx.usuarioId }, (ctx.agora ?? new Date()).getTime());
  if (!token) return { erro: "As ações pelo chat não estão disponíveis neste servidor." };
  return { proposta: { tipo: "gerar_os_pmoc" as const, titulo: "Gerar as OS do PMOC", linhas, avisos, token, registros: agoraVao.slice(0, 6).map((p) => ({ rotulo: t(p.nome, 60)!, href: `/pmoc/${p.id}` })) } };
}

async function cartaoPmoc(ctx: ContextoIA): Promise<Montado | null> {
  if (!podeVer(ctx, "pmoc")) return null;
  const pendentes = await pmocPendentes(ctx);
  const numero = pendentes.reduce((s, p) => s + p.criar, 0);
  const agoraVao = pendentes.slice(0, PLANOS_POR_VEZ);
  const xs: ItemListaIA[] = pendentes.map((p) => ({
    rotulo: t(p.nome, 80)!, href: `/pmoc/${p.id}`,
    detalhe: [p.cliente, p.criar ? plural(p.criar, ["OS a gerar", "OS a gerar"]) : null, p.incluir ? plural(p.incluir, ["equipamento a incluir", "equipamentos a incluir"]) : null].filter(Boolean).join(" · "),
  }));
  return {
    base: { numero, ...itens("OS do PMOC a gerar", "/pmoc", pendentes.length, xs), legenda: pendentes.length ? plural(pendentes.length, ["plano", "planos"]) : undefined },
    preparar: pendentes.length ? async () => selar(ctx, "gerar_os_pmoc", { pmocIds: agoraVao.map((p) => p.id) }, "Gerar as OS do PMOC", [
      `Planos: ${agoraVao.slice(0, 3).map((p) => p.nome).join(", ")}${agoraVao.length > 3 ? ` e mais ${agoraVao.length - 3}` : ""}`,
      `OS a gerar: ${agoraVao.reduce((s, p) => s + p.criar, 0)}`,
      ...(pendentes.length > PLANOS_POR_VEZ ? [`Primeiros ${PLANOS_POR_VEZ} de ${pendentes.length} planos. Os outros ficam para a próxima confirmação.`] : []),
      "Só cria o que falta; não muda data nem cancela.",
    ]) : undefined,
  };
}

/* ───────── contratos vencendo ───────── */

async function cartaoContratos(ctx: ContextoIA): Promise<Montado | null> {
  if (!podeVer(ctx, "contratos")) return null;
  const agora = ctx.agora ?? new Date();
  const dias = await diasAvisoContratoDaEmpresa(ctx.empresaId);
  const where = { empresaId: ctx.empresaId, ...condContratoVencendo(dias, agora) };
  const [numero, lista_] = await Promise.all([
    prisma.contrato.count({ where }),
    prisma.contrato.findMany({
      where, orderBy: { dataFim: "asc" }, take: MAX_ITENS_CARTAO,
      select: { id: true, numero: true, dataFim: true, valorMensal: true, cliente: { select: { nome: true, nomeFantasia: true } } },
    }),
  ]);
  const valores = veValores(ctx);
  const xs: ItemListaIA[] = lista_.map((c) => ({
    rotulo: `${c.numero} · ${nomeCli(c.cliente) ?? "Cliente"}`, href: `/contratos/${c.id}`,
    detalhe: `Termina em ${chaveDiaCivil(c.dataFim!).split("-").reverse().join("/")}`,
    ...(valores && c.valorMensal != null && { valor: Number(c.valorMensal) }),
  }));
  const primeiro = lista_[0];
  return {
    base: { numero, ...itens("Contratos vencendo", "/contratos?status=VENCENDO", numero, xs), legenda: `Nos próximos ${dias} dias` },
    preparar: primeiro ? async () => {
      const fim = chaveDiaCivil(primeiro.dataFim!);
      const fimNovo = fimMaisMeses(fim, 12);
      return selar(ctx, "renovar_contrato", { contratoId: primeiro.id, numero: primeiro.numero, fimEsperado: fim, fimNovo }, "Renovar contrato", [
        `Contrato: ${primeiro.numero}, ${nomeCli(primeiro.cliente)}`,
        `Fim da vigência: ${fimNovo.split("-").reverse().join("/")} (antes: ${fim.split("-").reverse().join("/")})`,
        "Prazo: mais 12 meses",
      ], ["O reajuste não entra aqui: aplique em Contratos, se for o caso."]);
    } : undefined,
  };
}

/* ───────── quem está devendo ───────── */

async function cartaoDevendo(ctx: ContextoIA): Promise<Montado | null> {
  if (!veValores(ctx) || !podeVer(ctx, "financeiro", "contasReceber")) return null;
  const agora = ctx.agora ?? new Date();
  const a = await inadimplentesDaEmpresa(ctx.empresaId, agora);
  const xs: ItemListaIA[] = a.clientes.map((c) => ({
    rotulo: c.nome, href: hrefVencidasDoCliente(c.clienteId), valor: c.total,
    detalhe: `${plural(c.parcelas.length, ["conta", "contas"])} · maior atraso ${plural(c.maiorAtraso, ["dia", "dias"])}`,
  }));
  const alvo = a.clientes.find((c) => c.whatsapp || c.email);
  return {
    base: { numero: a.clientes.length, ...itens("Quem está devendo", URL_INADIMPLENTES, a.clientes.length, xs, a.total) },
    preparar: async () => {
      if (!alvo) return { acao: null, semAcao: a.clientes.length ? "Nenhum cliente devendo tem WhatsApp ou e-mail de cobrança." : null };
      const empresa = await prisma.empresa.findUnique({ where: { id: ctx.empresaId }, select: { nome: true, nomeFantasia: true, pixChave: true } });
      const msg = mensagemLembreteCliente({ parcelas: alvo.parcelas, formatar: formatarMoeda, pix: empresa?.pixChave, empresa: empresa ? nomeExibido(empresa) : undefined });
      const canal = alvo.whatsapp ? "whatsapp" : "email";
      const url = canal === "whatsapp"
        ? whatsappLink(alvo.whatsapp!, msg)
        : `mailto:${alvo.email}?subject=${encodeURIComponent(alvo.parcelas.length === 1 ? `Pendência financeira — ${alvo.parcelas[0].numero}` : "Pendências financeiras")}&body=${encodeURIComponent(msg)}`;
      return selar(ctx, "lembrete_cobranca", { clienteId: alvo.clienteId, contas: alvo.parcelas.map((p) => p.id), canal, url }, "Lembrete de cobrança", [
        `Cliente: ${alvo.nome}`,
        `Em aberto: ${plural(alvo.parcelas.length, ["conta vencida", "contas vencidas"])}, ${formatarMoeda(alvo.total)}`,
        `Por: ${canal === "whatsapp" ? "WhatsApp" : "e-mail"}`,
      ], ["A mensagem só sai quando for enviada no WhatsApp ou no e-mail."]);
    },
  };
}

/* ───────── faturamento do mês ───────── */

async function cartaoFaturamento(ctx: ContextoIA): Promise<Montado | null> {
  if (!veValores(ctx) || !podeVer(ctx, "financeiro", "medicoes")) return null;
  const comp = await competenciaPadraoDaEmpresa(ctx.empresaId, ctx.agora ?? new Date());
  const af = await aFaturarDoMes(ctx.empresaId, comp);
  const prontos = af.clientes.map((c) => ({ c, sel: selecaoProntaDoCliente(c.linhas) })).filter((x) => x.sel.chaves.length);
  const total = Math.round(prontos.reduce((s, x) => s + x.sel.valor, 0) * 100) / 100;
  const competencia = `${comp.ano}-${String(comp.mes).padStart(2, "0")}`;
  const href = `/financeiro/faturar?competencia=${competencia}`;
  const xs: ItemListaIA[] = prontos.map(({ c, sel }) => ({ rotulo: c.nome, href, valor: sel.valor, detalhe: plural(sel.chaves.length, ["item", "itens"]) }));
  const travados = af.clientes.reduce((s, c) => s + c.linhas.filter((l) => l.bloqueio).length, 0);
  return {
    base: { numero: prontos.length, ...itens("Faturamento do mês", href, prontos.length, xs, total), legenda: `Competência ${rotuloCompetencia(comp)}` },
    preparar: prontos.length ? async () => selar(ctx, "faturar_mes", {
      competencia, clientes: prontos.map(({ c, sel }) => ({ clienteId: c.id, chaves: sel.chaves })),
    }, "Gerar as faturas do mês", [
      `Competência: ${rotuloCompetencia(comp)}`,
      `Clientes: ${prontos.length}`,
      `Total: ${formatarMoeda(total)}`,
    ], [
      "A NFS-e e o boleto seguem a regra da tela Faturar o mês.",
      ...(travados ? [`${plural(travados, ["item travado fica", "itens travados ficam"])} de fora.`] : []),
    ]) : undefined,
  };
}

/* ───────── técnicos com agenda vazia ───────── */

async function cartaoAgenda(ctx: ContextoIA): Promise<Montado | null> {
  // A agenda da equipe: só para quem abre a Agenda e vê a de todos (com "Ver só os próprios", o colega sairia livre por engano)
  if (ehTecnico(ctx) || !podeVer(ctx, "ordens") || !podeVer(ctx, "calendario") || Object.keys(escopoOs(ctx)).length) return null;
  const agora = ctx.agora ?? new Date();
  const hoje = chaveDiaBR(agora);
  const uteis = diasUteis(hoje);
  if (!uteis.length) return null;
  const [a, m, d] = hoje.split("-").map(Number);
  const inicio = inicioDiaBR(a, m - 1, d);
  const fim = new Date(inicio.getTime() + DIAS_AGENDA * 86_400_000);
  const [tecnicos, visitas] = await Promise.all([
    prisma.tecnico.findMany({ where: { empresaId: ctx.empresaId, ativo: true, ...EXECUTA_EM_CAMPO }, select: { id: true, nome: true } }).then((l) => l.sort(porNome)),
    prisma.atividadeOs.findMany({
      where: { empresaId: ctx.empresaId, status: { not: "CANCELADA" }, dataAgendada: { gte: inicio, lt: fim } },
      select: { dataAgendada: true, tecnicoId: true, tecnicosEquipe: { select: { tecnicoId: true } } },
    }),
  ]);
  const ocupados = new Map<string, Set<string>>();
  for (const v of visitas) {
    const dia = chaveDiaBR(v.dataAgendada!);
    for (const id of [v.tecnicoId, ...v.tecnicosEquipe.map((x) => x.tecnicoId)]) {
      if (!id) continue;
      const s = ocupados.get(id) ?? new Set<string>();
      s.add(dia);
      ocupados.set(id, s);
    }
  }
  const livres = tecnicosLivres(tecnicos, ocupados, uteis);
  const semana = (dia: string) => { const [aa, mm, dd] = dia.split("-").map(Number); return `/calendario?view=semanal&ano=${aa}&mes=${mm}&dia=${dd}`; };
  const xs: ItemListaIA[] = livres.map((x) => ({ rotulo: x.nome, href: semana(x.livres[0]), detalhe: detalheLivre(x, uteis.length) }));
  return {
    base: { numero: livres.length, ...itens("Técnicos com agenda vazia", semana(hoje), livres.length, xs), legenda: `Dias úteis até ${rotuloDia(uteis[uteis.length - 1])}` },
    preparar: livres.length ? async () => {
      // A visita mais antiga sem data, no escopo de quem vê; vai para o técnico com mais dias livres, no primeiro dia livre
      const atividade = await prisma.atividadeOs.findFirst({
        where: { empresaId: ctx.empresaId, status: "AGENDADA", dataAgendada: null, ordemServico: comEscopo({ empresaId: ctx.empresaId, status: { notIn: ["CONCLUIDA", "CANCELADA"] } }, escopoOs(ctx)) },
        orderBy: { criadoEm: "asc" },
        select: { id: true, titulo: true, tecnicoId: true, ordemServico: { select: { id: true, numero: true, cliente: { select: { nome: true, nomeFantasia: true } } } } },
      });
      if (!atividade) return { acao: null, semAcao: "Nenhuma visita esperando data." };
      const tec = livres.find((x) => x.id === atividade.tecnicoId) ?? livres[0];
      const dia = tec.livres.find((x) => x > hoje) ?? tec.livres[0];
      const quando = naHora(dia, await horaPadraoDaEmpresa(ctx.empresaId));
      if (quando.getTime() <= agora.getTime()) return { acao: null, semAcao: "Nenhum horário livre restante hoje." };
      const avisos = await agendaDoDia(tec, quando, ctx, atividade.id);
      const os = atividade.ordemServico;
      const [, mm, dd] = dia.split("-");
      return selar(ctx, "agendar_visita", {
        ordemServicoId: os.id, atividadeId: atividade.id, dataAgendada: quando.toISOString(), ...(tec.id !== atividade.tecnicoId && { tecnicoId: tec.id }),
      }, "Agendar visita", [
        `OS: ${os.numero}, ${nomeCli(os.cliente)}`,
        `Visita: ${t(atividade.titulo, 80)}`,
        `Quando: ${dd}/${mm}, ${quando.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })} (a visita está sem data)`,
        `Quem executa: ${tec.nome}`,
      ], avisos);
    } : undefined,
  };
}

/* ───────── equipamento com problema repetido ───────── */

async function cartaoRepetido(ctx: ContextoIA): Promise<Montado | null> {
  if (!podeVer(ctx, "equipamentos") || !podeVer(ctx, "ordens")) return null;
  const agora = ctx.agora ?? new Date();
  const desde = new Date(agora.getTime() - JANELA_REPETIDO_DIAS * 86_400_000);
  const respostas = await prisma.checklistResposta.findMany({
    where: { empresaId: ctx.empresaId, status: "ATENCAO", respondidoEm: { gte: desde } },
    orderBy: { respondidoEm: "desc" },
    select: { equipamentoId: true, atividadeId: true, textoItem: true, respondidoEm: true },
  });
  const repetidos = equipamentosRepetidos(respostas.map((r) => ({ equipamentoId: r.equipamentoId, atividadeId: r.atividadeId, textoItem: r.textoItem, em: r.respondidoEm })));
  const ids = repetidos.map((r) => r.equipamentoId);
  const equips = ids.length ? await prisma.equipamento.findMany({
    where: { empresaId: ctx.empresaId, id: { in: ids }, ativo: true },
    select: { id: true, nome: true, marca: true, modelo: true, patrimonio: true, unidade: { select: { id: true, nome: true, clienteId: true, cliente: { select: { nome: true, nomeFantasia: true } } } } },
  }) : [];
  const porId = new Map(equips.map((e) => [e.id, e]));
  const validos = repetidos.filter((r) => porId.has(r.equipamentoId));
  const nomeEq = (e: (typeof equips)[number]) => e.nome || [e.marca, e.modelo].filter(Boolean).join(" ") || "Equipamento";
  const xs: ItemListaIA[] = validos.map((r) => {
    const e = porId.get(r.equipamentoId)!;
    return {
      rotulo: `${nomeEq(e)}${e.unidade ? ` · ${e.unidade.nome}` : ""}`, href: `/equipamentos/${e.id}`,
      detalhe: `Atenção em ${r.visitas} visitas · ${r.itens.slice(0, 2).join(", ")}`,
    };
  });
  const alvo = validos[0];
  return {
    base: { numero: validos.length, ...itens("Equipamento com problema repetido", "/equipamentos", validos.length, xs), legenda: `Últimos ${JANELA_REPETIDO_DIAS} dias` },
    preparar: alvo ? async () => {
      const e = porId.get(alvo.equipamentoId)!;
      if (!e.unidade) return { acao: null, semAcao: "O equipamento não tem local." };
      const ultima = await prisma.atividadeOs.findUnique({ where: { id: alvo.ultimaAtividadeId }, select: { tecnico: { select: { id: true, nome: true, ativo: true } }, tipoOs: { select: { id: true, nome: true, ativo: true } } } });
      const tec = ultima?.tecnico?.ativo ? ultima.tecnico : null;
      if (!tec) return { acao: null, semAcao: "A última visita não tem técnico ativo para propor." };
      const tipo = ultima?.tipoOs?.ativo ? ultima.tipoOs : null;
      if (!tipo) return { acao: null, semAcao: "A última visita não tem tipo de OS ativo para propor." };
      const prep = await prepararExecucao(ctx.empresaId, { tipoOsId: tipo.id, tecnicoId: tec.id });
      if ("erro" in prep) return { acao: null, semAcao: prep.erro };
      const descricao = `Verificar ${nomeEq(e)}: Atenção em ${alvo.visitas} visitas nos últimos ${JANELA_REPETIDO_DIAS} dias (${alvo.itens.slice(0, 3).join(", ")}).`;
      return selar(ctx, "criar_os", {
        clienteId: e.unidade.clienteId, unidadeId: e.unidade.id, descricao, prioridade: "ALTA", execucao: { tipoOsId: tipo.id, tecnicoId: tec.id }, equipamentoIds: [e.id],
      }, "Nova OS", [
        `Cliente: ${nomeCli(e.unidade.cliente)}`,
        `Local: ${e.unidade.nome}`,
        `Equipamento: ${nomeEq(e)}${e.patrimonio ? ` (${e.patrimonio})` : ""}`,
        `Tipo de OS: ${tipo.nome}`,
        `Serviço: ${t(descricao, 160)}`,
        `Quem executa: ${tec.nome} (a última visita)`,
        "Quando: sem data (agendar depois)",
        "Prioridade: Alta",
      ]);
    } : undefined,
  };
}

const MONTADORES: Record<IdCartao, (ctx: ContextoIA) => Promise<Montado | null>> = {
  pmoc: cartaoPmoc, contratos: cartaoContratos, devendo: cartaoDevendo, faturamento: cartaoFaturamento, agenda: cartaoAgenda, repetido: cartaoRepetido,
};

/** Os cartões da semana para esta pessoa (só os que o perfil e o nível de autonomia deixam), na ordem fixa */
export async function suaSemana(ctx: ContextoIA, so?: IdCartao[]): Promise<CartaoSemana[]> {
  const { niveis } = await autonomiaDaEmpresa(ctx.empresaId);
  const ids = IDS_CARTAO.filter((id) => (!so || so.includes(id)) && niveis[CARTOES[id].autonomia] > 0);
  const cartoes = await Promise.all(ids.map(async (id): Promise<CartaoSemana | null> => {
    const def = CARTOES[id];
    const nivel = niveis[def.autonomia] as NivelAutonomia;
    const cab = { id, titulo: def.titulo, unidade: def.unidade, nivel };
    let m: Montado | null;
    try {
      m = await MONTADORES[id](ctx);
    } catch (e) {
      console.error(`[frivo-ia] Sua semana, cartão ${id} falhou:`, e);
      return { ...cab, numero: 0, href: "/", itens: [], restantes: 0, acao: null, erro: true };
    }
    if (!m) return null;
    const tipoAcao = acaoDoCartao(id);
    let preparo: Preparo = { acao: null };
    if (m.base.numero > 0 || m.base.itens.length) {
      if (nivel < 2) preparo = { acao: null, semAcao: SEM_ACAO.nivel1 };
      else if (!podeUsar(REQUISITOS_ACAO[tipoAcao], ctx)) preparo = { acao: null, semAcao: SEM_ACAO.semPermissao };
      else if (m.preparar) {
        try { preparo = await m.preparar(); } catch (e) {
          console.error(`[frivo-ia] Sua semana, ação ${id} falhou:`, e);
          preparo = { acao: null, semAcao: "Não foi possível preparar a ação agora." };
        }
      }
    }
    const rotina = nivel === 3 ? await ultimoFeitoPelaRotina(ctx.empresaId, ctx.agora ?? new Date()).catch(() => null) : null;
    const feito = rotina ? `${rotina.pergunta.replace(/^Feito pela rotina \(nível 3\): /, "").split(" · ")[0]} pela rotina em ${formatarDataHora(rotina.criadoEm)}.` : null;
    return { ...cab, ...m.base, acao: preparo.acao, semAcao: preparo.semAcao ?? null, feito };
  }));
  return cartoes.filter((c): c is CartaoSemana => !!c);
}

/** O tipo de ação que o cartão prepara (o de abrir OS do problema repetido é a Nova OS da Fase 5) */
export function acaoDoCartao(id: IdCartao): TipoAcao {
  const m: Record<IdCartao, TipoAcao> = {
    pmoc: "gerar_os_pmoc", contratos: "renovar_contrato", devendo: "lembrete_cobranca", faturamento: "faturar_mes", agenda: "agendar_visita", repetido: "criar_os",
  };
  return m[id];
}

/** O registro da leitura (no máximo um por hora por pessoa): os números de cada cartão, sem custo, modelo "regra" */
export async function registrarLeitura(ctx: ContextoIA, cartoes: CartaoSemana[], duracaoMs: number) {
  const desde = new Date((ctx.agora ?? new Date()).getTime() - REGISTRO_A_CADA_MS);
  const ja = await prisma.iaUso.findFirst({ where: { empresaId: ctx.empresaId, usuarioId: ctx.usuarioId, origem: ORIGEM_SEMANA, criadoEm: { gte: desde } }, select: { id: true } });
  if (ja) return;
  await prisma.iaUso.create({
    data: {
      empresaId: ctx.empresaId, usuarioId: ctx.usuarioId, modelo: "regra", origem: ORIGEM_SEMANA, duracaoMs,
      pergunta: textoRegistro(cartoes).slice(0, 300), ferramentas: cartoes.map((c) => `cartao:${c.id}`),
      sucesso: !cartoes.some((c) => c.erro), ...(cartoes.some((c) => c.erro) && { erro: "Um cartão não carregou" }),
    },
  });
}
