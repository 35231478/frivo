/**
 * Regras puras do Itaú (lib/bancos/itau-regras.ts), conferidas com os exemplos da documentação oficial
 * (docs/boletos/itau/README.md): beneficiário, id do boleto, valores, corpo da emissão, linha ↔ código de barras,
 * leitura da situação, aviso de pagamento e o token do nosso OAuth2.
 */
import { lerRespostaDoCertificado } from "@/lib/bancos/itau-api";
import { describe, expect, it } from "vitest";
import {
  assinarTokenAviso, avisosDoCorpoItau, codigoBarrasDaLinha, codigosDaRespostaItau, conferenciaItau, corpoEmissaoItau, credencialBasic,
  dacNossoNumeroItau, dataPagamentoItau, idBeneficiarioItau, idBoletoItau, integracaoDoTokenAviso, linhaDoCodigoBarras, linhaFormatada,
  partesDoIdBoletoItau, percentualItau, semRotulo, situacaoDaRespostaItau, tokenAvisoValido, valorItau, valorRecebidoItau,
} from "@/lib/bancos/itau-regras";
import { faltasDoItau } from "@/lib/bancos/registro";
import { textoRedeItau } from "@/lib/bancos/itau-regras";
import { barrasIntercalado25 } from "@/lib/bancos/itau-pdf";
import { descontoDoCombinado, instrucoesDoCombinado, textoDoCombinado } from "@/lib/bancos/itau-combinado";

// O exemplo do guia do webhook: beneficiário 150000572639 (agência 1500, conta 57263-9), carteira 157
const BARRAS = "34191942700000300001570000796551500572639000";
const LINHA = "34191570070079655150505726390007194270000030000";

describe("Itaú: falha de conexão em português", () => {
  it("certificado recusado, par trocado e rede; o que pode ter chegado nunca fala em certificado", () => {
    expect(textoRedeItau("error:05800074:x509 certificate routines::key values mismatch")).toMatch(/não são do mesmo par/);
    expect(textoRedeItau("SSL routines:ssl3_read_bytes:sslv3 alert certificate expired:SSL alert number 45")).toMatch(/ele venceu/);
    expect(textoRedeItau("write EPROTO SSL routines:ssl3_read_bytes:sslv3 alert handshake failure:SSL alert number 40")).toMatch(/^O Itaú recusou o certificado/);
    for (const m of ["connect ETIMEDOUT 10.0.0.1:443", "write EPIPE", "write EPROTO SSL routines::wrong version number"]) {
      expect(textoRedeItau(m), m).toMatch(/^Não foi possível falar com o Itaú agora/);
      expect(textoRedeItau(m), m).not.toMatch(/certificado/i);
    }
    expect([textoRedeItau("O Itaú não respondeu em 20 s."), textoRedeItau("read ECONNRESET"), textoRedeItau(null)]).toEqual([null, null, null]);
  });
});

describe("beneficiário e identificador do boleto", () => {
  it("agência 4 + 00 + conta 5 + dígito, como no guia; fora do formato = null", () => {
    expect(idBeneficiarioItau("1500", "572639")).toBe("150000572639");
    expect(idBeneficiarioItau("815", "153153")).toBe("081500153153");
    expect(idBeneficiarioItau("15000", "572639")).toBeNull();
    expect(idBeneficiarioItau("1500", "1234567")).toBeNull();
  });
  it("id do boleto = beneficiário + carteira + nosso número (o exemplo da coleção: 81610015315310920000002)", () => {
    expect(idBoletoItau("816100153153", "109", "20000002")).toBe("81610015315310920000002");
    expect(partesDoIdBoletoItau("81610015315310920000002")).toEqual({ idBeneficiario: "816100153153", carteira: "109", nossoNumero: "20000002" });
    expect(partesDoIdBoletoItau("cs-123")).toBeNull();
  });
  it("faltas do Itaú: agência com mais de 4 números e conta fora de 5 + dígito", () => {
    const base = { clientId: "id", temSecret: true, temCertificado: true, temChave: true, carteira: "109" };
    expect(faltasDoItau({ ...base, agencia: "1500", conta: "572639" })).toEqual([]);
    expect(faltasDoItau({ ...base, agencia: "15000", conta: "5726391" })).toEqual(["agência com até 4 números", "conta com até 5 números e o dígito"]);
  });
  it("dígito do nosso número (módulo 10 de agência, conta, carteira e nosso número) = o que está no código de barras do exemplo", () => {
    // Campo livre do Itaú: carteira (3) + nosso número (8) + dígito (1) + agência (4) + conta (5) + dígito (1) + 000
    expect(BARRAS.slice(19, 31)).toBe("157000079655");
    expect(dacNossoNumeroItau("150000572639", "157", "00007965")).toBe(Number(BARRAS[30]));
  });
});

