/**
 * Frivo IA, Fase 9: o RESUMO DA MANHÃ, o lado do servidor. Junta os números (as mesmas consultas do Painel, das
 * Pendências e do financeiro), monta as linhas (lib/ia/resumo-manha) e entrega por e-mail ou WhatsApp.
 *
 *  - Só consulta e regra: nada chama o modelo nem entra em ia_uso (não gasta o limite do teste).
 *  - O contexto é o da pessoa: as permissões do perfil dela, o escopo de OS dela, os módulos da empresa. Sem a
 *    permissão do financeiro, nem o dinheiro nem o valor recebido aparecem. Técnico não recebe resumo.
 *  - Cada número pede a permissão da tela dele, como no Painel: OS, contratos, PMOC, orçamentos (só os próprios, para
 *    quem tem a marca) e contas a receber (o recebido, o vencido e o devedor). Sem ela, o número é null e não aparece.
 *  - A entrega é injetável (`Entregador`). Nos testes (NODE_ENV=test) ou com FRIVO_MENSAGEM_SIMULADA=1, a entrega
 *    padrão não chama a Meta nem o Resend: grava SIMULADO. Nenhuma mensagem real sai de um teste.
 *  - Um por pessoa e dia: a chave única (usuario_id, dia) segura a rotina que roda mais de uma vez.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { permissoesDoUsuario } from "@/lib/permissoes";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { ehTecnico, escopoOs, podeCtx, verFinanceiro, type ContextoIA } from "@/lib/ia/base";
import { iaLigada } from "@/lib/ia/ferramentas";
import { comEscopo, filtroOrcamentos, soProprios } from "@/lib/escopo/proprios";
import { chaveDiaBR, hojeDiaCivil, inicioHojeBR } from "@/lib/fuso";
import { whereOsAtrasada } from "@/lib/os/prazo-execucao";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { contarContratosVencendo } from "@/lib/contratos/renovacao-server";
import { contarAvisosPmoc } from "@/lib/pmoc-avisos-server";
import { dadosReceberPagar } from "@/lib/dashboard/visao-geral-server";
import { recebidoNoPeriodo } from "@/lib/financeiro/parcelas-server";
import { inadimplentesDaEmpresa } from "@/lib/financeiro/inadimplentes-server";
import { whereOrcamentos } from "@/lib/listas/filtros";
import { FILTRO_VENCENDO } from "@/lib/orcamentos/ciclo";
import { diasOrcamentoVencendo } from "@/lib/orcamentos/ciclo-server";
import { emailConfigAtiva, enviarEmailInterno } from "@/lib/email";
import { contaDaEmpresa, credenciaisDa } from "@/lib/whatsapp/conta-server";
import { enviarModelo } from "@/lib/whatsapp/meta";
import { telefoneParaWhatsapp } from "@/lib/whatsapp/telefone";
import {
  HORA_PADRAO, MODELO_WHATSAPP, brl, deveSair, htmlDoResumo, montarResumo, plural,
  type AcaoCandidata, type Canal, type ConfigEntrada, type DadosResumo, type Resumo,
} from "@/lib/ia/resumo-manha";


/** A tabela do SQL da Fase 9 existe? (sem o SQL aplicado, a tela avisa e a rotina não faz nada) */
export async function tabelaPronta(): Promise<boolean> {
  const r = await prisma.$queryRaw<{ ok: boolean }[]>`SELECT to_regclass('resumo_manha_envios') IS NOT NULL AS ok`;
  return !!r[0]?.ok;
}

/* ───────────────────────── O contexto da pessoa ───────────────────────── */

export interface Pessoa { id: string; nome: string; email: string; telefone: string | null; empresa: string; ctx: ContextoIA }

