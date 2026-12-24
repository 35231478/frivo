/**
 * Agendador de relatórios, o servidor: o cadastro (só a empresa de quem chama; mexe quem vê todos os relatórios do
 * agendamento), a geração dos arquivos com os mesmos montadores do Exportar de cada tela, o envio por e-mail (um e-mail
 * por destinatário, para um não ver os outros) e a rotina diária (lib/relatorios/agendador para as regras).
 *
 * Segurança: o automático gera com a permissão do RESPONSÁVEL como ela está agora (login ativo, perfil atual). O
 * relatório que ele não vê mais fica de fora e o histórico diz por quê; responsável inativo ou removido: nada sai.
 */
import { SELECT_EMPRESA_TIMBRE, type EmpresaDoTimbre } from "@/lib/pdf/timbre";
import { acertoNaRotina, falhaNaRotina, soAtivas } from "@/lib/rotinas/servidor";
import { tipoDaFalha } from "@/lib/rotinas/catalogo";
import { inicioHojeBR } from "@/lib/fuso";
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
import { tabelaDoRelatorioDre } from "@/lib/financeiro/dre-exportar";
import { paramsComListas } from "@/lib/financeiro/dre-filtros";
import { relatorioDreDaEmpresa } from "@/lib/financeiro/dre-relatorio-server";
import { chipsDaUrl, filtroPeriodoDaUrl, niveisDaUrl, type ParamsRelacao } from "@/lib/financeiro/relacao-contas";
import { ladosDoPedido, ladosPermitidos, relacaoContasDaEmpresa } from "@/lib/financeiro/relacao-contas-server";
import { desenharRelacaoContas, FORMATOS_PLANILHA, linhasPlanilha, nomeDoArquivo, titulosPlanilha } from "@/lib/financeiro/relacao-contas-exportar";
import { PARAMS_FORA_DO_FILTRO, PARAMS_PERIODO_RELATORIO } from "@/lib/financeiro/relatorios-personalizados";
import { podeExportarOperacional } from "@/lib/relatorios/operacionais-server";
import { tabelasDoRelatorio, temGerador } from "@/lib/relatorios/geradores";
import { diasDoPeriodo, paramsDoPeriodo, periodoDoConjunto } from "@/lib/relatorios/agendador-periodos";
import type { Quando } from "@/lib/relatorios/agendador-recorrencia";
import {
  BASES_DE_PERSONALIZADO, GRUPO_PERSONALIZADOS, HISTORICO_POR_AGENDAMENTO, LIMITE_ANEXOS_BYTES, MAX_AGENDAMENTOS, MSG_LIMITE, MSG_SEM_EMAIL, MSG_SEM_PERMISSAO, RELATORIOS_AGENDAVEIS,
  alcanceDoRelatorio, chaveAutomatica, chavePersonalizado, diasDeEnvio, idDoPersonalizado, itensDoAgendamento, lerAgendamento, listaDoEmail, mensagemDoEmail,
  nomeDoRelatorio, proximaRotina, proximoEnvio, relatoriosDosItens, situacaoDosEnvios, tabelaDre, tamanhoLegivel,
  type AgendamentoTela, type DadosAgendamento, type EnvioAgendadoTela, type FormatoAgendamento, type ItemAgendado, type PeriodoEnvio, type RelatorioAgendavel,
  type SituacaoEnvioAgendado,
} from "@/lib/relatorios/agendador";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";

/** Há destinatário que não é usuário da empresa: nada foi salvo, a tela mostra quais são e pede a confirmação */
export class DestinatariosDeFora extends Error {
  constructor(public emails: string[]) { super("Há e-mail que não é de usuário da empresa."); }
}
export class ErroAgendador extends Error {
  constructor(message: string, public status = 400, public campos?: Record<string, string>) { super(message); }
}

/** Quem age: a permissão de agora (sessão) */
export interface AtorAgendador { id: string; nome: string; empresaId: string; permissoes: Permissoes | null | undefined; role?: string }
type Quem = { id?: string; permissoes: Permissoes | null | undefined; role?: string };

/**
 * Os módulos que os relatórios do catálogo pedem, tirados do próprio catálogo: uma lista à mão esquecia fiscal e
 * orcamentos, e o módulo fora da consulta passava por ligado.
 */
