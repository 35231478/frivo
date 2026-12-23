/**
 * NOTAS RECEBIDAS, PR1 — regras puras: o leitor do XML da NFS-e Nacional, o resumo da busca, as janelas de até 31 dias,
 * o aviso do certificado A1, as situações da tela e o corpo do emitente com a busca ligada.
 */
import { describe, expect, it } from "vitest";
import {
  avisoCertificado, ErroXmlRecebido, inicioDaBusca, janelasDeBusca, LABEL_SITUACAO_RECEBIDA, lerNfseNacional, lerResumoNfse,
  serieNumero, TAMANHO_MAX_XML_RECEBIDO,
} from "@/lib/notas-recebidas/regras";
import { CONFIG_BUSCA_RECEBIDAS, corpoEmpresaPlugNotas, type DadosFiscais } from "@/lib/nfse/regras";
import { mensagemDaBusca } from "@/components/fiscal/atualizar-recebidas";
import { CHAVE_EXEMPLO, xmlNfseNacional } from "./helpers/nfse-nacional";

describe("lerNfseNacional", () => {
  it("lê a chave, o número, a série, as datas, os valores, quem emitiu, o tomador e o serviço", () => {
    const n = lerNfseNacional(xmlNfseNacional({ valor: "1850.00", valorLiquido: "1813.00" }));
    expect(n).toMatchObject({
      chave: CHAVE_EXEMPLO, numero: "12", serie: "900", numeroDps: "12", competencia: "2026-12-10",
      valor: 1850, valorLiquido: 1813,
      emitente: { documento: "22123456000155", nome: "Refrigeração Exemplo Ltda" },
      tomadorDocumento: "12345678000190", descricao: "Manutenção preventiva do chiller", ambiente: "HOMOLOGACAO",
    });
    expect(n.dataEmissao.toISOString()).toBe("2026-12-10T17:32:00.000Z");
  });

  it("aceita o XML com prefixo no namespace e sem a assinatura; produção pelo tpAmb", () => {
    const xml = xmlNfseNacional({ tpAmb: "1" })
      .replace(/<Signature[\s\S]*<\/Signature>/, "")
      .replace(/<(\/?)([A-Za-z])/g, "<$1n:$2")
      .replace('<n:NFSe versao="1.02" xmlns=', '<n:NFSe versao="1.02" xmlns:n=')
      .replace("<n:?xml", "<?xml");
    const n = lerNfseNacional(xml);
    expect(n.chave).toBe(CHAVE_EXEMPLO);
    expect(n.ambiente).toBe("PRODUCAO");
  });

  it("recusa o que não é NFS-e nacional, sem chave, sem valor, vazio ou grande demais", () => {
    expect(() => lerNfseNacional("")).toThrow(ErroXmlRecebido);
    expect(() => lerNfseNacional("<nfeProc><NFe /></nfeProc>")).toThrow(/não é de uma NFS-e/);
    expect(() => lerNfseNacional(xmlNfseNacional({ chave: "123" }))).toThrow(/sem a chave/);
    expect(() => lerNfseNacional(xmlNfseNacional().replace(/<vServ>[^<]*<\/vServ>/, ""))).toThrow(/sem o valor/);
    expect(() => lerNfseNacional("<a>".padEnd(TAMANHO_MAX_XML_RECEBIDO + 10, "x"))).toThrow(/grande demais/);
  });
});

describe("lerResumoNfse", () => {
  it("só o id e se está cancelada", () => {
    expect(lerResumoNfse({ id: "abc", situacao: "CONCLUIDO" })).toEqual({ id: "abc", cancelada: false });
    expect(lerResumoNfse({ id: "abc", situacao: "CANCELADO" })).toEqual({ id: "abc", cancelada: true });
    expect(lerResumoNfse({ id: "abc", situacao: "CONCLUIDO", cancelamento: "12/12/2026" })).toEqual({ id: "abc", cancelada: true });
    expect(lerResumoNfse({ situacao: "CONCLUIDO" })).toBeNull();
    expect(lerResumoNfse(null)).toBeNull();
  });
});

