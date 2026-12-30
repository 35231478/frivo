/**
 * Regras puras do boleto do Itaú (sem rede nem banco de dados), pela documentação oficial que o Itaú mandou à
 * Termofrio (docs/boletos/itau/README.md): API de Emissão, Instrução e Consulta (cash_management v2 e boletoscash v2)
 * e API Boletos v3 (aviso de pagamento). Carteira 109: o nosso número é gerado pela empresa, crescente e sem repetir.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import type { Conferencia } from "@/lib/financeiro/boleto-situacao";
import type { CodigosBoleto, DadosEmissao } from "@/lib/bancos/tipos";

export const HOSTS_ITAU = {
  token: "sts.itau.com.br",
  emissao: "api.itau.com.br",
  consulta: "secure.api.cloud.itau.com.br",
  aviso: "boletos.cloud.itau.com.br",
  /** API Pix Bolecode (o boleto com QR Pix): serviço à parte, ativado pelo gerente */
  pix: "pix-pj.api.itau.com",
} as const;

/**
 * A emissão do boleto com Pix (Bolecode, documentação v1.0.0): mesmo corpo da emissão, dentro de `data` e com as mesmas
 * etapas, mais dados_qrcode.chave; a resposta traz dados_qrcode.emv (o copia e cola).
 */
export const CAMINHO_BOLECODE = "/recebimentos-pix/v1/boletos-pix";

export type EtapaItau = "validacao" | "efetivacao";

const so = (v: unknown) => String(v ?? "").replace(/\D/g, "");

/**
 * O beneficiário no Itaú: agência (4) + "00" + conta (5) + dígito (1), 12 números. A conta vem com o dígito no fim
 * ("123456" = conta 12345, dígito 6). null = agência ou conta fora do formato.
 */
export function idBeneficiarioItau(agencia: string | null | undefined, contaComDigito: string | null | undefined): string | null {
  const ag = so(agencia);
  const c = so(contaComDigito);
  if (!ag || ag.length > 4 || c.length < 2 || c.length > 6) return null;
  return `${ag.padStart(4, "0")}00${c.slice(0, -1).padStart(5, "0")}${c.slice(-1)}`;
}

/** A carteira com 3 números (109) */
export const carteiraItau = (carteira: string | null | undefined) => so(carteira).padStart(3, "0").slice(-3);

/** O nosso número com 8 números */
export const nossoNumeroItau = (n: number | bigint | string) => so(n).padStart(8, "0").slice(-8);

export const NOSSO_NUMERO_MAXIMO = 99_999_999;

/**
 * O identificador do boleto nas instruções (baixa, vencimento): beneficiário (12) + carteira (3) + nosso número (8),
 * 23 números, como o exemplo da coleção oficial. É o que vai em contas_receber.boleto_id.
 */
export function idBoletoItau(idBeneficiario: string, carteira: string, nossoNumero: string): string {
  return `${idBeneficiario}${carteiraItau(carteira)}${nossoNumeroItau(nossoNumero)}`;
}

export function partesDoIdBoletoItau(id: string): { idBeneficiario: string; carteira: string; nossoNumero: string } | null {
  if (!/^\d{23}$/.test(id)) return null;
  return { idBeneficiario: id.slice(0, 12), carteira: id.slice(12, 15), nossoNumero: id.slice(15) };
}

/** Valor em centavos com 17 números ("00000000000005000" = R$ 50,00) */
export const valorItau = (v: number) => String(Math.round(v * 100)).padStart(17, "0");
/** Percentual com 5 casas e 12 números ("000000100000" = 1%) */
export const percentualItau = (p: number) => String(Math.round(p * 100_000)).padStart(12, "0");

/**
 * Um texto como o Itaú aceita: ele recusa colchetes, dois-pontos, < > & ; aspas, parênteses, # * barra e trema. Ficam
 * letras (os outros acentos valem), números, espaço, ponto, vírgula, hífen, º e ª; o resto vira espaço. Cortado em `max`.
 */
