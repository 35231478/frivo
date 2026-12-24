/**
 * Acesso e contador, PR 5 — o pacote mensal do contador, no servidor.
 *
 *  - `montarPacote`: o ZIP do mês (notas emitidas e recebidas com XML e PDF, DRE e relação de contas em PDF e
 *    planilha, LEIA-ME). Arquivo que não vem (o PlugNotas fora do ar, nota sem XML) não derruba o pacote: entra na
 *    lista do que ficou de fora, no LEIA-ME e no histórico;
 *  - a nota de mês anterior cancelada neste mês vai numa pasta própria: o contador já tinha recebido a nota;
 *  - `enviarPacote`: monta e manda um e-mail para cada contador com acesso. Até o limite vai anexo; acima, link com
 *    validade (só o hash do token fica no banco; o link remonta o ZIP na hora). Tudo fica no histórico;
 *  - `zipDoLink`: o ZIP pelo link do e-mail (sem login), enquanto o link vale.
 *
 * Multiempresa: tudo pelo `empresaId` de quem pede; o link só abre o envio dele.
 */

import { SELECT_EMPRESA_TIMBRE } from "@/lib/pdf/timbre";
import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { enviarEmail, emailConfigAtiva } from "@/lib/email";
import { montarZip, semRepetir, type ArquivoZip } from "@/lib/zip";
import type { ArquivoGerado } from "@/lib/pdf/resposta";
import { baixarNfse, ErroPlugNotas } from "@/lib/nfse/plugnotas";
import { ORIGEM_IMPORTADA, WHERE_COM_ARQUIVO, wherePeriodo } from "@/lib/nfse/central";
import { xmlGuardado } from "@/lib/nfse/importar-xml";
import { lerDanfe } from "@/lib/compras/danfe";
import { gerarDanfePdf } from "@/lib/compras/danfe-pdf";
import { dreDaEmpresa } from "@/lib/financeiro/dre-server";
import { relacaoContasDaEmpresa } from "@/lib/financeiro/relacao-contas-server";
import { chipsDaUrl, diasDoMes, niveisDaUrl, rotuloMes, type ParamsRelacao } from "@/lib/financeiro/relacao-contas";
import { desenharRelacaoContas, FORMATOS_PLANILHA, linhasPlanilha, titulosPlanilha } from "@/lib/financeiro/relacao-contas-exportar";
import { desenharTabela, planilhaDaTabela } from "@/lib/relatorios/tabela-exportar";
import type { LinhaTabela, RelatorioTabela } from "@/lib/relatorios/tabela";
import { gerarXlsx } from "@/lib/folha/planilha";
import { chaveHojeBR, dataHoraMarca, periodoInstanteBR } from "@/lib/fuso";
import { formatarData } from "@/lib/utils";
import { listarContadores } from "@/lib/contador/acessos-server";
import { mapaDeModulos } from "@/lib/modulos/servidor";
import { MSG_MODULO_DESLIGADO } from "@/lib/modulos/catalogo";
import { arquivoNfe } from "@/lib/nfe/arquivos-nfe-server";
import { TIPOS_ARQUIVO_NFE } from "@/lib/nfe/arquivos-nfe";
import { arquivosDoFechamento, canceladasDepoisDoMes, conferenciaDoMes, NFE_DO_PACOTE, SELECT_NFE, SELECT_NFSE_DO_PACOTE } from "@/lib/contador/fechamento-server";
import { avisosDoFechamento } from "@/lib/contador/fechamento";
import { conferirTokenDoPacote, lerTokenDoPacote, tokenDoPacote } from "@/lib/contador/pacote-link";
import { situacaoDoMesDaEmpresa } from "@/lib/financeiro/mes-fechado-server";
import {
  HISTORICO_MAX, MSG_LINK_INDISPONIVEL, MSG_SEM_CONTADOR, MSG_SEM_EMAIL, VALIDADE_LINK_DIAS, conferirMes, leiaMe,
  linhaDaSituacao, mensagemDoPacote, msgEnvioRepetido, nomeDoZip, situacaoDosEnvios, tamanhoLegivel, vaiComoLink,
  JANELA_ENVIANDO_MIN,
  type EnvioPacoteTela, type ResumoPacote, type SituacaoPacote,
} from "@/lib/contador/pacote";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { acessoAtual } from "@/lib/acesso/acesso-atual";

