/**
 * Agendador de relatórios, o servidor: o cadastro (só a empresa de quem chama; mexe quem vê todos os relatórios do
 * agendamento), a geração dos arquivos com os mesmos montadores do Exportar de cada tela, o envio por e-mail (um e-mail
 * por destinatário, para um não ver os outros) e a rotina diária (lib/relatorios/agendador para as regras).
 *
 * Segurança: o automático gera com a permissão do RESPONSÁVEL como ela está agora (login ativo, perfil atual). O
 * relatório que ele não vê mais fica de fora e o histórico diz por quê; responsável inativo ou removido: nada sai.
 */
import { acertoNaRotina, falhaNaRotina, soAtivas } from "@/lib/rotinas/servidor";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { baseUrl, emailConfigAtiva, enviarEmail } from "@/lib/email";
import { acessoAtual } from "@/lib/acesso/acesso-atual";
import { mapaDeModulos } from "@/lib/modulos/servidor";
import { modulosDoCatalogo, podeAbrirRelatorio } from "@/lib/financeiro/relatorios";
import { hojeBR } from "@/lib/periodo";
import type { Permissoes } from "@/lib/permissoes";
import { gerarXlsx } from "@/lib/folha/planilha";
import { desenharTabela, geradoEmTabela, planilhaDaTabela } from "@/lib/relatorios/tabela-exportar";
import type { RelatorioTabela } from "@/lib/relatorios/tabela";
import { dreDaEmpresa } from "@/lib/financeiro/dre-server";
import { arquivoDreCentros, tabelaDreCentros } from "@/lib/financeiro/dre-centros";
import { dreCentrosDaEmpresa } from "@/lib/financeiro/dre-centros-server";
import { arquivoBaixas, tabelaBaixas } from "@/lib/financeiro/baixas";
import { baixasDaEmpresa, ladosDasBaixas } from "@/lib/financeiro/baixas-server";
import { arquivoMargem, tabelaMargem } from "@/lib/financeiro/margem";
import { margemDaEmpresa } from "@/lib/financeiro/margem-server";
import { chipsDaUrl, niveisDaUrl, type ParamsRelacao } from "@/lib/financeiro/relacao-contas";
import { ladosPermitidos, relacaoContasDaEmpresa } from "@/lib/financeiro/relacao-contas-server";
import { desenharRelacaoContas, FORMATOS_PLANILHA, linhasPlanilha, nomeDoArquivo, titulosPlanilha } from "@/lib/financeiro/relacao-contas-exportar";
import {
  HISTORICO_POR_AGENDAMENTO, LIMITE_ANEXOS_BYTES, MAX_AGENDAMENTOS, MSG_LIMITE, MSG_SEM_EMAIL, MSG_SEM_PERMISSAO, RELATORIOS_AGENDAVEIS,
  chaveAutomatica, lerAgendamento, listaDoEmail, nomeDoRelatorio, periodoDoEnvio, proximoEnvio, diasDeEnvio, situacaoDosEnvios, tabelaDre,
  tamanhoLegivel, type AgendamentoTela, type EnvioAgendadoTela, type FormatoAgendamento, type PeriodoEnvio, type SituacaoEnvioAgendado,
} from "@/lib/relatorios/agendador";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";

export class ErroAgendador extends Error {
  constructor(message: string, public status = 400, public campos?: Record<string, string>) { super(message); }
}

/** Quem age: a permissão de agora (sessão) */
export interface AtorAgendador { id: string; nome: string; empresaId: string; permissoes: Permissoes | null | undefined; role?: string }
type Quem = { permissoes: Permissoes | null | undefined; role?: string };

/**
 * Os módulos que os relatórios do catálogo pedem, tirados do próprio catálogo: uma lista à mão esquecia fiscal e
 * orcamentos, e o módulo fora da consulta passava por ligado.
 */
export async function moduloLigadoDe(empresaId: string): Promise<(m: string) => boolean> {
  const mapa = await mapaDeModulos(empresaId, modulosDoCatalogo());
  return (m) => mapa[m] !== false;
}

/** Os relatórios agendáveis que a pessoa vê (vazio: o agendador não abre para ela) */
export function agendaveisDe(quem: Quem, ligado: (m: string) => boolean) {
  return RELATORIOS_AGENDAVEIS.filter((r) => podeAbrirRelatorio(r.id, quem, ligado));
}

/* ───────────────────────── Tela ───────────────────────── */