describe("valores e corpo da emissão no formato da coleção", () => {
  it("valor em centavos com 17 números; percentual com 5 casas em 12", () => {
    expect(valorItau(50)).toBe("00000000000005000");
    expect(valorItau(1234.56)).toBe("00000000000123456");
    expect(percentualItau(1)).toBe("000000100000");
    expect(percentualItau(2)).toBe("000000200000");
  });
  it("corpo: etapa, beneficiário, carteira, pagador, nosso número, multa, juros; seu número com até 10", () => {
    const corpo = corpoEmissaoItau({
      seuNumero: "000000000001234", valorNominal: 700, dataVencimento: "2026-12-20", multaPercentual: 2, jurosPercentualMes: 1,
      pagador: { nome: "Hospital", cpfCnpj: "11.222.333/0001-81", tipoPessoa: "JURIDICA", cep: "74000-000", endereco: "Rua 1", numero: "10", bairro: "Centro", cidade: "Goiânia", uf: "go" },
    }, { idBeneficiario: "150000572639", carteira: "109", nossoNumero: "7", etapa: "validacao", hoje: "2026-12-17" });
    expect(corpo.data).toMatchObject({
      etapa_processo_boleto: "validacao", codigo_canal_operacao: "API", beneficiario: { id_beneficiario: "150000572639" },
      dado_boleto: {
        codigo_carteira: "109", codigo_especie: "01", data_emissao: "2026-12-17",
        pagador: {
          pessoa: { nome_pessoa: "Hospital", tipo_pessoa: { codigo_tipo_pessoa: "J", numero_cadastro_nacional_pessoa_juridica: "11222333000181" } },
          endereco: { nome_logradouro: "Rua 1, 10", nome_bairro: "Centro", nome_cidade: "Goiânia", sigla_UF: "GO", numero_CEP: "74000000" },
        },
        dados_individuais_boleto: [{ numero_nosso_numero: "00000007", data_vencimento: "2026-12-20", valor_titulo: "00000000000070000", texto_seu_numero: "0000001234" }],
        multa: { codigo_tipo_multa: "02", percentual_multa: "000000200000" },
        juros: { codigo_tipo_juros: 90, percentual_juros: "000000100000" },
      },
    });
  });
  it("sem multa e juros, os blocos não vão; pessoa física com CPF", () => {
    const corpo = corpoEmissaoItau({ seuNumero: "1", valorNominal: 10, dataVencimento: "2026-12-20", pagador: { nome: "Ana", cpfCnpj: "123.456.789-09", tipoPessoa: "FISICA" } },
      { idBeneficiario: "150000572639", carteira: "109", nossoNumero: "1", etapa: "efetivacao", hoje: "2026-12-17" });
    expect(corpo.data.etapa_processo_boleto).toBe("efetivacao");
    expect(corpo.data.dado_boleto).not.toHaveProperty("multa");
    expect(corpo.data.dado_boleto).not.toHaveProperty("juros");
    expect(corpo.data.dado_boleto.pagador.pessoa.tipo_pessoa).toEqual({ codigo_tipo_pessoa: "F", numero_cadastro_pessoa_fisica: "12345678909" });
  });
});

describe("linha digitável e código de barras", () => {
  it("o exemplo oficial vai e volta", () => {
    expect(linhaDoCodigoBarras(BARRAS)).toBe(LINHA);
    expect(codigoBarrasDaLinha(LINHA)).toBe(BARRAS);
    expect(linhaFormatada(LINHA)).toBe("34191.57007 00796.551505 05726.390007 1 94270000030000");
  });
  it("a resposta só com um dos dois completa o outro; nosso número com 8; Pix do bolecode quando vem", () => {
    expect(codigosDaRespostaItau({ data: { dado_boleto: { dados_individuais_boleto: [{ numero_nosso_numero: "7965", codigo_barras: BARRAS }] }, dados_qrcode: { emv: "000201pix" } } }))
      .toEqual({ nossoNumero: "00007965", linhaDigitavel: LINHA, codigoBarras: BARRAS, pixCopiaECola: "000201pix" });
    expect(codigosDaRespostaItau({ data: [{ dado_boleto: { dados_individuais_boleto: [{ numero_linha_digitavel: LINHA }] } }] }).codigoBarras).toBe(BARRAS);
    expect(codigosDaRespostaItau({})).toEqual({ nossoNumero: null, linhaDigitavel: null, codigoBarras: null, pixCopiaECola: null });
  });
  it("intercalado 2 de 5: 44 números = 405 módulos (início 4, 22 pares de 18, fim 5)", () => {
    expect(barrasIntercalado25(BARRAS).reduce((s, [, w]) => s + w, 0)).toBe(405);
  });
});