/** A pessoa ativa, com as permissões do perfil dela (como no login). null = inativa, de outra empresa ou técnico */
export async function pessoaDoResumo(usuarioId: string, empresaId: string, agora: Date): Promise<Pessoa | null> {
  const u = await prisma.usuario.findFirst({
    where: { id: usuarioId, empresaId, ativo: true, empresa: { ativo: true } },
    select: {
      id: true, nome: true, email: true, telefone: true, role: true,
      empresa: { select: { nomeFantasia: true, nome: true } },
      perfilAcesso: { select: { permissoes: true, ativo: true, tipo: true } },
    },
  });
  if (!u) return null;
  const ctx: ContextoIA = { empresaId, usuarioId: u.id, role: u.role, permissoes: permissoesDoUsuario(u), agora, desligados: await modulosDesligados(empresaId) };
  if (ehTecnico(ctx)) return null;
  return { id: u.id, nome: u.nome, email: u.email, telefone: u.telefone, empresa: u.empresa.nomeFantasia || u.empresa.nome, ctx };
}

/* ───────────────────────── Os números ───────────────────────── */

export async function dadosDoResumo(p: Pessoa, agora: Date): Promise<DadosResumo> {
  const { ctx } = p;
  const empresaId = ctx.empresaId;
  const eo = escopoOs(ctx) as Prisma.OrdemServicoWhereInput;
  const os = (w: Prisma.OrdemServicoWhereInput) => comEscopo({ empresaId, ...w } as Prisma.OrdemServicoWhereInput, eo);
  const fin = verFinanceiro(ctx);
  const receber = fin && podeCtx(ctx, "financeiro", "contasReceber");
  const verOs = podeCtx(ctx, "ordens"), verContratos = podeCtx(ctx, "contratos"), verPmoc = podeCtx(ctx, "pmoc"), verOrcamentos = podeCtx(ctx, "orcamentos");
  const quem = { id: ctx.usuarioId, role: ctx.role, permissoes: ctx.permissoes };
  const nada = Promise.resolve(null);
  const ontem = { gte: inicioHojeBR(agora, -1), lt: inicioHojeBR(agora) };
  const hoje = { gte: inicioHojeBR(agora), lt: inicioHojeBR(agora, 1) };

  const [concluidas, abertas, recebido, visitas, tecnicosAtivos, atrasadas, maisAtrasada, contratos, pmoc, orcamentos, rp, devedores] = await Promise.all([
    verOs ? prisma.ordemServico.count({ where: os({ status: "CONCLUIDA", dataConclusao: ontem }) }) : nada,
    verOs ? prisma.ordemServico.count({ where: os({ criadoEm: ontem }) }) : nada,
    receber ? recebidoNoPeriodo(empresaId, { gte: hojeDiaCivil(agora, -1), lt: hojeDiaCivil(agora) }).then((r) => r.valor) : Promise.resolve(null),
    verOs ? prisma.atividadeOs.groupBy({
      by: ["tecnicoId"],
      where: { empresaId, dataAgendada: hoje, status: { not: "CANCELADA" }, ordemServico: comEscopo({ status: { not: "CANCELADA" } } as Prisma.OrdemServicoWhereInput, eo) },
      _count: { _all: true },
    }) : nada,
    verOs ? prisma.tecnico.findMany({ where: { empresaId, ativo: true }, select: { id: true } }) : nada,
    verOs ? prisma.ordemServico.count({ where: os(whereOsAtrasada(agora) as Prisma.OrdemServicoWhereInput) }) : nada,
    verOs ? prisma.ordemServico.findFirst({
      where: os(whereOsAtrasada(agora) as Prisma.OrdemServicoWhereInput),
      orderBy: [{ prazoExecucao: "asc" }, { previsaoConclusao: "asc" }],
      select: { numero: true, prazoExecucao: true, previsaoConclusao: true, cliente: { select: { nome: true, nomeFantasia: true } } },
    }) : nada,
    verContratos ? contarContratosVencendo(empresaId, agora).catch(() => ({ contratosVencendo: 0 })) : nada,
    verPmoc ? contarAvisosPmoc(empresaId, agora).catch(() => ({ pmocsVencendo: 0, pmocsExpirados: 0 })) : nada,
    verOrcamentos ? diasOrcamentoVencendo(empresaId).then((dias) => prisma.orcamento.count({
      where: comEscopo(whereOrcamentos(empresaId, { validade: FILTRO_VENCENDO }, agora, dias) as Prisma.OrcamentoWhereInput, filtroOrcamentos(quem)),
    })).catch(() => 0) : nada,
    fin ? dadosReceberPagar(empresaId, { receber }, agora) : Promise.resolve(null),
    receber ? inadimplentesDaEmpresa(empresaId, agora) : Promise.resolve(null),
  ]);

  const comVisita = new Set((visitas ?? []).map((v) => v.tecnicoId).filter((x): x is string => !!x));
  const totalVisitas = (visitas ?? []).reduce((s, v) => s + v._count._all, 0);
  // Quem só vê as próprias OS não sabe a agenda dos outros: o técnico com visita de outra OS pareceria livre
  const tecnicos = soProprios(quem, "ordens") ? [] : tecnicosAtivos ?? [];
  const semVisita = tecnicos.filter((t) => !comVisita.has(t.id)).length;
  const dinheiro = rp ? { receberHoje: rp.receber?.hoje.valor ?? null, vencido: rp.receber?.vencidos.valor ?? null, pagarHoje: rp.pagar.hoje.valor } : null;
  const risco = {
    osAtrasadas: atrasadas,
    contratosVencendo: contratos ? contratos.contratosVencendo ?? 0 : null,
    pmocVencendo: pmoc ? (pmoc.pmocsVencendo ?? 0) + (pmoc.pmocsExpirados ?? 0) : null,
    orcamentosVencendo: orcamentos,
  };

  // As ações candidatas: cada uma com um peso; a regra (escolherAcoes) fica com as 3 mais urgentes, tipos variados
  const acoes: AcaoCandidata[] = [];
  const maior = devedores?.clientes.slice().sort((a, b) => b.total - a.total)[0];
  if (maior) acoes.push({ tipo: "cobrar", peso: 50 + Math.min(40, maior.maiorAtraso), texto: `Cobrar ${maior.nome}: ${brl(maior.total)} vencidos há ${plural(maior.maiorAtraso, "dia", "dias")}.` });
  if (maisAtrasada) {
    // prazoExecucao é só o dia (meia-noite UTC); a previsão é um instante (o dia dela em Brasília)
    const prazo = maisAtrasada.prazoExecucao ?? (maisAtrasada.previsaoConclusao ? hojeDiaCivil(maisAtrasada.previsaoConclusao) : null);
    const dias = prazo ? Math.max(1, Math.round((hojeDiaCivil(agora).getTime() - prazo.getTime()) / 86_400_000)) : 1;
    const cli = maisAtrasada.cliente ? ` de ${maisAtrasada.cliente.nomeFantasia || maisAtrasada.cliente.nome}` : "";
    acoes.push({ tipo: "atrasada", peso: 60 + Math.min(30, dias), texto: `Resolver a ${rotuloDaOs(maisAtrasada.numero)}${cli}, ${plural(dias, "dia", "dias")} atrasada.` });
  }
  if (dinheiro?.pagarHoje) acoes.push({ tipo: "pagar", peso: 55, texto: `Pagar ${brl(dinheiro.pagarHoje)} que vencem hoje.` });
  if (risco.contratosVencendo) acoes.push({ tipo: "contrato", peso: 40, texto: `Renovar ${plural(risco.contratosVencendo, "contrato vencendo", "contratos vencendo")}.` });
  if (risco.pmocVencendo) acoes.push({ tipo: "pmoc", peso: 35, texto: `Ver ${plural(risco.pmocVencendo, "PMOC vencendo", "PMOCs vencendo")}.` });
  if (risco.orcamentosVencendo) acoes.push({ tipo: "orcamento", peso: 30, texto: `Retomar ${plural(risco.orcamentosVencendo, "orçamento que vence", "orçamentos que vencem")} em breve.` });
  if (semVisita && totalVisitas < tecnicos.length * 2) acoes.push({ tipo: "agenda", peso: 25, texto: `Encaixar visitas para ${plural(semVisita, "técnico livre", "técnicos livres")} hoje.` });

  return {
    empresa: p.empresa,
    dia: chaveDiaBR(agora),
    ontem: { concluidas, abertas, recebido },
    hoje: verOs ? { visitas: totalVisitas, tecnicos: comVisita.size, semVisita } : null,
    dinheiro,
    risco,
    acoes,
  };
}