const SELECT_ENVIO = {
  id: true, periodo: true, situacao: true, destinatarios: true, arquivos: true, tamanhoBytes: true, pendencias: true, erro: true,
  automatico: true, chaveAutomatica: true, enviadoPorNome: true, criadoEm: true,
} as const;
type LinhaEnvio = Prisma.EnvioRelatorioAgendadoGetPayload<{ select: typeof SELECT_ENVIO }>;

const envioTela = (e: LinhaEnvio): EnvioAgendadoTela => ({
  id: e.id, periodo: e.periodo, situacao: e.situacao as SituacaoEnvioAgendado, destinatarios: e.destinatarios, arquivos: e.arquivos,
  tamanho: e.tamanhoBytes, pendencias: e.pendencias, erro: e.erro, automatico: e.automatico, enviadoPor: e.enviadoPorNome,
  criadoEm: e.criadoEm.toISOString(),
});

export async function listarAgendamentos(empresaId: string, quem: Quem, ligado: (m: string) => boolean, agora = new Date()): Promise<AgendamentoTela[]> {
  const hoje = hojeBR(agora);
  const linhas = await prisma.agendamentoRelatorio.findMany({
    where: { empresaId },
    orderBy: { criadoEm: "asc" },
    include: { envios: { select: SELECT_ENVIO, orderBy: { criadoEm: "desc" }, take: HISTORICO_POR_AGENDAMENTO } },
  });
  return linhas.map((a) => ({
    id: a.id, nome: a.nome, relatorios: a.relatorios, formato: a.formato as FormatoAgendamento, frequencia: a.frequencia as AgendamentoTela["frequencia"],
    diaSemana: a.diaSemana, diaMes: a.diaMes, destinatarios: a.destinatarios, ativo: a.ativo, responsavel: a.responsavelNome,
    proximo: a.ativo ? proximoEnvio(a, hoje, a.envios.some((e) => e.chaveAutomatica === chaveAutomatica(a.id, hoje))) : null,
    podeEditar: a.relatorios.every((r) => podeAbrirRelatorio(r, quem, ligado)),
    envios: a.envios.map(envioTela),
  }));
}

async function agendamentoDaEmpresa(empresaId: string, id: string) {
  const a = await prisma.agendamentoRelatorio.findFirst({ where: { id, empresaId } });
  if (!a) throw new ErroAgendador("Agendamento não encontrado. Atualize a página.", 404);
  return a;
}

/** Os e-mails que são só de usuário ou colaborador INATIVO da empresa (o de fora, do contador por exemplo, segue recebendo) */
async function quemSaiu(empresaId: string, emails: string[]): Promise<Set<string>> {
  const onde = { empresaId, email: { in: emails.map((e) => e.trim()), mode: "insensitive" as const } };
  const [usuarios, tecnicos] = await Promise.all([
    prisma.usuario.findMany({ where: onde, select: { email: true, ativo: true } }),
    prisma.tecnico.findMany({ where: onde, select: { email: true, ativo: true } }),
  ]);
  const chave = (x: { email: string | null }) => (x.email ?? "").trim().toLowerCase();
  // O login decide; sem login, a ficha do colaborador
  const ativos = new Set([...usuarios.filter((u) => u.ativo), ...tecnicos.filter((t) => t.ativo && !usuarios.some((u) => chave(u) === chave(t)))].map(chave));
  return new Set([...usuarios, ...tecnicos].map(chave).filter((e) => !ativos.has(e)));
}

/** Só mexe quem vê todos os relatórios do agendamento (ninguém altera o que não pode abrir) */
function conferirQuemMexe(relatorios: string[], ator: Quem, ligado: (m: string) => boolean) {
  if (!relatorios.every((r) => podeAbrirRelatorio(r, ator, ligado))) throw new ErroAgendador(MSG_SEM_PERMISSAO, 403);
}