export function textoItau(v: string | null | undefined, max: number): string {
  return (v ?? "").normalize("NFD").replace(/\u0308/g, "").normalize("NFC")
    .replace(/&/g, " e ").replace(/°/g, "º").replace(/[–—]/g, "-")
    // "S/N" e "S/A" continuam uma palavra; "12/13" vira "12-13"
    .replace(/\b(S)\/([NA])\b/gi, "$1$2").replace(/(\d)\s*\/\s*(?=\d)/g, "$1-")
    .replace(/[^\p{Script=Latin}0-9 .,-]/gu, " ")
    .replace(/\s+/g, " ").replace(/ ([.,])/g, "$1").replace(/^[ .,-]+/, "").slice(0, max).replace(/[ ,-]+$/, "");
}

const TAMANHO_LOGRADOURO = 45;
/** "Rua X, 71" (o Itaú pede o logradouro com o número num campo só). Rua comprida: corta a rua, nunca o número */
function logradouro(endereco?: string, numero?: string) {
  const n = textoItau(numero, 10);
  const palavras = (t: string) => t.toUpperCase().split(/[ ,]+/);
  if (!n || palavras(textoItau(endereco, 500)).includes(n.toUpperCase())) return textoItau(endereco, TAMANHO_LOGRADOURO);
  return `${textoItau(endereco, TAMANHO_LOGRADOURO - n.length - 2)}, ${n}`;
}

/**
 * O corpo da emissão (POST /cash_management/v2/boletos) no formato da coleção oficial. Etapa "validacao": o banco
 * confere e não registra (modo teste); "efetivacao": registra. Os textos vão limpos (textoItau), cada um no seu tamanho.
 */
export function corpoEmissaoItau(d: DadosEmissao, o: { idBeneficiario: string; carteira: string; nossoNumero: string; etapa: EtapaItau; hoje: string; chavePix?: string | null }) {
  const p = d.pagador;
  const fisica = p.tipoPessoa === "FISICA";
  const doc = so(p.cpfCnpj);
  const seuNumero = so(d.seuNumero).slice(-10) || nossoNumeroItau(o.nossoNumero);
  return {
    data: {
      etapa_processo_boleto: o.etapa,
      codigo_canal_operacao: "API",
      beneficiario: { id_beneficiario: o.idBeneficiario },
      dado_boleto: {
        descricao_instrumento_cobranca: o.chavePix ? "boleto_pix" : "boleto",
        tipo_boleto: "a vista",
        codigo_carteira: carteiraItau(o.carteira),
        codigo_especie: "01",
        valor_abatimento: "000",
        data_emissao: o.hoje,
        pagador: {
          pessoa: {
            nome_pessoa: textoItau(p.nome, 50),
            tipo_pessoa: fisica
              ? { codigo_tipo_pessoa: "F", numero_cadastro_pessoa_fisica: doc }
              : { codigo_tipo_pessoa: "J", numero_cadastro_nacional_pessoa_juridica: doc },
          },
          endereco: {
            nome_logradouro: logradouro(p.endereco, p.numero),
            nome_bairro: textoItau(p.bairro, 15),
            nome_cidade: textoItau(p.cidade, 20),
            sigla_UF: (p.uf ?? "").trim().toUpperCase().slice(0, 2),
            numero_CEP: so(p.cep).slice(0, 8),
          },
        },
        dados_individuais_boleto: [{
          numero_nosso_numero: nossoNumeroItau(o.nossoNumero),
          data_vencimento: d.dataVencimento,
          valor_titulo: valorItau(d.valorNominal),
          texto_uso_beneficiario: seuNumero,
          texto_seu_numero: seuNumero,
        }],
        ...(d.multaPercentual && d.multaPercentual > 0
          ? { multa: { codigo_tipo_multa: "02", quantidade_dias_multa: 1, percentual_multa: percentualItau(d.multaPercentual) } }
          : {}),
        ...(d.jurosPercentualMes && d.jurosPercentualMes > 0
          ? { juros: { codigo_tipo_juros: 90, quantidade_dias_juros: 1, percentual_juros: percentualItau(d.jurosPercentualMes) } }
          : {}),
        ...(d.descontoValor && d.descontoValor > 0
          ? { desconto: { codigo_tipo_desconto: "01", descontos: [{ data_desconto: d.dataVencimento, valor_desconto: valorItau(d.descontoValor) }] } }
          : {}),
        // Não aceita pagamento com valor diferente do boleto
        recebimento_divergente: { codigo_tipo_autorizacao: "03" },
        desconto_expresso: false,
      },
      // Bolecode: o QR Pix vai junto (o pagador escolhe boleto ou Pix)
      ...(o.chavePix ? { dados_qrcode: { chave: o.chavePix } } : {}),
    },
  };
}