export class ErroPacote extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

export interface AtorPacote { id: string; nome: string; empresaId: string; semFolha?: boolean }

/** Quantos downloads do PlugNotas ao mesmo tempo */
const PARALELO = 4;

async function emLotes<T>(itens: readonly T[], fazer: (item: T) => Promise<void>): Promise<void> {
  for (let i = 0; i < itens.length; i += PARALELO) await Promise.all(itens.slice(i, i + PARALELO).map(fazer));
}

const limpo = (s: string | null | undefined) => (s ?? "").replace(/[^\w.-]+/g, "_").replace(/^_+|_+$/g, "") || "sem-numero";
const motivo = (e: unknown) => (e instanceof ErroPlugNotas || e instanceof Error ? e.message : "erro ao baixar");
const texto = (s: string) => new TextEncoder().encode(s);

/** A DRE do mês (pela competência), da DRE do ano: a coluna do mês */
function tabelaDreDoMes(dre: Awaited<ReturnType<typeof dreDaEmpresa>>, mes: string): RelatorioTabela {
  const i = Number(mes.slice(5, 7)) - 1;
  const linhas: LinhaTabela[] = [];
  let algum = false;
  for (const l of dre.linhas) {
    if (l.tipo === "resultado") { linhas.push({ celulas: [l.rotulo, l.valores[i]], estilo: "total" }); continue; }
    linhas.push({ celulas: [l.secao.rotulo, l.secao.valores[i]], estilo: "secao" });
    if (l.secao.valores[i]) algum = true;
    for (const g of l.secao.grupos) {
      if (!g.valores[i]) continue;
      linhas.push({ celulas: [g.rotulo, g.valores[i]], nivel: 1 });
      for (const c of g.categorias) if (c.valores[i]) linhas.push({ celulas: [c.rotulo, c.valores[i]], nivel: 2 });
    }
  }
  return {
    titulo: "DRE gerencial",
    filtros: [`Período: ${rotuloMes(mes)}`, "Pela competência"],
    arquivo: `dre-${mes}`,
    secoes: [{
      titulo: "DRE do mês",
      colunas: [{ titulo: "Descrição", largura: 52 }, { titulo: rotuloMes(mes), tipo: "valor" }],
      linhas: algum ? linhas : [],
      vazio: "Nenhum lançamento neste mês.",
    }],
  };
}

export interface PacoteMontado { zip: Uint8Array; resumo: ResumoPacote; nomeArquivo: string }

/**
 * O pacote é do Financeiro (a NFS-e depende dele): com o Financeiro desligado não há pacote, nem pela tela nem pelo
 * link do e-mail. Com só a NFS-e desligada, o pacote sai sem as notas emitidas.
 */
export async function exigirFinanceiroDoPacote(empresaId: string): Promise<{ fiscal: boolean }> {
  const m = await mapaDeModulos(empresaId, ["financeiro", "fiscal"]);
  if (!m.financeiro) throw new ErroPacote(MSG_MODULO_DESLIGADO("financeiro"), 403);
  return { fiscal: m.fiscal };
}

