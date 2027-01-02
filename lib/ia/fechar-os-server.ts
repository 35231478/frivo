/**
 * Frivo IA, "Fechar a OS falando": monta o cartão com todos os passos do fechamento (lib/ia/fechar-os). Aqui nada grava.
 *
 *  - Nunca adivinha: dois clientes, duas OS ou dois materiais parecidos voltam como opções.
 *  - Entram o que a pessoa pediu, o que isso precisa e, desmarcado, o que a empresa usa (nos últimos 90 dias).
 *  - Cada passo confere antes o que a rota da tela conferiria: permissão, nível de autonomia e travas. O que ela
 *    recusaria aparece no passo, com o link de onde se resolve.
 *  - Nota só em teste (NOTA_SO_EM_TESTE): com a empresa em produção, a NFS-e sai pela tela da fatura.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { round2 } from "@/lib/arredondar";
import { chaveDiaBR, chaveDiaCivil, partesBR } from "@/lib/fuso";
import { formatarMoeda, LABELS_FORMA_PAGAMENTO } from "@/lib/utils";
import { bancoDeEmissao, bancosLigados } from "@/lib/bancos";
import { emailConfigAtiva, getEmailsCobranca, montarDestinatarios } from "@/lib/email";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { respostaPortaoPrestacao } from "@/lib/estoque/devolucao-server";
import { obrasQueCobram, msgCobradoPelaObra } from "@/lib/projetos/obra-que-cobra-server";
import { formatarQtd } from "@/lib/estoque/regras";
import { siglaNaTela } from "@/lib/estoque/unidades-medida";
import { carregarExecucoes, portaoConsumoMaterial, verificarConclusaoOs } from "@/lib/execucao/dados";
import { textoFaltaFormulario, textoFaltas } from "@/lib/execucao/pendencias";
import { faturamentoDaOs } from "@/lib/faturamento/faturar-server";
import { itensFaturaveisDaOs } from "@/lib/faturamento-os";
import { faturaDaOs, faturaParcial, motivoNaoFaturarOs, numeroFatura, vencimentoAvulso } from "@/lib/faturamento/fatura";
import { avisoBoletoSemNota, ehAvisoSemNota, MSG_SEM_NOTA } from "@/lib/faturamento/boleto-sem-nota";
import { faturaDaOsSemNota } from "@/lib/faturamento/boleto-sem-nota-server";
import { retencoesHerdadas } from "@/lib/financeiro/retencoes-server";
import { faltasDoPagador, textoFaltasDoPagador } from "@/lib/financeiro/boleto-situacao";
import { classificacaoSugerida } from "@/lib/faturamento/classificacao-server";
import { rotuloParcelamento, saldoDaConta } from "@/lib/financeiro/parcelas";
import { cobrancasDaMedicao } from "@/lib/financeiro/parcelas-server";
import { prazoEfetivo } from "@/lib/os/prazo-execucao";
import { ErroRefEmpresa } from "@/lib/ref-empresa";
import { configConferencia, respostaPortaoConferencia } from "@/lib/materiais/conferencia-server";
import { pendenciasAntesDaFatura } from "@/lib/nfse/emissao-server";
import { travaFaturarCampoDaOs } from "@/lib/os/material-campo-cobranca-server";
import { catalogoParaItemOs } from "@/lib/os/materiais-server";
import { travaDasLinhasDaOs } from "@/lib/os/trava-edicao-server";
import { travaFaturarOs } from "@/lib/pedido-cliente/server";
import { conferirCatalogoDoCliente } from "@/lib/precos/catalogo-cliente-server";
import { configDoEnvio, destinatariosDoRelatorio } from "@/lib/relatorio-envio/server";
import { citados } from "@/lib/ia/achar-conta-server";
import { quemVe } from "@/lib/ia/achar-orcamento-server";
import { acharOs, executores, linhaDaOs, nomesDe, numeroDito, quandoVisita, registroDaOs, semOs, type OsAchada } from "@/lib/ia/achar-visita-server";
import { diaBR, escopoOs, podeCtx, t, type ContextoIA } from "@/lib/ia/base";
import { acertarMarcas, PASSOS_FECHAR, TITULO_PASSO, type DadosDaCobranca, type FormularioFechar, type PassoDoFechamento, type PassoFechar } from "@/lib/ia/fechar-os";
import type { EntradaFechar } from "@/lib/ia/fechar-os-entrada";
import { naUnidadeDoCadastro } from "@/lib/ia/fechar-os-unidade";
import { comAbreviacao } from "@/lib/ia/abrir-os-server";
import { noTermoDaTela } from "@/lib/ia/termos-da-tela";
import { acharCliente, nivelBloqueia, selar, type ResultadoAcao } from "@/lib/ia/ferramentas-acoes";
import { prepararBoleto, prepararNota } from "@/lib/ia/ferramentas-cobranca";
import { normalizarFala } from "@/lib/ia/entender";
import { vencimentoDaRegra } from "@/lib/ia/memoria";
import { anotarNome, comMemoriaDoPedido, naoResolveu, naoUsou, padraoAprendido, regraDoNome, sugeriu } from "@/lib/ia/memoria-uso";
import { condicaoDaFala } from "@/lib/ia/condicao-da-fala";
import { falaPede } from "@/lib/ia/falhas";
import { lancadosNoApp } from "@/lib/os/material-lancado-app";

/** Decisão do roteiro: pelo cartão, a NFS-e só sai no ambiente de testes do emissor */
export const NOTA_SO_EM_TESTE = true;
const MAX_OPCOES = 6;
const DIAS_DE_USO = 90;
/** OS concluída há pouco e ainda sem fatura: "fecha a OS e manda o boleto" depois que o técnico concluiu no app */
const DIAS_CONCLUIDA = 30;
/** A conta que não se cobra mais por boleto (lib/financeiro/boleto-motivo diz o porquê de cada uma) */
const FORA_DO_BOLETO: string[] = ["RECEBIDO", "PARCELADO", "PERDA", "RENEGOCIADO"];
export const SEM_PERMISSAO = "O perfil não permite este passo.";

type Pendencia = Exclude<ResultadoAcao, { proposta: unknown }>;
const erroDe = async (r: Response) => ((await r.json().catch(() => null)) as { erro?: string } | null)?.erro ?? "A tela não permite agora.";
const diasAntes = (d: Date, n: number) => new Date(d.getTime() - n * 86_400_000);
const curto = (d: Date) => chaveDiaBR(d).split("-").slice(1).reverse().join("/");