describe("leitura da consulta", () => {
  const consulta = (situacao: string, pagamentos?: unknown[]) => ({
    data: [{ dado_boleto: { dados_individuais_boleto: [{ situacao_geral_boleto: situacao, codigo_barras: BARRAS }], ...(pagamentos ? { pagamentos_cobranca: pagamentos } : {}) } }],
  });
  it("situação por palavra, sem acento", () => {
    expect(situacaoDaRespostaItau(consulta("Em Aberto"))).toBe("EM ABERTO");
    expect(["Em Aberto", "Paga", "Liquidada", "Baixada", "Vencida", ""].map((s) => conferenciaItau(situacaoDaRespostaItau(consulta(s)))))
      .toEqual(["EM_ABERTO", "PAGO", "PAGO", "CANCELADO", "EM_ABERTO", "DESCONHECIDA"]);
  });
  it("só dinheiro que entrou é pago: aguardando, em pagamento e não pago seguem em aberto", () => {
    const lida = (s: string) => conferenciaItau(situacaoDaRespostaItau({ data: [{ dado_boleto: { dados_individuais_boleto: [{ situacao_geral_boleto: s }] } }] }));
    expect(["aberto", "emPagamento", "pago", "cancelado"].map(lida)).toEqual(["EM_ABERTO", "EM_ABERTO", "PAGO", "CANCELADO"]);
    expect(["Aguardando Pagamento", "Em pagamento", "EM_PAGAMENTO", "Não pago", "Não liquidado", "A pagar", "Vencido"].map(lida)).toEqual(Array(7).fill("EM_ABERTO"));
    expect(["Pagamento efetuado", "Baixado por liquidação", "Liquidado"].map(lida)).toEqual(["PAGO", "PAGO", "PAGO"]);
    // Situação que ninguém documentou: nada muda na conta
    expect(["Pagamento devolvido", "Em análise"].map(lida)).toEqual(["DESCONHECIDA", "DESCONHECIDA"]);
  });
  it("o que vem colado do e-mail: rótulo, Bearer, aspas e quebra de linha saem; a credencial fica igual", () => {
    expect(["  abc-123 ", "Client ID: abc-123", "client_id=abc-123", "Secret: abc-123", "Client Secret: abc-123", "Bearer abc-123", "Token temporário: Bearer abc-\n123", "\"abc-123\""].map(semRotulo)).toEqual(Array(8).fill("abc-123"));
    expect(semRotulo("eyJhbGciOi.J9_-x/y+z==")).toBe("eyJhbGciOi.J9_-x/y+z==");
    expect(semRotulo("secretaria-01")).toBe("secretaria-01");
  });
  it("a resposta do certificado em texto (guia) e em JSON; só com o certificado, sem segredo; sem certificado, recusa", () => {
    const pem = "-----BEGIN CERTIFICATE-----\nQUJD\n-----END CERTIFICATE-----";
    const certo = { clientSecret: "s-9", certificado: `${pem}\n` };
    for (const r of [`Secret: s-9\n${pem}\n`, `s-9\r\n${pem}`, `${pem}\nSecret: s-9`, { secret: "s-9", certificado: pem }, { data: { client_secret: "s-9", crt: `${pem}\n` } }, { conteudo: `Secret: s-9\n${pem}` }, `Secret: s-9\\n${pem.replace(/\n/g, "\\n")}`]) {
      expect(lerRespostaDoCertificado(r)).toEqual(certo);
    }
    expect(lerRespostaDoCertificado({ certificado: pem })).toEqual({ clientSecret: null, certificado: `${pem}\n` });
    for (const r of ["", null, { mensagem: "ok" }, "Secret: s-9"]) expect(() => lerRespostaDoCertificado(r)).toThrow("não trouxe o certificado");
  });
  it("valor pago e dia do pagamento do último lançamento; sem pagamento, a data de reserva", () => {
    const c = consulta("Paga", [{ valor_pago_total_cobranca: "707.00", data_inclusao_pagamento: "2026-12-18" }]);
    expect(valorRecebidoItau(c)).toBe(707);
    expect(dataPagamentoItau(c, new Date(0)).toISOString()).toBe("2026-12-18T15:00:00.000Z");
    expect(valorRecebidoItau(consulta("Paga", [{ valor_pago_total_cobranca: "000000000070700" }]))).toBe(707);
    const reserva = new Date("2026-12-19T10:00:00Z");
    expect(dataPagamentoItau(consulta("Em Aberto"), reserva)).toBe(reserva);
  });
});