export async function salvarAgendamento(ator: AtorAgendador, id: string | null, corpo: unknown, agora = new Date()): Promise<AgendamentoTela> {
  const ligado = await moduloLigadoDe(ator.empresaId);
  if (id) conferirQuemMexe((await agendamentoDaEmpresa(ator.empresaId, id)).relatorios, ator, ligado);
  const lido = lerAgendamento(corpo, (r) => podeAbrirRelatorio(r, ator, ligado));
  if (!lido.ok) throw new ErroAgendador("Confira os campos.", 400, lido.campos);
  const dados = { ...lido.dados, responsavelId: ator.id, responsavelNome: ator.nome };
  let salvoId: string;
  if (id) {
    salvoId = (await prisma.agendamentoRelatorio.update({ where: { id }, data: dados, select: { id: true } })).id;
  } else {
    if ((await prisma.agendamentoRelatorio.count({ where: { empresaId: ator.empresaId } })) >= MAX_AGENDAMENTOS) throw new ErroAgendador(MSG_LIMITE, 409);
    salvoId = (await prisma.agendamentoRelatorio.create({ data: { ...dados, empresaId: ator.empresaId }, select: { id: true } })).id;
  }
  return (await listarAgendamentos(ator.empresaId, ator, ligado, agora)).find((a) => a.id === salvoId)!;
}

export async function alterarAtivo(ator: AtorAgendador, id: string, ativo: boolean, agora = new Date()): Promise<AgendamentoTela> {
  const ligado = await moduloLigadoDe(ator.empresaId);
  conferirQuemMexe((await agendamentoDaEmpresa(ator.empresaId, id)).relatorios, ator, ligado);
  await prisma.agendamentoRelatorio.update({ where: { id }, data: { ativo } });
  return (await listarAgendamentos(ator.empresaId, ator, ligado, agora)).find((a) => a.id === id)!;
}

export async function excluirAgendamento(ator: AtorAgendador, id: string): Promise<void> {
  const ligado = await moduloLigadoDe(ator.empresaId);
  conferirQuemMexe((await agendamentoDaEmpresa(ator.empresaId, id)).relatorios, ator, ligado);
  await prisma.agendamentoRelatorio.delete({ where: { id } });
}

/* ───────────────────────── Geração ───────────────────────── */

export interface ArquivoAgendado { nome: string; bytes: Uint8Array }

interface Contexto {
  empresaId: string;
  periodo: PeriodoEnvio;
  formato: FormatoAgendamento;
  empresa: { nome: string; logo: string | null };
  agora: Date;
  quem: Quem;
}

async function daTabela(t: RelatorioTabela, c: Contexto): Promise<ArquivoAgendado> {
  const geradoEm = geradoEmTabela(c.agora);
  if (c.formato === "XLSX") return { nome: `${t.arquivo}.xlsx`, bytes: new Uint8Array(planilhaDaTabela(t, geradoEm)) };
  const { pdf } = await desenharTabela({ relatorio: t, empresa: c.empresa.nome, logo: c.empresa.logo, geradoEm });
  return { nome: `${t.arquivo}.pdf`, bytes: pdf };
}

/** O período como os relatórios em tabela leem da URL: o mês inteiro ou o intervalo */
const paramsDoPeriodo = (p: PeriodoEnvio): Record<string, string> => (p.mes ? { mes: p.mes } : { de: p.de, ate: p.ate });

/** Os arquivos de um relatório (a Análise de pagamentos e recebimentos sai em um arquivo por lado que a pessoa vê) */
export async function gerarRelatorio(id: string, c: Contexto): Promise<ArquivoAgendado[]> {
  const sp = paramsDoPeriodo(c.periodo);
  switch (id) {
    case "dre":
    case "visao-de-caixa": {
      const base = id === "dre" ? "competencia" : "caixa";
      const dre = await dreDaEmpresa(c.empresaId, base, { ano: c.periodo.ate.slice(0, 4) }, c.agora);
      return [await daTabela(tabelaDre(dre, base, c.periodo.ate), c)];
    }
    case "dre-centro-custo": {
      const d = await dreCentrosDaEmpresa(c.empresaId, sp, c.agora);
      return [await daTabela(tabelaDreCentros(d, { rotuloPeriodo: d.periodo.rotulo, arquivo: arquivoDreCentros(d.periodo.dias ?? null, d.periodo.mes) }), c)];
    }
    case "baixas": {
      const saida: ArquivoAgendado[] = [];
      for (const lado of ladosDasBaixas(c.quem)) {
        const b = await baixasDaEmpresa(c.empresaId, { ...sp, lado }, [lado], c.agora, undefined, semFolhaPara(c.quem));
        saida.push(await daTabela(tabelaBaixas(b, { rotuloPeriodo: b.periodo.rotulo, arquivo: arquivoBaixas(b.lado, b.periodo.dias, b.periodo.mes), nomeConta: b.nomeConta }), c));
      }
      return saida;
    }
    case "margem": {
      const m = await margemDaEmpresa(c.empresaId, sp, c.agora);
      return [await daTabela(tabelaMargem(m, { rotuloPeriodo: m.periodo.rotulo, arquivo: arquivoMargem(m.visao, m.periodo.dias, m.periodo.mes) }), c)];
    }
    case "relacao-contas": {
      // A relação é mensal: o mês do fim do período, pelo vencimento (o padrão da tela), os lados que a pessoa vê
      const params: ParamsRelacao = {
        mes: c.periodo.ate.slice(0, 7), filtro: "vencimento", lados: ladosPermitidos(c.quem), ...chipsDaUrl({}), ...niveisDaUrl({}),
      };
      const relacao = await relacaoContasDaEmpresa(c.empresaId, params, c.agora, semFolhaPara(c.quem));
      if (c.formato === "XLSX") {
        const linhas = [titulosPlanilha(params), ...linhasPlanilha(relacao)];
        return [{ nome: nomeDoArquivo("xlsx", params), bytes: new Uint8Array(gerarXlsx([{ nome: "Relação", linhas, larguras: [18, 40, 32, 16, 16, 18, 16, 20, 16], formatos: FORMATOS_PLANILHA }])) }];
      }
      const { pdf } = await desenharRelacaoContas({ relacao, params, empresa: c.empresa.nome, logo: c.empresa.logo, geradoEm: geradoEmTabela(c.agora) });
      return [{ nome: nomeDoArquivo("pdf", params), bytes: pdf }];
    }
    default:
      return [];
  }
}