/** O que o Confirmar precisa e a tela não vê: vai no selo */
export interface MaterialSelado { chave: string; produtoId: string | null; osMaterialId: string | null; nome: string; unidade: string; consumido: number; preco: number }
export interface DadosFechamento {
  ordemServicoId: string; numero: string;
  /** Os passos que podem sair, com o que cada um precisa antes */
  passos: Partial<Record<PassoFechar, PassoFechar[]>>;
  visitas: string[];
  materiais: MaterialSelado[];
  valorBase: number;
  medicaoId: string | null;
  /** A conferência dos materiais sai junto com a fatura (o cartão disse) */
  aprovaConferencia: boolean;
  /** Com a fatura já feita: as contas como estavam no cartão, e o vencimento dito para o boleto */
  contas: { numero: string; saldo: number }[];
  /** Com a fatura saindo neste cartão: o imposto retido que o boleto desconta */
  retido: number;
  vencimentoBoleto: string | null;
  enviarBoleto: boolean;
  /** O relatório sai sozinho com a conclusão */
  relatorioAutomatico: boolean;
  contatos: string[];
}

/* ───────── a OS ───────── */

const SELECT_OPCAO = {
  id: true, numero: true, status: true, descricao: true,
  atividades: {
    where: { status: { not: "CANCELADA" } }, orderBy: [{ dataAgendada: "asc" }, { criadoEm: "asc" }],
    select: {
      titulo: true, dataAgendada: true, semHorario: true, tipoOs: { select: { nome: true } }, tecnico: { select: { id: true, nome: true } },
      tecnicosEquipe: { select: { tecnico: { select: { id: true, nome: true } } } }, equipe: { select: { nome: true } },
    },
  },
} satisfies Prisma.OrdemServicoSelect;
type Opcao = Prisma.OrdemServicoGetPayload<{ select: typeof SELECT_OPCAO }>;
const rotuloOpcao = (o: Opcao) => {
  const v = o.atividades.at(-1);
  const quem = v ? [v.tecnico, ...v.tecnicosEquipe.map((x) => x.tecnico)].find(Boolean)?.nome : null;
  return [o.numero, t(v?.tipoOs?.nome || v?.titulo || o.descricao, 50), v ? quandoVisita(v) : null, quem].filter(Boolean).join(", ");
};

async function acharOsDoFechamento(i: EntradaFechar, ctx: ContextoIA): Promise<{ os: OsAchada } | Pendencia> {
  if (i.os) {
    const os = await acharOs(numeroDito(i.os), ctx);
    if (!os) return semOs(i.os);
    // O número de uma OS com o nome de outro cliente: um dos dois está errado, e quem sabe é a pessoa
    if (i.cliente && !citados(i.cliente, [os.cliente], (c) => [c.nome, nomeExibido(c)]).length) return { erro: `A ${os.numero} é de ${nomeExibido(os.cliente)}, e não de "${t(i.cliente, 60)}".` };
    return { os };
  }
  if (!i.cliente) return { faltando: "o número da OS ou o cliente" };
  const c = await comAbreviacao(i.cliente, (dito) => acharCliente(dito, ctx));
  if (!("cliente" in c) || !c.cliente) return c as Pendencia;
  if (c.cliente.falta) return { erro: `${c.cliente.rotulo} não é cliente no cadastro.` };
  const nome = nomeExibido(c.cliente);
  const doCliente = { empresaId: ctx.empresaId, clienteId: c.cliente.id, AND: [escopoOs(ctx)] } satisfies Prisma.OrdemServicoWhereInput;
  // Sem corte na leitura: a segunda OS parecida fora da lista faria o cartão escolher no lugar da pessoa
  let opcoes = await prisma.ordemServico.findMany({ where: { ...doCliente, status: { notIn: ["CONCLUIDA", "CANCELADA"] } }, select: SELECT_OPCAO, orderBy: { criadoEm: "desc" } });
  // Nenhuma aberta: a concluída há pouco e sem fatura, quando o pedido é do que vem depois de concluir
  if (!opcoes.length && i.passos?.length) {
    opcoes = await prisma.ordemServico.findMany({
      where: { ...doCliente, status: "CONCLUIDA", dataConclusao: { gte: diasAntes(ctx.agora ?? new Date(), DIAS_CONCLUIDA) }, medicaoItens: { none: { medicao: { status: { not: "CANCELADA" } } } } },
      select: SELECT_OPCAO, orderBy: { dataConclusao: "desc" },
    });
  }
  if (!opcoes.length) return { erro: `${nome} não tem OS aberta.` };
  if (i.dia) {
    const noDia = opcoes.filter((o) => o.atividades.some((v) => v.dataAgendada && chaveDiaBR(v.dataAgendada) === i.dia));
    if (noDia.length) opcoes = noDia;
  }
  if (i.qual && opcoes.length > 1) {
    const ditas = citados(i.qual, opcoes, (o) => [o.descricao ?? "", ...o.atividades.flatMap((v) => [v.titulo, v.tipoOs?.nome ?? "", v.equipe?.nome ?? "", v.tecnico?.nome ?? "", ...v.tecnicosEquipe.map((x) => x.tecnico.nome)])].filter(Boolean));
    if (ditas.length) opcoes = ditas;
  }
  if (opcoes.length > 1) return { escolher: "OS", opcoes: opcoes.slice(0, MAX_OPCOES).map(rotuloOpcao) };
  const os = await acharOs(opcoes[0].numero, ctx);
  return os ? { os } : semOs(opcoes[0].numero);
}

/* ───────── o material ───────── */

const SELECT_MATERIAL = {
  id: true, produtoId: true, descricao: true, unidade: true, quantidade: true, quantidadeConsumida: true, quantidadeSeparada: true, estadoSeparacao: true,
} satisfies Prisma.OsMaterialSelect;
type MaterialDaOs = Prisma.OsMaterialGetPayload<{ select: typeof SELECT_MATERIAL }>;
/** "tubos de cobre" → "tubo cobre", "A-42" → "a42": o plural, as ligações e o hífen da fala não são os do cadastro */
const termoDoMaterial = (s: string) => normalizarFala(s).replace(/(?<=[a-z0-9])-(?=[a-z0-9])/g, "").split(" ").filter((p) => p && !["de", "da", "do", "para", "com"].includes(p))
  .map((p) => (p.length > 6 && /[rlz]es$/.test(p) ? p.slice(0, -2) : p.length > 3 && p.endsWith("s") ? p.slice(0, -1) : p)).join(" ");