/** Primeiro valor preenchido entre os nomes (o banco escreve snake_case na v2 e camelCase na listagem) */
function primeiro(o: any, ...nomes: string[]): any {
  for (const n of nomes) {
    const v = o?.[n];
    if (v !== undefined && v !== null && v !== "") return v;
  }
  return null;
}

/** O boleto individual dentro da resposta (emissão ou consulta) */
function boletoDaResposta(json: any): { raiz: any; individual: any } {
  let raiz = json?.data ?? json;
  if (Array.isArray(raiz)) raiz = raiz[0] ?? {};
  const dado = raiz?.dado_boleto ?? raiz?.dadoBoleto ?? raiz ?? {};
  const lista = dado?.dados_individuais_boleto ?? dado?.dadosIndividuaisBoleto;
  const individual = Array.isArray(lista) ? lista[0] ?? {} : dado;
  return { raiz: raiz ?? {}, individual: individual ?? {} };
}

/** Os códigos do boleto na resposta do banco; o que faltar sai do outro (linha ↔ código de barras) */
export function codigosDaRespostaItau(json: any): CodigosBoleto {
  const { raiz, individual } = boletoDaResposta(json);
  let linha = so(primeiro(individual, "numero_linha_digitavel", "linha_digitavel", "numeroLinhaDigitavel", "linhaDigitavel") ?? primeiro(raiz, "linhaDigitavel")) || null;
  let barras = so(primeiro(individual, "codigo_barras", "codigoBarras") ?? primeiro(raiz, "codigoBarras")) || null;
  if (!barras && linha?.length === 47) barras = codigoBarrasDaLinha(linha);
  if (!linha && barras?.length === 44) linha = linhaDoCodigoBarras(barras);
  const nn = so(primeiro(individual, "numero_nosso_numero", "nossoNumero", "numeroNossoNumero") ?? primeiro(raiz, "nossoNumero")) || null;
  const qr = raiz?.dados_qrcode ?? raiz?.dadosQrcode ?? individual?.dados_qrcode ?? null;
  const txid = primeiro(qr, "txid") ?? primeiro(raiz, "txid") ?? primeiro(individual, "txid");
  const pix = primeiro(qr, "emv", "pix_copia_e_cola") ?? primeiro(raiz, "pixCopiaECola", "pix_copia_e_cola") ?? primeiro(individual, "pixCopiaECola", "pix_copia_e_cola");
  return { nossoNumero: nn ? nossoNumeroItau(nn) : null, linhaDigitavel: linha, codigoBarras: barras, pixCopiaECola: pix ? String(pix) : null, txid: txid ? String(txid).slice(0, 35) : null };
}

const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** A situação do boleto como o Itaú escreve, em maiúsculas e sem acento ("EM ABERTO", "PAGA", "BAIXADA") */
export function situacaoDaRespostaItau(json: any): string {
  const { raiz, individual } = boletoDaResposta(json);
  const s = primeiro(individual, "situacao_geral_boleto", "situacaoGeralBoleto", "situacao", "status_vencimento")
    ?? primeiro(raiz, "situacao_geral_boleto", "situacao");
  return s ? semAcento(String(s)).trim().toUpperCase() : "";
}

