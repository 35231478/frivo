/**
 * O adaptador do Itaú na interface única de banco (lib/bancos/tipos.ts), pela documentação oficial do Itaú
 * (docs/boletos/itau/README.md):
 *  - emitir: POST api.itau.com.br/cash_management/v2/boletos (com Pix: pix-pj.api.itau.com/recebimentos-pix), nosso
 *    número sequencial da empresa (sob trava). Modo teste (ambiente SANDBOX): etapa "validacao", o banco confere e não
 *    registra nada; Produção: "efetivacao". Resposta 202 = o banco aceitou e ainda registra: o boleto é este número;
 *  - consultar: GET secure.api.cloud.itau.com.br/boletoscash/v2/boletos (view=specific);
 *  - cancelar: PATCH .../boletos/{id}/baixa; vencimento: PATCH .../boletos/{id}/data_vencimento;
 *  - PDF: montado aqui com os códigos registrados (a API não devolve PDF).
 * O boleto fica em contas_receber.boleto_id como beneficiário + carteira + nosso número (23 números).
 */
import { prisma } from "@/lib/prisma";
import { chaveHojeBR } from "@/lib/fuso";
import { formatarData } from "@/lib/utils";
import { situacaoDoCertificadoPem } from "@/lib/financeiro/certificado-banco";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { faltasDoPagador, textoFaltasDoPagador } from "@/lib/financeiro/boleto-situacao";
import { descriptografar } from "@/lib/crypto";
import type { AdaptadorBanco, BoletoEmitido } from "@/lib/bancos/tipos";
import { carregarConfigItau, erroItau, proximoNossoNumeroItau, requisicaoItau, tokenItau } from "@/lib/bancos/itau-api";
import {
  CAMINHO_BOLECODE, HOSTS_ITAU, TEXTO_VALIDACAO_ITAU, codigosDaRespostaItau, conferenciaDaRespostaItau, corpoEmissaoItau, dataPagamentoItau, idBoletoItau,
  nossoNumeroItau, partesDoIdBoletoItau, situacaoDaRespostaItau, textoItau, valorRecebidoItau,
} from "@/lib/bancos/itau-regras";
import { descontoDoCombinado, instrucoesDoCombinado } from "@/lib/bancos/itau-combinado";
import { gerarPdfBoletoItau } from "@/lib/bancos/itau-pdf";

/** Sem resposta e sem aparecer na consulta: o que conferir antes de tentar de novo (a nova tentativa leva outro número) */
const PODE_TER_SAIDO = "Antes de emitir de novo, confira no Itaú se saiu o boleto de nosso número";
export const textoPodeTerSaido = (nossoNumero: string) => `${PODE_TER_SAIDO} ${nossoNumero}.`;
/** O erro pede essa conferência: nenhuma rotina emite de novo sozinha */
export const boletoItauPodeTerSaido = (erro: string | null | undefined) => !!erro?.includes(PODE_TER_SAIDO);
export const TEXTO_SEM_CODIGOS_ITAU = "O Itaú ainda não informou o código de barras deste boleto: tente de novo em alguns minutos.";
/** O banco não acha o boleto: aceito há pouco (202), ainda está em registro */
export const TEXTO_EM_REGISTRO_ITAU = "O Itaú ainda não mostra este boleto: ele pode estar em registro. Tente de novo em alguns minutos.";
export const TEXTO_ITAU_DESLIGADO = "Integração com o Itaú não está configurada/ativa.";

async function configLigada(empresaId: string) {
  const { ativo, config } = await carregarConfigItau(empresaId);
  if (!config) throw new Error("Integração com o Itaú incompleta: confira em Configurações › Integrações bancárias.");
  return { ativo, config };
}

function partes(boletoId: string) {
  const p = partesDoIdBoletoItau(boletoId);
  if (!p) throw new Error("Este boleto não é do Itaú (identificador fora do formato).");
  return p;
}

async function consultaCrua(empresaId: string, boletoId: string) {
  const { config } = await configLigada(empresaId);
  const p = partes(boletoId);
  const token = await tokenItau(config);
  const q = new URLSearchParams({ id_beneficiario: p.idBeneficiario, codigo_carteira: p.carteira, nosso_numero: p.nossoNumero, view: "specific" });
  return requisicaoItau(config, HOSTS_ITAU.consulta, `/boletoscash/v2/boletos?${q}`, { token });
}

async function consultarItau(empresaId: string, boletoId: string): Promise<unknown> {
  const r = await consultaCrua(empresaId, boletoId);
  if (r.status === 404) throw new Error(TEXTO_EM_REGISTRO_ITAU);
  if (r.status !== 200) throw erroItau("a consulta do boleto", r);
  return r.json;
}