/** A medida ou o modelo dito (35, 1/4, R-22) tem de estar no nome: "gás R-22" nunca vira o R-410A por se parecer */
const medidasDe = (s: string) => termoDoMaterial(s).match(/[a-z]*\d[\d/]*/g) ?? [];
const temAsMedidas = (dito: string, nome: string) => {
  const plano = termoDoMaterial(nome);
  return medidasDe(dito).every((x) => new RegExp(`(?<![${/^\d/.test(x) ? "\\d/" : "a-z"}])${x}(?![\\d/])`).test(plano));
};
/** "cap 35", "tubo cob": cada palavra dita começa uma palavra do nome (a medida já foi conferida) */
const peloComeco = (dito: string, nome: string) => {
  const ditas = termoDoMaterial(dito).split(" ").filter((p) => p && !/\d/.test(p)), doNome = termoDoMaterial(nome).split(" ");
  return ditas.length > 0 && ditas.every((p) => p.length >= 3 && doNome.some((n) => n.startsWith(p)));
};
/** Primeiro o nome igual, depois o que contém o que foi dito, depois o que se parece, depois o termo da tela ("gás" é fluido refrigerante) */
export const porNome = <T>(dito: string, l: T[], nome: (x: T) => string) => {
  const certos = l.filter((x) => temAsMedidas(dito, nome(x)));
  const achar = (como: string) => { const achados = citados(como, certos, (x) => [nome(x)]); return achados.length ? achados : citados(termoDoMaterial(como), certos, (x) => [termoDoMaterial(nome(x)), nome(x)]); };
  const achados = achar(dito), noTermo = noTermoDaTela(dito);
  if (achados.length) return achados;
  const doTermo = noTermo === dito ? [] : achar(noTermo);
  return doTermo.length ? doTermo : certos.filter((x) => peloComeco(dito, nome(x)));
};

interface Materiais { linhas: FormularioFechar["materiais"]; selados: MaterialSelado[]; falta: string[]; feitos: string[]; novos: boolean }