/** A prévia da tela: o resumo de hoje, montado agora (não envia nada) */
export async function previaDoResumo(usuarioId: string, empresaId: string, agora = new Date()): Promise<Resumo | null> {
  const p = await pessoaDoResumo(usuarioId, empresaId, agora);
  if (!p || !iaLigada(p.ctx)) return null;
  return montarResumo(await dadosDoResumo(p, agora));
}

/* ───────────────────────── A escolha da pessoa ───────────────────────── */

export interface ConfigTela { ativo: boolean; canal: Canal; hora: number; telefone: string | null; ultimo: { dia: string; situacao: string; erro: string | null } | null }

export async function lerConfig(usuarioId: string): Promise<ConfigTela> {
  const [c, ultimo] = await Promise.all([
    prisma.resumoManhaConfig.findUnique({ where: { usuarioId } }),
    prisma.resumoManhaEnvio.findFirst({ where: { usuarioId }, orderBy: { dia: "desc" }, select: { dia: true, situacao: true, erro: true } }),
  ]);
  return {
    ativo: c?.ativo ?? false, canal: (c?.canal as Canal) ?? "email", hora: c?.hora ?? HORA_PADRAO, telefone: c?.telefone ?? null,
    ultimo: ultimo ? { dia: ultimo.dia.toISOString().slice(0, 10), situacao: ultimo.situacao, erro: ultimo.erro } : null,
  };
}

