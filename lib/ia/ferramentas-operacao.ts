/**
 * Frivo IA, tarefas pelo chat, grupo 2: as consultas do dia do escritório que faltavam (só leitura).
 *  - tecnicos_livres: quem de campo não tem visita no dia (a mesma consulta da Linha do tempo).
 *  - falta_conferir: o que espera conferência, com os números do painel de Pendências.
 *  - historico_equipamento: o que já foi feito num equipamento (a linha do tempo da ficha dele).
 *  - chamados_do_cliente: as solicitações do portal, do QR Code e do WhatsApp ainda sem resposta do escritório.
 * Cada número volta com o link do registro ou da tela que mostra o mesmo número.
 */
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { comEscopo, soProprios } from "@/lib/escopo/proprios";
import { dataBR, diaBR, ehTecnico, escopoOs, lista, nomeCli, podeCtx, t, textoCurto, type ContextoIA, type Ferramenta, type ItemListaIA } from "@/lib/ia/base";
import { porNome } from "@/lib/ia/nomes-server";
import { acharEquipamentosIA, lugarDoEquipamento, rotuloEquipamento } from "@/lib/ia/achar-equipamento-server";
import { atividadesDoDia, lerDia } from "@/lib/operacao/atividades-do-dia-server";
import { DIAS_SEMANA, faixasDoColaborador } from "@/lib/colaborador/jornada";
import { carregarHistoricoEquipamento } from "@/lib/equipamento-historico";
import { contarSino } from "@/lib/alertas/sino-server";
import { escopoDoSino, type EscopoDoSino } from "@/lib/alertas/sino";
import { escopoDoItem, itemPendencia, type IdPendencia } from "@/lib/alertas/pendencias";
import { filaConferencia } from "@/lib/materiais/conferencia-server";
import { URL_MATERIAIS_A_CONFERIR } from "@/lib/materiais/regras";
import { separarDescricao, SOLICITACAO_PENDENTE, URL_SOLICITACOES } from "@/lib/solicitacoes";
import { ROTULO_ESTADO_ATIVIDADE } from "@/lib/os/estado-atividade";
import { LABELS_STATUS_OS } from "@/lib/utils";
import { chaveDiaBR, horaBR } from "@/lib/fuso";

const objeto = (properties: Record<string, unknown>, required: string[]) => ({ type: "object", properties, required, additionalProperties: false });
const quemDe = (ctx: ContextoIA) => ({ id: ctx.usuarioId, role: ctx.role, permissoes: ctx.permissoes });

/* ───────── quem está livre no dia ───────── */

async function livresNoDia(i: { dia?: string }, ctx: ContextoIA) {
  // Quem só vê as próprias OS veria os colegas "livres" por engano
  if (ehTecnico(ctx) || soProprios(quemDe(ctx), "ordens")) return { erro: "O perfil só vê a própria agenda." };
  const agora = ctx.agora ?? new Date();
  const dia = i.dia ? lerDia(i.dia) : chaveDiaBR(agora);
  if (!dia) return { erro: "Data inválida." };
  const [atividades, pessoas] = await Promise.all([
    atividadesDoDia(ctx.empresaId, quemDe(ctx), dia, agora, { emCurso: true }),
    prisma.tecnico.findMany({
      where: { empresaId: ctx.empresaId, ativo: true, tipoEquipe: "CAMPO" },
      select: { id: true, nome: true, statusColaborador: true, jornadaFaixas: true, jornadaEntrada: true, jornadaSaida: true, jornadaDias: true, jornadaEscala: true },
    }),
  ]);
  const valem = atividades.filter((a) => a.situacao !== "CANCELADA");
  const diaSemana = DIAS_SEMANA[(new Date(`${dia}T12:00:00Z`).getUTCDay() + 6) % 7];
  const href = `/linha-do-tempo?dia=${dia}`;
  const livres: ItemListaIA[] = [], ocupados: ItemListaIA[] = [], fora: string[] = [];
  for (const p of pessoas.sort(porNome)) {
    const dele = valem.filter((a) => a.tecnicoIds.includes(p.id));
    if (dele.length) {
      const horas = dele.map((a) => (a.semHorario || !a.inicio ? "sem horário" : horaBR(new Date(a.inicio))));
      ocupados.push({ rotulo: p.nome, detalhe: `${dele.length} ${dele.length === 1 ? "visita" : "visitas"}: ${horas.slice(0, 5).join(", ")} · ${[...new Set(dele.map((a) => a.numero))].slice(0, 4).join(", ")}`, href: dele.length === 1 ? `/ordens/${dele[0].osId}` : href });
      continue;
    }
    if (p.statusColaborador === "FERIAS" || p.statusColaborador === "AFASTADO") { fora.push(`${p.nome} (${p.statusColaborador === "FERIAS" ? "férias" : "afastado"})`); continue; }
    // Jornada cadastrada que não inclui o dia: folga. Com escala (12x36) ou sem jornada, o cadastro não diz: conta como livre
    const faixas = p.jornadaEscala ? [] : faixasDoColaborador(p);
    if (faixas.length && !faixas.some((f) => (f.dias as readonly string[]).includes(diaSemana))) { fora.push(`${p.nome} (não trabalha no dia)`); continue; }
    livres.push({ rotulo: p.nome, detalhe: "Sem visita no dia", href });
  }
  return {
    ...lista(`Livres em ${diaBR(dia)}`, href, livres.length, livres, 20, undefined, ["técnico", "técnicos"]),
    ...(fora.length && { foraDoDia: fora.join("; ") }),
    listas: ocupados.length ? [lista(`Com visita em ${diaBR(dia)}`, href, ocupados.length, ocupados, 20, undefined, ["técnico", "técnicos"])] : [],
  };
}