/** O ZIP do mês. Só a empresa pedida; o que não vier entra em `resumo.pendencias`. */
export async function montarPacote(empresaId: string, mes: string, agora: Date = new Date(), semFolha = true, enviando = false): Promise<PacoteMontado> {
  const dias = diasDoMes(mes);
  const instante = periodoInstanteBR(dias.de, dias.ate)!;
  const arquivos: ArquivoZip[] = [];
  const pendencias: string[] = [];
  const empresa = await prisma.empresa.findUnique({ where: { id: empresaId }, select: SELECT_EMPRESA_TIMBRE });
  const nomeEmpresa = empresa?.nomeFantasia || empresa?.nome || "Empresa";
  const geradoEm = dataHoraMarca(agora);
  const { fiscal } = await exigirFinanceiroDoPacote(empresaId);

  // NFS-e emitidas (autorizadas ou canceladas), do PlugNotas. Só as de produção: as de homologação são teste
  const emitidas = !fiscal ? [] : await prisma.notaFiscal.findMany({
    where: { empresaId, ambiente: "PRODUCAO", status: { in: ["CONCLUIDO", "CANCELADO"] }, AND: [WHERE_COM_ARQUIVO], ...wherePeriodo({ gte: instante.gte ?? null, lt: instante.lt ?? null }) },
    select: SELECT_NFSE_DO_PACOTE,
    orderBy: [{ autorizadaEm: "asc" }, { criadoEm: "asc" }],
  });
  const baixarNfseEmitida = async (n: (typeof emitidas)[number], pasta: string) => {
    const base = `nfse-${limpo(n.numero)}${n.status === "CANCELADO" ? "-cancelada" : ""}`;
    // A importada só tem o XML, guardado na própria nota
    for (const tipo of n.origem === ORIGEM_IMPORTADA ? ["xml"] as const : ["xml", "pdf"] as const) {
      try {
        const bytes = xmlGuardado(n.xmlUrl) ?? (await baixarNfse(n.ambiente === "PRODUCAO" ? "PRODUCAO" : "HOMOLOGACAO", tipo, n.plugnotasId!)).bytes;
        arquivos.push({ nome: `${pasta}/${base}.${tipo}`, bytes });
      } catch (e) {
        pendencias.push(`NFS-e emitida ${n.numero ?? n.id} (${tipo.toUpperCase()}): ${motivo(e)}`);
      }
    }
  };
  const baixarNfeEmitida = async (n: { id: string; serie: number; numero: number; status: string }, pasta: string) => {
    const cancelada = n.status === "CANCELADO";
    for (const tipo of ["xml", "pdf", ...(cancelada ? ["cancelamento-xml" as const] : [])] as const) {
      try {
        const a = await arquivoNfe(empresaId, n.id, tipo);
        const nome = cancelada && tipo !== "cancelamento-xml" ? a.nome.replace(/(\.\w+)$/, "-cancelada$1") : a.nome;
        arquivos.push({ nome: `${pasta}/${nome}`, bytes: new Uint8Array(a.bytes) });
      } catch (e) {
        pendencias.push(`NF-e emitida ${n.serie}/${n.numero} (${TIPOS_ARQUIVO_NFE[tipo].rotulo}): ${motivo(e)}`);
      }
    }
  };
  await emLotes(emitidas, (n) => baixarNfseEmitida(n, "notas-emitidas/nfse"));

  // NF-e de produto emitidas (autorizadas ou canceladas): XML, DANFE e, na cancelada, o XML do cancelamento
  const nfeEmitidas = !fiscal ? [] : await prisma.notaFiscalProduto.findMany({
    where: { ...NFE_DO_PACOTE(empresaId), ...wherePeriodo({ gte: instante.gte ?? null, lt: instante.lt ?? null }) },
    select: SELECT_NFE, orderBy: [{ serie: "asc" }, { numero: "asc" }],
  });
  await emLotes(nfeEmitidas, (n) => baixarNfeEmitida(n, "notas-emitidas/nfe"));

  // A nota de mês anterior cancelada neste mês: o pacote do mês dela já foi, então o cancelamento vai neste
  const { nfse: nfseDepois, nfe: nfeDepois } = !fiscal ? { nfse: [], nfe: [] } : await canceladasDepoisDoMes(empresaId, instante);
  await emLotes(nfseDepois, (n) => baixarNfseEmitida(n, "notas-emitidas/canceladas-no-mes"));
  await emLotes(nfeDepois, (n) => baixarNfeEmitida(n, "notas-emitidas/canceladas-no-mes"));

  // NF-e de compra importadas (XML + DANFE simplificada); a chave evita repetir a mesma NF-e da busca automática
  const compras = await prisma.notaCompra.findMany({
    where: { empresaId, dataEmissao: instante },
    select: { id: true, numero: true, serie: true, chaveAcesso: true, xml: true },
    orderBy: { dataEmissao: "asc" },
  });
  const chavesCompra = new Set(compras.map((c) => c.chaveAcesso));
  for (const c of compras) {
    const base = `nfe-${limpo(c.serie)}-${limpo(c.numero)}`;
    arquivos.push({ nome: `notas-recebidas/nfe/${base}.xml`, bytes: texto(c.xml) });
    const danfe = lerDanfe(c.xml);
    if (danfe) arquivos.push({ nome: `notas-recebidas/nfe/${base}.pdf`, bytes: await gerarDanfePdf(danfe, geradoEm) });
    else pendencias.push(`NF-e recebida ${c.numero} (PDF): o XML não permite gerar a DANFE`);
  }

  // Notas recebidas pela busca automática (NFS-e: XML guardado + PDF do PlugNotas; NF-e: o XML)
  const recebidas = await prisma.notaRecebida.findMany({
    where: { empresaId, ambiente: "PRODUCAO", dataEmissao: instante },
    select: { id: true, tipo: true, numero: true, serie: true, chave: true, xml: true, plugnotasId: true, ambiente: true, situacaoFiscal: true },
    orderBy: { dataEmissao: "asc" },
  });
  let nfseRecebidas = 0, nfeRecebidas = compras.length;
  await emLotes(recebidas.filter((r) => !(r.tipo === "NFE" && chavesCompra.has(r.chave))), async (r) => {
    const pasta = r.tipo === "NFE" ? "nfe" : "nfse";
    const base = `${pasta}-${r.serie ? `${limpo(r.serie)}-` : ""}${limpo(r.numero)}${r.situacaoFiscal === "CANCELADA" ? "-cancelada" : ""}`;
    if (r.tipo === "NFE") nfeRecebidas++; else nfseRecebidas++;
    if (r.xml) arquivos.push({ nome: `notas-recebidas/${pasta}/${base}.xml`, bytes: texto(r.xml) });
    else pendencias.push(`${r.tipo === "NFE" ? "NF-e" : "NFS-e"} recebida ${r.numero} (XML): não foi guardado`);
    if (r.tipo === "NFSE") {
      if (!r.plugnotasId) { pendencias.push(`NFS-e recebida ${r.numero} (PDF): não disponível`); return; }
      try {
        const a = await baixarNfse(r.ambiente === "PRODUCAO" ? "PRODUCAO" : "HOMOLOGACAO", "pdf", r.plugnotasId);
        arquivos.push({ nome: `notas-recebidas/nfse/${base}.pdf`, bytes: a.bytes });
      } catch (e) {
        pendencias.push(`NFS-e recebida ${r.numero} (PDF): ${motivo(e)}`);
      }
    }
  });

  // Relatórios: a DRE do mês e a relação de contas a receber e a pagar (pela competência)
  const dre = tabelaDreDoMes(await dreDaEmpresa(empresaId, "competencia", { ano: mes.slice(0, 4) }, agora), mes);
  const { pdf: drePdf } = await desenharTabela({ relatorio: dre, empresa: empresa ?? { nome: nomeEmpresa, cnpj: "" }, geradoEm });
  arquivos.push({ nome: `relatorios/dre-${mes}.pdf`, bytes: drePdf });
  arquivos.push({ nome: `relatorios/dre-${mes}.xlsx`, bytes: new Uint8Array(planilhaDaTabela(dre, geradoEm)) });

  const params: ParamsRelacao = { mes, filtro: "competencia", lados: ["receber", "pagar"], ...chipsDaUrl({}), ...niveisDaUrl({}) };
  const relacao = await relacaoContasDaEmpresa(empresaId, params, agora, semFolha);
  const { pdf: relPdf } = await desenharRelacaoContas({ relacao, params, empresa: empresa ?? { nome: nomeEmpresa, cnpj: "" }, geradoEm });
  arquivos.push({ nome: `relatorios/contas-a-receber-e-a-pagar-${mes}.pdf`, bytes: relPdf });
  const planilha = gerarXlsx([{ nome: "Relação", linhas: [titulosPlanilha(params), ...linhasPlanilha(relacao)], larguras: [18, 40, 32, 16, 16, 18, 16, 20, 16], formatos: FORMATOS_PLANILHA }]);
  arquivos.push({ nome: `relatorios/contas-a-receber-e-a-pagar-${mes}.xlsx`, bytes: new Uint8Array(planilha) });

  // O fechamento: contas pagas e recebidas no mês, o extrato de cada conta, os comprovantes e o que falta conferir
  const fechamento = await arquivosDoFechamento(empresaId, mes, agora, { empresa: empresa ?? { nome: nomeEmpresa, cnpj: "" }, geradoEm }, semFolha);
  arquivos.push(...fechamento.arquivos);
  pendencias.push(...fechamento.pendencias);
  // O pacote que está sendo montado já é o de depois da reabertura
  const avisos = avisosDoFechamento({ ...(await conferenciaDoMes(empresaId, mes, agora)), enviadoAntesDeReabrir: false }, mes).map((a) => a.texto);

  // A ordem das pastas fica estável (os downloads em paralelo chegam fora de ordem)
  arquivos.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { numeric: true }));
  const resumo: ResumoPacote = { mes, nfseEmitidas: emitidas.length, nfeEmitidas: nfeEmitidas.length, canceladasNoMes: nfseDepois.length + nfeDepois.length, nfseRecebidas, nfeRecebidas, arquivos: arquivos.length + 1, pendencias: pendencias.sort(),
    extratos: fechamento.extratos, comprovantes: fechamento.comprovantes, avisos,
  };
  const situacao = linhaDaSituacao(await situacaoDoMesDaEmpresa(empresaId, mes), { mesDeHoje: chaveHojeBR(0, agora).slice(0, 7), enviando });
  const nomes = semRepetir(["LEIA-ME.txt", ...arquivos.map((a) => a.nome)]);
  const zip = montarZip([
    { nome: nomes[0], bytes: texto(leiaMe(resumo, { empresa: nomeEmpresa, geradoEm, situacao })), data: agora },
    ...arquivos.map((a, i) => ({ ...a, nome: nomes[i + 1], data: agora })),
  ], agora);
  return { zip, resumo, nomeArquivo: nomeDoZip(mes, nomeEmpresa) };
}