export async function salvarConfig(usuarioId: string, empresaId: string, c: ConfigEntrada) {
  const telefone = c.canal === "whatsapp" ? telefoneParaWhatsapp(c.telefone) : (c.telefone ? telefoneParaWhatsapp(c.telefone) : null);
  const dados = { empresaId, ativo: c.ativo, canal: c.canal, hora: c.hora, telefone };
  await prisma.resumoManhaConfig.upsert({ where: { usuarioId }, create: { usuarioId, ...dados }, update: dados });
}

/* ───────────────────────── A entrega ───────────────────────── */

export type ResultadoEntrega = { situacao: "ENVIADO" | "SIMULADO" } | { situacao: "FALHOU"; erro: string };
export type Entregador = (p: { pessoa: Pessoa; canal: Canal; telefone: string | null; resumo: Resumo }) => Promise<ResultadoEntrega>;

/** Teste ou modo simulado: nenhuma mensagem real sai */
export const modoSimulado = () => process.env.NODE_ENV === "test" || process.env.FRIVO_MENSAGEM_SIMULADA === "1";

export const MSG_SEM_WHATSAPP = "O WhatsApp da empresa não está conectado (Configurações › WhatsApp).";
export const MSG_SEM_MODELO = `Falta o modelo ${MODELO_WHATSAPP.nome} aprovado na Meta e cadastrado em Configurações › WhatsApp.`;

/** A entrega de verdade: e-mail pelo Resend da empresa (Configurações › E-mail), WhatsApp pelo número da empresa com o modelo aprovado */
export const entregaPadrao: Entregador = async ({ pessoa, canal, telefone, resumo }) => {
  if (modoSimulado()) return { situacao: "SIMULADO" };
  if (canal === "email") {
    const r = await enviarEmailInterno(pessoa.ctx.empresaId, pessoa.email, resumo.linhas[0], htmlDoResumo(resumo.linhas));
    return r.ok ? { situacao: "ENVIADO" } : { situacao: "FALHOU", erro: (r.erro ?? "O e-mail não saiu agora.").slice(0, 300) };
  }
  const conta = await contaDaEmpresa(pessoa.ctx.empresaId);
  if (!conta?.ativo) return { situacao: "FALHOU", erro: MSG_SEM_WHATSAPP };
  const modelo = await prisma.whatsappModelo.findFirst({ where: { contaId: conta.id, nome: MODELO_WHATSAPP.nome, ativo: true }, select: { idioma: true } });
  if (!modelo) return { situacao: "FALHOU", erro: MSG_SEM_MODELO };
  const cred = credenciaisDa(conta);
  if (!cred || !telefone) return { situacao: "FALHOU", erro: cred ? "Falta o celular do WhatsApp no resumo da manhã." : MSG_SEM_WHATSAPP };
  try {
    await enviarModelo(cred, telefone, MODELO_WHATSAPP.nome, modelo.idioma, resumo.variaveis);
    return { situacao: "ENVIADO" };
  } catch (e) {
    return { situacao: "FALHOU", erro: (e instanceof Error ? e.message : "Falha no WhatsApp.").slice(0, 300) };
  }
};