export async function moduloLigadoDe(empresaId: string): Promise<(m: string) => boolean> {
  const mapa = await mapaDeModulos(empresaId, modulosDoCatalogo());
  return (m) => mapa[m] !== false;
}

/** A pessoa abre o relatório e, nos que saem pelo Exportar de uma tela de trabalho, pode exportar por ela */
const podeEnviar = (id: string, quem: Quem, ligado: (m: string) => boolean) => podeAbrirRelatorio(id, quem, ligado) && podeExportarOperacional(id, quem);

/** Os relatórios agendáveis que a pessoa vê (vazio: o agendador não abre para ela) */
export function agendaveisDe(quem: Quem, ligado: (m: string) => boolean) {
  return RELATORIOS_AGENDAVEIS.filter((r) => podeEnviar(r.id, quem, ligado));
}

/** Os relatórios personalizados da empresa: o de base decide quem abre e como é gerado */
export type Personalizados = Map<string, { nome: string; url: string; relatorioId: string }>;
async function personalizadosDaEmpresa(empresaId: string): Promise<Personalizados> {
  const linhas = await prisma.relatorioPersonalizado.findMany({ where: { empresaId }, orderBy: { nome: "asc" }, select: { id: true, nome: true, url: true, relatorioId: true } });
  return new Map(linhas.map((l) => [l.id, l]));
}
/** O relatório do catálogo de um item: o próprio ou o de base do personalizado (null: o personalizado foi excluído) */
const baseDoItem = (relatorio: string, ps: Personalizados): string | null => {
  const id = idDoPersonalizado(relatorio);
  return id ? ps.get(id)?.relatorioId ?? null : relatorio;
};
const nomeDoItem = (relatorio: string, ps: Personalizados) => ps.get(idDoPersonalizado(relatorio) ?? "")?.nome ?? nomeDoRelatorio(relatorio);

/** Os relatórios de base que a pessoa abre: os do catálogo e os de "Novo relatório personalizado" (só dentro de um personalizado) */
const basesDe = (quem: Quem, ligado: (m: string) => boolean) =>
  new Set([...agendaveisDe(quem, ligado).map((r) => r.id), ...BASES_DE_PERSONALIZADO.filter((id) => podeEnviar(id, quem, ligado))]);