const hashDoToken = (token: string) => createHash("sha256").update(token).digest("hex");
const fimDoDia = (d: Date) => formatarData(d, "dd/MM/yyyy 'às' HH:mm");

const SELECT_TELA = {
  id: true, competencia: true, situacao: true, destinatarios: true, notasEmitidas: true, notasRecebidas: true, arquivos: true,
  tamanhoBytes: true, comoLink: true, expiraEm: true, pendencias: true, erro: true, automatico: true, enviadoPorNome: true, criadoEm: true,
} as const;
type LinhaTela = {
  id: string; competencia: string; situacao: string; destinatarios: string[]; notasEmitidas: number; notasRecebidas: number;
  arquivos: number; tamanhoBytes: number; comoLink: boolean; expiraEm: Date | null; pendencias: string[]; erro: string | null;
  automatico: boolean; enviadoPorNome: string | null; criadoEm: Date;
};

const paraTela = (e: LinhaTela): EnvioPacoteTela => ({
  id: e.id, mes: e.competencia, situacao: e.situacao as SituacaoPacote, destinatarios: e.destinatarios,
  notas: e.notasEmitidas + e.notasRecebidas, arquivos: e.arquivos, tamanho: e.tamanhoBytes, comoLink: e.comoLink,
  expiraEm: e.expiraEm ? e.expiraEm.toISOString() : null, pendencias: e.pendencias.length, erro: e.erro,
  automatico: e.automatico, enviadoPor: e.enviadoPorNome, criadoEm: e.criadoEm.toISOString(),
});