/**
 * A rotina: quem ligou o resumo, já passou da hora escolhida e ainda não recebeu hoje. Reserva o dia (a chave única)
 * ANTES de enviar: duas rotinas ao mesmo tempo não mandam duas vezes. Devolve as contagens.
 */
export async function enviarResumosDaHora(agora = new Date(), entregar: Entregador = entregaPadrao) {
  const conta = { enviados: 0, simulados: 0, falhas: 0, pulados: 0 };
  if (!(await tabelaPronta())) return conta;
  const dia = hojeDiaCivil(agora);
  const ligados = await prisma.resumoManhaConfig.findMany({ where: { ativo: true }, take: 2000 });
  const ja = new Set((await prisma.resumoManhaEnvio.findMany({ where: { dia, usuarioId: { in: ligados.map((l) => l.usuarioId) } }, select: { usuarioId: true } })).map((e) => e.usuarioId));
  for (const c of ligados) {
    if (ja.has(c.usuarioId) || !deveSair(c.hora, agora)) { conta.pulados++; continue; }
    try {
      const pessoa = await pessoaDoResumo(c.usuarioId, c.empresaId, agora);
      if (!pessoa || !iaLigada(pessoa.ctx)) { conta.pulados++; continue; }
      const resumo = montarResumo(await dadosDoResumo(pessoa, agora));
      const canal = c.canal as Canal;
      // Reserva o dia: se outra rotina já reservou, a chave única recusa e esta pula
      const reserva = await prisma.resumoManhaEnvio.create({
        data: { empresaId: c.empresaId, usuarioId: c.usuarioId, dia, canal, situacao: "ENVIANDO", linhas: resumo.linhas.join("\n") },
        select: { id: true },
      }).catch((e) => { if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return null; throw e; });
      if (!reserva) { conta.pulados++; continue; }
      const r = await entregar({ pessoa, canal, telefone: c.telefone, resumo }).catch((e): ResultadoEntrega => ({ situacao: "FALHOU", erro: String(e?.message ?? e).slice(0, 300) }));
      await prisma.resumoManhaEnvio.update({ where: { id: reserva.id }, data: { situacao: r.situacao, erro: r.situacao === "FALHOU" ? r.erro : null } });
      if (r.situacao === "ENVIADO") conta.enviados++; else if (r.situacao === "SIMULADO") conta.simulados++; else conta.falhas++;
    } catch (e) {
      console.error("[resumo-manha] falhou para uma pessoa:", e);
      conta.falhas++;
    }
  }
  return conta;
}

/* ───────────────────────── A tela ───────────────────────── */

export interface CanaisTela { email: boolean; whatsapp: "ok" | "sem_conta" | "sem_modelo" }

/** O que a empresa tem para entregar: o e-mail configurado e o WhatsApp conectado com o modelo cadastrado */
export async function canaisDaEmpresa(empresaId: string): Promise<CanaisTela> {
  const [email, conta] = await Promise.all([emailConfigAtiva(empresaId), contaDaEmpresa(empresaId)]);
  if (!conta?.ativo) return { email, whatsapp: "sem_conta" };
  const modelo = await prisma.whatsappModelo.count({ where: { contaId: conta.id, nome: MODELO_WHATSAPP.nome, ativo: true } });
  return { email, whatsapp: modelo ? "ok" : "sem_modelo" };
}