async function acharMateriais(i: EntradaFechar, os: { id: string; clienteId: string; contratoId: string | null }, ctx: ContextoIA, verValor: boolean): Promise<Materiais | Pendencia> {
  const m: Materiais = { linhas: [], selados: [], falta: [], feitos: [], novos: false };
  const daOs: MaterialDaOs[] = await prisma.osMaterial.findMany({ where: { ordemServicoId: os.id }, select: SELECT_MATERIAL, orderBy: [{ ordem: "asc" }, { id: "asc" }] });
  const noApp = await lancadosNoApp(ctx.empresaId, os.id);
  /** O material que o técnico já lançou no app: a mesma quantidade já está informada; outra se corrige na tela */
  const jaNoApp = (nome: string, produtoId: string | null, unidade: string, quantidade: number | null) => {
    const usada = produtoId ? noApp.get(produtoId) : undefined;
    if (usada === undefined) return false;
    const texto = `${formatarQtd(usada)} ${siglaNaTela(unidade)}`;
    if (quantidade === null || quantidade === usada) m.feitos.push(`${nome}: ${texto}, pelo app`);
    else m.falta.push(`${nome}: já lançado pelo app (${texto}). Corrija na tela da OS.`);
    return true;
  };
  const lerCatalogo = () => prisma.produto.findMany({ where: { empresaId: ctx.empresaId, ativo: true }, orderBy: { nome: "asc" }, select: { id: true, nome: true, unidade: true, controlaEstoque: true, saldo: true } });
  let catalogo: Awaited<ReturnType<typeof lerCatalogo>> | null = null;
  const semCadastro: string[] = [];
  for (const dito of i.materiais ?? []) {
    const chave = `m${m.linhas.length + 1}`;
    const nome = t(dito.nome, 60)!;
    const quantidadeEm = (unidade: string) => (dito.quantidade === undefined ? null : naUnidadeDoCadastro(dito.quantidade, dito.unidade, unidade));
    const emOutra = (unidade: string) => (dito.quantidade !== undefined && quantidadeEm(unidade) === null ? `Dito: ${formatarQtd(dito.quantidade)} ${t(dito.unidade, 20)}. O cadastro é em ${siglaNaTela(unidade)}. ` : "");
    // Memória da empresa: o outro nome do produto. O nome igual ao do cadastro ganha
    const regra = await regraDoNome(ctx.empresaId, "produto", dito.nome);
    if (regra) catalogo ??= await lerCatalogo();
    const mesmoNome = (n: string) => termoDoMaterial(n) === termoDoMaterial(dito.nome);
    const aprendido = regra && ![...catalogo!.map((p) => p.nome), ...daOs.map((x) => x.descricao)].some(mesmoNome) ? catalogo!.find((p) => p.id === regra.valor) : undefined;
    if (regra && aprendido) anotarNome(ctx.memoria, "produto", regra, aprendido.nome);
    const naOs = aprendido ? daOs.filter((x) => x.produtoId === aprendido.id) : porNome(dito.nome, daOs, (x) => x.descricao);
    if (naOs.length > 1) naoResolveu(ctx, "produto", dito.nome, naOs.flatMap((x) => x.produtoId ?? []));
    if (naOs.length > 1) return { escolher: `material para "${nome}"`, opcoes: naOs.slice(0, MAX_OPCOES).map((x) => x.descricao) };
    if (naOs.length === 1) {
      const x = naOs[0], quantidade = quantidadeEm(x.unidade), consumida = Number(x.quantidadeConsumida), un = siglaNaTela(x.unidade);
      if (m.selados.some((s) => s.osMaterialId === x.id)) { m.falta.push(`${x.descricao}: dito mais de uma vez.`); continue; }
      if (x.estadoSeparacao === "CONSUMIDO" || x.estadoSeparacao === "DEVOLVIDO") {
        if (x.estadoSeparacao === "CONSUMIDO" && (quantidade === null || quantidade === consumida)) m.feitos.push(`${x.descricao}: ${formatarQtd(consumida)} ${un}`);
        // O uso no app também consome a prevista: diz que foi pelo app e onde corrigir
        else if (x.estadoSeparacao === "CONSUMIDO" && await prisma.atividadeMaterial.count({ where: { empresaId: ctx.empresaId, osMaterialId: x.id, removidoEm: null } }))
          m.falta.push(`${x.descricao}: já lançado pelo app (${formatarQtd(consumida)} ${un}). Corrija na tela da OS.`);
        else m.falta.push(`${x.descricao}: o consumo já foi informado (${formatarQtd(consumida)} ${un}).`);
        continue;
      }
      if (jaNoApp(x.descricao, x.produtoId, x.unidade, quantidade)) continue;
      m.linhas.push({ chave, nome: x.descricao, unidade: un, quantidade, detalhe: `${emOutra(x.unidade)}Já está na OS: ${formatarQtd(Number(x.quantidade))} ${un} ${Number(x.quantidade) === 1 ? "previsto" : "previstos"}` });
      sugeriu(ctx, { tipo: "produto", dito: dito.nome, valor: x.produtoId });
      m.selados.push({ chave, produtoId: x.produtoId, osMaterialId: x.id, nome: x.descricao, unidade: un, consumido: consumida, preco: 0 });
      continue;
    }
    catalogo ??= await lerCatalogo();
    const achados = aprendido ? [aprendido] : porNome(dito.nome, catalogo, (p) => p.nome);
    if (!achados.length) { semCadastro.push(dito.nome); m.falta.push(`Nenhum produto com "${nome}" no cadastro.`); continue; }
    if (achados.length > 1) naoResolveu(ctx, "produto", dito.nome, achados.slice(0, MAX_OPCOES).map((p) => p.id));
    if (achados.length > 1) return { escolher: `material para "${nome}"`, opcoes: achados.slice(0, MAX_OPCOES).map((p) => p.nome) };
    const p = achados[0], un = siglaNaTela(p.unidade);
    if (m.selados.some((s) => s.produtoId === p.id)) { m.falta.push(`${p.nome}: dito mais de uma vez.`); continue; }
    if (jaNoApp(p.nome, p.id, p.unidade, quantidadeEm(p.unidade))) continue;
    if (!podeCtx(ctx, "ordens", "editar")) { m.falta.push(`${p.nome} não está na OS, e o perfil não permite incluir.`); continue; }
    const fechada = await travaDasLinhasDaOs(os.id);
    if (fechada) { m.falta.push(`${p.nome} não está na OS. ${fechada}`); continue; }
    if (await prisma.osItemOrcamento.count({ where: { ordemServicoId: os.id, produtoId: p.id } })) { m.falta.push(`${p.nome} já está nos itens da OS. Confira a quantidade na tela.`); continue; }
    // Produto exclusivo da tabela de outro cliente: a rota recusaria
    const doCliente = await conferirCatalogoDoCliente(ctx.empresaId, os.clienteId, { produtoIds: [p.id] }).then(() => null, (e) => { if (e instanceof ErroRefEmpresa) return e.message; throw e; });
    if (doCliente) { m.falta.push(`${p.nome}: ${doCliente}`); continue; }
    const item = await catalogoParaItemOs(ctx.empresaId, os.clienteId, { produtoId: p.id }, os.contratoId);
    if (!item) { m.falta.push(`Nenhum produto com "${nome}" no cadastro.`); continue; }
    const preco = Number(item.valorUnitario);
    m.novos = true;
    m.linhas.push({
      chave, nome: p.nome, unidade: un, quantidade: quantidadeEm(p.unidade),
      detalhe: [emOutra(p.unidade).trim(), verValor ? (preco > 0 ? `Entra na OS a ${formatarMoeda(preco)} por ${un}.` : "Entra na OS sem preço de venda.") : "Entra na OS.", p.controlaEstoque ? `Estoque: ${formatarQtd(Number(p.saldo))} ${un}` : ""].filter(Boolean).join(" "),
      ...(verValor && { valorUnitario: preco }),
    });
    sugeriu(ctx, { tipo: "produto", dito: dito.nome, valor: p.id });
    m.selados.push({ chave, produtoId: p.id, osMaterialId: null, nome: p.nome, unidade: un, consumido: 0, preco });
  }
  // Depois dos outros: o que já foi achado neste pedido não é a resposta para o nome que falta
  for (const nome of semCadastro) naoResolveu(ctx, "produto", nome);
  return m;
}

/* ───────── o que a empresa usa ───────── */

/** Os passos que a empresa fez nos últimos 90 dias: entram no cartão mesmo sem pedido, desmarcados */
async function passosQueUsa(empresaId: string, agora: Date): Promise<Set<PassoFechar>> {
  const desde = { gte: diasAntes(agora, DIAS_DE_USO) };
  const [fatura, boleto, nota, relatorio] = await Promise.all([
    prisma.medicao.findFirst({ where: { empresaId, criadoEm: desde, status: { not: "CANCELADA" }, itens: { some: { ordemServicoId: { not: null } } } }, select: { id: true } }),
    prisma.contaReceber.findFirst({ where: { empresaId, criadoEm: desde, boletoId: { not: null }, excluidaEm: null }, select: { id: true } }),
    prisma.notaFiscal.findFirst({ where: { empresaId, criadoEm: desde }, select: { id: true } }),
    prisma.relatorioEnvio.findFirst({ where: { empresaId, criadoEm: desde }, select: { id: true } }),
  ]);
  return new Set<PassoFechar>([...(fatura ? ["faturar" as const] : []), ...(boleto ? ["boleto" as const] : []), ...(nota ? ["nota" as const] : []), ...(relatorio ? ["relatorio" as const] : [])]);
}

/* ───────── o cartão ───────── */

type Montado = Omit<PassoDoFechamento, "marcado" | "passo">;
const falta = (textos: string[], resolver?: PassoDoFechamento["resolver"], linhas: string[] = [], precisa: PassoFechar[] = []): Montado => ({ situacao: "falta", linhas, falta: textos, ...(resolver && { resolver }), precisa });
const pronto = (linhas: string[], precisa: PassoFechar[] = []): Montado => ({ situacao: "pronto", linhas, falta: [], precisa });
const feito = (linhas: string[]): Montado => ({ situacao: "feito", linhas, falta: [], precisa: [] });