/** Os personalizados que a pessoa pode agendar: o relatório de base é agendável e ela o abre */
export async function personalizadosAgendaveis(empresaId: string, quem: Quem, ligado: (m: string) => boolean): Promise<RelatorioAgendavel[]> {
  const podem = basesDe(quem, ligado);
  return [...(await personalizadosDaEmpresa(empresaId))].filter(([, p]) => podem.has(p.relatorioId))
    .map(([id, p]) => ({ id: chavePersonalizado(id), nome: p.nome, grupo: GRUPO_PERSONALIZADOS, alcance: alcanceDoRelatorio(p.relatorioId) }));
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

const diaCivil = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;
type LinhaAgendamento = Prisma.AgendamentoRelatorioGetPayload<object>;
const SELECT_QUANDO = {
  frequencia: true, intervalo: true, diaSemana: true, diasSemana: true, diaMes: true, modoMes: true, semanaMes: true, mesAno: true, inicio: true,
} as const;
const quandoDe = (a: Pick<LinhaAgendamento, keyof typeof SELECT_QUANDO>): Quando => ({
  frequencia: a.frequencia, intervalo: a.intervalo, diaSemana: a.diaSemana, diasSemana: a.diasSemana, diaMes: a.diaMes, modoMes: a.modoMes,
  semanaMes: a.semanaMes, mesAno: a.mesAno, inicio: diaCivil(a.inicio),
});

export async function listarAgendamentos(empresaId: string, quem: Quem, ligado: (m: string) => boolean, agora = new Date()): Promise<AgendamentoTela[]> {
  const hoje = hojeBR(agora), passou = proximaRotina(agora, hoje) > hoje;
  const [ps, linhas] = await Promise.all([personalizadosDaEmpresa(empresaId), prisma.agendamentoRelatorio.findMany({
    where: { empresaId },
    orderBy: { criadoEm: "asc" },
    include: { envios: { select: SELECT_ENVIO, orderBy: { criadoEm: "desc" }, take: HISTORICO_POR_AGENDAMENTO } },
  })]);
  return linhas.map((a) => {
    const quando = quandoDe(a), itens = itensDoAgendamento(a);
    return {
      id: a.id, nome: a.nome, itens, formato: a.formato as FormatoAgendamento, ...(quando as Omit<DadosAgendamento, "nome" | "itens" | "formato" | "mensagem" | "destinatarios">),
      mensagem: a.mensagem, destinatarios: a.destinatarios, ativo: a.ativo, responsavel: a.responsavelNome, criadoEm: a.criadoEm.toISOString(),
      nomes: Object.fromEntries(relatoriosDosItens(itens).map((r) => [r, nomeDoItem(r, ps)])),
      // Depois da rotina da manhã, o envio de hoje já passou
      proximo: a.ativo ? proximoEnvio(quando, hoje, passou || a.envios.some((e) => e.chaveAutomatica === chaveAutomatica(a.id, hoje))) : null,
      podeEditar: podeMexer(a.relatorios, quem, ligado, ps),
      envios: a.envios.map(envioTela),
    };
  });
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

/** Os destinatários que não são de usuário ativo da empresa, na ordem digitada */
async function semUsuario(empresaId: string, emails: string[]): Promise<string[]> {
  const usuarios = await prisma.usuario.findMany({ where: { empresaId, ativo: true, email: { in: emails, mode: "insensitive" } }, select: { email: true } });
  const daCasa = new Set(usuarios.map((u) => u.email.trim().toLowerCase()));
  return emails.filter((e) => !daCasa.has(e.trim().toLowerCase()));
}

/** Só mexe quem vê todos os relatórios do agendamento (o personalizado excluído não impede: não há o que ver) */
const podeMexer = (relatorios: string[], ator: Quem, ligado: (m: string) => boolean, ps: Personalizados) =>
  relatorios.every((r) => { const base = baseDoItem(r, ps); return base === null || podeEnviar(base, ator, ligado); });
function conferirQuemMexe(relatorios: string[], ator: Quem, ligado: (m: string) => boolean, ps: Personalizados) {
  if (!podeMexer(relatorios, ator, ligado, ps)) throw new ErroAgendador(MSG_SEM_PERMISSAO, 403);
}

export async function salvarAgendamento(ator: AtorAgendador, id: string | null, corpo: unknown, agora = new Date()): Promise<AgendamentoTela> {
  const [ligado, ps] = await Promise.all([moduloLigadoDe(ator.empresaId), personalizadosDaEmpresa(ator.empresaId)]);
  if (id) conferirQuemMexe((await agendamentoDaEmpresa(ator.empresaId, id)).relatorios, ator, ligado, ps);
  // A mesma conta da lista que a tela oferece: sem isto, o de "Novo relatório personalizado" era recusado
  const podem = basesDe(ator, ligado);
  const lido = lerAgendamento(corpo, (r) => podem.has(baseDoItem(r, ps) ?? ""), hojeBR(agora));
  if (!lido.ok) throw new ErroAgendador("Confira os campos.", 400, lido.campos);
  const { itens, inicio, ...resto } = lido.dados;
  if ((corpo as { conferirDestinatarios?: unknown } | null)?.conferirDestinatarios === true) {
    const deFora = await semUsuario(ator.empresaId, resto.destinatarios);
    if (deFora.length) throw new DestinatariosDeFora(deFora);
  }
  const dados = {
    ...resto, relatorios: relatoriosDosItens(itens), itens: itens as unknown as Prisma.InputJsonValue, inicio: inicio ? new Date(`${inicio}T00:00:00Z`) : null,
    responsavelId: ator.id, responsavelNome: ator.nome,
  };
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
  const [ligado, ps] = await Promise.all([moduloLigadoDe(ator.empresaId), personalizadosDaEmpresa(ator.empresaId)]);
  conferirQuemMexe((await agendamentoDaEmpresa(ator.empresaId, id)).relatorios, ator, ligado, ps);
  await prisma.agendamentoRelatorio.update({ where: { id }, data: { ativo } });
  return (await listarAgendamentos(ator.empresaId, ator, ligado, agora)).find((a) => a.id === id)!;
}

/** Exclui um ou vários de uma vez: ou todos, ou nenhum (basta um de outra empresa ou fora das permissões para recusar) */
export async function excluirAgendamentos(ator: AtorAgendador, ids: string[]): Promise<number> {
  const unicos = [...new Set(ids)];
  if (!unicos.length) throw new ErroAgendador("Escolha ao menos um agendamento.");
  const [ligado, ps] = await Promise.all([moduloLigadoDe(ator.empresaId), personalizadosDaEmpresa(ator.empresaId)]);
  const achados = await prisma.agendamentoRelatorio.findMany({ where: { id: { in: unicos }, empresaId: ator.empresaId }, select: { relatorios: true } });
  if (achados.length !== unicos.length) throw new ErroAgendador("Agendamento não encontrado. Atualize a página.", 404);
  for (const a of achados) conferirQuemMexe(a.relatorios, ator, ligado, ps);
  return (await prisma.agendamentoRelatorio.deleteMany({ where: { id: { in: unicos }, empresaId: ator.empresaId } })).count;
}
export const excluirAgendamento = (ator: AtorAgendador, id: string) => excluirAgendamentos(ator, [id]);

/* ───────────────────────── Geração ───────────────────────── */

export interface ArquivoAgendado { nome: string; bytes: Uint8Array }

interface Contexto {
  empresaId: string;
  /** O dia do envio ("AAAA-MM-DD"): os períodos contam a partir dele */
  hoje: string;
  formato: FormatoAgendamento;
  empresa: EmpresaDoTimbre;
  agora: Date;
  quem: Quem;
}

async function daTabela(t: RelatorioTabela, c: Contexto): Promise<ArquivoAgendado> {
  const geradoEm = geradoEmTabela(c.agora);
  if (c.formato === "XLSX") return { nome: `${t.arquivo}.xlsx`, bytes: new Uint8Array(planilhaDaTabela(t, geradoEm)) };
  const { pdf } = await desenharTabela({ relatorio: t, empresa: c.empresa, geradoEm });
  return { nome: `${t.arquivo}.pdf`, bytes: pdf };
}

/** Os filtros guardados no endereço de um personalizado, sem o período (o do agendamento vale) nem a página */
function filtrosDoEndereco(url: string): URLSearchParams {
  const q = new URLSearchParams(url.split("?")[1] ?? "");
  for (const k of [...PARAMS_PERIODO_RELATORIO, ...PARAMS_FORA_DO_FILTRO, "voltar"]) q.delete(k);
  return q;
}
const paraArquivo = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "relatorio";

/** O período que um item leva num envio feito em `hoje` */
const periodoDoItem = (item: ItemAgendado, base: string, hoje: string): PeriodoEnvio =>
  diasDoPeriodo(alcanceDoRelatorio(base) === "dia" ? "dia-atual" : item.periodo, hoje);

/** O período do envio inteiro (o assunto e o histórico); a "situação no dia" só conta quando não há outro */
export function periodoDoAgendamento(itens: ItemAgendado[], hoje: string, ps: Personalizados = new Map()): PeriodoEnvio {
  const todos = itens.map((i) => ({ i, base: baseDoItem(i.relatorio, ps) ?? "" }));
  const comPeriodo = todos.filter((x) => alcanceDoRelatorio(x.base) !== "dia");
  return periodoDoConjunto((comPeriodo.length ? comPeriodo : todos).map((x) => periodoDoItem(x.i, x.base, hoje)));
}

/** Os arquivos de um item (a Análise de pagamentos e recebimentos e a Posição de contas saem em um arquivo por lado que a pessoa vê) */
export async function gerarRelatorio(item: ItemAgendado, c: Contexto, ps: Personalizados = new Map()): Promise<ArquivoAgendado[]> {
  const personalizado = ps.get(idDoPersonalizado(item.relatorio) ?? "") ?? null;
  const id = personalizado?.relatorioId ?? item.relatorio;
  const periodo = periodoDoItem(item, id, c.hoje);
  const filtros = personalizado ? filtrosDoEndereco(personalizado.url) : new URLSearchParams();
  const doPeriodo = paramsDoPeriodo(alcanceDoRelatorio(id), periodo);
  // O personalizado sai com o nome dele, no título e no arquivo
  const arquivo = personalizado ? `${paraArquivo(personalizado.nome)}-${periodo.chave}` : null;
  const comNome = (t: RelatorioTabela): RelatorioTabela => (personalizado
    ? { ...t, titulo: personalizado.nome, filtros: [`Relatório: ${nomeDoRelatorio(id)}`, ...t.filtros], arquivo: arquivo! } : t);

  if (id === "dre" || id === "visao-de-caixa") {
    const base = id === "dre" ? "competencia" : "caixa";
    if (personalizado) {
      const r = await relatorioDreDaEmpresa(c.empresaId, base, { ...paramsComListas(filtros), ...doPeriodo }, { semFolha: semFolhaPara(c.quem) }, c.agora);
      return [await daTabela(comNome(tabelaDoRelatorioDre(r)), c)];
    }
    const dre = await dreDaEmpresa(c.empresaId, base, { ano: periodo.ate.slice(0, 4) }, c.agora);
    return [await daTabela(tabelaDre(dre, base, periodo.ate), c)];
  }
  if (id === "relacao-contas") {
    // Sem filtros: pelo vencimento (o padrão da tela), os lados que a pessoa vê
    const sp = paramsComListas(filtros), um = (k: string) => { const v = sp[k]; return Array.isArray(v) ? v[0] : v; };
    const params: ParamsRelacao = {
      mes: periodo.ate.slice(0, 7), ...(!periodo.mes && { dias: { de: periodo.de, ate: periodo.ate } }), filtro: filtroPeriodoDaUrl(um("filtro")),
      lados: ladosDoPedido(um("lados"), ladosPermitidos(c.quem)), ...chipsDaUrl(Object.fromEntries(filtros)), ...niveisDaUrl(sp),
    };
    const nome = (f: "xlsx" | "pdf") => (arquivo ? `${arquivo}.${f}` : nomeDoArquivo(f, params));
    const relacao = await relacaoContasDaEmpresa(c.empresaId, params, c.agora, semFolhaPara(c.quem));
    if (c.formato === "XLSX") {
      const linhas = [titulosPlanilha(params), ...linhasPlanilha(relacao)];
      return [{ nome: nome("xlsx"), bytes: new Uint8Array(gerarXlsx([{ nome: "Relação", linhas, larguras: [18, 40, 32, 16, 16, 18, 16, 20, 16], formatos: FORMATOS_PLANILHA }])) }];
    }
    const { pdf } = await desenharRelacaoContas({ relacao, params, empresa: c.empresa, geradoEm: geradoEmTabela(c.agora) });
    return [{ nome: nome("pdf"), bytes: pdf }];
  }
  if (!temGerador(id)) return [];
  const saida: ArquivoAgendado[] = [];
  const tabelas = await tabelasDoRelatorio(id, { empresaId: c.empresaId, sp: { ...Object.fromEntries(filtros), ...doPeriodo }, quem: c.quem, agora: c.agora });
  for (const t of tabelas) saida.push(await daTabela(comNome(t), c));
  return saida;
}

/** Dois arquivos com o mesmo nome no mesmo e-mail: o segundo ganha "-2" */
export function semNomeRepetido(arquivos: ArquivoAgendado[]): ArquivoAgendado[] {
  const vistos = new Set<string>();
  return arquivos.map((f) => {
    let nome = f.nome;
    for (let n = 2; vistos.has(nome); n++) nome = f.nome.replace(/(\.[^.]+)$/, `-${n}$1`);
    vistos.add(nome);
    return { ...f, nome };
  });
}

/* ───────────────────────── Envio ───────────────────────── */

/**
 * O envio automático que não terminou (a rotina caiu no meio) ou não saiu com o correio fora do ar deixa a chave do dia
 * livre, sem perder de que dia era: a chave dele ganha este final, e a rotina manda de novo (até DIAS_ATRASO_ENVIO dias).
 */
const chaveDaTentativa = (chave: string, envioId: string) => `${chave}:${envioId}`;

/** Quem já recebeu este mesmo relatório nas tentativas anteriores do dia (e no "Enviar agora" depois delas) */
async function quemJaRecebeu(empresaId: string, agendamentoId: string, chave: string, periodo: string): Promise<Set<string>> {
  const primeira = await prisma.envioRelatorioAgendado.findFirst({ where: { empresaId, agendamentoId, chaveAutomatica: { startsWith: `${chave}:` } }, orderBy: { criadoEm: "asc" }, select: { criadoEm: true } });
  if (!primeira) return new Set();
  const envios = await prisma.envioRelatorioAgendado.findMany({ where: { empresaId, agendamentoId, periodo, criadoEm: { gte: primeira.criadoEm } }, select: { id: true } });
  const logs = await prisma.emailLog.findMany({
    where: { empresaId, referenciaTipo: "RELATORIO_AGENDADO", referenciaId: { in: envios.map((e) => e.id) }, status: "ENVIADO" }, select: { para: true },
  });
  return new Set(logs.map((l) => l.para.trim().toLowerCase()));
}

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
  const [ligado, ps] = await Promise.all([moduloLigadoDe(p.empresaId), personalizadosDaEmpresa(p.empresaId)]);
  if (p.ator) conferirQuemMexe(a.relatorios, p.ator, ligado, ps);
  const emailOk = await emailConfigAtiva(p.empresaId);
  if (p.ator && !emailOk) throw new ErroAgendador(MSG_SEM_EMAIL, 409);

  const itens = itensDoAgendamento(a);
  const periodo = periodoDoAgendamento(itens, hoje, ps);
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

  const chave = chaveAutomatica(a.id, hoje);
  const concluir = async (situacao: SituacaoEnvioAgendado, extra: { arquivos?: string[]; tamanho?: number; pendencias?: string[]; erro?: string | null; tentarDeNovo?: boolean }) =>
    envioTela(await prisma.envioRelatorioAgendado.update({
      where: { id: envio.id },
      data: { situacao, arquivos: extra.arquivos ?? [], tamanhoBytes: extra.tamanho ?? 0, pendencias: extra.pendencias ?? [], erro: extra.erro ?? null, concluidoEm: new Date(),
        ...(extra.tentarDeNovo && { chaveAutomatica: chaveDaTentativa(chave, envio.id) }),
      },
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
      quem = { ...acessoAtual(u), id: a.responsavelId };
      nomeQuem = u.nome;
    }

    const empresa = await prisma.empresa.findUnique({ where: { id: p.empresaId }, select: SELECT_EMPRESA_TIMBRE });
    const c: Contexto = {
      empresaId: p.empresaId, hoje, formato: a.formato as FormatoAgendamento, agora, quem,
      empresa: empresa ?? { nome: "", cnpj: "" },
    };
    const gerados: ArquivoAgendado[] = [];
    const pendencias: string[] = [];
    for (const item of itens) {
      const base = baseDoItem(item.relatorio, ps), nome = nomeDoItem(item.relatorio, ps);
      if (base === null) { pendencias.push(`${nome}: foi excluído de Relatórios › Personalizados`); continue; }
      if (!podeEnviar(base, quem, ligado)) {
        const falta = `${nome}: ${nomeQuem} não tem acesso a este relatório`;
        if (!pendencias.includes(falta)) pendencias.push(falta);
        continue;
      }
      try {
        gerados.push(...(await gerarRelatorio(item, c, ps)));
      } catch (e) {
        console.error("[agendador] falha ao gerar", item.relatorio, e);
        pendencias.push(`${nome}: não foi possível gerar`);
      }
    }
    const arquivos = semNomeRepetido(gerados);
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
    let ok = 0, foraDoAr = false;
    const jaRecebeu = p.ator ? new Set<string>() : await quemJaRecebeu(p.empresaId, a.id, chave, periodo.rotulo);
    for (const para of destinatarios) {
      const pessoa = para.trim().toLowerCase();
      if (jaRecebeu.has(pessoa)) { ok++; continue; }
      const r = await enviarEmail(p.empresaId, {
        tipo: "RELATORIO_AGENDADO", para,
        variaveis: { agendamento_nome: a.nome, periodo: periodo.rotulo, mensagem_relatorio: mensagemDoEmail(a.mensagem) + listaDoEmail(nomes, pendencias) },
        referenciaId: envio.id, referenciaTipo: "RELATORIO_AGENDADO",
        anexos: arquivos.map((f) => ({ nome: f.nome, conteudo: f.bytes })),
        // Caiu entre o e-mail sair e o registro dele: o provedor recusa o segundo para a mesma pessoa
        ...(!p.ator && { chaveUnica: `relatorio:${chave}:${pessoa}` }),
      });
      if (r.ok) ok++;
      else { erros.push(`${para}: ${r.erro ?? "não saiu"}`); foraDoAr ||= tipoDaFalha(r.erro) === "fora-do-ar"; }
    }
    const porEmail = situacaoDosEnvios(ok, destinatarios.length);
    const situacao: SituacaoEnvioAgendado = porEmail === "ENVIADO" && pendencias.length ? "PARCIAL" : porEmail;
    // O correio fora do ar: quem não recebeu recebe na rotina do dia seguinte
    return await concluir(situacao, { arquivos: nomes, tamanho, pendencias, erro: erros.join("; ") || null, tentarDeNovo: !p.ator && foraDoAr });
  } catch (e) {
    console.error("[agendador] falha no envio", a.id, e);
    return await concluir("FALHOU", { erro: "Não foi possível montar o envio. Tente de novo." });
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
 * rota chama logo em seguida. O envio preso em ENVIANDO (a função caiu no meio) é encerrado com o motivo e sai de novo,
 * só para quem ainda não recebeu. O que não saiu com o correio fora do ar é tentado no dia seguinte. Um erro num
 * agendamento não para os outros.
 */
export async function enviarAgendadosDoDia(agora = new Date(), opcoes: OpcoesDaParte = {}) {
  const relogio = opcoes.relogio ?? Date.now;
  const prazo = relogio() + (opcoes.prazoMs ?? PRAZO_DA_PARTE_MS);
  const dia = hojeBR(agora);
  const ativos = await prisma.agendamentoRelatorio.findMany({
    // Caçada FI2-1: empresa desativada (login bloqueado) não manda mais relatório a ninguém
    where: { ativo: true, empresa: { ativo: true } },
    select: { id: true, empresaId: true, ...SELECT_QUANDO, atualizadoEm: true },
    orderBy: { criadoEm: "asc" },
  });
  // Rotinas: empresa inativa fica de fora
  const ativas = new Set(await soAtivas(ativos.map((a) => a.empresaId)));
  const candidatos = ativos.filter((a) => ativas.has(a.empresaId))
    .flatMap((a) => diasDeEnvio(quandoDe(a), dia, hojeBR(a.atualizadoEm)).map((d) => ({ ...a, dia: d })));
  const chaves = candidatos.map((a) => chaveAutomatica(a.id, a.dia));
  // O preso em ENVIANDO: a chave do dia é solta (o histórico guarda a tentativa interrompida) e o agendamento sai de novo
  const parados = await prisma.envioRelatorioAgendado.findMany({
    where: { chaveAutomatica: { in: chaves }, situacao: "ENVIANDO", criadoEm: { lt: new Date(Date.now() - ENVIANDO_PRESO_MS) } }, select: { id: true, chaveAutomatica: true },
  });
  let retomados = 0;
  for (const e of parados) {
    retomados += (await prisma.envioRelatorioAgendado.updateMany({
      where: { id: e.id, chaveAutomatica: e.chaveAutomatica, situacao: "ENVIANDO" },
      data: { situacao: "FALHOU", erro: MSG_ENVIO_INTERROMPIDO, chaveAutomatica: chaveDaTentativa(e.chaveAutomatica!, e.id), concluidoEm: new Date() },
    })).count;
  }
  const feitos = new Set((await prisma.envioRelatorioAgendado.findMany({ where: { chaveAutomatica: { in: chaves } }, select: { chaveAutomatica: true } })).map((e) => e.chaveAutomatica));
  // O que não saiu hoje com o correio fora do ar espera o dia seguinte: a parte seguinte da mesma rotina não insiste
  const falhas = await prisma.envioRelatorioAgendado.findMany({
    where: { agendamentoId: { in: [...new Set(candidatos.map((c) => c.id))] }, automatico: true, erro: { not: MSG_ENVIO_INTERROMPIDO }, criadoEm: { gte: inicioHojeBR(agora) }, chaveAutomatica: { not: null } },
    select: { id: true, chaveAutomatica: true },
  });
  for (const f of falhas) if (f.chaveAutomatica!.endsWith(`:${f.id}`)) feitos.add(f.chaveAutomatica!.slice(0, -f.id.length - 1));
  // O dia anterior que já saiu não conta como envio de hoje; o de hoje que já saiu conta como "já saiu"
  const hoje = candidatos.filter((a) => a.dia === dia || !feitos.has(chaveAutomatica(a.id, a.dia)));
  const resumo = { dia, agendamentos: hoje.length, enviados: 0, parciais: 0, falhas: 0, jaSaiu: 0, retomados, faltam: 0 };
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