export async function historicoDoPacote(empresaId: string, limite = HISTORICO_MAX): Promise<EnvioPacoteTela[]> {
  const linhas = await prisma.pacoteContadorEnvio.findMany({ where: { empresaId }, orderBy: { criadoEm: "desc" }, take: limite, select: SELECT_TELA });
  return linhas.map(paraTela);
}

/**
 * O pacote é um só para todos os contadores: a folha vai com nome e valor só quando cada um deles e quem enviou têm a
 * permissão Folha. Sem ela, a relação de contas leva a linha "Folha de pagamento" com a soma.
 */
async function pacoteSemFolha(empresaId: string, enviadoPorId: string | null): Promise<boolean> {
  const us = await prisma.usuario.findMany({
    where: { empresaId, id: { in: [...(await listarContadores(empresaId)).map((c) => c.id), ...(enviadoPorId ? [enviadoPorId] : [])] } },
    select: { role: true, perfilAcesso: { select: { nome: true, ativo: true, tipo: true, permissoes: true } } },
  });
  return !us.length || us.some((u) => semFolhaPara(acessoAtual(u)));
}

export interface EnviarPacote {
  ator: AtorPacote;
  mes: string;
  baseUrl: string;
  agora?: Date;
  automatico?: boolean;
  chaveAutomatica?: string;
}