/* ───────── o que falta conferir ───────── */

const A_CONFERIR: IdPendencia[] = ["conferenciaMateriais", "materiaisConferir", "despesasCampo", "cadastrosAConferir", "pedidosConferir"];

async function faltaConferir(ctx: ContextoIA) {
  if (ehTecnico(ctx)) return { erro: "A conferência é do escritório." };
  const quem = quemDe(ctx), agora = ctx.agora ?? new Date();
  const todo = escopoDoSino({ permissoes: ctx.permissoes, role: ctx.role, restrito: false });
  const usados = new Set<string>(A_CONFERIR.map(escopoDoItem));
  // Só o que é conferência: o resto do sino nem é contado
  const escopo = Object.fromEntries(Object.entries(todo).map(([k, v]) => [k, v && usados.has(k)])) as unknown as EscopoDoSino;
  const contagem = await contarSino({ empresaId: ctx.empresaId, usuarioId: ctx.usuarioId, escopo, filtroTecnico: {}, quem, agora, painel: true });
  const itens = A_CONFERIR.filter((id) => todo[escopoDoItem(id)]).map((id) => itemPendencia(id, contagem)).filter((x) => x.valor > 0);
  if (!itens.length) return { encontrado: false, mensagem: "Nada a conferir agora.", href: "/pendencias" };
  const fila = itens.some((x) => x.id === "conferenciaMateriais") ? await filaConferencia(ctx.empresaId, quem) : null;
  const total = itens.reduce((s, x) => s + x.valor, 0);
  return {
    ...lista("Falta conferir", "/pendencias", total, itens.map((x) => ({ rotulo: x.rotulo, detalhe: `${x.valor} ${x.valor === 1 ? "pendente" : "pendentes"}`, href: x.href })), 10, undefined, ["item", "itens"]),
    // A quantidade é a soma dos números; a lista tem uma linha por assunto e nenhuma fica de fora
    restantes: 0,
    listas: fila?.total ? [lista("OS a conferir", URL_MATERIAIS_A_CONFERIR, fila.total, fila.itens.map((o) => ({
      rotulo: `${o.numero} · ${o.cliente}`, detalhe: [o.concluidaEm ? `concluída em ${diaBR(chaveDiaBR(new Date(o.concluidaEm)))}` : null, o.tecnicos.join(", ")].filter(Boolean).join(" · "), href: `/ordens/${o.id}?conferir=1`,
    })), 10, undefined, ["OS", "OS"])] : [],
  };
}

/* ───────── histórico de um equipamento ───────── */

async function historicoDoEquipamento(i: { equipamento: string }, ctx: ContextoIA) {
  const achados = await acharEquipamentosIA(i.equipamento, ctx.empresaId);
  if (!achados.length) return { encontrado: false, mensagem: `Nenhum equipamento com "${t(i.equipamento, 80)}".` };
  if (achados.length > 1) {
    return {
      escolher: "equipamento", opcoes: achados.slice(0, 6).map((e) => `${rotuloEquipamento(e)}, ${lugarDoEquipamento(e)}`),
      listas: [lista("Equipamentos parecidos", "/equipamentos", achados.length, achados.map((e) => ({ rotulo: rotuloEquipamento(e), detalhe: lugarDoEquipamento(e), href: `/equipamentos/${e.id}` })), 10, undefined, ["equipamento", "equipamentos"])],
    };
  }
  const e = achados[0];
  const eventos = await carregarHistoricoEquipamento(ctx.empresaId, e.id, escopoOs(ctx));
  const veOs = podeCtx(ctx, "ordens");
  const itens: ItemListaIA[] = [...eventos].sort((a, b) => b.data.localeCompare(a.data)).map((x) => ({
    rotulo: `${x.os.numero} · ${t(x.titulo, 80)}`,
    detalhe: [
      diaBR(chaveDiaBR(new Date(x.data))), x.origemStatus === "OS" ? LABELS_STATUS_OS[x.status] ?? x.status : ROTULO_ESTADO_ATIVIDADE[x.status as keyof typeof ROTULO_ESTADO_ATIVIDADE] ?? x.status,
      x.tecnico, t(x.resumo ?? x.observacao, 160), x.checklist?.itensAtencao.length ? `Atenção: ${x.checklist.itensAtencao.slice(0, 3).join(", ")}` : null,
    ].filter(Boolean).join(" · "),
    href: veOs ? `/ordens/${x.os.id}` : `/equipamentos/${e.id}`,
  }));
  const cab = { equipamento: rotuloEquipamento(e), lugar: lugarDoEquipamento(e) };
  if (!itens.length) return { encontrado: false, mensagem: `Nenhum atendimento registrado em ${cab.equipamento}, ${cab.lugar}.`, listas: [lista(cab.equipamento, `/equipamentos/${e.id}`, 0, [], 0)] };
  return { ...cab, ...lista(`Histórico: ${cab.equipamento}`, `/equipamentos/${e.id}`, itens.length, itens, 10, undefined, ["atendimento", "atendimentos"]) };
}

