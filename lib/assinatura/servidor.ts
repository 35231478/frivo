/**
 * Assinatura do Frivo: o servidor (banco + Asaas). As regras puras estão em ./regras; a conversa com o Asaas, em ./asaas.
 *
 * Isolamento: a empresa só lê e mexe na PRÓPRIA assinatura (o empresaId vem sempre da sessão). O painel do dono do
 * Frivo (SUPER_ADMIN) lê só o mínimo de cada empresa (nome, CNPJ, situação, plano, faturas), nada de dentro dela.
 * Nada aqui apaga dado: o atraso só deixa a empresa em somente leitura (./bloqueio), e voltar a pagar destrava.
 */
import { iaNoTeste, vagasDaEmpresa } from "@/lib/assinatura/plano-da-empresa";
import { ErroAssinatura } from "@/lib/assinatura/erro";
import { aplicarAvisoDeNota, contarNotasComProblema, notaAutomaticaLigada, notaDoPagamentoSimulado, prepararNotaDaAssinatura } from "@/lib/assinatura/nota-servidor";
import type { NotaLida } from "@/lib/assinatura/nota-regras";
import { agendarReajuste, cancelarReajuste } from "@/lib/assinatura/reajuste-servidor";
import { garantiaAcabando } from "@/lib/assinatura/reajuste";
import { reajusteDe, valorEm } from "@/lib/assinatura/valor-da-fatura";
import { MSG_ASSINATURA_NAO_LIBERADA, assinaturaAparece, cobrancaLigada } from "@/lib/assinatura/ligada";
import { enviarEmailDoFrivo, type EnviarEmail } from "@/lib/assinatura/avisos-teste";
import { baseUrl } from "@/lib/email";
import { escaparHtml } from "@/lib/email-templates";
import { randomUUID } from "node:crypto";
import { Prisma, type AssinaturaFrivo } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { CAMPOS_DE_FATURAMENTO, clienteDoAsaas } from "@/lib/assinatura/cliente-asaas";
import { chaveDiaCivil, diaCivilDeChave, diasAteDiaCivil, hojeDiaCivil } from "@/lib/fuso";
import { ErroAsaas, gatewayAsaas, linkDaSimulacao, modoAsaas, type ModoAsaas } from "@/lib/assinatura/asaas";
import {
  MSG_CNPJ_JA_TESTOU, cnpjJaTestou, historicoDaEmpresa, listarCupons, registrarEvento, termosDaAssinatura, usarCupom,
} from "@/lib/assinatura/cupons-servidor";
import type { TermosDaAssinatura } from "@/lib/assinatura/cupons-servidor";
import { MSG_FATURA_MINIMA, VALOR_MINIMO_FATURA_CENTAVOS, resumoDoCupom, somarDias, somarMeses, temDescontoNaFatura, valorComDesconto } from "@/lib/assinatura/cupons";
import {
  BILLING_TYPE, EVENTOS_DE_COBRANCA, EVENTOS_DE_FIM_DA_ASSINATURA, FORMAS_PAGAMENTO, assinaturaEncerradaNoAsaas, MAX_DIAS_TESTE, MAX_PLANOS, ROTULO_FORMA, dataBR, emAberto, estadoDoAcesso,
  formaDoBillingType, lerPlano, planoContratavel, proximaSituacao, reais, primeiraFaturaEmAberto, rotuloDoEstado, situacaoDoAviso,
  cartaoDaCobranca, type AvisoAsaasLido, type CartaoDaFatura, type CobrancaAsaas, type EstadoDoAcesso, type FormaPagamento, type PlanoTela, type SituacaoCobranca,
} from "@/lib/assinatura/regras";
import { contadorDeQueda } from "@/lib/rotinas/fora-do-ar";

export { ErroAssinatura };

export const MSG_TESTE_SEM_CHAVE = "Falta a chave do Asaas: a empresa não receberia os avisos do fim do teste.";
export const MSG_DESLIGADA = "A assinatura pelo Frivo ainda não está disponível.";
const ROTULO_CANCELADA = "Cancelada";

/* ───────────────────────── Planos ───────────────────────── */

const paraPlano = (p: PlanoTela & Record<string, unknown>): PlanoTela => ({
  id: p.id, ordem: p.ordem, nome: p.nome, valorCentavos: p.valorCentavos, diasTeste: p.diasTeste, ativo: p.ativo, descricao: p.descricao,
  limiteTecnicos: p.limiteTecnicos, limiteUsuariosEscritorio: p.limiteUsuariosEscritorio, frivoIa: p.frivoIa, licitacoes: p.licitacoes, limiteIaTeste: p.limiteIaTeste,
});

export async function listarPlanos(): Promise<PlanoTela[]> {
  const ps = await prisma.planoFrivo.findMany({ orderBy: { ordem: "asc" } });
  return ps.map(paraPlano);
}

/** O dono do Frivo grava o plano da posição `ordem` (1 ou 2). */
export async function salvarPlano(ordem: number, corpo: unknown): Promise<{ ok: true; plano: PlanoTela } | { ok: false; erros: Record<string, string> }> {
  if (!Number.isInteger(ordem) || ordem < 1 || ordem > MAX_PLANOS) throw new ErroAssinatura("Plano não encontrado. Atualize a página.", 404);
  const lido = lerPlano(corpo);
  if (!lido.ok) return { ok: false, erros: lido.erros };
  const p = await prisma.planoFrivo.upsert({ where: { ordem }, create: { ordem, ...lido.dados }, update: lido.dados });
  return { ok: true, plano: paraPlano(p) };
}

/* ───────────────────────── A tela da empresa ───────────────────────── */

export interface CobrancaTela {
  id: string;
  valorCentavos: number;
  vencimento: string;
  situacao: SituacaoCobranca;
  forma: FormaPagamento | null;
  link: string | null;
  pagaEm: string | null;
  /** O mês que a fatura cobre: do vencimento à véspera do vencimento seguinte. */
  periodo: PeriodoTela;
  planoNome: string | null;
  /** O preço sem o desconto do cupom. */
  valorCheioCentavos: number | null;
  /** Só a bandeira e os 4 últimos dígitos. */
  cartao: CartaoDaFatura | null;
}

export interface PeriodoTela { de: string | null; ate: string }

/** O cartão "Plano atual" e a "Próxima renovação". */
export interface ResumoDoPlano {
  periodo: PeriodoTela | null;
  /** O período é o do teste grátis (não há pagamento nele). */
  noTeste: boolean;
  /** O que foi pago pelo período; null = ainda não pago. */
  valorPagoCentavos: number | null;
  /** O pagamento deste período foi estornado ou contestado: não há valor pago nem a pagar. */
  estornado?: boolean;
  /** O período foi pago em outro plano (trocou no meio do mês): o nome dele, para o valor pago não parecer do plano atual. */
  planoDoPeriodo?: string;
  /** O preço do plano sem desconto. */
  valorOriginalCentavos: number | null;
  proxima: { data: string; valorCentavos: number } | null;
  /** O último cartão que pagou (só com a forma Cartão). */
  cartao: CartaoDaFatura | null;
}

export interface DadosDeFaturamento {
  nome: string; cnpj: string; emailCobranca: string;
  cep: string; endereco: string; numero: string; complemento: string; bairro: string; cidade: string; estado: string;
}

export interface TelaAssinatura {
  modo: ModoAsaas;
  /** O dia de hoje em Brasília (AAAA-MM-DD). */
  hoje: string;
  resumo: ResumoDoPlano;
  faturamento: DadosDeFaturamento;
  estado: EstadoDoAcesso;
  rotulo: string;
  assinatura: {
    situacao: string;
    planoId: string | null;
    planoNome: string | null;
    valorCentavos: number | null;
    formaPagamento: FormaPagamento | null;
    testeAte: string | null;
    assinou: boolean;
    /** O cupom em uso: o que dá, o preço cheio e até quando vale o desconto (ou o preço garantido). */
    cupom: { codigo: string; resumo: string; valorCheioCentavos: number | null; descontoAte: string | null; precoGarantidoAte: string | null; encerrado?: boolean } | null;
    /** O reajuste marcado pelo dono: o valor novo (preço cheio) e a 1ª fatura com ele. */
    reajuste: { data: string; valorCentavos: number } | null;
    /** Cancelada: o último dia de uso normal (depois, somente leitura até assinar de novo). */
    acessoAte?: string | null;
    /** A prévia de cancelar agora (só para quem pode cancelar): até quando usa, se está no teste e o cupom que perde. */
    cancelar?: { ate: string; semMesPago?: boolean; noTeste: boolean; perdeCupom: string | null; garantia: boolean } | null;
    /** Cancelada e ainda com acesso: o que volta ao reativar (o valor e a 1ª fatura; no teste sem forma, sem cobrança). */
    reativar?: { valorCentavos: number; vencimento: string | null } | null;
  } | null;
  planos: PlanoTela[];
  cobrancas: CobrancaTela[];
  /** As vagas do plano em uso (técnicos e usuários de escritório) e o uso da IA no teste (null = sem limite agora). */
  vagas: { tecnicos: { usados: number; limite: number | null }; usuarios: { usados: number; limite: number | null } };
  iaNoTeste: Awaited<ReturnType<typeof iaNoTeste>>;
}

const periodoDe = (vencimento: string): PeriodoTela => ({ de: vencimento, ate: somarDias(somarMeses(vencimento, 1), -1) });

const paraCobranca = (c: {
  id: string; valorCentavos: number; vencimento: Date; situacao: string; forma: string | null; linkPagamento: string | null; pagaEm: Date | null;
  planoNome: string | null; valorCheioCentavos: number | null; cartaoBandeira: string | null; cartaoFinal: string | null;
}): CobrancaTela => ({
  id: c.id, valorCentavos: c.valorCentavos, vencimento: chaveDiaCivil(c.vencimento), situacao: c.situacao as SituacaoCobranca,
  forma: (FORMAS_PAGAMENTO as readonly string[]).includes(c.forma ?? "") ? (c.forma as FormaPagamento) : null,
  link: c.linkPagamento, pagaEm: c.pagaEm ? c.pagaEm.toISOString() : null,
  periodo: periodoDe(chaveDiaCivil(c.vencimento)), planoNome: c.planoNome, valorCheioCentavos: c.valorCheioCentavos,
  cartao: c.cartaoFinal ? { bandeira: c.cartaoBandeira, final: c.cartaoFinal } : null,
});

const RESUMO_VAZIO: ResumoDoPlano = { periodo: null, noTeste: false, valorPagoCentavos: null, valorOriginalCentavos: null, proxima: null, cartao: null };