describe("aviso de pagamento e o nosso OAuth2", () => {
  it("o corpo do exemplo oficial vira nosso número com 8, beneficiário e data", () => {
    expect(avisosDoCorpoItau({ boletos: [{ numeroNossoNumero: "00007965", idBeneficiario: "150000572639", dataInclusaoPagamento: "2022-06-21" }, { semNumero: true }] }))
      .toEqual([{ nossoNumero: "00007965", idBeneficiario: "150000572639", data: "2022-06-21" }]);
    expect(avisosDoCorpoItau(null)).toEqual([]);
  });
  it("token assinado: vale com o segredo certo e no prazo; outro segredo, adulterado ou vencido, não", () => {
    const t = assinarTokenAviso("integ-1", "segredo", 2_000);
    expect(integracaoDoTokenAviso(t)).toBe("integ-1");
    expect(tokenAvisoValido(t, "segredo", 1_000)).toBe(true);
    expect(tokenAvisoValido(t, "outro", 1_000)).toBe(false);
    expect(tokenAvisoValido(t, "segredo", 3_000)).toBe(false);
    const [carga, ass] = t.split(".");
    const falsa = Buffer.from(JSON.stringify({ i: "integ-2", e: 9e15 })).toString("base64url");
    expect(tokenAvisoValido(`${falsa}.${ass}`, "segredo", 1_000)).toBe(false);
    expect(tokenAvisoValido(carga, "segredo", 1_000)).toBe(false);
  });
  it("Basic client_id:client_secret", () => {
    expect(credencialBasic(`Basic ${Buffer.from("integ-1:s:e:g").toString("base64")}`)).toEqual({ id: "integ-1", segredo: "s:e:g" });
    expect(credencialBasic("Bearer x")).toBeNull();
  });
});

describe("Itaú: o combinado na emissão (evento, PDF e baixa)", () => {
  it("multa, juros, desconto e mensagem vão e voltam; nada combinado = nada a mais no evento", () => {
    const t = textoDoCombinado({ multaPercentual: 2, jurosPercentualMes: 1, descontoValor: 1220.5, vencimento: "2027-04-10", mensagem: "Parcela 2/3\nPagar | na loja" });
    const detalhe = `Itaú · vence 10/04/2027${t}`.replace(/\u00a0/g, " ");
    expect(instrucoesDoCombinado(detalhe)).toEqual(["Após o vencimento, multa de 2,00% e juros de 1,00% ao mês.", "Desconto de R$ 1.220,50 até 10/04/2027.", "Parcela 2/3", "Pagar", "na loja"]);
    expect([descontoDoCombinado(detalhe), descontoDoCombinado(`Itaú${t}`)]).toEqual([1220.5, 1220.5]);
    expect(textoDoCombinado({ multaPercentual: 0, jurosPercentualMes: 0, vencimento: "2027-04-10" })).toBe("");
    expect([instrucoesDoCombinado("Itaú · vence 10/04/2027"), instrucoesDoCombinado(null), descontoDoCombinado(null)]).toEqual([[], [], 0]);
    expect(textoDoCombinado({ jurosPercentualMes: 1, vencimento: "2027-04-10" })).toBe(" | Após o vencimento, juros de 1,00% ao mês.");
  });
  it("a mensagem da pessoa não vale como desconto", () => {
    expect(descontoDoCombinado(`Itaú${textoDoCombinado({ vencimento: "2027-04-10", mensagem: "Desconto de R$ 50,00 até 01/04/2027." })}`)).toBe(0);
  });
});