describe("janelas da busca", () => {
  it("a primeira busca traz o mês atual e o anterior; as seguintes voltam 3 dias", () => {
    const agora = new Date("2026-12-21T12:00:00-03:00");
    expect(inicioDaBusca(null, agora).toISOString()).toBe("2026-11-01T03:00:00.000Z");
    expect(inicioDaBusca(new Date("2026-12-20T10:00:00Z"), agora).toISOString()).toBe("2026-12-17T10:00:00.000Z");
  });

  it("períodos de até 31 dias, sem buraco nem sobreposição, pelo dia de Brasília", () => {
    expect(janelasDeBusca(new Date("2026-11-01T03:00:00Z"), new Date("2026-12-21T15:00:00Z"))).toEqual([
      { dataInicial: "2026-11-01", dataFinal: "2026-12-01" },
      { dataInicial: "2026-12-02", dataFinal: "2026-12-21" },
    ]);
    // 02:00 UTC ainda é o dia anterior em Brasília
    expect(janelasDeBusca(new Date("2026-12-18T02:00:00Z"), new Date("2026-12-18T02:00:00Z"))).toEqual([{ dataInicial: "2026-12-17", dataFinal: "2026-12-17" }]);
  });
});

describe("aviso do certificado A1", () => {
  const agora = new Date("2026-12-21T12:00:00-03:00");
  it("vencido e sem certificado bloqueiam a busca, com o passo para enviar o novo", () => {
    const v = avisoCertificado({ temCertificado: true, validoAte: new Date("2026-12-20T12:00:00-03:00"), erroBusca: null, agora });
    expect(v).toMatchObject({ tipo: "vencido", titulo: "Certificado A1 vencido em 20/12/2026", bloqueia: true });
    expect(v!.passo).toMatch(/Envie o novo certificado A1 \(\.pfx\) em Dados fiscais/);
    expect(avisoCertificado({ temCertificado: false, validoAte: null, erroBusca: null, agora })).toMatchObject({ tipo: "sem_certificado", bloqueia: true });
  });

  it("recusado pelo PlugNotas na última busca bloqueia; vencendo em até 30 dias só avisa; válido não avisa", () => {
    const valido = new Date("2027-10-01T00:00:00Z");
    expect(avisoCertificado({ temCertificado: true, validoAte: valido, erroBusca: "Certificado digital não encontrado ou inválido", agora }))
      .toMatchObject({ tipo: "recusado", bloqueia: true });
    expect(avisoCertificado({ temCertificado: true, validoAte: valido, erroBusca: "O PlugNotas não respondeu a tempo.", agora })).toBeNull();
    expect(avisoCertificado({ temCertificado: true, validoAte: new Date("2027-01-05T12:00:00-03:00"), erroBusca: null, agora }))
      .toMatchObject({ tipo: "vencendo", titulo: "Certificado A1 vence em 15 dias", bloqueia: false });
  });
});

describe("tela e emitente", () => {
  it("as situações com os nomes do Conta Azul; série-número; a mensagem da busca", () => {
    expect(LABEL_SITUACAO_RECEBIDA).toEqual({ A_INFORMAR: "A informar", IMPORTADA: "Importada automaticamente", VINCULADA: "Vinculada" });
    expect(serieNumero("900", "12")).toBe("900-12");
    expect(serieNumero(null, "12")).toBe("12");
    expect(mensagemDaBusca(0, false)).toBe("Nenhuma nota nova.");
    expect(mensagemDaBusca(1, false)).toBe("1 nota nova.");
    expect(mensagemDaBusca(30, true)).toBe("30 notas novas. As demais entram na próxima atualização.");
  });

  it("o emitente com a busca ligada leva a consulta do ADN como tomador; sem a busca, nada muda no corpo", () => {
    const empresa = { cnpj: "12.345.678/0001-90", nome: "Empresa Exemplo", inscricaoMunicipal: "123", endereco: "Rua A", numero: "1", complemento: null, bairro: "Centro", cidade: "Goiânia", cep: "74000-000" };
    const f: DadosFiscais = { regimeTributario: "SIMPLES_NACIONAL", regimeEspecial: null, incentivoFiscal: false, incentivadorCultural: false, ambiente: "HOMOLOGACAO", codigoMunicipio: "5208707", municipioNome: "Goiânia", municipioUf: "GO" };
    const sem = corpoEmpresaPlugNotas(empresa, f, "cert").nfse.config;
    expect(sem).toEqual({ producao: false, email: { envio: false } });
    const com = corpoEmpresaPlugNotas(empresa, f, "cert", { login: "l", senha: "s" }, { buscaRecebidas: true }).nfse.config;
    expect(com).toEqual({ producao: false, email: { envio: false }, prefeitura: { login: "l", senha: "s" }, ...CONFIG_BUSCA_RECEBIDAS });
    expect(CONFIG_BUSCA_RECEBIDAS).toEqual({ consultaNfseNacional: true, consultaDfe: { prestador: false, tomador: true, intermediario: false } });
  });
});