/**
 * O período de cada fatura vai até a véspera da seguinte. Quem vence no dia 31 paga em 28/02 e depois em 31/03: sem isto,
 * o de fevereiro acabaria em 27/03 e o histórico teria dias sem período. A cancelada não conta (não há mês depois dela).
 */
export function periodosSemBuraco<T extends Pick<CobrancaTela, "situacao" | "vencimento" | "periodo">>(cobrancas: T[]): T[] {
  return cobrancas.map((c) => {
    const seguinte = cobrancas.filter((x) => x.situacao !== "CANCELADA" && x.vencimento > c.vencimento).map((x) => x.vencimento).sort()[0];
    const vespera = seguinte ? somarDias(seguinte, -1) : null;
    return vespera && vespera > c.periodo.ate && vespera <= somarDias(c.periodo.ate, 3) ? { ...c, periodo: { ...c.periodo, ate: vespera } } : c;
  });
}

function resumoDe(a: AssinaturaFrivo & { plano: { nome: string; valorCentavos: number | null } | null }, cobrancas: CobrancaTela[], termos: TermosDaAssinatura | null, hoje: string): ResumoDoPlano {
  const testeAte = a.testeAte ? chaveDiaCivil(a.testeAte) : null;
  const cancelada = a.situacao === "CANCELADA";
  // As que valem (nem canceladas nem estornadas), da mais nova para a mais velha; cancelada, só as pagas
  const validas = cobrancas.filter((c) => c.situacao === "PAGA" || (!cancelada && emAberto(c.situacao)));
  const pagas = validas.filter((c) => c.situacao === "PAGA");
  let vigente = validas.find((c) => c.vencimento <= hoje) ?? pagas.at(-1) ?? null;
  // O último mês pago já passou e nada está em aberto: o mês de agora foi estornado ou contestado (mostra ele), ou não há
  // mês nenhum correndo (ex.: a isenção tirada antes de assinar de novo). Cancelada, fica o último mês pago
  let estornado = false;
  if (!cancelada && vigente?.situacao === "PAGA" && vigente.periodo.ate < hoje) {
    vigente = cobrancas.find((c) => c.situacao === "ESTORNADA" && c.vencimento <= hoje && c.periodo.ate >= hoje) ?? null;
    estornado = !!vigente;
  }
  const noTeste = !!testeAte && (testeAte >= hoje ? a.situacao === "TESTE" || !pagas.length : !vigente);
  const periodo = noTeste ? { de: a.testeDesde ? chaveDiaCivil(a.testeDesde) : null, ate: testeAte! } : vigente?.periodo ?? null;

  const planoDoPeriodo = !noTeste && vigente?.situacao === "PAGA" && vigente.planoNome && a.plano?.nome && vigente.planoNome !== a.plano.nome ? vigente.planoNome : null;

  let proxima: ResumoDoPlano["proxima"] = null;
  if (!cancelada && a.asaasAssinaturaId && validas.length) {
    // A fatura do período de agora não é "a próxima"; no teste, a 1ª fatura é (mesmo vencendo hoje)
    const gerada = validas.filter((c) => emAberto(c.situacao) && (noTeste ? c.vencimento >= hoje : c.vencimento > hoje)).at(-1);
    if (gerada) proxima = { data: gerada.vencimento, valorCentavos: gerada.valorCentavos };
    else {
      let n = 1;
      const base = validas[0].vencimento;
      while (somarMeses(base, n) <= hoje) n++;
      const data = somarMeses(base, n);
      proxima = { data, valorCentavos: valorEm(a, termos, data) };
    }
  }
  return {
    periodo, noTeste, proxima, ...(!noTeste && estornado ? { estornado } : {}), ...(planoDoPeriodo ? { planoDoPeriodo } : {}),
    valorPagoCentavos: !noTeste && vigente?.situacao === "PAGA" ? vigente.valorCentavos : null,
    valorOriginalCentavos: (noTeste || planoDoPeriodo ? null : vigente?.valorCheioCentavos) ?? a.valorCheioCentavos ?? a.plano?.valorCentavos ?? a.valorCentavos,
    cartao: a.formaPagamento === "CARTAO" ? pagas.find((c) => c.cartao)?.cartao ?? null : null,
  };
}

/** O reajuste como a empresa vai pagar: com o desconto do cupom, quando ele ainda vale na data (o mesmo valor do e-mail). */
function reajusteParaEmpresa(a: AssinaturaFrivo, termos: TermosDaAssinatura | null) {
  const r = reajusteDe(a);
  return r && { data: r.data, valorCentavos: valorEm(a, termos, r.data) };
}

function estadoDe(a: { situacao: string; testeAte: Date | null; primeiroPagamentoEm: Date | null; acessoAte?: Date | null } | null, cobrancas: { situacao: string; vencimento: Date }[], agora: Date) {
  if (!a) return estadoDoAcesso(null, [], agora);
  return estadoDoAcesso({ situacao: a.situacao, testeAte: a.testeAte, pagou: !!a.primeiroPagamentoEm, acessoAte: a.acessoAte ?? null },
    cobrancas.filter((c) => emAberto(c.situacao)).map((c) => c.vencimento), agora);
}

/** A empresa vê "Plano e faturamento" (menu, página e rotas)? Ver lib/assinatura/ligada. */
export async function assinaturaDaEmpresaAparece(empresaId: string): Promise<boolean> {
  if (!cobrancaLigada()) return false;
  const a = await prisma.assinaturaFrivo.findUnique({ where: { empresaId }, select: { situacao: true } });
  return assinaturaAparece(a?.situacao);
}

/** Recusa (404) quando a assinatura não está liberada para a empresa: nem a tela nem as ações do cliente existem. */
export async function exigirAssinaturaLiberada(empresaId: string) {
  if (!(await assinaturaDaEmpresaAparece(empresaId))) throw new ErroAssinatura(MSG_ASSINATURA_NAO_LIBERADA, 404);
}

/** Estado do acesso da empresa agora (a faixa do topo e a tela). */
export async function estadoDaEmpresa(empresaId: string, agora: Date = new Date()) {
  const a = await prisma.assinaturaFrivo.findUnique({
    where: { empresaId },
    select: {
      situacao: true, testeAte: true, primeiroPagamentoEm: true, acessoAte: true, descontoAte: true, valorCheioCentavos: true, valorCentavos: true,
      reajusteEm: true, reajusteCentavos: true, reajusteAplicadoEm: true,
      cobrancas: { where: { situacao: { in: ["PENDENTE", "VENCIDA"] } }, select: { situacao: true, vencimento: true } },
    },
  });
  // O reajuste é raro: só com um marcado busca o cupom, para a faixa mostrar o valor que será cobrado
  const inteira = reajusteDe(a) ? await prisma.assinaturaFrivo.findUnique({ where: { empresaId } }) : null;
  return {
    estado: estadoDe(a, a?.cobrancas ?? [], agora),
    testeAte: a?.testeAte ? chaveDiaCivil(a.testeAte) : null,
    /** A 1ª fatura com o preço cheio (o desconto do cupom acaba) e o valor dela; null = sem desconto com fim. */
    fimDoDesconto: a?.descontoAte ? { data: chaveDiaCivil(a.descontoAte), valorCentavos: a.valorCheioCentavos ?? a.valorCentavos } : null,
    /** O reajuste marcado pelo dono (a 1ª fatura com o valor novo); null = nenhum. */
    reajuste: inteira ? reajusteParaEmpresa(inteira, await termosDaAssinatura(prisma, inteira)) : null,
  };
}

export async function telaDaAssinatura(empresaId: string, agora: Date = new Date()): Promise<TelaAssinatura> {
  const [a, planos, vagas, ia, empresa] = await Promise.all([
    prisma.assinaturaFrivo.findUnique({
      where: { empresaId },
      include: { plano: true, cobrancas: { orderBy: { vencimento: "desc" }, take: 60 } },
    }),
    listarPlanos(),
    vagasDaEmpresa(empresaId),
    iaNoTeste(empresaId),
    prisma.empresa.findUnique({ where: { id: empresaId }, select: CAMPOS_DE_FATURAMENTO }),
  ]);
  const abertas = a ? await prisma.cobrancaFrivo.findMany({ where: { assinaturaId: a.id, situacao: { in: ["PENDENTE", "VENCIDA"] } }, select: { situacao: true, vencimento: true } }) : [];
  const estado = estadoDe(a, abertas, agora);
  const termos = a ? await termosDaAssinatura(prisma, a) : null;
  const hoje = chaveDiaCivil(hojeDiaCivil(agora));
  const ate = a && temOQueCancelar(a, hoje) ? await fimDoUsoAoCancelar(a, agora) : null;
  const cupomEncerrado = !!a && !!termos && beneficioEncerrado(a, termos, hoje);
  const cobrancas = periodosSemBuraco((a?.cobrancas ?? []).map(paraCobranca));
  return {
    modo: modoAsaas(),
    hoje,
    resumo: a ? resumoDe(a, cobrancas, termos, hoje) : RESUMO_VAZIO,
    faturamento: {
      nome: empresa?.nome ?? "", cnpj: empresa?.cnpj ?? "", emailCobranca: a?.emailCobranca ?? empresa?.email ?? "",
      cep: empresa?.cep ?? "", endereco: empresa?.endereco ?? "", numero: empresa?.numero ?? "", complemento: empresa?.complemento ?? "",
      bairro: empresa?.bairro ?? "", cidade: empresa?.cidade ?? "", estado: empresa?.estado ?? "",
    },
    estado,
    rotulo: a?.situacao === "CANCELADA" ? ROTULO_CANCELADA : rotuloDoEstado(estado),
    assinatura: a ? {
      situacao: a.situacao, planoId: a.planoId, planoNome: a.plano?.nome ?? null, valorCentavos: a.valorCentavos,
      formaPagamento: (FORMAS_PAGAMENTO as readonly string[]).includes(a.formaPagamento ?? "") ? (a.formaPagamento as FormaPagamento) : null,
      testeAte: a.testeAte ? chaveDiaCivil(a.testeAte) : null, assinou: !!a.asaasAssinaturaId,
      cupom: termos ? {
        codigo: termos.codigo, resumo: resumoDoCupom(termos), valorCheioCentavos: a.valorCheioCentavos,
        // O desconto vale nas faturas que vencem ANTES de descontoAte: a tela mostra o último dia
        descontoAte: a.descontoAte ? somarDias(chaveDiaCivil(a.descontoAte), -1) : null,
        precoGarantidoAte: a.precoGarantidoAte ? chaveDiaCivil(a.precoGarantidoAte) : null,
        encerrado: cupomEncerrado,
      } : null,
      reajuste: reajusteParaEmpresa(a, termos),
      acessoAte: a.situacao === "CANCELADA" && a.acessoAte ? chaveDiaCivil(a.acessoAte) : null,
      cancelar: !ate ? null : {
        ate, semMesPago: ate < hoje,
        noTeste: estado.fase === "TESTE",
        perdeCupom: termos && !cupomEncerrado && (termos.tipoDesconto === "PRECO_GARANTIDO" || temDescontoNaFatura(termos)) ? termos.codigo : null,
        garantia: termos?.tipoDesconto === "PRECO_GARANTIDO",
      },
      reativar: podeReativar(a, hoje) && a.plano && planoContratavel(a.plano)
        ? { valorCentavos: a.plano.valorCentavos!, vencimento: a.formaPagamento ? primeiroVencimentoDe(a, hoje) : null } : null,
    } : null,
    planos: planos.filter((p) => p.ativo),
    cobrancas,
    vagas,
    iaNoTeste: ia,
  };
}