/** Entre as consultas depois do pedido; da segunda em diante, só se ainda couber no tempo da emissão (45 s) */
const PAUSA_CONSULTA_MS = 1_500, ULTIMA_CONSULTA_MS = 23_000;

/**
 * O pedido ficou sem resposta (ou com erro 5xx do banco): o boleto pode ter saído. O nosso número é do Frivo, então a
 * consulta por ele é exata: achou, a emissão segue como se a resposta tivesse chegado; não achou, null. Sem isto, a
 * pessoa tentaria de novo com outro nosso número e o cliente teria dois boletos. O mesmo depois de um 202 (em andamento).
 */
async function acharNoBanco(empresaId: string, boletoId: string, inicio: number, vezes: number): Promise<unknown | null> {
  for (let vez = 0; vez < vezes; vez++) {
    await new Promise((ok) => setTimeout(ok, PAUSA_CONSULTA_MS));
    if (vez && Date.now() - inicio > ULTIMA_CONSULTA_MS) break;
    const r = await consultaCrua(empresaId, boletoId).catch(() => null);
    if (r?.status === 200 && codigosDaRespostaItau(r.json).linhaDigitavel) return r.json;
  }
  return null;
}

/** Falha em que o pedido nem chegou a ser lido pelo banco (o certificado barrou a conexão) */
const naoChegou = (e: unknown) => /certificado/i.test((e as Error)?.message ?? "");

/** Aplica a instrução; false = o banco não acha o boleto */
async function instrucao(empresaId: string, boletoId: string, caminho: string, body: unknown, acao: string): Promise<boolean> {
  const { config } = await configLigada(empresaId);
  partes(boletoId);
  const token = await tokenItau(config);
  const r = await requisicaoItau(config, HOSTS_ITAU.emissao, `/cash_management/v2/boletos/${boletoId}/${caminho}`, { method: "PATCH", token, body });
  if (r.status === 404) return false;
  if (r.status !== 200 && r.status !== 204) throw erroItau(acao, r);
  return true;
}

const PRAZO_REGISTRO_MS = 24 * 3600_000;
/**
 * O boleto aceito (202) que o banco nunca registrou: sem códigos, emitido há mais de um dia e a consulta também não acha.
 * Só aí o cancelar libera a conta sem baixa no banco; antes disso o registro ainda pode sair, e a conta teria dois boletos.
 */
async function nuncaRegistrado(empresaId: string, boletoId: string): Promise<boolean> {
  const c = await prisma.contaReceber.findFirst({
    where: { empresaId, boletoId, boletoBanco: "ITAU" }, select: { boletoEmitidoEm: true, boletoLinhaDigitavel: true, boletoCodigoBarras: true },
  });
  if (!c?.boletoEmitidoEm || c.boletoLinhaDigitavel || c.boletoCodigoBarras || Date.now() - c.boletoEmitidoEm.getTime() < PRAZO_REGISTRO_MS) return false;
  return (await consultaCrua(empresaId, boletoId)).status === 404;
}

/** O detalhe do último "Boleto emitido" da conta, onde fica o combinado (lib/bancos/itau-combinado) */
async function eventoDaEmissao(empresaId: string, contaReceberId: string): Promise<string | null> {
  const e = await prisma.contaReceberEvento.findFirst({
    where: { empresaId, contaReceberId, tipo: "BOLETO_EMITIDO" }, orderBy: [{ criadoEm: "desc" }, { id: "desc" }], select: { detalhe: true },
  });
  return e?.detalhe ?? null;
}
export const descontoCombinadoItau = async (empresaId: string, contaReceberId: string) => descontoDoCombinado(await eventoDaEmissao(empresaId, contaReceberId));