/* ───────── chamados do cliente ───────── */

const CANAL: Record<string, string> = { PORTAL_CLIENTE: "Portal", WHATSAPP: "WhatsApp" };

async function chamadosDoCliente(ctx: ContextoIA) {
  if (ehTecnico(ctx)) return { erro: "As solicitações do cliente são do escritório." };
  const where = comEscopo({ empresaId: ctx.empresaId, ...SOLICITACAO_PENDENTE }, escopoOs(ctx));
  const [total, linhas] = await Promise.all([
    prisma.ordemServico.count({ where }),
    prisma.ordemServico.findMany({
      where, orderBy: { criadoEm: "asc" }, take: 15,
      select: { id: true, numero: true, origem: true, descricao: true, criadoEm: true, cliente: { select: { nome: true, nomeFantasia: true } }, unidade: { select: { nome: true } } },
    }),
  ]);
  if (!total) return { encontrado: false, mensagem: "Nenhuma solicitação de cliente esperando resposta." };
  return lista("Solicitações de clientes", URL_SOLICITACOES, total, linhas.map((o) => {
    const { texto, viaQr } = separarDescricao(o.descricao);
    return {
      rotulo: `${o.numero} · ${nomeCli(o.cliente) ?? "Cliente"}`,
      detalhe: [viaQr ? "QR Code" : CANAL[o.origem], `chegou ${dataBR(o.criadoEm)}`, o.unidade?.nome, t(texto, 120)].filter(Boolean).join(" · "),
      href: `/ordens/${o.id}`,
    };
  }), 15, undefined, ["solicitação", "solicitações"]);
}

export const FERRAMENTAS_OPERACAO: Ferramenta[] = [
  {
    nome: "tecnicos_livres",
    descricao: "Quem de campo está sem visita num dia (\"quem está livre amanhã?\") e quem já tem visita, com os horários. Sem dia, vale hoje.",
    entrada: z.object({ dia: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }).strict(),
    schema: objeto({ dia: { type: "string", description: "O dia, AAAA-MM-DD" } }, []),
    exige: [["ordens", "visualizar"], ["calendario", "visualizar"]],
    executar: livresNoDia,
  },
  {
    nome: "falta_conferir",
    descricao: "O que espera conferência do escritório: OS concluídas a conferir, material e despesa de campo, dado de equipamento alterado em campo e pedido do cliente.",
    entrada: z.object({}).strict(),
    schema: objeto({}, []),
    exige: [["ordens", "visualizar"]],
    executar: (_i, ctx) => faltaConferir(ctx),
  },
  {
    nome: "historico_equipamento",
    descricao: "O que já foi feito em UM equipamento: cada atendimento com a OS, o dia, quem fez e o resumo. Aceita o nome falado, com o lugar e o cliente (\"split da UTI do hospital\"), a série ou o patrimônio.",
    entrada: z.object({ equipamento: textoCurto(160) }).strict(),
    schema: objeto({ equipamento: { type: "string", description: "Como a pessoa chamou o equipamento, com o lugar e o cliente se ela disse" } }, ["equipamento"]),
    exige: [["equipamentos", "visualizar"]],
    executar: historicoDoEquipamento,
  },
  {
    nome: "chamados_do_cliente",
    descricao: "Solicitações abertas pelo cliente (portal, QR Code e WhatsApp) que o escritório ainda não aceitou nem recusou.",
    entrada: z.object({}).strict(),
    schema: objeto({}, []),
    exige: [["ordens", "visualizar"]],
    exigeUma: [["ordens", "editar"], ["ordens", "excluir"]],
    executar: (_i, ctx) => chamadosDoCliente(ctx),
  },
];