/** O benefício do cupom já acabou (perdido ao cancelar, ou o prazo passou)? Os dias de teste não contam aqui. */
function beneficioEncerrado(a: { precoGarantidoAte: Date | null; descontoAte: Date | null; descontoEncerradoEm: Date | null }, termos: TermosDaAssinatura, hoje: string): boolean {
  if (termos.tipoDesconto === "PRECO_GARANTIDO") return !!a.precoGarantidoAte && chaveDiaCivil(a.precoGarantidoAte) < hoje;
  if (temDescontoNaFatura(termos)) return !!a.descontoEncerradoEm || (!!a.descontoAte && chaveDiaCivil(a.descontoAte) <= hoje);
  return false;
}

/** Há o que cancelar: assinou, ou ainda está no teste. Só com a cobrança ligada (sem assinar), nada: cancelar travaria a empresa. */
const temOQueCancelar = (a: { situacao: string; asaasAssinaturaId: string | null; testeAte: Date | null }, hoje: string) =>
  a.situacao !== "CANCELADA" && a.situacao !== "ISENTA"
  && (!!a.asaasAssinaturaId || (a.situacao === "TESTE" && !!a.testeAte && chaveDiaCivil(a.testeAte) >= hoje));

/** Cancelada e ainda com acesso (hoje conta). */
const podeReativar = (a: { situacao: string; acessoAte: Date | null }, hoje: string) =>
  a.situacao === "CANCELADA" && !!a.acessoAte && chaveDiaCivil(a.acessoAte) >= hoje;

/**
 * O vencimento da 1ª fatura de quem assina (ou reativa) agora: no teste que ainda corre, o último dia dele; cancelada com
 * o mês pago ainda correndo, o dia seguinte ao fim dele (sem pagar o mesmo período duas vezes); senão, hoje.
 */
function primeiroVencimentoDe(a: { situacao: string; testeAte: Date | null; acessoAte: Date | null; primeiroPagamentoEm: Date | null }, hoje: string): string {
  const cancelada = a.situacao === "CANCELADA";
  if (a.testeAte && chaveDiaCivil(a.testeAte) >= hoje && (!cancelada || !a.primeiroPagamentoEm)) return chaveDiaCivil(a.testeAte);
  if (podeReativar(a, hoje)) return somarDias(chaveDiaCivil(a.acessoAte!), 1);
  return hoje;
}

async function planoParaContratar(planoId: unknown) {
  const p = typeof planoId === "string" && planoId ? await prisma.planoFrivo.findUnique({ where: { id: planoId } }) : null;
  if (!p) throw new ErroAssinatura("Escolha um dos planos.", 400);
  if (!planoContratavel(p)) throw new ErroAssinatura("Este plano ainda não está disponível.", 409);
  return p;
}

const P2002 = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

const temTexto = (v: unknown) => typeof v === "string" && v.trim() !== "";

/**
 * Teste grátis sem cartão: só para a empresa sem assinatura, num plano com dias de teste, e uma vez por CNPJ.
 * Com cupom: os dias do cupom (no total) e o desconto ficam valendo desde já; o cupom inválido não começa o teste.
 */
export async function comecarTeste(empresaId: string, planoId: unknown, agora: Date = new Date(), cupom?: unknown, autorNome: string | null = null): Promise<TelaAssinatura> {
  if (modoAsaas() === "desligado") throw new ErroAssinatura(MSG_DESLIGADA, 409);
  const plano = await planoParaContratar(planoId);
  if (await prisma.assinaturaFrivo.findUnique({ where: { empresaId }, select: { id: true } })) throw new ErroAssinatura("A empresa já tem assinatura.", 409);
  if (temTexto(cupom)) {
    await usarCupom(empresaId, cupom, { planoId: plano.id, origem: "EMPRESA", autorNome, criarTeste: true }, agora);
    return telaDaAssinatura(empresaId, agora);
  }
  if (plano.diasTeste < 1) throw new ErroAssinatura("Este plano não tem teste grátis.", 409);
  if (await cnpjJaTestou(empresaId)) throw new ErroAssinatura(MSG_CNPJ_JA_TESTOU, 409);
  try {
    await prisma.assinaturaFrivo.create({
      data: {
        empresaId, planoId: plano.id, situacao: "TESTE", valorCentavos: plano.valorCentavos,
        testeDesde: hojeDiaCivil(agora), testeAte: hojeDiaCivil(agora, plano.diasTeste - 1),
      },
    });
  } catch (e) {
    if (P2002(e)) throw new ErroAssinatura("A empresa já tem assinatura.", 409);
    throw e;
  }
  await registrarEvento(prisma, empresaId, "TESTE", `Teste grátis do plano ${plano.nome} até ${dataBR(chaveDiaCivil(hojeDiaCivil(agora, plano.diasTeste - 1)))}.`, autorNome);
  return telaDaAssinatura(empresaId, agora);
}

/** Trava curta contra dois cliques (ou duas abas) criando duas assinaturas no Asaas. */
const TRAVA_MS = 2 * 60_000;

/**
 * Assinar (ou trocar de plano ou de forma de pagamento). Cria o cliente e a assinatura recorrente no Asaas, sem cartão:
 * quem paga usa a página de pagamento do Asaas (o link da fatura). Já assinada: troca valor e forma das faturas em aberto.
 * A 1ª fatura vence no último dia do teste (se ainda estiver no teste) ou hoje.
 */