/* ───────────────────────── Envio ───────────────────────── */

export interface PedidoEnvio {
  empresaId: string;
  agendamentoId: string;
  /** "Enviar agora": quem pediu (gera com a permissão dele). Sem ator: o automático, com a do responsável */
  ator?: AtorAgendador;
  agora?: Date;
  /** FX-26: o dia do envio ("AAAA-MM-DD"), quando a rotina não rodou nele: o período e a chave são os daquele dia */
  dia?: string;
}

/**
 * Envia um agendamento. O automático grava a chave do dia antes de gerar: se já saiu hoje, devolve null sem mandar
 * nada. O "Enviar agora" sem o e-mail da empresa configurado é recusado (409); o automático fica no histórico como
 * "Não enviado", com o motivo.
 */
export async function enviarAgendamento(p: PedidoEnvio): Promise<EnvioAgendadoTela | null> {
  const agora = p.agora ?? new Date();
  const hoje = p.dia ?? hojeBR(agora);
  const a = await agendamentoDaEmpresa(p.empresaId, p.agendamentoId);
  const ligado = await moduloLigadoDe(p.empresaId);
  if (p.ator) conferirQuemMexe(a.relatorios, p.ator, ligado);
  const emailOk = await emailConfigAtiva(p.empresaId);
  if (p.ator && !emailOk) throw new ErroAgendador(MSG_SEM_EMAIL, 409);

  const periodo = periodoDoEnvio(a.frequencia, hoje);
  let envio: { id: string };
  try {
    envio = await prisma.envioRelatorioAgendado.create({
      data: {
        empresaId: p.empresaId, agendamentoId: a.id, periodo: periodo.rotulo, destinatarios: a.destinatarios, automatico: !p.ator,
        chaveAutomatica: p.ator ? null : chaveAutomatica(a.id, hoje), enviadoPorId: p.ator?.id ?? null, enviadoPorNome: p.ator?.nome ?? null,
      },
      select: { id: true },
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return null; // o automático de hoje já saiu
    throw e;
  }

  const concluir = async (situacao: SituacaoEnvioAgendado, extra: { arquivos?: string[]; tamanho?: number; pendencias?: string[]; erro?: string | null }) =>
    envioTela(await prisma.envioRelatorioAgendado.update({
      where: { id: envio.id },
      data: { situacao, arquivos: extra.arquivos ?? [], tamanhoBytes: extra.tamanho ?? 0, pendencias: extra.pendencias ?? [], erro: extra.erro ?? null, concluidoEm: new Date() },
      select: SELECT_ENVIO,
    }));

  try {
    if (!emailOk) return await concluir("FALHOU", { erro: MSG_SEM_EMAIL });

    // A permissão: a de quem pediu agora, ou a do responsável como está hoje
    let quem: Quem | null = p.ator ?? null;
    let nomeQuem = p.ator?.nome ?? a.responsavelNome;
    if (!quem) {
      const u = await prisma.usuario.findFirst({
        where: { id: a.responsavelId, empresaId: p.empresaId, ativo: true, empresa: { ativo: true } },
        select: { nome: true, role: true, perfilAcesso: { select: { nome: true, ativo: true, tipo: true, permissoes: true } } },
      });
      if (!u) return await concluir("FALHOU", { erro: `${a.responsavelNome} não tem mais acesso ao sistema. Abra o agendamento e salve de novo para ficar como responsável.` });
      quem = acessoAtual(u);
      nomeQuem = u.nome;
    }

    const empresa = await prisma.empresa.findUnique({ where: { id: p.empresaId }, select: { nome: true, nomeFantasia: true, logo: true } });
    const c: Contexto = {
      empresaId: p.empresaId, periodo, formato: a.formato as FormatoAgendamento, agora, quem,
      empresa: { nome: empresa?.nome ?? "", logo: empresa?.logo ?? null },
    };
    const arquivos: ArquivoAgendado[] = [];
    const pendencias: string[] = [];
    for (const id of a.relatorios) {
      if (!podeAbrirRelatorio(id, quem, ligado)) { pendencias.push(`${nomeDoRelatorio(id)}: ${nomeQuem} não tem acesso a este relatório`); continue; }
      try {
        arquivos.push(...(await gerarRelatorio(id, c)));
      } catch (e) {
        console.error("[agendador] falha ao gerar", id, e);
        pendencias.push(`${nomeDoRelatorio(id)}: não foi possível gerar`);
      }
    }
    if (!arquivos.length) return await concluir("FALHOU", { pendencias, erro: "Nenhum relatório pôde ser gerado." });
    const tamanho = arquivos.reduce((s, f) => s + f.bytes.length, 0);
    const nomes = arquivos.map((f) => f.nome);
    if (tamanho > LIMITE_ANEXOS_BYTES) {
      return await concluir("FALHOU", { arquivos: nomes, tamanho, pendencias, erro: `Os arquivos somam ${tamanhoLegivel(tamanho)}, acima dos 10 MB do e-mail. Tire algum relatório do agendamento.` });
    }

    // Quem saiu da empresa (usuário ou colaborador inativo) não recebe mais, mesmo que o e-mail tenha ficado na lista
    const sairam = await quemSaiu(p.empresaId, a.destinatarios);
    const destinatarios = a.destinatarios.filter((d) => !sairam.has(d.trim().toLowerCase()));
    for (const d of a.destinatarios) if (!destinatarios.includes(d)) pendencias.push(`${d}: não tem mais acesso ao sistema e não recebeu`);
    if (!destinatarios.length) return await concluir("FALHOU", { arquivos: nomes, tamanho, pendencias, erro: "Nenhum destinatário com acesso ao sistema. Revise os e-mails do agendamento." });

    const erros: string[] = [];
    let ok = 0;
    for (const para of destinatarios) {
      const r = await enviarEmail(p.empresaId, {
        tipo: "RELATORIO_AGENDADO", para,
        variaveis: { agendamento_nome: a.nome, periodo: periodo.rotulo, mensagem_relatorio: listaDoEmail(nomes, pendencias) },
        referenciaId: envio.id, referenciaTipo: "RELATORIO_AGENDADO",
        anexos: arquivos.map((f) => ({ nome: f.nome, conteudo: f.bytes })),
      });
      if (r.ok) ok++;
      else erros.push(`${para}: ${r.erro ?? "não saiu"}`);
    }
    const porEmail = situacaoDosEnvios(ok, destinatarios.length);
    const situacao: SituacaoEnvioAgendado = porEmail === "ENVIADO" && pendencias.length ? "PARCIAL" : porEmail;
    return await concluir(situacao, { arquivos: nomes, tamanho, pendencias, erro: erros.join("; ") || null });
  } catch (e) {
    console.error("[agendador] falha no envio", a.id, e);
    return await concluir("FALHOU", { erro: "Falha inesperada ao montar o envio." });
  }
}

/** A rotina para de começar agendamentos novos depois deste tempo (o limite da função é 300 s; fica a folga do último) */
export const PRAZO_DA_PARTE_MS = 220_000;
/** Depois deste tempo, o envio automático de hoje ainda em ENVIANDO é de uma rodada que caiu no meio: sai de novo */
export const ENVIANDO_PRESO_MS = 20 * 60_000;
export const MSG_ENVIO_INTERROMPIDO = "A rotina parou no meio deste envio. O agendamento saiu de novo na parte seguinte.";

export interface OpcoesDaParte { prazoMs?: number; relogio?: () => number }

/**
 * A rotina diária (cron), em partes: cada agendamento ativo que sai hoje, um de cada vez, até o prazo da parte. O que
 * já saiu hoje (a chave do dia) fica de fora sem gastar tempo; o que sobrou fica para a parte seguinte (`faltam`), que a
 * rota chama logo em seguida. O envio de hoje preso em ENVIANDO (a função caiu no meio) é encerrado com o motivo e sai
 * de novo. Um erro num agendamento não para os outros.
 */
export async function enviarAgendadosDoDia(agora = new Date(), opcoes: OpcoesDaParte = {}) {
  const relogio = opcoes.relogio ?? Date.now;
  const prazo = relogio() + (opcoes.prazoMs ?? PRAZO_DA_PARTE_MS);
  const dia = hojeBR(agora);
  const ativos = await prisma.agendamentoRelatorio.findMany({
    // Caçada FI2-1: empresa desativada (login bloqueado) não manda mais relatório a ninguém
    where: { ativo: true, empresa: { ativo: true } },
    select: { id: true, empresaId: true, frequencia: true, diaSemana: true, diaMes: true, atualizadoEm: true },
    orderBy: { criadoEm: "asc" },
  });
  // Rotinas: empresa inativa fica de fora
  const ativas = new Set(await soAtivas(ativos.map((a) => a.empresaId)));
  const candidatos = ativos.filter((a) => ativas.has(a.empresaId))
    .flatMap((a) => diasDeEnvio(a, dia, hojeBR(a.atualizadoEm)).map((d) => ({ ...a, dia: d })));
  const chaves = candidatos.map((a) => chaveAutomatica(a.id, a.dia));
  // O preso em ENVIANDO: a chave é solta (o histórico guarda a tentativa interrompida) e o agendamento sai de novo
  const presos = await prisma.envioRelatorioAgendado.updateMany({
    where: { chaveAutomatica: { in: chaves }, situacao: "ENVIANDO", criadoEm: { lt: new Date(Date.now() - ENVIANDO_PRESO_MS) } },
    data: { situacao: "FALHOU", erro: MSG_ENVIO_INTERROMPIDO, chaveAutomatica: null, concluidoEm: new Date() },
  });
  const feitos = new Set((await prisma.envioRelatorioAgendado.findMany({ where: { chaveAutomatica: { in: chaves } }, select: { chaveAutomatica: true } })).map((e) => e.chaveAutomatica));
  // O dia anterior que já saiu não conta como envio de hoje; o de hoje que já saiu conta como "já saiu"
  const hoje = candidatos.filter((a) => a.dia === dia || !feitos.has(chaveAutomatica(a.id, a.dia)));
  const resumo = { dia, agendamentos: hoje.length, enviados: 0, parciais: 0, falhas: 0, jaSaiu: 0, retomados: presos.count, faltam: 0 };
  for (const a of hoje) {
    if (feitos.has(chaveAutomatica(a.id, a.dia))) { resumo.jaSaiu++; continue; }
    if (relogio() >= prazo) { resumo.faltam++; continue; }
    try {
      const r = await enviarAgendamento({ empresaId: a.empresaId, agendamentoId: a.id, agora, dia: a.dia });
      if (!r) resumo.jaSaiu++;
      else if (r.situacao === "ENVIADO") { resumo.enviados++; await acertoNaRotina(a.empresaId); }
      else if (r.situacao === "PARCIAL") { resumo.parciais++; await acertoNaRotina(a.empresaId); }
      else { resumo.falhas++; await falhaNaRotina(a.empresaId, new Error("O relatório agendado não saiu.")); }
    } catch (e) {
      console.error("[agendador] agendamento", a.id, e);
      resumo.falhas++;
      await falhaNaRotina(a.empresaId, e);
    }
  }
  return resumo;
}

/** Quantas partes a rotina roda no mesmo dia, no máximo (para não rodar em laço) */
export const MAX_PARTES = 12;

/** Chama a parte seguinte. Só espera a chamada sair: a parte seguinte roda na sua própria função, com o seu prazo */
export async function chamarParte(parte: number, url = baseUrl(), chamar: typeof fetch = fetch) {
  if (!url || !process.env.CRON_SECRET) return false;
  try {
    await chamar(`${url}/api/cron/relatorios-agendados?parte=${parte}`, {
      headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    // o tempo de espera acabou (a parte seguinte segue rodando) ou a chamada falhou: o resumo do dia mostra o que faltou
  }
  return true;
}