export const adaptadorItau: AdaptadorBanco = {
  id: "ITAU",
  nome: "Itaú",
  async ativo(empresaId) {
    const { ativo, config } = await carregarConfigItau(empresaId);
    return ativo && !!config;
  },
  async bloqueioDeEmissao(empresaId) {
    const { ativo, config } = await carregarConfigItau(empresaId);
    if (!ativo || !config) return TEXTO_ITAU_DESLIGADO;
    const cert = situacaoDoCertificadoPem(config.certificado);
    if (cert?.vencido) return `O certificado do Itaú venceu em ${formatarData(cert.validoAte)}: envie o novo em Configurações › Integrações bancárias.`;
    return null;
  },
  async emitir(empresaId, d): Promise<BoletoEmitido> {
    // Conferido já como vai ao banco: um nome só com sinais, por exemplo, chegaria vazio
    const faltas = faltasDoPagador({ ...d.pagador, nome: textoItau(d.pagador.nome, 50), endereco: textoItau(d.pagador.endereco, 45), cidade: textoItau(d.pagador.cidade, 20) });
    if (faltas.length) throw new Error(textoFaltasDoPagador(faltas));
    const { ativo, config } = await configLigada(empresaId);
    if (!ativo) throw new Error(TEXTO_ITAU_DESLIGADO);
    const teste = config.ambiente !== "PRODUCAO";
    // Produção: o número sobe sob trava antes de ir ao banco (nunca repete, mesmo se a emissão falhar). Teste: só lê
    const nossoNumero = nossoNumeroItau(await proximoNossoNumeroItau(empresaId, !teste));
    const token = await tokenItau(config);
    const body = corpoEmissaoItau(d, { idBeneficiario: config.idBeneficiario, carteira: config.carteira, nossoNumero, etapa: teste ? "validacao" : "efetivacao", hoje: chaveHojeBR(), chavePix: config.pixChave });
    const id = idBoletoItau(config.idBeneficiario, config.carteira, nossoNumero);
    const inicio = Date.now();
    // Pix no boleto ligado: a emissão vai pela API Pix Bolecode (mesmo boleto, com o QR); desligado, a de sempre
    const envio = await (config.pixChave
      ? requisicaoItau(config, HOSTS_ITAU.pix, CAMINHO_BOLECODE, { method: "POST", token, body })
      : requisicaoItau(config, HOSTS_ITAU.emissao, "/cash_management/v2/boletos", { method: "POST", token, body })
    ).then((r) => ({ r, falha: null }), (falha: unknown) => ({ r: null, falha }));
    let resposta: any = envio.r?.json;
    if (!envio.r || ![200, 201, 202].includes(envio.r.status)) {
      // Sem dados do pagador no log: só a situação e os campos recusados
      console.error("[itau] emitir boleto", envio.r?.status ?? "sem resposta", JSON.stringify(envio.r?.json?.campos ?? envio.r?.json?.mensagem ?? null)?.slice(0, 1000));
      const causa = envio.r ? erroItau("o boleto", envio.r) : envio.falha as Error;
      // Modo teste não registra nada; recusa (4xx) não cria boleto
      if (teste || (envio.r ? envio.r.status < 500 : naoChegou(causa))) throw causa;
      resposta = await acharNoBanco(empresaId, id, inicio, 2);
      if (!resposta) throw new Error(`${causa.message} ${textoPodeTerSaido(nossoNumero)}`);
    }
    if (teste) throw new Error(TEXTO_VALIDACAO_ITAU);
    if (envio.r?.status === 202) {
      // Em andamento: só a consulta diz que saiu. Ainda não apareceu: a conta fica com este número, sem os códigos (a
      // conferência preenche), e por isso nenhum outro boleto é emitido para ela
      resposta = await acharNoBanco(empresaId, id, inicio, 4);
      if (!resposta) return { codigoSolicitacao: id, nossoNumero, linhaDigitavel: null, codigoBarras: null, pixCopiaECola: null, txid: null };
    }
    let codigos = codigosDaRespostaItau(resposta);
    // A linha digitável não veio na emissão: uma consulta (o que ainda faltar, a conferência preenche depois)
    if (!codigos.linhaDigitavel) {
      try {
        const c = codigosDaRespostaItau(await consultarItau(empresaId, id));
        codigos = { ...c, ...Object.fromEntries(Object.entries(codigos).filter(([, v]) => v)) } as typeof codigos;
      } catch { /* a conferência completa */ }
    }
    return { codigoSolicitacao: id, ...codigos, nossoNumero: codigos.nossoNumero ?? nossoNumero };
  },
  consultar: consultarItau,
  ler(det: any) {
    const situacaoBanco = situacaoDaRespostaItau(det);
    return {
      situacaoBanco,
      conferencia: conferenciaDaRespostaItau(det),
      codigos: codigosDaRespostaItau(det),
      dataPagamento: (reserva) => dataPagamentoItau(det, reserva),
      valorRecebido: valorRecebidoItau(det),
    };
  },
  // Baixa imediata: o boleto deixa de valer no banco
  async cancelar(empresaId, boletoId) {
    if (await instrucao(empresaId, boletoId, "baixa", {}, "a baixa do boleto") || await nuncaRegistrado(empresaId, boletoId)) return;
    throw new Error(TEXTO_EM_REGISTRO_ITAU);
  },
  async alterarVencimento(empresaId, boletoId, vencimento) {
    if (!(await instrucao(empresaId, boletoId, "data_vencimento", { data_vencimento: vencimento }, "a mudança de vencimento"))) throw new Error(TEXTO_EM_REGISTRO_ITAU);
  },
  async pdf(empresaId, boletoId) {
    const p = partes(boletoId);
    const [conta, empresa, reg] = await Promise.all([
      prisma.contaReceber.findFirst({
        where: { empresaId, boletoId, boletoBanco: "ITAU" },
        select: {
          id: true, numero: true, clienteCnpj: true, boletoNossoNumero: true, boletoLinhaDigitavel: true, boletoCodigoBarras: true, boletoPixCopiaECola: true,
          boletoStatus: true, boletoVencimento: true, boletoEmitidoEm: true,
          cliente: { select: { nome: true, nomeFantasia: true, cpfCnpj: true, endereco: true, numero: true, bairro: true, cidade: true, estado: true, cep: true } },
        },
      }),
      prisma.empresa.findUnique({ where: { id: empresaId }, select: { nome: true, cnpj: true, endereco: true, cidade: true, estado: true, cep: true } }),
      prisma.integracaoBancaria.findUnique({ where: { empresaId_banco: { empresaId, banco: "ITAU" } }, select: { agencia: true, conta: true } }),
    ]);
    if (!conta || !empresa) throw new Error("Boleto não encontrado.");
    // Sem os códigos (vencimento mudado com o banco fora do ar, por exemplo), o PDF sairia sem barras e sem valor
    if (!conta.boletoCodigoBarras) {
      const c = await consultarItau(empresaId, boletoId).then(codigosDaRespostaItau, () => null);
      if (!c?.codigoBarras) throw new Error(TEXTO_SEM_CODIGOS_ITAU);
      Object.assign(conta, { boletoCodigoBarras: c.codigoBarras, boletoLinhaDigitavel: c.linhaDigitavel ?? conta.boletoLinhaDigitavel });
    }
    const barras = conta.boletoCodigoBarras;
    const valor = barras && /^\d{44}$/.test(barras) ? Number(barras.slice(9, 19)) / 100 : 0;
    const cli = conta.cliente;
    const juntar = (...v: (string | null | undefined)[]) => v.map((x) => (x ?? "").trim()).filter(Boolean).join(", ");
    const combinado = instrucoesDoCombinado(await eventoDaEmissao(empresaId, conta.id));
    const bytes = await gerarPdfBoletoItau({
      beneficiario: { nome: empresa.nome, documento: empresa.cnpj, endereco: juntar(empresa.endereco, empresa.cidade, empresa.estado, empresa.cep) },
      agencia: (reg?.agencia ?? p.idBeneficiario.slice(0, 4)).padStart(4, "0"),
      conta: reg?.conta ?? p.idBeneficiario.slice(6),
      idBeneficiario: p.idBeneficiario,
      carteira: p.carteira,
      nossoNumero: conta.boletoNossoNumero ?? p.nossoNumero,
      seuNumero: conta.numero,
      pagador: {
        nome: cli ? nomeExibido(cli) : "",
        documento: conta.clienteCnpj ?? cli?.cpfCnpj ?? "",
        endereco: juntar([cli?.endereco, cli?.numero].filter(Boolean).join(", "), cli?.bairro, cli?.cidade && cli?.estado ? `${cli.cidade}/${cli.estado}` : cli?.cidade, cli?.cep),
      },
      vencimento: (conta.boletoVencimento ?? new Date()).toISOString().slice(0, 10),
      emissao: (conta.boletoEmitidoEm ? chaveHojeBR(0, conta.boletoEmitidoEm) : chaveHojeBR()),
      valor,
      linhaDigitavel: conta.boletoLinhaDigitavel,
      codigoBarras: barras,
      // O Pix só do boleto em aberto
      pixCopiaECola: conta.boletoStatus === "EMITIDO" ? conta.boletoPixCopiaECola : null,
      instrucoes: combinado.length ? combinado : ["Não receber após o vencimento sem os encargos.", "Em caso de dúvida, fale com o beneficiário."],
    });
    return `data:application/pdf;base64,${Buffer.from(bytes).toString("base64")}`;
  },
  async contaDeRecebimento(empresaId) {
    const reg = await prisma.integracaoBancaria.findUnique({ where: { empresaId_banco: { empresaId, banco: "ITAU" } }, select: { contaBancariaId: true } });
    return reg?.contaBancariaId ?? null;
  },
  async empresasLigadas() {
    const r = await prisma.integracaoBancaria.findMany({ where: { banco: "ITAU", ativo: true }, select: { empresaId: true }, orderBy: { empresaId: "asc" } });
    return r.map((i) => i.empresaId);
  },
};

/** O segredo do aviso de pagamento da integração (aberto); null = não registrado */
export async function segredoDoAvisoItau(integracaoId: string): Promise<{ empresaId: string; segredo: string } | null> {
  const reg = await prisma.integracaoBancaria.findFirst({ where: { id: integracaoId, banco: "ITAU" }, select: { empresaId: true, webhookSecret: true } });
  if (!reg?.webhookSecret) return null;
  try {
    const segredo = descriptografar(reg.webhookSecret);
    return segredo ? { empresaId: reg.empresaId, segredo } : null;
  } catch { return null; }
}