export async function assinar(
  empresaId: string,
  corpo: { planoId?: unknown; forma?: unknown; cupom?: unknown },
  agora: Date = new Date(),
  autorNome: string | null = null,
  reativando = false,
): Promise<TelaAssinatura> {
  const gw = gatewayAsaas();
  if (!gw) throw new ErroAssinatura(MSG_DESLIGADA, 409);
  const plano = await planoParaContratar(corpo.planoId);
  const forma = String(corpo.forma ?? "") as FormaPagamento;
  if (!(FORMAS_PAGAMENTO as readonly string[]).includes(forma)) throw new ErroAssinatura("Escolha a forma de pagamento.", 400);

  const empresa = await prisma.empresa.findUnique({ where: { id: empresaId }, select: CAMPOS_DE_FATURAMENTO });
  if (!empresa) throw new ErroAssinatura("Empresa não encontrada. Atualize a página.", 404);

  // A trava: cria a linha já travada, ou trava a que existe (se ninguém travou nos últimos 2 minutos)
  let a = await prisma.assinaturaFrivo.findUnique({ where: { empresaId } });
  if (a?.situacao === "ISENTA") throw new ErroAssinatura("A empresa é isenta: não há assinatura a pagar.", 409);
  if (!a) {
    try {
      a = await prisma.assinaturaFrivo.create({ data: { empresaId, planoId: plano.id, situacao: "ATIVA", valorCentavos: plano.valorCentavos, assinandoEm: agora } });
    } catch (e) {
      if (P2002(e)) throw new ErroAssinatura("Já há uma assinatura em andamento. Aguarde um instante.", 409);
      throw e;
    }
  } else {
    const travou = await prisma.assinaturaFrivo.updateMany({
      where: { id: a.id, OR: [{ assinandoEm: null }, { assinandoEm: { lt: new Date(agora.getTime() - TRAVA_MS) } }] },
      data: { assinandoEm: agora },
    });
    if (!travou.count) throw new ErroAssinatura("Já há uma assinatura em andamento. Aguarde um instante.", 409);
  }

  try {
    // O cupom digitado na hora de assinar: usado antes do Asaas (o valor já sai com o desconto)
    if (temTexto(corpo.cupom)) {
      await usarCupom(empresaId, corpo.cupom, { planoId: plano.id, origem: "EMPRESA", autorNome }, agora);
      a = (await prisma.assinaturaFrivo.findUnique({ where: { id: a.id } }))!;
    }
    let clienteId = a.asaasClienteId;
    if (!clienteId) {
      // O cliente que o Asaas já tem para a empresa (a resposta de um pedido anterior que se perdeu), ou um novo
      clienteId = (await gw.clienteDaEmpresa(empresaId))?.id
        ?? (await gw.criarCliente(clienteDoAsaas(empresaId, empresa, a.emailCobranca))).id;
      // Grava já: se a assinatura falhar depois, o próximo clique não cria outro cliente no Asaas
      await prisma.assinaturaFrivo.update({ where: { id: a.id }, data: { asaasClienteId: clienteId } });
    }
    // Mudança de preço não alcança quem já assinou: trocar só a forma de pagamento mantém o valor contratado; o preço
    // de agora vale para quem assina ou troca de plano
    const mesmoPlano = !!a.asaasAssinaturaId && a.planoId === plano.id && a.valorCentavos != null;
    let base = mesmoPlano ? (a.valorCheioCentavos ?? a.valorCentavos!) : plano.valorCentavos!;
    // O cupom: o preço garantido trava o preço do dia em que foi usado; % e valor fixo saem do valor que vai ao Asaas
    // (nunca no campo discount da assinatura, que impede o Pix Automático)
    const termos = await termosDaAssinatura(prisma, a);
    const valeCupom = !!termos && (!termos.planoId || termos.planoId === plano.id);
    const hoje = chaveDiaCivil(hojeDiaCivil(agora));
    if (valeCupom && termos!.tipoDesconto === "PRECO_GARANTIDO" && termos!.precoTravadoCentavos != null && !mesmoPlano
      && (!a.precoGarantidoAte || chaveDiaCivil(a.precoGarantidoAte) >= hoje)) {
      base = Math.min(base, termos!.precoTravadoCentavos);
    }
    const descontoValendo = valeCupom && temDescontoNaFatura(termos!) && !a.descontoEncerradoEm && (!a.descontoAte || chaveDiaCivil(a.descontoAte) > hoje);
    const valorCentavos = descontoValendo ? valorComDesconto(base, termos!) : base;
    if (descontoValendo && valorCentavos < VALOR_MINIMO_FATURA_CENTAVOS) throw new ErroAssinatura(MSG_FATURA_MINIMA, 409);
    const billingType = BILLING_TYPE[forma];
    const descricao = `Frivo - plano ${plano.nome}`;
    let cobrancas: CobrancaAsaas[];
    let asaasAssinaturaId = a.asaasAssinaturaId;
    const jaAssinada = !!asaasAssinaturaId;
    let primeiraFatura: string;
    if (asaasAssinaturaId) {
      cobrancas = (await gw.atualizarAssinatura(asaasAssinaturaId, { valorCentavos, billingType, descricao })).cobrancas;
      if (gw.modo === "simulado") {
        // Como no Asaas: a que ainda vai vencer muda toda; a vencida só passa à forma nova
        await prisma.cobrancaFrivo.updateMany({ where: { assinaturaId: a.id, situacao: "PENDENTE" }, data: { valorCentavos, forma, planoNome: plano.nome, valorCheioCentavos: base } });
        await prisma.cobrancaFrivo.updateMany({ where: { assinaturaId: a.id, situacao: "VENCIDA" }, data: { forma } });
      }
      const proxima = await prisma.cobrancaFrivo.findFirst({ where: { assinaturaId: a.id, situacao: { in: ["PENDENTE", "VENCIDA"] } }, orderBy: { vencimento: "asc" }, select: { vencimento: true } });
      primeiraFatura = proxima ? chaveDiaCivil(proxima.vencimento) : hoje;
    } else {
      const primeiroVencimento = primeiroVencimentoDe(a, hoje);
      // Contra cobrança em dobro: a assinatura que o Asaas já tem ativa para a empresa (criada num clique cuja resposta se
      // perdeu) é usada, com o valor e a forma de agora, em vez de criar outra
      const existente = await gw.assinaturaAtivaDaEmpresa(empresaId);
      if (existente) {
        asaasAssinaturaId = existente.id;
        await prisma.assinaturaFrivo.update({ where: { id: a.id }, data: { asaasAssinaturaId } });
        cobrancas = (await gw.atualizarAssinatura(existente.id, { valorCentavos, billingType, descricao })).cobrancas;
      } else {
        const criada = await gw.criarAssinatura({ clienteId, valorCentavos, billingType, primeiroVencimento, descricao, empresaId }).catch(async (e) => {
          // Sem resposta, o Asaas pode ter criado (e já mandado a fatura por e-mail): procura antes de desistir. Sem ela
          // ligada aqui, o pagamento chegaria e a empresa não seria liberada
          const feita = e instanceof ErroAsaas && e.status >= 500 ? await gw.assinaturaAtivaDaEmpresa(empresaId).catch(() => null) : null;
          if (!feita) throw e;
          return { id: feita.id, cobrancas: await gw.cobrancasDaAssinatura(feita.id).catch(() => []) };
        });
        asaasAssinaturaId = criada.id;
        // Grava já: se algo falhar daqui em diante, o próximo clique atualiza esta assinatura em vez de criar outra
        await prisma.assinaturaFrivo.update({ where: { id: a.id }, data: { asaasAssinaturaId } });
        cobrancas = criada.cobrancas;
      }
      primeiraFatura = primeiroVencimento;
    }
    // Até quando: o desconto vale nas faturas que vencem antes de descontoAte (a 1ª fatura + N meses); o aviso e a volta ao
    // preço cheio no Asaas saem 7 dias antes (avisarFimDoDesconto). Sem prazo (meses vazio) = sem fim.
    const prazo = valeCupom && termos!.meses ? somarMeses(primeiraFatura, termos!.meses) : null;
    const datasDoCupom = {
      ...(descontoValendo && prazo && !a.descontoAte ? { descontoAte: diaCivilDeChave(prazo) } : {}),
      ...(valeCupom && termos!.tipoDesconto === "PRECO_GARANTIDO" && prazo && !a.precoGarantidoAte ? { precoGarantidoAte: diaCivilDeChave(somarDias(prazo, -1)) } : {}),
    };
    const antes = { planoId: a.planoId, forma: a.formaPagamento };
    // Trocar de plano leva o preço do plano novo: o reajuste marcado (e ainda não aplicado) deixa de valer
    const reajusteSai = antes.planoId !== plano.id && !!a.reajusteEm && !a.reajusteAplicadoEm;
    a = await prisma.assinaturaFrivo.update({
      where: { id: a.id },
      data: {
        planoId: plano.id, valorCentavos, valorCheioCentavos: base, formaPagamento: forma, asaasAssinaturaId, situacao: "ATIVA", ...datasDoCupom,
        canceladaEm: null, acessoAte: null, canceladaPor: null, cancelamentoMotivo: null,
        ...(reajusteSai ? { reajusteCentavos: null, reajusteEm: null, reajusteAvisadoEm: null } : {}),
      },
    });
    for (const c of cobrancas) await aplicarCobranca({ id: a.id, empresaId }, c, "", true);
    await prepararNotaDaAssinatura(empresaId, asaasAssinaturaId);
    const porMes = `${reais(valorCentavos)} por mês${valorCentavos !== base ? ` (cheio ${reais(base)})` : ""}`;
    if (reativando) await registrarEvento(prisma, empresaId, "ASSINATURA", `Assinatura reativada no plano ${plano.nome}: ${porMes}, ${ROTULO_FORMA[forma]}. A 1ª fatura vence em ${dataBR(primeiraFatura)}.`, autorNome);
    else if (!jaAssinada) await registrarEvento(prisma, empresaId, "ASSINATURA", `Assinou o plano ${plano.nome}: ${porMes}, ${ROTULO_FORMA[forma]}.`, autorNome);
    else if (antes.planoId !== plano.id) await registrarEvento(prisma, empresaId, "TROCA_PLANO", `Plano trocado para ${plano.nome}: ${porMes}.${reajusteSai ? " O reajuste marcado foi cancelado." : ""}`, autorNome);
    else if (antes.forma !== forma) await registrarEvento(prisma, empresaId, "FORMA", `Forma de pagamento: ${ROTULO_FORMA[forma]}.`, autorNome);
  } catch (e) {
    if (e instanceof ErroAsaas) throw new ErroAssinatura(e.message, e.status);
    throw e;
  } finally {
    await prisma.assinaturaFrivo.update({ where: { id: a.id }, data: { assinandoEm: null } }).catch(() => undefined);
  }
  return telaDaAssinatura(empresaId, agora);
}

/**
 * Usa um cupom depois de começar (no teste ou já assinada). Já assinada, o valor da assinatura no Asaas muda na hora
 * (com o desconto); os dias de teste só valem antes de escolher a forma de pagamento.
 */
export async function aplicarCupom(empresaId: string, codigo: unknown, origem: "EMPRESA" | "DONO", autorNome: string | null, agora: Date = new Date()) {
  if (modoAsaas() === "desligado") throw new ErroAssinatura(MSG_DESLIGADA, 409);
  await usarCupom(empresaId, codigo, { origem, autorNome }, agora);
  const a = await prisma.assinaturaFrivo.findUnique({ where: { empresaId } });
  if (a?.asaasAssinaturaId && a.planoId && a.formaPagamento) {
    await assinar(empresaId, { planoId: a.planoId, forma: a.formaPagamento }, agora, autorNome);
  }
}

/* ───────────────────────── As faturas e os avisos ───────────────────────── */

const EVENTO_DESFEZ_O_DINHEIRO = "PAYMENT_RECEIVED_IN_CASH_UNDONE";

/** O pagamento que só chega depois de a assinatura ser cancelada (o boleto compensado no dia seguinte): o mês dele vale. */
async function acessoDoPagamentoTardio(assinaturaId: string, vencimento: Date) {
  const ate = diaCivilDeChave(periodoDe(chaveDiaCivil(vencimento)).ate)!;
  await prisma.assinaturaFrivo.updateMany({
    where: { id: assinaturaId, situacao: "CANCELADA", OR: [{ acessoAte: null }, { acessoAte: { lt: ate } }] }, data: { acessoAte: ate },
  });
}

const dataDoAsaas = (s: string | null | undefined) => (s ? diaCivilDeChave(s) : null);

/**
 * Grava a fatura como o Asaas diz que ela está (cria, se ainda não existe). `evento` = o aviso que trouxe (sem evento =
 * a conferência diária, só pelo status). A fatura paga não volta a "a vencer" por um aviso antigo (proximaSituacao).
 */