export async function prepararFechamento(i: EntradaFechar, sessao: ContextoIA): Promise<ResultadoAcao> {
  const ctx = comMemoriaDoPedido(sessao, "preparar_fechamento_os");
  const achada = await acharOsDoFechamento(i, ctx);
  if (!("os" in achada)) return achada;
  const { os } = achada;
  if (os.status === "CANCELADA") return { erro: `A ${os.numero} está cancelada.` };
  const { empresaId } = ctx;
  const agora = ctx.agora ?? new Date(), hoje = chaveDiaBR(agora);
  const abrirOs = { rotulo: "Abrir a OS", href: `/ordens/${os.id}` };
  const d = await prisma.ordemServico.findFirstOrThrow({
    where: { id: os.id, empresaId },
    select: { clienteId: true, contratoId: true, unidadeId: true, emGarantia: true, dataConclusao: true, orcamentoOrigemId: true, cliente: true, descricao: true, prazoExecucao: true, previsaoConclusao: true, unidade: { select: { nome: true } }, tipoOs: { select: { nome: true } } },
  });
  const abrirCliente = { rotulo: "Abrir o cliente", href: `/clientes/${d.clienteId}` };
  const pedidos = new Set<PassoFechar>(["concluir", ...(i.materiais?.length ? ["materiais" as const] : []), ...(i.passos ?? [])]);
  // Dito nas palavras da pessoa: "em 3x no Pix", "boleto para 30 dias", "entrada e mais duas". O resto fica no padrão
  const dito = condicaoDaFala(ctx.falas ?? [], hoje, (x) => falaPede("preparar_fechamento_os", x));
  const vencimentoDito = dito.vencimento ?? i.vencimento;
  // Quem diz o parcelamento ou o prazo pede a fatura
  if (dito.parcelas || dito.vencimento) pedidos.add("faturar");
  const concluida = os.status === "CONCLUIDA";
  const nivel = async (tipo: "faturar_os" | "gerar_boleto" | "emitir_nota") => { const n = await nivelBloqueia(ctx, tipo); return n && "erro" in n ? n.erro : null; };

  const passos: Partial<Record<PassoFechar, Montado>> = {};
  const verFatura = podeCtx(ctx, "financeiro", "medicoes");

  /* material */
  const m = await acharMateriais(i, { id: os.id, clienteId: d.clienteId, contratoId: d.contratoId }, ctx, verFatura);
  if (!("linhas" in m)) return m;
  if (i.materiais?.length) {
    passos.materiais = m.falta.length ? falta(m.falta, abrirOs, m.feitos.map((x) => `Já informado: ${x}`))
      : m.linhas.length ? pronto(m.feitos.map((x) => `Já informado: ${x}`)) : feito(m.feitos);
  }
  const noCartao = passos.materiais?.situacao === "pronto" ? new Set(m.selados.map((x) => x.osMaterialId).filter(Boolean)) : new Set();
  /** A prestação de contas só espera o material que está neste cartão */
  const separados = await prisma.osMaterial.findMany({ where: { ordemServicoId: os.id, estadoSeparacao: "SEPARADO", quantidadeSeparada: { gt: 0 } }, select: { id: true } });
  const oCartaoResolve = separados.length > 0 && separados.every((x) => noCartao.has(x.id));

  /* conclusão */
  const envio = await configDoEnvio(empresaId);
  const automatico = envio.modo === "AUTOMATICO";
  const destinatarios = await destinatariosDoRelatorio(d.cliente, d.unidadeId);
  const porEmail = destinatarios.filter((x) => x.canais.includes("EMAIL"));
  const abertas = os.atividades.filter((a) => a.status !== "CONCLUIDA" && a.status !== "CANCELADA");
  if (concluida) passos.concluir = feito([d.dataConclusao ? `Concluída em ${diaBR(chaveDiaBR(d.dataConclusao))}` : "Concluída"]);
  else {
    const linhas: string[] = [], faltas: string[] = [];
    const execucoes = await carregarExecucoes(empresaId, os.id, abertas.map((v) => v.id));
    for (const v of abertas) {
      const e = execucoes.get(v.id);
      const c = e?.conclusao;
      const quem = `Visita de ${nomesDe(executores(v))}, ${v.dataAgendada ? curto(v.dataAgendada) : "sem data"}`;
      linhas.push(c?.ok ? `${quem}: sem pendência` : quem);
      if (v.dataAgendada && chaveDiaBR(v.dataAgendada) > hoje) faltas.push(`A visita de ${quandoVisita(v)} ainda não aconteceu.`);
      if (!c || c.ok) continue;
      if (c.semEquipamento) faltas.push("Nenhum equipamento atendido na visita.");
      for (const p of c.pendencias) faltas.push(`${p.titulo}: ${textoFaltas(p)}.`);
      for (const f of c.formularios ?? []) faltas.push(`Falta o ${textoFaltaFormulario(f)}.`);
    }
    if (os.statusManual) faltas.push("A situação desta OS foi definida à mão. Conclua pela tela da OS.");
    if (!os.atividades.some((a) => a.status !== "CANCELADA")) faltas.push("A OS não tem visita.");
    const material = await portaoConsumoMaterial(empresaId, os.id);
    if (material && !oCartaoResolve) faltas.push(`Falta ${material}.`.replace("..", "."));
    // Todas as visitas já concluídas e a OS ainda aberta: o motivo é da OS
    if (!abertas.length && !faltas.length) { const v = await verificarConclusaoOs(empresaId, os.id); if (!v.ok) faltas.push(v.mensagem ?? "A OS tem pendência."); }
    if (!podeCtx(ctx, "ordens", "editar") && !podeCtx(ctx, "ordens", "concluir")) faltas.unshift(SEM_PERMISSAO);
    if (automatico && porEmail.length) linhas.push(`O relatório sai sozinho ao concluir, para ${porEmail.map((x) => x.email).join(", ")}`);
    if (await prisma.osItemOrcamento.count({ where: { ordemServicoId: os.id, executado: false } })) linhas.push("Marca os itens da OS como executados");
    const precisa: PassoFechar[] = material && oCartaoResolve ? ["materiais"] : [];
    passos.concluir = faltas.length ? falta([...new Set(faltas)].slice(0, 12), abrirOs, linhas, precisa) : pronto(linhas, precisa);
  }

  /* fatura */
  const uso = await passosQueUsa(empresaId, agora);
  const dependeDaFatura = pedidos.has("boleto") || pedidos.has("nota");
  const fat = await faturamentoDaOs(os.id, { aoConcluir: !concluida });
  const existente = fat.outra ?? (fat.saldo <= 0 && !m.novos ? fat.ultima : null);
  const entraNaFatura = m.selados.reduce((s, x) => s + x.preco, 0) > 0;
  let valorBase = 0, retido = 0, vencimento = "", aprovaConferencia = false;
  let cobranca: DadosDaCobranca | null = null;
  if (existente) {
    passos.faturar = verFatura || pedidos.has("faturar") || dependeDaFatura ? feito([`Fatura ${numeroFatura(existente.numero)}`, ...(dito.parcelas || dito.forma ? ["Parcelamento e forma de pagamento mudam na tela da fatura"] : [])]) : undefined;
  } else if (pedidos.has("faturar") || dependeDaFatura || uso.has("faturar")) {
    const faltas: string[] = [], linhas: string[] = [], avisos: string[] = [];
    let resolver: PassoDoFechamento["resolver"] = abrirOs;
    const bloqueio = verFatura ? await nivel("faturar_os") : SEM_PERMISSAO;
    if (bloqueio) { faltas.push(bloqueio); resolver = undefined; }
    else {
      const obra = d.orcamentoOrigemId ? (await obrasQueCobram(empresaId, [d.orcamentoOrigemId])).get(d.orcamentoOrigemId) : null;
      const motivo = motivoNaoFaturarOs({ status: "CONCLUIDA", contratoId: d.contratoId, emGarantia: d.emGarantia }) ?? (obra ? msgCobradoPelaObra(obra.numero) : null)
        ?? await travaFaturarOs(empresaId, os.id) ?? await travaFaturarCampoDaOs(os.id);
      if (motivo) faltas.push(motivo);
      else {
        if (!oCartaoResolve) { const p = await respostaPortaoPrestacao(empresaId, os.id, "faturar"); if (p) faltas.push(await erroDe(p)); }
        // A conferência: quem pode aprovar aprova junto (o "Conferir e faturar" da tela); quem não pode, espera
        const cfg = await configConferencia(empresaId);
        const espera = concluida ? !!(await respostaPortaoConferencia(empresaId, quemVe(ctx), os.id)) : cfg.ligada && cfg.faturarEspera;
        if (espera && !podeCtx(ctx, "ordens", "conferirMateriais")) faltas.push("A OS passa pela conferência dos materiais antes de faturar.");
        else if (espera) { aprovaConferencia = true; linhas.push("Aprova junto a conferência dos materiais"); }
        if (fat.saldo <= 0 && !entraNaFatura) faltas.push("A OS não tem item com valor a cobrar.");
      }
      const { itens, adicionais } = await itensFaturaveisDaOs(os.id, { aoConcluir: !concluida });
      const nomes = [...itens.map((x) => x.descricao), ...adicionais.map((x) => x.descricao)];
      if (nomes.length) linhas.unshift(`${nomes.slice(0, 3).map((x) => t(x, 60)).join("; ")}${nomes.length > 3 ? ` e mais ${nomes.length - 3}` : ""}`);
      if (fat.faturado > 0) linhas.push(`Já faturado: ${formatarMoeda(fat.faturado)}`);
      valorBase = Math.max(0, fat.saldo);
      // A mesma conta da fatura (criarFatura). O material que entra agora é produto: não muda a retenção
      const cheia = faturaDaOs(os.id, itens.map((x) => ({ ...x, servicoId: x.orcamentoServico?.servicoId ?? x.servicoId ?? null })), adicionais);
      const desta = fat.faturado > 0 ? faturaParcial(cheia, valorBase, "parcial") : cheia;
      if (pedidos.has("boleto") || uso.has("boleto")) retido = (await retencoesHerdadas(empresaId, desta, { clienteId: d.clienteId })).detalhe.total;
      if (podeCtx(ctx, "financeiro", "contasReceber")) {
        const soProdutos = !adicionais.length && [...itens, ...m.selados.filter((x) => !x.osMaterialId).map(() => ({ tipo: "PRODUTO" }))].every((x) => x.tipo === "PRODUTO");
        cobranca = await classificacaoSugerida(empresaId, os.id, { soProdutos, hoje });
        // Sem forma dita nem no orçamento de origem: a que a empresa aprendeu para o cliente
        if (cobranca.formaPagamento === null && dito.forma === undefined && !pedidos.has("boleto")) {
          cobranca.formaPagamento = await padraoAprendido(ctx, "forma_pagamento", d.clienteId);
          sugeriu(ctx, { tipo: "forma_pagamento", clienteId: d.clienteId, valor: cobranca.formaPagamento });
        }
        // "Manda o boleto": a forma foi dita
        if (pedidos.has("boleto")) cobranca.formaPagamento = "BOLETO";
        if (dito.forma !== undefined) cobranca.formaPagamento = dito.forma;
      } else if (dito.forma) avisos.push("A forma de pagamento dita depende da permissão de Contas a receber.");
      avisos.push(...dito.avisos);
      const p = partesBR(agora);
      const vencimentoNaFrase = vencimentoDito ?? (dito.comecaHoje ? hoje : undefined);
      // O dia 1 é o de fábrica do cadastro, não uma escolha (vencimentoAvulso)
      const regra = vencimentoNaFrase ? null : await padraoAprendido(ctx, "vencimento", d.clienteId, { soDoCliente: (d.cliente.diaFaturamento ?? 1) > 1 });
      vencimento = vencimentoNaFrase ?? (regra && vencimentoDaRegra(regra, hoje)) ?? chaveDiaCivil(vencimentoAvulso(d.cliente.diaFaturamento, { ano: p.ano, mes0: p.mes, dia: p.dia }));
    }
    if (vencimento && !vencimentoDito && !dito.comecaHoje) sugeriu(ctx, { tipo: "vencimento", clienteId: d.clienteId, valor: vencimento });
    // Sem fatura neste cartão, a regra dela não foi usada
    if (faltas.length) { naoUsou(ctx, "vencimento"); naoUsou(ctx, "forma_pagamento"); }
    passos.faturar = faltas.length ? falta(faltas, resolver, linhas, ["concluir"]) : pronto(linhas, ["concluir"]);
    if (avisos.length) passos.faturar.avisos = avisos;
  }

  /* boleto e nota: o boleto da fatura da OS não espera a nota (lib/faturamento/boleto-sem-nota); o passo avisa que ela não saiu */
  const contas = existente && (verFatura || podeCtx(ctx, "financeiro", "contasReceber") || podeCtx(ctx, "financeiro", "fiscal")) ? await prisma.contaReceber.findMany({ where: { empresaId, ...cobrancasDaMedicao(existente.id), excluidaEm: null, status: { notIn: ["CANCELADO", "PARCELADO"] } }, select: { numero: true, boletoId: true, valor: true, valorRecebido: true, status: true }, orderBy: { dataVencimento: "asc" } }) : [];
  const semBoleto = contas.filter((c) => !c.boletoId && !FORA_DO_BOLETO.includes(c.status));
  const enviarBoleto = i.enviarBoleto === true;
  if (pedidos.has("boleto") || uso.has("boleto")) {
    const bloqueio = podeCtx(ctx, "financeiro", "contasReceber") ? await nivel("gerar_boleto") : SEM_PERMISSAO;
    if (bloqueio) passos.boleto = falta([bloqueio], undefined, [], ["faturar"]);
    else if (contas.length && !semBoleto.length) passos.boleto = feito([contas.some((c) => c.boletoId) ? `Boleto da ${contas.filter((c) => c.boletoId).map((c) => c.numero).join(", ")} já emitido` : `A ${contas.map((c) => c.numero).join(", ")} já foi recebida`]);
    // A conta já existe: vale a conferência do boleto avulso, com o valor e o vencimento dela
    else if (semBoleto.length) {
      const linhas: string[] = [], faltas: string[] = [];
      const semNota = semBoleto.some((c) => c.status === "PREVISTO") ? await faturaDaOsSemNota(empresaId, { medicaoId: existente!.id }) : null;
      for (const c of semBoleto) {
        const r = await prepararBoleto({ conta: c.numero, enviar: enviarBoleto, ...(vencimentoDito && semBoleto.length === 1 && { vencimento: vencimentoDito }) }, ctx);
        // O aviso da nota é um só para a fatura toda
        if ("proposta" in r) linhas.push(r.proposta.linhas.filter((x) => !x.startsWith("Banco")).join(". "), ...r.proposta.avisos.filter((x) => !semNota || !ehAvisoSemNota(x)));
        else faltas.push("erro" in r ? r.erro : "faltando" in r ? `Falta ${r.faltando}.` : `Confira a ${c.numero} na tela.`);
      }
      passos.boleto = faltas.length ? falta([...new Set(faltas)], { rotulo: "Abrir a fatura", href: `/financeiro/faturas/${existente!.id}` }, linhas) : pronto(linhas);
      if (semNota && !faltas.length) passos.boleto.avisos = [avisoBoletoSemNota({ valor: round2(semBoleto.reduce((s, c) => s + saldoDaConta(c), 0)), retido: semNota.retido, boletos: semBoleto.length, comNota: semNota.comNota })];
    }
    else {
      const c = d.cliente;
      const faltas = faltasDoPagador({ nome: nomeExibido(c), cpfCnpj: c.cpfCnpj ?? "", cep: c.cep, endereco: c.endereco, cidade: c.cidade, uf: c.estado });
      // Com mais de um banco ligado, quem emite é o da conta de recebimento, que se escolhe no cartão
      const banco = await bancoDeEmissao(empresaId, cobranca?.contaBancariaId);
      const variosBancos = !!cobranca && (await bancosLigados(empresaId)).length > 1;
      const doBanco = await banco.bloqueioDeEmissao(empresaId);
      const [ligado, cfg] = await Promise.all([emailConfigAtiva(empresaId), prisma.emailConfig.findUnique({ where: { empresaId }, select: { notifBoletoEmitido: true } })]);
      const dest = ligado && c.emailReceberBoletos ? montarDestinatarios(await getEmailsCobranca(c), c) : null;
      const vai = dest && (enviarBoleto || cfg?.notifBoletoEmitido);
      const linhas = [`Banco: ${variosBancos ? "o da conta de recebimento" : banco.nome}`, vai ? `E-mail do boleto: ${[dest.para, ...dest.cc].join(", ")}` : enviarBoleto
        ? `O e-mail não sai: ${!ligado ? "o e-mail da empresa não está configurado" : !c.emailReceberBoletos ? "o cliente não recebe boletos por e-mail" : "o cliente está sem e-mail de cobrança"}` : "Sem e-mail ao cliente"];
      const impede = [...(doBanco ? [doBanco] : []), ...(faltas.length ? [textoFaltasDoPagador(faltas)] : [])];
      passos.boleto = impede.length ? falta(impede, faltas.length ? abrirCliente : undefined, linhas, ["faturar"]) : pronto(linhas, ["faturar"]);
      // O valor do líquido muda com o material do cartão: quem o escreve é a tela (liquidoDoBoleto)
      if (!impede.length) passos.boleto.avisos = [MSG_SEM_NOTA];
    }
  }
  if (pedidos.has("nota") || pedidos.has("boleto") || uso.has("nota")) {
    const bloqueio = podeCtx(ctx, "financeiro", "fiscal") ? await nivel("emitir_nota") : SEM_PERMISSAO;
    const notas = existente ? await prisma.notaFiscal.count({ where: { empresaId, medicaoId: existente.id, status: { notIn: ["REJEITADO", "CANCELADO"] } } }) : 0;
    if (bloqueio) passos.nota = falta([bloqueio], undefined, [], ["faturar"]);
    else if (notas) passos.nota = feito(["NFS-e já emitida para a fatura"]);
    else {
      const p = await pendenciasAntesDaFatura(empresaId, d.clienteId);
      const tela = existente ? { rotulo: "Abrir a fatura", href: `/financeiro/faturas/${existente.id}` } : undefined;
      const daFatura = existente && contas.length && !p.pendencias.length ? await prepararNota({ conta: contas[0].numero }, ctx) : null;
      if (NOTA_SO_EM_TESTE && p.ambiente === "PRODUCAO") passos.nota = falta(["A empresa emite nota em produção. Emita pela tela da fatura."], tela, [], ["faturar"]);
      else if (p.pendencias.length) passos.nota = falta(p.pendencias.map((x) => x.texto).slice(0, 6), p.pendencias[0].link ? { rotulo: p.pendencias[0].rotuloLink ?? "Abrir", href: p.pendencias[0].link } : undefined, [], ["faturar"]);
      else if (daFatura && !("proposta" in daFatura)) passos.nota = falta(["erro" in daFatura ? daFatura.erro : "Confira a nota na tela da fatura."], tela);
      else passos.nota = pronto(["Ambiente de teste: a nota não tem valor fiscal"], ["faturar"]);
    }
  }

  /* relatório: o automático sai com a conclusão (a linha está nela), e um segundo passo mandaria duas vezes */
  if ((pedidos.has("relatorio") || uso.has("relatorio")) && !(automatico && !concluida && porEmail.length)) {
    const enviado = concluida ? await prisma.relatorioEnvio.findFirst({ where: { empresaId, ordemServicoId: os.id, canal: "EMAIL", situacao: "ENVIADO" }, orderBy: { criadoEm: "desc" }, select: { destino: true, criadoEm: true } }) : null;
    const precisa: PassoFechar[] = ["concluir"];
    if (!podeCtx(ctx, "ordens", "enviarRelatorio")) passos.relatorio = falta([SEM_PERMISSAO], undefined, [], precisa);
    else if (enviado) passos.relatorio = feito([`Enviado para ${enviado.destino} em ${curto(enviado.criadoEm)}`]);
    else if (!(await emailConfigAtiva(empresaId))) passos.relatorio = falta(["O e-mail da empresa não está configurado."], { rotulo: "Abrir a configuração", href: "/configuracoes/email" }, [], precisa);
    else if (!porEmail.length) passos.relatorio = falta([destinatarios.length ? "O cliente recebe o relatório só por WhatsApp. Envie pela tela da OS." : "Nenhum contato marcado para receber o relatório por e-mail."], destinatarios.length ? abrirOs : abrirCliente, [], precisa);
    else passos.relatorio = pronto([], precisa);
  }

  /* as marcas: o pedido e o que ele precisa. Sem pedido, só entra o que está pronto */
  const marcados = new Set<PassoFechar>();
  const marcar = (p: PassoFechar) => { if (marcados.has(p)) return; marcados.add(p); for (const x of passos[p]?.precisa ?? []) marcar(x); };
  for (const p of pedidos) marcar(p);
  if (dependeDaFatura && passos.faturar) marcar("faturar");
  // Material pedido que não pode entrar: a fatura sairia sem ele, então ela espera a pessoa marcar
  const semMaterial = passos.materiais?.situacao === "falta";
  if (semMaterial) for (const p of ["faturar", "boleto", "nota"] as const) marcados.delete(p);
  if (semMaterial && passos.faturar?.situacao === "pronto") passos.faturar.linhas.push("O material com aviso fica fora da fatura");
  const semFatura = !passos.faturar;
  const lista = PASSOS_FECHAR.flatMap((passo): PassoDoFechamento[] => {
    const p = passos[passo];
    if (!p) return [];
    const veioDoPedido = pedidos.has(passo) || (passo === "faturar" && dependeDaFatura);
    if (!veioDoPedido && (p.situacao !== "pronto" || ((passo === "boleto" || passo === "nota") && (semFatura || passos.faturar?.situacao === "falta")))) return [];
    return [{ passo, ...p, marcado: marcados.has(passo) }];
  });
  if (lista.every((p) => p.situacao === "feito")) {
    return { erro: `Nada a fazer na ${os.numero}: ${lista.flatMap((p) => p.linhas).join("; ").replace(/^./, (x) => x.toLowerCase())}.` };
  }

  const contatos = passos.relatorio?.situacao === "pronto" ? porEmail.slice(0, 10).map((x) => ({ id: x.contatoId, nome: x.nome, destino: x.email!, marcado: true })) : [];
  const temFatura = lista.some((p) => p.passo === "faturar" && p.situacao !== "feito") && !!vencimento;
  const prazo = prazoEfetivo(d);
  const tipo = d.tipoOs?.nome ?? [...new Set(os.atividades.flatMap((a) => a.tipoOs?.nome ?? []))].join(", ");
  const fechamento: FormularioFechar = acertarMarcas({
    os: {
      numero: os.numero, cliente: nomeExibido(os.cliente), id: os.id, ...(d.unidade && { local: d.unidade.nome }), ...(prazo && { prazo: chaveDiaCivil(prazo) }),
      ...(tipo && { tipo }), ...(d.descricao.trim() && { descricao: t(d.descricao, 300) ?? "" }),
    },
    passos: lista, materiais: m.linhas,
    valorBase: temFatura ? valorBase : null, ...(temFatura && retido > 0 && { retido }), vencimento: temFatura ? vencimento : "", parcelas: temFatura ? dito.parcelas ?? 1 : 1, cobranca: temFatura ? cobranca : null, contatos,
  });
  const dados: DadosFechamento = {
    ordemServicoId: os.id, numero: os.numero, passos: Object.fromEntries(lista.filter((p) => p.situacao === "pronto").map((p) => [p.passo, p.precisa.filter((x) => passos[x]?.situacao !== "feito")])),
    visitas: abertas.map((a) => a.id), materiais: m.selados, valorBase, medicaoId: existente?.id ?? null, aprovaConferencia,
    contas: semBoleto.map((c) => ({ numero: c.numero, saldo: saldoDaConta(c) })), retido, vencimentoBoleto: semBoleto.length === 1 ? vencimentoDito ?? null : null, enviarBoleto,
    relatorioAutomatico: automatico && !concluida && porEmail.length > 0, contatos: contatos.map((c) => c.id),
  };
  // O modelo conta o que ficou no cartão, e não o que ele supôs da frase
  const condicao = temFatura ? `, ${rotuloParcelamento(fechamento.parcelas > 1 ? fechamento.parcelas : "AVISTA").toLowerCase()}${fechamento.cobranca?.formaPagamento ? `, ${LABELS_FORMA_PAGAMENTO[fechamento.cobranca.formaPagamento]}` : ""}, vence ${diaBR(vencimento)}` : "";
  const r = selar(ctx, "fechar_os", dados as unknown as Record<string, unknown>, concluida ? `Passos da ${os.numero}` : `Concluir a ${os.numero}`, [
    linhaDaOs(os),
    ...fechamento.passos.map((p) => `${TITULO_PASSO[p.passo]}: ${p.situacao === "feito" ? "já feito" : p.falta.length ? `falta ${p.falta.length === 1 ? "1 item" : `${p.falta.length} itens`}` : p.marcado ? "marcado" : "desmarcado"}${p.passo === "faturar" ? condicao : ""}`),
  ], [], registroDaOs(os));
  return "proposta" in r ? { proposta: { ...r.proposta, fechamento } } : r;
}

/** O pedido de compra acha a OS com a mesma busca */
export { acharOsDoFechamento };