/**
 * O que a conta faz com a situação do Itaú. Só o que diz que o dinheiro entrou vale como pago: "Aguardando Pagamento" e
 * "emPagamento" ainda são boleto em aberto. O vencido também continua em aberto: no Itaú ele é pago depois do dia, com
 * multa e juros, e a conferência precisa seguir olhando para ele até o pagamento ou a baixa.
 */
export function conferenciaItau(situacao: string): Conferencia {
  const s = situacao.toUpperCase();
  if (!s) return "DESCONHECIDA";
  if (/AGUARD|PENDENTE|EM_?\s?PAGAMENTO|A PAGAR|NAO (FOI )?(PAG|LIQUID)/.test(s)) return "EM_ABERTO";
  if (/\bPAG[OA]\b|LIQUIDAD|PAGAMENTO (EFETUADO|CONFIRMADO|REALIZADO)|BAIXAD[OA] (POR|VIA) (PAGAMENTO|LIQUIDACAO|PIX)/.test(s)) return "PAGO";
  if (/BAIX|CANCEL|EXCLU/.test(s)) return "CANCELADO";
  if (/ABERT|VENCID|A VENCER|REGISTR|EMITID/.test(s)) return "EM_ABERTO";
  return "DESCONHECIDA";
}

/**
 * A conferência da consulta inteira. "Baixada" com um pagamento registrado é boleto pago (o QR Pix, por exemplo, encerra
 * o boleto), não cancelado: senão o dinheiro entrou e a conta seguiria em aberto.
 */
export function conferenciaDaRespostaItau(json: any): Conferencia {
  const c = conferenciaItau(situacaoDaRespostaItau(json));
  return c === "CANCELADO" && listaDePagamentos(json)?.length && (valorRecebidoItau(json) ?? 0) > 0 ? "PAGO" : c;
}

function listaDePagamentos(json: any): any[] | null {
  const { raiz, individual } = boletoDaResposta(json);
  const dado = raiz?.dado_boleto ?? raiz?.dadoBoleto ?? {};
  const lista = dado?.pagamentos_cobranca ?? individual?.pagamentos_cobranca ?? raiz?.pagamentos_cobranca ?? dado?.pagamentosCobranca;
  return Array.isArray(lista) ? lista : null;
}

/** O pagamento informado na consulta: o último lançamento de pagamento */
function pagamentoDaResposta(json: any): any {
  const { raiz, individual } = boletoDaResposta(json);
  const lista = listaDePagamentos(json);
  if (lista?.length) return lista[lista.length - 1];
  return { ...raiz, ...individual };
}

export function valorRecebidoItau(json: any): number | null {
  const p = pagamentoDaResposta(json);
  const v = primeiro(p, "valor_pago_total_cobranca", "valorPagoTotalCobranca", "valor_pago_total", "valorPagoTotal");
  if (v === null) return null;
  const s = String(v);
  // "000000000000300" (centavos), "300.00" ou "1.300,00"
  const n = /^\d+$/.test(s) && s.length >= 15 ? Number(s) / 100 : Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

export function dataPagamentoItau(json: any, reserva: Date): Date {
  const p = pagamentoDaResposta(json);
  const v = primeiro(p, "data_inclusao_pagamento", "dataInclusaoPagamento", "data_pagamento", "dataPagamento", "data_credito", "dataCredito");
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? ""));
  // Meio-dia de Brasília: o dia do pagamento não muda com o fuso
  return m ? new Date(`${m[1]}-${m[2]}-${m[3]}T15:00:00.000Z`) : reserva;
}

/**
 * O que a pessoa colou do e-mail do banco, sem o que vem junto: o nome do campo ("Client ID:", "Secret:", "Bearer"),
 * aspas e quebras de linha no meio. Credencial não tem espaço.
 */