export async function aplicarCobranca(
  a: { id: string; empresaId: string }, c: CobrancaAsaas, evento = "",
  /** Assinou ou trocou de plano agora: a fatura em aberto passa ao plano e ao preço cheio de agora */
  termosNovos = false,
  tentativa = 1,
): Promise<SituacaoCobranca | null> {
  const existente = await prisma.cobrancaFrivo.findUnique({ where: { asaasCobrancaId: c.id } });
  // Uma cobrança de outra assinatura nunca muda por aqui (o id do Asaas é a chave; a assinatura confere)
  if (existente && existente.assinaturaId !== a.id) return null;
  const doAviso = situacaoDoAviso(evento, c.status, c.deleted === true);
  const nova = doAviso ? (existente ? proximaSituacao(existente.situacao, doAviso, evento === EVENTO_DESFEZ_O_DINHEIRO) : doAviso) : ((existente?.situacao as SituacaoCobranca) ?? "PENDENTE");
  const vencimento = dataDoAsaas(c.dueDate) ?? existente?.vencimento ?? hojeDiaCivil();
  const pagaEm = nova === "PAGA" ? (existente?.pagaEm ?? dataDoAsaas(c.paymentDate) ?? dataDoAsaas(c.confirmedDate) ?? hojeDiaCivil()) : null;
  const valorCentavos = Math.round((Number(c.value) || 0) * 100) || existente?.valorCentavos || 0;
  // O plano e o preço cheio ficam na fatura como estavam quando ela nasceu: o histórico não muda com o plano
  // A vencida também não: o Asaas só muda o valor das que ainda vão vencer
  const contrato = !existente || (termosNovos && nova === "PENDENTE")
    ? await prisma.assinaturaFrivo.findUnique({ where: { id: a.id }, select: { valorCheioCentavos: true, plano: { select: { nome: true } } } }) : null;
  const cartao = cartaoDaCobranca(c);
  const dados = {
    valorCentavos,
    ...(contrato ? { planoNome: contrato.plano?.nome ?? null, valorCheioCentavos: Math.max(contrato.valorCheioCentavos ?? 0, valorCentavos) } : {}),
    ...(cartao ? { cartaoBandeira: cartao.bandeira, cartaoFinal: cartao.final } : {}),
    vencimento, situacao: nova, pagaEm,
    forma: formaDoBillingType(c.billingType) ?? existente?.forma ?? null,
    linkPagamento: c.invoiceUrl ?? existente?.linkPagamento ?? null,
  };
  // Dois avisos da mesma cobrança ao mesmo tempo (a vencida e a paga): só grava se a fatura ainda está como foi lida; se
  // outro gravou antes, lê de novo e decide de novo. Sem isso, a "vencida" podia passar por cima da "paga"
  const gravar = async (): Promise<boolean> => {
    if (existente) return (await prisma.cobrancaFrivo.updateMany({ where: { id: existente.id, situacao: existente.situacao }, data: dados })).count === 1;
    try {
      await prisma.cobrancaFrivo.create({ data: { assinaturaId: a.id, empresaId: a.empresaId, asaasCobrancaId: c.id, ...dados } });
      return true;
    } catch (e) {
      if (P2002(e)) return false;
      throw e;
    }
  };
  // A conferência diária relê todas as faturas: a que não mudou não é regravada, senão o estorno pareceria sempre de hoje
  const mudou = !existente || Object.entries(dados).some(([k, v]) => {
    const antes = existente[k as keyof typeof existente];
    return (antes instanceof Date ? antes.getTime() : antes) !== (v instanceof Date ? v.getTime() : v);
  });
  if (mudou && !(await gravar())) {
    if (tentativa >= 5) throw new Error("A fatura mudou durante a gravação."); // o Asaas reenvia o aviso
    return aplicarCobranca(a, c, evento, termosNovos, tentativa + 1);
  }
  if (nova === "PAGA") {
    await prisma.assinaturaFrivo.updateMany({ where: { id: a.id, primeiroPagamentoEm: null }, data: { primeiroPagamentoEm: pagaEm ?? new Date() } });
    if (existente?.situacao === "CANCELADA") await acessoDoPagamentoTardio(a.id, vencimento);
  }
  return nova;
}

export type ResultadoAviso = "aplicado" | "repetido" | "ignorado" | "desconhecido";

/**
 * Trata um aviso do Asaas (o token já conferido pela rota). O id do evento é único: o aviso repetido (o Asaas reenvia
 * até receber 200) não é aplicado de novo. Um aviso que falhou no meio fica sem `processadoEm` e é refeito no reenvio.
 */
export async function processarAviso(
  aviso: AvisoAsaasLido,
  /** Com o Asaas de verdade: relê a cobrança lá antes de aplicar (o corpo do aviso é um aviso, não a prova do pagamento) */
  conferir?: (id: string) => Promise<CobrancaAsaas | null>,
  /** Com o Asaas de verdade: relê a assinatura lá antes de cancelar (idem) */
  conferirAssinatura?: (id: string) => Promise<{ id: string; deleted: boolean; status: string } | null>,
  /** Com o Asaas de verdade: relê a nota fiscal lá antes de gravar (idem) */
  conferirNota?: (id: string) => Promise<NotaLida | null>,
): Promise<{ resultado: ResultadoAviso; situacao?: SituacaoCobranca | null }> {
  // ON CONFLICT DO NOTHING: o repetido não vira erro (nem no log); 0 linhas = este evento já chegou antes
  const novo = await prisma.avisoAsaas.createMany({ data: [{ eventoId: aviso.id, tipo: aviso.evento, asaasCobrancaId: aviso.cobranca?.id ?? aviso.nota?.cobrancaId ?? null }], skipDuplicates: true });
  if (!novo.count) {
    const ja = await prisma.avisoAsaas.findUnique({ where: { eventoId: aviso.id }, select: { processadoEm: true } });
    if (ja?.processadoEm) return { resultado: "repetido" };
  }
  const concluir = async (resultado: ResultadoAviso, situacao?: SituacaoCobranca | null) => {
    await prisma.avisoAsaas.update({ where: { eventoId: aviso.id }, data: { processadoEm: new Date(), resultado: situacao ? `${resultado}:${situacao}` : resultado } });
    return { resultado, situacao };
  };
  // A assinatura removida (ou inativada) no painel do Asaas: o mesmo cancelamento do painel do Frivo, sem pedir nada ao Asaas
  if (EVENTOS_DE_FIM_DA_ASSINATURA.has(aviso.evento) && aviso.assinatura) {
    const a = await prisma.assinaturaFrivo.findUnique({ where: { asaasAssinaturaId: aviso.assinatura.id }, select: { empresaId: true } });
    if (!a) return concluir("desconhecido");
    const lida = conferirAssinatura ? await conferirAssinatura(aviso.assinatura.id) : aviso.assinatura;
    if (!assinaturaEncerradaNoAsaas(lida)) return concluir("ignorado");
    try {
      await cancelarAssinatura(a.empresaId, "ASAAS");
    } catch (e) {
      if (e instanceof ErroAssinatura) return concluir("ignorado"); // isenta ou já cancelada: nada a fazer (e o Asaas não reenvia)
      throw e;
    }
    return concluir("aplicado");
  }
  // A nota fiscal da mensalidade: emitida, recusada, cancelada. A cobrança que o Frivo ainda não gravou (o aviso dela
  // atrasou) entra antes, para a nota não se perder
  if (aviso.nota) {
    const nota = conferirNota ? await conferirNota(aviso.nota.id) : aviso.nota;
    if (!nota?.cobrancaId) return concluir("desconhecido");
    if (conferir && !(await prisma.cobrancaFrivo.count({ where: { asaasCobrancaId: nota.cobrancaId } }))) {
      const lida = await conferir(nota.cobrancaId);
      const dona = lida?.subscription ? await prisma.assinaturaFrivo.findUnique({ where: { asaasAssinaturaId: lida.subscription }, select: { id: true, empresaId: true } }) : null;
      if (lida && dona) await aplicarCobranca(dona, lida);
    }
    return concluir(await aplicarAvisoDeNota(nota));
  }
  const c = aviso.cobranca;
  if (!c || !EVENTOS_DE_COBRANCA.has(aviso.evento)) return concluir("ignorado");
  const daCobranca = await prisma.cobrancaFrivo.findUnique({ where: { asaasCobrancaId: c.id }, select: { assinatura: { select: { id: true, empresaId: true } } } });
  const assinatura = daCobranca?.assinatura
    ?? (c.subscription ? await prisma.assinaturaFrivo.findUnique({ where: { asaasAssinaturaId: c.subscription }, select: { id: true, empresaId: true } }) : null);
  // Cobrança que não é de assinatura do Frivo (ex.: avulsa criada no painel do Asaas): registra e não mexe em nada
  if (!assinatura) return concluir("desconhecido");
  // A situação vem da cobrança relida no Asaas, quando há como reler; sumiu de lá = removida
  let atual = c;
  let evento = aviso.evento;
  // Também a removida: o aviso atrasado não cancela a cobrança que foi restaurada (nem libera quem deve)
  if (conferir) {
    const lida = await conferir(c.id);
    if (lida) { atual = { ...c, ...lida, deleted: lida.deleted === true }; if (evento !== EVENTO_DESFEZ_O_DINHEIRO) evento = ""; } else { atual = { ...c, deleted: true }; }
  }
  const situacao = await aplicarCobranca(assinatura, atual, evento);
  return concluir("aplicado", situacao);
}

/** Só na simulação: o "pagamento" (ou o vencimento) da fatura, pelo mesmo caminho do aviso do Asaas. */
export async function simularAviso(empresaId: string, cobrancaId: string, resultado: "PAGA" | "VENCIDA", agora: Date = new Date(), recusarNota = false) {
  if (modoAsaas() !== "simulado") throw new ErroAssinatura("Registro não encontrado. Atualize a página.", 404);
  const c = await prisma.cobrancaFrivo.findFirst({ where: { asaasCobrancaId: cobrancaId, empresaId }, include: { assinatura: { select: { asaasAssinaturaId: true } } } });
  if (!c) throw new ErroAssinatura("Fatura não encontrada. Atualize a página.", 404);
  const forma = (c.forma as FormaPagamento | null) ?? "PIX";
  const r = await processarAviso({
    id: `sim_evt_${randomUUID()}`,
    evento: resultado === "PAGA" ? "PAYMENT_RECEIVED" : "PAYMENT_OVERDUE",
    cobranca: {
      id: c.asaasCobrancaId, subscription: c.assinatura.asaasAssinaturaId, value: c.valorCentavos / 100, dueDate: chaveDiaCivil(c.vencimento),
      status: resultado === "PAGA" ? "RECEIVED" : "OVERDUE", billingType: BILLING_TYPE[forma], invoiceUrl: c.linkPagamento ?? linkDaSimulacao(c.asaasCobrancaId),
      paymentDate: resultado === "PAGA" ? chaveDiaCivil(hojeDiaCivil(agora)) : null,
      ...(resultado === "PAGA" && forma === "CARTAO" ? { creditCard: { creditCardNumber: "1111", creditCardBrand: "VISA" } } : {}),
    },
  });  if (resultado === "PAGA") await notaDoPagamentoSimulado(c.asaasCobrancaId, recusarNota);
  return r;
}

/** A fatura da simulação, da empresa da sessão (a página de pagamento simulada). */
export async function cobrancaDaSimulacao(empresaId: string, cobrancaId: string) {
  if (modoAsaas() !== "simulado") return null;
  const c = await prisma.cobrancaFrivo.findFirst({ where: { asaasCobrancaId: cobrancaId, empresaId } });
  return c ? { ...paraCobranca(c), asaasCobrancaId: c.asaasCobrancaId, notaLigada: await notaAutomaticaLigada() } : null;
}

/**
 * A conferência diária (cron), só com o Asaas de verdade: relê as faturas de cada assinatura e corrige o que um aviso
 * perdido deixou para trás (ex.: a fatura paga cujo aviso não chegou, que deixaria a empresa em atraso sem estar).
 */