/**
 * Monta e manda o pacote do mês para cada contador com acesso (um e-mail por contador, com o nome dele). Recusa antes
 * de montar se não há contador ou se o e-mail da empresa não está configurado. O envio fica no histórico.
 */
export async function enviarPacote(p: EnviarPacote): Promise<{ envio: EnvioPacoteTela }> {
  const agora = p.agora ?? new Date();
  const erroMes = conferirMes(p.mes, chaveHojeBR(0, agora));
  if (erroMes) throw new ErroPacote(erroMes, 400);
  const { empresaId } = p.ator;
  const contadores = await listarContadores(empresaId);
  if (!contadores.length) throw new ErroPacote(MSG_SEM_CONTADOR, 409);
  if (!(await emailConfigAtiva(empresaId))) throw new ErroPacote(MSG_SEM_EMAIL, 409);
  await exigirFinanceiroDoPacote(empresaId);

  // Um envio do mês por vez: enquanto o mesmo mês está sendo enviado, não sai outro (a conexão que caiu e o segundo
  // clique mandariam dois e-mails a cada contador). A trava segura dois cliques ao mesmo tempo. Terminado, reenviar vale.
  const envio = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`pacote-contador:${empresaId}:${p.mes}`}))`;
    const enviando = await tx.pacoteContadorEnvio.findFirst({
      where: { empresaId, competencia: p.mes, situacao: "ENVIANDO", criadoEm: { gte: new Date(agora.getTime() - JANELA_ENVIANDO_MIN * 60_000) } },
      orderBy: { criadoEm: "desc" },
      select: { criadoEm: true },
    });
    if (enviando) throw new ErroPacote(msgEnvioRepetido(p.mes, formatarData(enviando.criadoEm, "HH:mm")), 409);
    return tx.pacoteContadorEnvio.create({
      data: {
        empresaId, competencia: p.mes, destinatarios: contadores.map((c) => c.email), situacao: "ENVIANDO",
        automatico: !!p.automatico, chaveAutomatica: p.chaveAutomatica ?? null,
        enviadoPorId: p.automatico ? null : p.ator.id, enviadoPorNome: p.automatico ? null : p.ator.nome, criadoEm: agora,
      },
      select: { id: true },
    });
  });

  try {
    const { zip, resumo, nomeArquivo } = await montarPacote(empresaId, p.mes, agora, await pacoteSemFolha(empresaId, p.automatico ? null : p.ator.id), true);
    const comoLink = vaiComoLink(zip.length);
    // O nonce do envio: entra na assinatura do link de cada contador (lib/contador/pacote-link)
    const nonce = comoLink ? hashDoToken(randomBytes(32).toString("base64url")) : null;
    const expiraEm = comoLink ? new Date(agora.getTime() + VALIDADE_LINK_DIAS * 24 * 3600_000) : null;
    const mensagem = mensagemDoPacote(resumo, { comoLink, tamanho: tamanhoLegivel(zip.length), validade: expiraEm ? fimDoDia(expiraEm) : undefined });
    // Grava antes de mandar: o link já vale quando o e-mail chega
    if (nonce) await prisma.pacoteContadorEnvio.update({ where: { id: envio.id }, data: { comoLink, tokenHash: nonce, expiraEm } });

    const falhas: string[] = [];
    let ok = 0;
    for (const c of contadores) {
      const link = nonce ? `${p.baseUrl.replace(/\/$/, "")}/api/publico/pacote-contador/${tokenDoPacote(envio.id, c.id, nonce)}` : undefined;
      const r = await enviarEmail(empresaId, {
        tipo: "PACOTE_CONTADOR",
        para: c.email,
        variaveis: { usuario_nome: c.nome, mes_referencia: rotuloMes(p.mes), mensagem_pacote: mensagem, ...(link ? { link_pacote: link } : {}) },
        referenciaId: envio.id,
        referenciaTipo: "PACOTE_CONTADOR",
        ...(comoLink ? {} : { anexos: [{ nome: nomeArquivo, conteudo: zip }] }),
      });
      if (r.ok) ok++; else falhas.push(`${c.email}: ${r.erro ?? "não enviado"}`);
    }
    const situacao = situacaoDosEnvios(ok, contadores.length);
    const final = await prisma.pacoteContadorEnvio.update({
      where: { id: envio.id },
      data: {
        situacao, notasEmitidas: resumo.nfseEmitidas + (resumo.nfeEmitidas ?? 0), notasRecebidas: resumo.nfseRecebidas + resumo.nfeRecebidas,
        arquivos: resumo.arquivos, tamanhoBytes: zip.length, comoLink, tokenHash: nonce, expiraEm,
        pendencias: resumo.pendencias, erro: falhas.length ? falhas.join("; ") : null, concluidoEm: new Date(),
      },
      select: SELECT_TELA,
    });
    return { envio: paraTela(final) };
  } catch (e) {
    const final = await prisma.pacoteContadorEnvio.update({
      where: { id: envio.id },
      data: { situacao: "FALHOU", erro: e instanceof Error ? e.message : "Não foi possível montar o pacote. Tente de novo.", concluidoEm: new Date() },
      select: SELECT_TELA,
    });
    return { envio: paraTela(final) };
  }
}

/** O ZIP do mês para quem está na tela (o "Baixar"): o mesmo que vai para o contador */
export async function baixarPacote(empresaId: string, mes: string, agora: Date = new Date(), semFolha = true): Promise<ArquivoGerado> {
  const erroMes = conferirMes(mes, chaveHojeBR(0, agora));
  if (erroMes) throw new ErroPacote(erroMes, 400);
  const { zip, nomeArquivo } = await montarPacote(empresaId, mes, agora, semFolha);
  return { bytes: zip, nomeArquivo };
}

const SELECT_LINK = { id: true, empresaId: true, competencia: true, expiraEm: true, enviadoPorId: true, tokenHash: true, destinatarios: true, empresa: { select: { ativo: true } } } as const;

/**
 * O envio do link, se ele ainda vale para quem o recebeu. Contador revogado, login com outro e-mail ou empresa
 * desativada: o link para na hora. O link de antes (um só para todos os contadores) não diz de quem é: basta um dos que
 * o receberam perder o acesso para ele parar.
 */
async function envioDoLink(token: string) {
  const t = lerTokenDoPacote(token);
  const e = t
    ? await prisma.pacoteContadorEnvio.findUnique({ where: { id: t.envioId }, select: SELECT_LINK })
    : /^[\w-]{30,100}$/.test(token) ? await prisma.pacoteContadorEnvio.findUnique({ where: { tokenHash: hashDoToken(token) }, select: SELECT_LINK }) : null;
  if (!e || (t && !(e.tokenHash && conferirTokenDoPacote(t, e.tokenHash)))) throw new ErroPacote(MSG_LINK_INDISPONIVEL, 404);
  const comAcesso = e.empresa.ativo ? await listarContadores(e.empresaId) : [];
  const vale = t
    ? comAcesso.some((c) => c.id === t.contadorId && e.destinatarios.includes(c.email))
    : e.destinatarios.length > 0 && e.destinatarios.every((d) => comAcesso.some((c) => c.email === d));
  if (!vale) throw new ErroPacote(MSG_LINK_INDISPONIVEL, 410);
  return e;
}

/** O ZIP pelo link do e-mail: só enquanto vale; remonta na hora (as notas do mês como estão agora) */
export async function zipDoLink(token: string, agora: Date = new Date()): Promise<ArquivoGerado> {
  const e = await envioDoLink(token);
  if (!e.expiraEm || e.expiraEm <= agora) throw new ErroPacote(MSG_LINK_INDISPONIVEL, 410);
  const { zip, nomeArquivo } = await montarPacote(e.empresaId, e.competencia, agora, await pacoteSemFolha(e.empresaId, e.enviadoPorId));
  return { bytes: zip, nomeArquivo };
}