export const semRotulo = (v: string) => v.trim()
  .replace(/^(client[_ -]?id|(client[_ -]?)?secret|token([_ -]tempor[aá]rio)?)\s*[:=]\s*/i, "").replace(/^bearer\s+/i, "").replace(/[\s"'“”]/g, "");

/** A recusa do banco em português, com os campos quando ele manda */
export function textoErroItau(json: any): string {
  const msg = primeiro(json, "mensagem", "message", "detail", "error_description", "title") ?? "";
  const campos: any[] = Array.isArray(json?.campos) ? json.campos : [];
  const detalhe = campos.map((c) => [c?.campo, c?.mensagem].filter(Boolean).join(": ")).filter(Boolean).join("; ");
  const t = [String(msg).trim(), detalhe].filter(Boolean).join(" — ");
  return t.slice(0, 400) || "sem detalhe";
}

// ---- Linha digitável e código de barras (FEBRABAN) ----

export function modulo10(num: string): number {
  let soma = 0, peso = 2;
  for (let i = num.length - 1; i >= 0; i--) {
    let p = Number(num[i]) * peso;
    if (p > 9) p = Math.floor(p / 10) + (p % 10);
    soma += p;
    peso = peso === 2 ? 1 : 2;
  }
  const r = soma % 10;
  return r === 0 ? 0 : 10 - r;
}

/** Código de barras (44) a partir da linha digitável (47) */
export function codigoBarrasDaLinha(linha: string): string | null {
  const l = so(linha);
  if (l.length !== 47) return null;
  return l.slice(0, 4) + l.slice(32, 33) + l.slice(33, 47) + l.slice(4, 9) + l.slice(10, 20) + l.slice(21, 31);
}

/** Linha digitável (47) a partir do código de barras (44) */
export function linhaDoCodigoBarras(barras: string): string | null {
  const b = so(barras);
  if (b.length !== 44) return null;
  const c1 = b.slice(0, 4) + b.slice(19, 24);
  const c2 = b.slice(24, 34);
  const c3 = b.slice(34, 44);
  return `${c1}${modulo10(c1)}${c2}${modulo10(c2)}${c3}${modulo10(c3)}${b[4]}${b.slice(5, 19)}`;
}

/** "34191.09008 00000.120002 ..." */
export function linhaFormatada(linha: string | null | undefined): string {
  const l = so(linha);
  if (l.length !== 47) return l;
  return `${l.slice(0, 5)}.${l.slice(5, 10)} ${l.slice(10, 15)}.${l.slice(15, 21)} ${l.slice(21, 26)}.${l.slice(26, 32)} ${l[32]} ${l.slice(33)}`;
}

/**
 * O dígito do nosso número da carteira (módulo 10). Carteiras 126, 131, 146, 150 e 168: carteira + nosso número; as
 * demais (109 entre elas): agência + conta (sem dígito) + carteira + nosso número.
 */
export function dacNossoNumeroItau(idBeneficiario: string, carteira: string, nossoNumero: string): number {
  const cart = carteiraItau(carteira);
  const nn = nossoNumeroItau(nossoNumero);
  const especiais = ["126", "131", "146", "150", "168"];
  const base = especiais.includes(cart) ? cart + nn : idBeneficiario.slice(0, 4) + idBeneficiario.slice(6, 11) + cart + nn;
  return modulo10(base);
}

// ---- Aviso de pagamento (webhook v3) ----

export interface AvisoItau { nossoNumero: string; idBeneficiario: string | null; data: string | null }

/** Os boletos avisados no corpo do webhook ({ boletos: [...] }) */
export function avisosDoCorpoItau(corpo: any): AvisoItau[] {
  const lista: any[] = Array.isArray(corpo?.boletos) ? corpo.boletos
    : Array.isArray(corpo?.data?.boletos) ? corpo.data.boletos
      : Array.isArray(corpo) ? corpo : corpo ? [corpo] : [];
  const r: AvisoItau[] = [];
  for (const b of lista) {
    const nn = so(b?.numeroNossoNumero ?? b?.numero_nosso_numero ?? b?.nossoNumero);
    if (!nn) continue;
    r.push({ nossoNumero: nossoNumeroItau(nn), idBeneficiario: so(b?.idBeneficiario ?? b?.id_beneficiario) || null, data: b?.dataInclusaoPagamento ?? b?.dataNotificacao ?? null });
  }
  return r;
}

const b64 = (b: Buffer | string) => Buffer.from(b).toString("base64url");

/**
 * O token que o Frivo dá ao Itaú no OAuth2 do aviso (client_credentials): integração + validade, assinado com o
 * segredo do aviso da integração. Não fica gravado: a assinatura prova que fomos nós.
 */
export function assinarTokenAviso(integracaoId: string, segredo: string, expiraEm: number): string {
  const carga = b64(JSON.stringify({ i: integracaoId, e: expiraEm }));
  return `${carga}.${b64(createHmac("sha256", segredo).update(carga).digest())}`;
}

/** A integração do token (sem conferir a assinatura: quem chama busca o segredo e chama tokenAvisoValido) */
export function integracaoDoTokenAviso(token: string): string | null {
  const [carga] = token.split(".");
  try {
    const j = JSON.parse(Buffer.from(carga ?? "", "base64url").toString("utf8"));
    return typeof j?.i === "string" ? j.i : null;
  } catch { return null; }
}

export function tokenAvisoValido(token: string, segredo: string, agora: number = Date.now()): boolean {
  const [carga, assinatura] = token.split(".");
  if (!carga || !assinatura) return false;
  const esperado = Buffer.from(b64(createHmac("sha256", segredo).update(carga).digest()));
  const recebido = Buffer.from(assinatura);
  if (esperado.length !== recebido.length || !timingSafeEqual(esperado, recebido)) return false;
  try {
    const j = JSON.parse(Buffer.from(carga, "base64url").toString("utf8"));
    return typeof j?.e === "number" && j.e > agora;
  } catch { return false; }
}

/** Basic client_id:client_secret do cabeçalho Authorization */
export function credencialBasic(authorization: string | null | undefined): { id: string; segredo: string } | null {
  const m = /^Basic\s+(.+)$/i.exec(authorization ?? "");
  if (!m) return null;
  const t = Buffer.from(m[1], "base64").toString("utf8");
  const i = t.indexOf(":");
  return i > 0 ? { id: t.slice(0, i), segredo: t.slice(i + 1) } : null;
}

/** Comparação de segredos sem vazar o tempo */
export function mesmoSegredo(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Falha antes de o Itaú responder, em português. Só as duas primeiras falam em certificado: são as que barram a conexão
 * antes de o banco ler o pedido (lib/bancos/itau.ts, naoChegou). As outras podem ter chegado: o boleto pode ter saído.
 */
export function textoRedeItau(mensagem: string | null | undefined): string | null {
  const m = String(mensagem ?? "").toLowerCase();
  if (/key values mismatch/.test(m)) return "O certificado e a chave do Itaú não são do mesmo par: envie os dois arquivos do mesmo pedido.";
  if (/alert certificate expired|alert number 45/.test(m)) return "O Itaú recusou o certificado: ele venceu. Envie o novo em Configurações › Integrações bancárias.";
  if (/alert handshake failure|alert number 40|alert certificate required|alert number 116|alert access denied|alert number 49/.test(m)) {
    return "O Itaú recusou o certificado: confira se ele é desta aplicação e se é o par certo de certificado e chave.";
  }
  if (/etimedout|ehostunreach|enetunreach|econnaborted|epipe|eproto|ssl routines/.test(m)) return "Não foi possível falar com o Itaú agora; tente de novo em alguns minutos.";
  return null;
}
/** A conexão caiu sem dizer o motivo: no Testar conexão, o que conferir se repetir */
export const DICA_CONEXAO_ITAU = "Se repetir, confira se o certificado é da mesma aplicação deste Client ID.";

/** O texto do modo teste: o banco validou e não registrou */
export const TEXTO_VALIDACAO_ITAU =
  "Itaú em modo teste: o banco conferiu este boleto e ele está certo, mas não foi registrado. Para emitir de verdade, mude o Itaú para Produção em Integrações bancárias.";