export async function conferirAssinaturas(): Promise<{ modo: ModoAsaas; assinaturas: number; faturas: number; falhas: number; canceladas: number; foraDoAr?: boolean }> {
  const gw = gatewayAsaas();
  const modo = modoAsaas();
  if (!gw || gw.modo !== "real") return { modo, assinaturas: 0, faturas: 0, falhas: 0, canceladas: 0 };
  const lista = await prisma.assinaturaFrivo.findMany({ where: { asaasAssinaturaId: { not: null }, situacao: { notIn: ["ISENTA", "CANCELADA"] } }, select: { id: true, empresaId: true, asaasAssinaturaId: true } });
  let faturas = 0, falhas = 0, canceladas = 0;
  const queda = contadorDeQueda();
  for (const a of lista) {
    if (queda.foraDoAr()) break;
    try {
      // Removida no painel do Asaas e o aviso se perdeu. Só com a resposta dizendo "removida" ou "inativa": a assinatura
      // que o Asaas não acha (ex.: a chave trocada de ambiente) não cancela ninguém
      const s = await gw.assinatura(a.asaasAssinaturaId!);
      queda.respondeu();
      if (s && assinaturaEncerradaNoAsaas(s)) { await cancelarAssinatura(a.empresaId, "ASAAS"); canceladas++; continue; }
      for (const c of await gw.cobrancasDaAssinatura(a.asaasAssinaturaId!)) { await aplicarCobranca(a, c); faturas++; }
    } catch (e) {
      falhas++;
      queda.falhou(e);
      console.error("[assinatura] conferência da assinatura falhou", a.id, e instanceof Error ? e.message : e);
    }
  }
  return { modo, assinaturas: lista.length, faturas, falhas, canceladas, ...(queda.foraDoAr() && { foraDoAr: true }) };
}

/**
 * Cancela a assinatura (pelo painel do Frivo, ou porque foi removida no Asaas). A cobrança para no Asaas (as faturas em
 * aberto são removidas lá e canceladas aqui; as pagas ficam). A empresa usa normalmente até o fim do mês pago (a véspera
 * do mesmo dia do mês seguinte ao vencimento da última fatura paga; no teste, até o fim do teste) e depois fica em
 * somente leitura, sem nada apagado. Assinar de novo devolve o uso, sem cobrar de novo o período que já pagou.
 */
export type OrigemCancelamento = "FRIVO" | "ASAAS" | "EMPRESA";
const MAX_MOTIVO = 300;
const MSG_NADA_A_CANCELAR = "A empresa ainda não assinou: não há o que cancelar. Para usar sem cobrança, isente a empresa.";
const POR_QUEM: Record<OrigemCancelamento, string> = { FRIVO: "pelo Frivo", ASAAS: "no Asaas", EMPRESA: "pela empresa" };

/** O último dia de uso normal se cancelar agora: o fim do mês pago; no teste, o fim do teste; sem nada pago, ontem. */
async function fimDoUsoAoCancelar(a: { id: string; testeAte: Date | null }, agora: Date): Promise<string> {
  const hoje = chaveDiaCivil(hojeDiaCivil(agora));
  const ultimaPaga = await prisma.cobrancaFrivo.findFirst({ where: { assinaturaId: a.id, situacao: "PAGA" }, orderBy: { vencimento: "desc" }, select: { vencimento: true } });
  // Ainda no teste (mesmo já com a forma de pagamento escolhida, quando a situação já é ATIVA): até o fim do teste
  const fimDoTeste = a.testeAte && chaveDiaCivil(a.testeAte) >= hoje ? chaveDiaCivil(a.testeAte) : null;
  const fimDoPago = ultimaPaga ? periodoDe(chaveDiaCivil(ultimaPaga.vencimento)).ate : null;
  // Quem já pagou um dia e ganhou outro teste: vale o que terminar depois
  if (fimDoPago && fimDoTeste) return fimDoPago > fimDoTeste ? fimDoPago : fimDoTeste;
  return fimDoPago ?? fimDoTeste ?? somarDias(hoje, -1);
}

/**
 * Cancela a assinatura: pelo dono do Frivo (painel), pelo administrador da empresa (a própria tela) ou porque foi
 * removida no Asaas. A cobrança para no Asaas e as faturas em aberto são canceladas (no teste, nada chega a ser
 * cobrado). Uso normal até o fim do mês pago; depois, somente leitura. Nada é apagado; assinar de novo volta.
 * O benefício do cupom acaba: o preço garantido (FUNDADOR) e o desconto não voltam ao assinar de novo.
 * A empresa que cancela pode dizer o motivo (opcional); o dono do Frivo recebe o aviso por e-mail.
 */
export async function cancelarAssinatura(
  empresaId: string, origem: OrigemCancelamento, autorNome: string | null = null, agora: Date = new Date(),
  opcoes: { motivo?: unknown; enviar?: EnviarEmail } = {},
) {
  const a = await prisma.assinaturaFrivo.findUnique({ where: { empresaId }, include: { plano: { select: { nome: true } } } });
  if (!a) throw new ErroAssinatura("A empresa ainda não tem assinatura.", 409);
  if (a.situacao === "ISENTA") throw new ErroAssinatura("A empresa é isenta: não há cobrança a cancelar.", 409);
  if (a.situacao === "CANCELADA") throw new ErroAssinatura("A assinatura já está cancelada.", 409);
  if (origem === "EMPRESA" && !temOQueCancelar(a, chaveDiaCivil(hojeDiaCivil(agora)))) throw new ErroAssinatura("Não há assinatura a cancelar.", 409);
  // Só com a cobrança ligada, sem assinar: cancelar deixaria a empresa em somente leitura na hora
  if (origem === "FRIVO" && a.situacao === "ATIVA" && !a.asaasAssinaturaId) throw new ErroAssinatura(MSG_NADA_A_CANCELAR, 409);
  const motivo = origem === "EMPRESA" && typeof opcoes.motivo === "string" && opcoes.motivo.trim()
    ? opcoes.motivo.trim().replace(/\s+/g, " ").slice(0, MAX_MOTIVO) : null;
  if (origem !== "ASAAS" && a.asaasAssinaturaId) {
    const gw = gatewayAsaas();
    if (!gw) throw new ErroAssinatura(MSG_DESLIGADA, 409);
    try {
      await gw.cancelarAssinatura(a.asaasAssinaturaId);
    } catch (e) {
      if (e instanceof ErroAsaas) throw new ErroAssinatura(e.message, e.status);
      throw e;
    }
  }
  const hoje = chaveDiaCivil(hojeDiaCivil(agora));
  const ate = await fimDoUsoAoCancelar(a, agora);
  // O benefício do cupom não volta ao assinar de novo
  const termos = await termosDaAssinatura(prisma, a);
  const ontem = somarDias(hoje, -1);
  const perdeGarantia = termos?.tipoDesconto === "PRECO_GARANTIDO" && (!a.precoGarantidoAte || chaveDiaCivil(a.precoGarantidoAte) > ontem);
  const perdeDesconto = !!termos && temDescontoNaFatura(termos) && !a.descontoEncerradoEm;
  await prisma.$transaction([
    prisma.cobrancaFrivo.updateMany({ where: { assinaturaId: a.id, situacao: { in: ["PENDENTE", "VENCIDA"] } }, data: { situacao: "CANCELADA" } }),
    prisma.assinaturaFrivo.update({
      where: { id: a.id },
      data: {
        situacao: "CANCELADA", canceladaEm: agora, acessoAte: diaCivilDeChave(ate), asaasAssinaturaId: null, assinandoEm: null,
        canceladaPor: origem, cancelamentoMotivo: motivo,
        reajusteCentavos: null, reajusteEm: null, reajusteAvisadoEm: null,
        ...(perdeGarantia ? { precoGarantidoAte: diaCivilDeChave(ontem) } : {}),
        ...(perdeDesconto ? { descontoEncerradoEm: agora } : {}),
      },
    }),
  ]);
  const uso = ate >= hoje ? `Uso normal até ${dataBR(ate)}; depois, somente leitura.` : "Somente leitura a partir de hoje.";
  const cupom = perdeGarantia ? ` O preço garantido do cupom ${termos!.codigo} acabou.` : perdeDesconto ? ` O desconto do cupom ${termos!.codigo} acabou.` : "";
  await registrarEvento(prisma, empresaId, "CANCELAMENTO",
    `Assinatura cancelada ${POR_QUEM[origem]}. ${uso} Nada é apagado.${cupom}${motivo ? ` Motivo: ${motivo}` : ""}`, autorNome);
  if (origem === "EMPRESA") {
    await avisarDonoDoCancelamento({ empresaId, plano: a.plano?.nome ?? null, motivo, ate, autorNome }, opcoes.enviar ?? enviarEmailDoFrivo)
      .catch((e) => console.error("[assinatura] aviso do cancelamento ao dono", e instanceof Error ? e.message : e));
  }
}

/**
 * Reativa a assinatura cancelada enquanto a empresa ainda tem acesso: o mesmo plano e a mesma forma de pagamento, pelo
 * preço do plano no dia; a 1ª fatura só vence depois do período já pago. No teste sem forma de pagamento escolhida, o
 * teste continua até o fim, sem cobrança. O benefício do cupom perdido no cancelamento não volta. Passado o acesso, é
 * assinar de novo.
 */
export async function reativarAssinatura(empresaId: string, autorNome: string | null = null, agora: Date = new Date()): Promise<TelaAssinatura> {
  if (modoAsaas() === "desligado") throw new ErroAssinatura(MSG_DESLIGADA, 409);
  const a = await prisma.assinaturaFrivo.findUnique({ where: { empresaId } });
  if (a?.situacao !== "CANCELADA") throw new ErroAssinatura("A assinatura não está cancelada.", 409);
  if (!podeReativar(a, chaveDiaCivil(hojeDiaCivil(agora)))) throw new ErroAssinatura("O acesso já terminou. Assine um plano para voltar a usar.", 409);
  if (a.formaPagamento) return assinar(empresaId, { planoId: a.planoId, forma: a.formaPagamento }, agora, autorNome, true);
  const plano = await planoParaContratar(a.planoId);
  const voltou = await prisma.assinaturaFrivo.updateMany({
    where: { id: a.id, situacao: "CANCELADA" },
    data: { situacao: "TESTE", valorCentavos: plano.valorCentavos, canceladaEm: null, acessoAte: null, canceladaPor: null, cancelamentoMotivo: null },
  });
  if (!voltou.count) throw new ErroAssinatura("A assinatura não está cancelada.", 409);
  await registrarEvento(prisma, empresaId, "TESTE", `Teste grátis reativado no plano ${plano.nome}, até ${dataBR(chaveDiaCivil(a.testeAte!))}.`, autorNome);
  return telaDaAssinatura(empresaId, agora);
}

/** O e-mail ao dono do Frivo (cada SUPER_ADMIN ativo) quando a empresa cancela pela própria tela. */
export function emailDoCancelamento(d: { empresa: string; cnpj: string; plano: string | null; motivo: string | null; ate: string; autorNome: string | null }, link: string) {
  const assunto = `Frivo: ${d.empresa} cancelou a assinatura`;
  const html = [
    `<p>${escaparHtml(d.empresa)} (${escaparHtml(d.cnpj)}) cancelou a assinatura pela própria tela${d.autorNome ? `, por ${escaparHtml(d.autorNome)}` : ""}.</p>`,
    `<p>Plano: ${escaparHtml(d.plano ?? "sem plano")}. Uso normal até ${dataBR(d.ate)}; depois, somente leitura.</p>`,
    `<p>Motivo: ${d.motivo ? escaparHtml(d.motivo) : "não informado"}.</p>`,
    link ? `<p><a href="${escaparHtml(link)}">Abrir Admin › Assinaturas</a></p>` : "",
  ].join("");
  return { assunto, html };
}

async function avisarDonoDoCancelamento(d: { empresaId: string; plano: string | null; motivo: string | null; ate: string; autorNome: string | null }, enviar: EnviarEmail) {
  const [empresa, donos] = await Promise.all([
    prisma.empresa.findUnique({ where: { id: d.empresaId }, select: { nome: true, nomeFantasia: true, cnpj: true } }),
    prisma.usuario.findMany({ where: { role: "SUPER_ADMIN", ativo: true }, select: { email: true, empresaId: true } }),
  ]);
  if (!empresa) return;
  const { assunto, html } = emailDoCancelamento({ empresa: empresa.nomeFantasia || empresa.nome, cnpj: empresa.cnpj, plano: d.plano, motivo: d.motivo, ate: d.ate, autorNome: d.autorNome },
    baseUrl() ? `${baseUrl()}/admin/assinaturas` : "");
  for (const u of donos) if (u.email) await enviar(u.empresaId, u.email, assunto, html);
}

/* ───────────────────────── O painel do dono do Frivo ───────────────────────── */

export interface LinhaPainel {
  empresaId: string;
  /** A 1ª fatura sem o desconto do cupom (AAAA-MM-DD); null = sem desconto com fim. O reajuste não vale antes dela. */
  descontoAte?: string | null;
  nome: string;
  cnpj: string;
  ativa: boolean;
  fase: EstadoDoAcesso["fase"];
  rotulo: string;
  planoNome: string | null;
  valorCentavos: number | null;
  formaPagamento: string | null;
  testeAte: string | null;
  proximoVencimento: string | null;
  diasAtraso: number;
  /** O teste acabou sem assinar: somente leitura, sem fatura nenhuma em atraso. */
  testeAcabou?: boolean;
  planoId: string | null;
  /** Já escolheu a forma de pagamento (tem assinatura no Asaas). */
  assinou: boolean;
  cupom: string | null;
  valorCheioCentavos: number | null;
  /** Dias que faltam do teste (hoje conta como 1); null = fora do teste. */
  diasDeTeste: number | null;
  /** Até quando vale o preço garantido pelo cupom (o último dia); null = sem garantia com prazo. */
  precoGarantidoAte: string | null;
  /** O reajuste marcado (ainda não aplicado no Asaas). */
  reajuste: { data: string; valorCentavos: number } | null;
  /** Cancelada: o último dia de uso normal; null = não cancelada. */
  acessoAte: string | null;
  cancelada: boolean;
  /** Quem cancelou (EMPRESA, FRIVO, ASAAS), quando, e o motivo que a empresa deu. */
  cancelamento: { por: string | null; em: string | null; motivo: string | null } | null;
  /** Estorno ou contestação (chargeback) nos últimos 90 dias: o acesso não trava, mas o dono fica sabendo. */
  estorno: { tipo: "ESTORNO" | "CONTESTACAO"; data: string; valorCentavos: number } | null;
}

/** Os últimos 6 meses (AAAA-MM), do mais antigo ao atual. */
function ultimosMeses(agora: Date, n = 6): string[] {
  const hoje = chaveDiaCivil(hojeDiaCivil(agora));
  const primeiro = `${hoje.slice(0, 7)}-01`;
  return Array.from({ length: n }, (_, i) => somarMeses(primeiro, i - (n - 1)).slice(0, 7));
}

/** Estorno e contestação aparecem no painel do dono por 90 dias. */
const DIAS_DO_AVISO_DE_ESTORNO = 90;
const EVENTOS_DE_CONTESTACAO = ["PAYMENT_CHARGEBACK_REQUESTED", "PAYMENT_CHARGEBACK_DISPUTE", "PAYMENT_AWAITING_CHARGEBACK_REVERSAL"] as const;

export async function painelDoDono(agora: Date = new Date()) {
  const [empresas, planos] = await Promise.all([
    prisma.empresa.findMany({
      orderBy: { nome: "asc" },
      select: {
        id: true, nome: true, nomeFantasia: true, cnpj: true, ativo: true,
        assinaturaFrivo: {
          select: {
            situacao: true, testeAte: true, primeiroPagamentoEm: true, acessoAte: true, valorCentavos: true, formaPagamento: true, plano: { select: { nome: true } },
            canceladaEm: true, canceladaPor: true, cancelamentoMotivo: true,
            planoId: true, asaasAssinaturaId: true, valorCheioCentavos: true, cupom: { select: { codigo: true } },
            precoGarantidoAte: true, descontoAte: true, descontoEncerradoEm: true, reajusteEm: true, reajusteCentavos: true, reajusteAplicadoEm: true,
            cobrancas: { where: { situacao: { in: ["PENDENTE", "VENCIDA"] } }, orderBy: { vencimento: "asc" }, select: { situacao: true, vencimento: true } },
          },
        },
      },
    }),
    listarPlanos(),
  ]);
  const meses = ultimosMeses(agora);
  const hojePainel = chaveDiaCivil(hojeDiaCivil(agora));
  const [pagas, cupons, estornadas, notasComProblema] = await Promise.all([
    prisma.cobrancaFrivo.findMany({ where: { situacao: "PAGA", pagaEm: { gte: diaCivilDeChave(`${meses[0]}-01`)! } }, select: { valorCentavos: true, pagaEm: true } }),
    listarCupons(),
    prisma.cobrancaFrivo.findMany({
      where: { situacao: "ESTORNADA", atualizadoEm: { gte: new Date(agora.getTime() - DIAS_DO_AVISO_DE_ESTORNO * 86_400_000) } },
      orderBy: { atualizadoEm: "desc" }, select: { empresaId: true, asaasCobrancaId: true, valorCentavos: true, atualizadoEm: true },
    }),
    contarNotasComProblema(),
  ]);
  const contestadas = new Set(estornadas.length ? (await prisma.avisoAsaas.findMany({
    where: { asaasCobrancaId: { in: estornadas.map((c) => c.asaasCobrancaId) }, tipo: { in: [...EVENTOS_DE_CONTESTACAO] } },
    select: { asaasCobrancaId: true },
  })).map((a) => a.asaasCobrancaId) : []);
  const estornoDa = new Map<string, LinhaPainel["estorno"]>();
  for (const c of estornadas) {
    if (estornoDa.has(c.empresaId)) continue; // a mais recente
    estornoDa.set(c.empresaId, { tipo: contestadas.has(c.asaasCobrancaId) ? "CONTESTACAO" : "ESTORNO", data: chaveDiaCivil(c.atualizadoEm), valorCentavos: c.valorCentavos });
  }
  const linhas: LinhaPainel[] = empresas.map((e) => {
    const a = e.assinaturaFrivo;
    const estado = estadoDe(a, a?.cobrancas ?? [], agora);
    return {
      empresaId: e.id, nome: e.nomeFantasia || e.nome, cnpj: e.cnpj, ativa: e.ativo, fase: estado.fase,
      rotulo: a?.situacao === "CANCELADA" ? ROTULO_CANCELADA : rotuloDoEstado(estado),
      cancelada: a?.situacao === "CANCELADA", acessoAte: a?.situacao === "CANCELADA" && a.acessoAte ? chaveDiaCivil(a.acessoAte) : null,
      cancelamento: a?.situacao === "CANCELADA"
        ? { por: a.canceladaPor ?? null, em: a.canceladaEm ? chaveDiaCivil(a.canceladaEm) : null, motivo: a.cancelamentoMotivo ?? null } : null,
      planoNome: a?.plano?.nome ?? null, valorCentavos: a?.valorCentavos ?? null, formaPagamento: a?.formaPagamento ?? null,
      testeAte: a?.testeAte ? chaveDiaCivil(a.testeAte) : null,
      proximoVencimento: a?.cobrancas[0] ? chaveDiaCivil(a.cobrancas[0].vencimento) : null, diasAtraso: primeiraFaturaEmAberto(estado) ? 0 : estado.diasAtraso,
      planoId: a?.planoId ?? null, assinou: !!a?.asaasAssinaturaId, cupom: a?.cupom?.codigo ?? null, valorCheioCentavos: a?.valorCheioCentavos ?? null,
      diasDeTeste: estado.fase === "TESTE" ? estado.diasDeTeste : null,
      precoGarantidoAte: a?.precoGarantidoAte ? chaveDiaCivil(a.precoGarantidoAte) : null,
      descontoAte: a?.descontoAte && !a.descontoEncerradoEm ? chaveDiaCivil(a.descontoAte) : null,
      reajuste: reajusteDe(a),
      testeAcabou: estado.testeAcabou === true, estorno: estornoDa.get(e.id) ?? null,
    };
  });
  // O recebido em cada um dos últimos 6 meses (faturas pagas, pelo dia do pagamento em Brasília)
  const receitaPorMes = meses.map((mes) => ({
    mes,
    centavos: pagas.filter((c) => c.pagaEm && chaveDiaCivil(c.pagaEm).slice(0, 7) === mes).reduce((s, c) => s + c.valorCentavos, 0),
  }));
  // Receita recorrente por mês: as assinaturas pagantes (fora do teste e das isentas), em dia ou em atraso
  // (só quem assinou: o teste que acabou sem assinar fica somente leitura, mas não é receita)
  // (a cancelada não é receita, mesmo usando até o fim do mês pago)
  const pagantes = linhas.filter((l) => l.assinou && !l.cancelada && (l.fase === "EM_DIA" || l.fase === "CARENCIA" || l.fase === "LEITURA"));
  const resumo = {
    mrrCentavos: pagantes.reduce((s, l) => s + (l.valorCentavos ?? 0), 0),
    pagantes: pagantes.length,
    emTeste: linhas.filter((l) => l.fase === "TESTE").length,
    // (a cancelada e o teste que acabou sem assinar ficam somente leitura, mas não há fatura em atraso)
    emAtraso: linhas.filter((l) => !l.cancelada && !l.testeAcabou && ((l.fase === "CARENCIA" && l.diasAtraso > 0) || l.fase === "LEITURA")).length,
    somenteLeitura: linhas.filter((l) => !l.cancelada && !l.testeAcabou && l.fase === "LEITURA").length,
    isentas: linhas.filter((l) => l.fase === "ISENTA").length,
    /** Testes que terminam nos próximos 7 dias (hoje incluído). */
    testesAcabando: linhas.filter((l) => l.fase === "TESTE" && l.diasDeTeste !== null && l.diasDeTeste <= 7).length,
    /** Preço garantido que termina nos próximos 60 dias, sem reajuste marcado (o dono decide se reajusta). */
    garantiasAcabando: linhas.filter((l) => l.fase !== "ISENTA" && garantiaAcabando(l.precoGarantidoAte, hojePainel) && !l.reajuste).length,
    /** Empresas com estorno ou contestação nos últimos 90 dias (não trava; só avisa o dono). */
    estornos: linhas.filter((l) => l.estorno).length,
    /** Empresas que cancelaram pela própria tela nos últimos 30 dias (o dono também recebe por e-mail). */
    cancelamentosDaEmpresa: linhas.filter((l) => l.cancelamento?.por === "EMPRESA" && !!l.cancelamento.em && l.cancelamento.em >= somarDias(hojePainel, -30)).length,
    receitaPorMes,
    /** Notas recusadas, faturas pagas sem nota e assinaturas em que o Asaas não aceitou a emissão automática. */
    notasComProblema,
  };
  return { modo: modoAsaas(), planos, linhas, resumo, cupons };
}

/** Isentar quem já assinou: a cobrança para no Asaas (senão o cartão seguiria sendo cobrado) e o que está em aberto é cancelado. */
async function pararCobranca(a: { id: string; asaasAssinaturaId: string }): Promise<true> {
  const gw = gatewayAsaas();
  if (!gw) throw new ErroAssinatura(MSG_DESLIGADA, 409);
  try {
    await gw.cancelarAssinatura(a.asaasAssinaturaId);
  } catch (e) {
    if (e instanceof ErroAsaas) throw new ErroAssinatura(e.message, e.status);
    throw e;
  }
  await prisma.$transaction([
    prisma.cobrancaFrivo.updateMany({ where: { assinaturaId: a.id, situacao: { in: ["PENDENTE", "VENCIDA"] } }, data: { situacao: "CANCELADA" } }),
    prisma.assinaturaFrivo.update({
      where: { id: a.id }, data: { asaasAssinaturaId: null, assinandoEm: null, reajusteCentavos: null, reajusteEm: null, reajusteAvisadoEm: null },
    }),
  ]);
  return true;
}

export type AcaoDoDono = "cancelar" | "isentar" | "tirar-isencao" | "ligar-cobranca" | "iniciar-teste" | "prorrogar" | "trocar-plano" | "aplicar-cupom" | "reajustar" | "cancelar-reajuste";

/**
 * O dono do Frivo, com confirmação na tela e registro no histórico: isenta (ex.: a Termofrio) ou tira a isenção, dá teste
 * grátis, prorroga o teste, troca o plano (já assinada, o valor no Asaas muda) e aplica um cupom. Nada apaga dado.
 */
export async function acaoDoDono(
  empresaId: string,
  corpo: { acao?: unknown; planoId?: unknown; dias?: unknown; cupom?: unknown; valor?: unknown; data?: unknown },
  agora: Date = new Date(),
  autorNome: string | null = null,
  enviar: EnviarEmail = enviarEmailDoFrivo,
) {
  const empresa = await prisma.empresa.findUnique({ where: { id: empresaId }, select: { id: true } });
  if (!empresa) throw new ErroAssinatura("Empresa não encontrada. Atualize a página.", 404);
  const a = await prisma.assinaturaFrivo.findUnique({ where: { empresaId }, include: { plano: { select: { nome: true } } } });
  const acao = corpo.acao;
  if (acao === "isentar") {
    if (a?.situacao === "ISENTA") throw new ErroAssinatura("A empresa já é isenta.", 409);
    const parou = a?.asaasAssinaturaId ? await pararCobranca({ id: a.id, asaasAssinaturaId: a.asaasAssinaturaId }) : false;
    await prisma.assinaturaFrivo.upsert({ where: { empresaId }, create: { empresaId, situacao: "ISENTA" }, update: { situacao: "ISENTA" } });
    await registrarEvento(prisma, empresaId, "ISENCAO", `Isenta: usa o Frivo sem cobrança.${parou ? " A cobrança parou no Asaas e as faturas em aberto foram canceladas." : ""}`, autorNome);
  } else if (acao === "tirar-isencao") {
    if (a?.situacao !== "ISENTA") throw new ErroAssinatura("A empresa não é isenta.", 409);
    // O teste que ainda corre volta (com os avisos do fim); o que acabou durante a isenção sai: contado, a empresa cairia em
    // somente leitura na hora, sem ter tido como assinar
    const noTeste = !a.primeiroPagamentoEm && !!a.testeAte && a.testeAte >= hojeDiaCivil(agora);
    await prisma.assinaturaFrivo.update({
      where: { empresaId },
      data: noTeste
        ? { situacao: "TESTE" }
        : { situacao: "ATIVA", testeDesde: null, testeAte: null, avisosTeste: [], canceladaEm: null, acessoAte: null, canceladaPor: null, cancelamentoMotivo: null },
    });
    await registrarEvento(prisma, empresaId, "ISENCAO", "Isenção retirada: a empresa escolhe o plano em Plano e faturamento.", autorNome);
  } else if (acao === "ligar-cobranca") {
    // Quem já usa o Frivo fica com uso livre até aqui: a empresa passa a ver "Plano e faturamento" e escolhe o plano.
    // Sem teste grátis, sem fatura e sem trava até assinar
    if (a) throw new ErroAssinatura(a.situacao === "ISENTA" ? "A empresa é isenta: tire a isenção para cobrar." : "A cobrança desta empresa já está ligada.", 409);
    await prisma.assinaturaFrivo.create({ data: { empresaId, situacao: "ATIVA" } });
    await registrarEvento(prisma, empresaId, "ASSINATURA", "Cobrança ligada pelo Frivo: a empresa escolhe o plano em Plano e faturamento.", autorNome);
  } else if (acao === "iniciar-teste") {
    if (a?.asaasAssinaturaId) throw new ErroAssinatura("A empresa já assinou.", 409);
    if (a?.situacao === "ISENTA") throw new ErroAssinatura("Tire a isenção antes.", 409);
    // Sem a chave, os 30 dias correriam sem faixa nem e-mail, e a empresa travaria no dia em que a chave entrasse
    if (modoAsaas() === "desligado") throw new ErroAssinatura(MSG_TESTE_SEM_CHAVE, 409);
    const plano = await planoParaContratar(corpo.planoId);
    if (plano.diasTeste < 1) throw new ErroAssinatura("Este plano não tem teste grátis.", 409);
    const ate = hojeDiaCivil(agora, plano.diasTeste - 1);
    const dados = { planoId: plano.id, situacao: "TESTE", valorCentavos: plano.valorCentavos, testeDesde: hojeDiaCivil(agora), testeAte: ate, avisosTeste: [], canceladaEm: null, acessoAte: null, canceladaPor: null, cancelamentoMotivo: null };
    await prisma.assinaturaFrivo.upsert({ where: { empresaId }, create: { empresaId, ...dados }, update: dados });
    await registrarEvento(prisma, empresaId, "TESTE", `Teste grátis do plano ${plano.nome} até ${dataBR(chaveDiaCivil(ate))}, dado pelo Frivo.`, autorNome);
  } else if (acao === "prorrogar") {
    const dias = Number(corpo.dias);
    if (!Number.isInteger(dias) || dias < 1 || dias > MAX_DIAS_TESTE) throw new ErroAssinatura(`Prorrogue de 1 a ${MAX_DIAS_TESTE} dias.`, 400);
    if (a?.asaasAssinaturaId) throw new ErroAssinatura("A empresa já escolheu a forma de pagamento: a 1ª fatura já tem data no Asaas.", 409);
    if (!a || a.situacao !== "TESTE" || !a.testeAte) throw new ErroAssinatura("A empresa não está no teste grátis.", 409);
    // Conta do fim do teste (ou de ontem, se o teste já acabou: a empresa volta a usar hoje)
    const hoje = chaveDiaCivil(hojeDiaCivil(agora));
    const fim = chaveDiaCivil(a.testeAte);
    const ate = somarDias(fim >= hoje ? fim : somarDias(hoje, -1), dias);
    await prisma.assinaturaFrivo.update({ where: { id: a.id }, data: { testeAte: diaCivilDeChave(ate), avisosTeste: [] } });
    await registrarEvento(prisma, empresaId, "PRORROGACAO", `Teste prorrogado em ${dias} ${dias === 1 ? "dia" : "dias"}: até ${dataBR(ate)}.`, autorNome);
  } else if (acao === "trocar-plano") {
    if (!a || a.situacao === "ISENTA") throw new ErroAssinatura(a ? "A empresa é isenta: não há plano a cobrar." : "A empresa ainda não tem assinatura.", 409);
    const plano = await planoParaContratar(corpo.planoId);
    if (a.planoId === plano.id) throw new ErroAssinatura(`A empresa já está no plano ${plano.nome}.`, 409);
    if (a.asaasAssinaturaId && a.formaPagamento) {
      await assinar(empresaId, { planoId: plano.id, forma: a.formaPagamento }, agora, autorNome);
    } else {
      await prisma.assinaturaFrivo.update({ where: { id: a.id }, data: { planoId: plano.id, valorCentavos: plano.valorCentavos } });
      await registrarEvento(prisma, empresaId, "TROCA_PLANO", `Plano trocado para ${plano.nome}${a.plano ? ` (era ${a.plano.nome})` : ""}.`, autorNome);
    }
  } else if (acao === "aplicar-cupom") {
    await aplicarCupom(empresaId, corpo.cupom, "DONO", autorNome, agora);
  } else if (acao === "cancelar") {
    await cancelarAssinatura(empresaId, "FRIVO", autorNome, agora);
  } else if (acao === "reajustar") {
    await agendarReajuste(empresaId, corpo, agora, autorNome, enviar);
  } else if (acao === "cancelar-reajuste") {
    await cancelarReajuste(empresaId, autorNome, enviar);
  } else {
    throw new ErroAssinatura("Ação inválida. Atualize a página e tente de novo.", 400);
  }
  return painelDoDono(agora);
}

export { historicoDaEmpresa };
