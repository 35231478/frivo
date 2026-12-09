/**
 * Inter em produção (Cobrança v3): o corpo da emissão, o que se confere antes do banco e as recusas em português.
 * O caso real: PJ, CNPJ de 14 dígitos, CEP 74985-010, endereço "1", Aparecida de Goiânia/GO, multa 2 e juros 1,
 * R$ 5,00 → o banco respondia 400 genérico. A v3 quer multa/mora/desconto com "codigo" (não codigoMulta etc.).
 */
import { describe, expect, it } from "vitest";
import {
  corpoCobrancaInter, problemasDaCobrancaInter, textoErroInter, textoErroDeRede, textoErroAutenticacao,
  problemaDaContaCorrente, tipoPessoaDoDocumento, VALOR_MINIMO_BOLETO_INTER, type DadosCobrancaInter,
  deveRegistrarAvisoNoBanco, faltasParaRegistrarAviso, chaveDoTokenInter, codigosAposEmissao, ESPERAS_APOS_EMISSAO_MS,
} from "@/lib/financeiro/inter-cobranca";

describe("Pix do boleto: a emissão assíncrona da v3", () => {
  const SEM = { nossoNumero: "123", linhaDigitavel: null, codigoBarras: null, pixCopiaECola: null };
  const COM = { nossoNumero: "123", linhaDigitavel: "07790001", codigoBarras: "0779", pixCopiaECola: "00020101PIX" };

  it("a primeira consulta vem sem Pix (caso CR-4489): consulta de novo e guarda o Pix", async () => {
    const respostas = [SEM, COM];
    const esperas: number[] = [];
    const consultar = async () => respostas.shift() ?? COM;
    const r = await codigosAposEmissao(consultar, async (ms) => { esperas.push(ms); });
    expect(r).toEqual(COM);
    expect(esperas).toEqual([1500]); // parou assim que veio tudo
  });

  it("o banco nunca traz o Pix: desiste depois das esperas, guardando o que veio; erro de consulta não derruba", async () => {
    let n = 0;
    const consultar = async () => { n++; if (n === 2) throw new Error("fora do ar"); return SEM; };
    const esperas: number[] = [];
    const r = await codigosAposEmissao(consultar, async (ms) => { esperas.push(ms); });
    expect(r).toEqual(SEM);
    expect(n).toBe(ESPERAS_APOS_EMISSAO_MS.length);
    expect(esperas.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(10_000); // cabe na transação da emissão (45 s)
  });

  it("veio tudo na primeira: não espera nada", async () => {
    const esperas: number[] = [];
    await codigosAposEmissao(async () => COM, async (ms) => { esperas.push(ms); });
    expect(esperas).toEqual([]);
  });
});

describe("Token do banco: um por ambiente e credencial", () => {
  it("trocar Sandbox por Produção ou o Client Secret dá outra chave (não reaproveita o token)", () => {
    const base = { ambiente: "SANDBOX", clientId: "cid", clientSecret: "s1" };
    const a = chaveDoTokenInter("e1", base);
    expect(chaveDoTokenInter("e1", base)).toBe(a);
    expect(chaveDoTokenInter("e1", { ...base, ambiente: "PRODUCAO" })).not.toBe(a);
    expect(chaveDoTokenInter("e1", { ...base, clientSecret: "s2" })).not.toBe(a);
    expect(chaveDoTokenInter("e2", base)).not.toBe(a);
    expect(a).not.toContain("s1");
  });
});

describe("Aviso de pagamento: quando registrar de novo no banco", () => {
  it("trocar ambiente, ligar, credencial ou certificado com a integração ligada registra; desligada, não", () => {
    expect(deveRegistrarAvisoNoBanco({ ambiente: "PRODUCAO" }, true, false)).toBe(true);
    expect(deveRegistrarAvisoNoBanco({ ativo: true }, true, false)).toBe(true);
    expect(deveRegistrarAvisoNoBanco({ clientSecret: "novo" }, true, false)).toBe(true);
    expect(deveRegistrarAvisoNoBanco({ certificado: "PEM" }, true, false)).toBe(true);
    expect(deveRegistrarAvisoNoBanco({ ambiente: "PRODUCAO" }, false, false)).toBe(false);
    expect(deveRegistrarAvisoNoBanco({ ativo: false }, false, false)).toBe(false);
  });
  it("gravar só a chave Pix não chama o banco; girar o segredo sempre tenta (e explica se não der)", () => {
    expect(deveRegistrarAvisoNoBanco({ pixChave: "x" }, true, false)).toBe(false);
    expect(deveRegistrarAvisoNoBanco({ clientSecret: "" }, true, false)).toBe(false);
    expect(deveRegistrarAvisoNoBanco({}, false, true)).toBe(true);
  });
  it("o que falta para registrar vem nomeado", () => {
    expect(faltasParaRegistrarAviso({ ativo: true, clientId: "c", temSecret: true, temCertificado: true, temChave: true })).toEqual([]);
    expect(faltasParaRegistrarAviso({ ativo: false, clientId: null, temSecret: true, temCertificado: false, temChave: true }))
      .toEqual(["a integração está desativada", "faltam o Client ID/Secret", "falta o certificado (.crt/.key)"]);
  });
});

const CASO: DadosCobrancaInter = {
  seuNumero: "939",
  valorNominal: 5,
  dataVencimento: "2026-12-16",
  multaPercentual: 2,
  jurosPercentualMes: 1,
  pagador: {
    nome: "  Cliente Teste  Ltda ", cpfCnpj: "12.345.678/0001-90", tipoPessoa: "FISICA",
    cep: "74985-010", endereco: "1", numero: "", bairro: " ", cidade: "Aparecida de Goiânia", uf: "go",
  },
};

describe("corpo da Cobrança v3", () => {
  it("multa e mora com 'codigo' e 'taxa' (sem os nomes da v2 nem valor: 0)", () => {
    const b = corpoCobrancaInter(CASO) as any;
    expect(b.multa).toEqual({ codigo: "PERCENTUAL", taxa: 2 });
    expect(b.mora).toEqual({ codigo: "TAXAMENSAL", taxa: 1 });
    const json = JSON.stringify(b);
    expect(json).not.toMatch(/codigoMulta|codigoMora|codigoDesconto/);
  });

  it("desconto com 'codigo', valor e dias; sem desconto, sem multa e sem juros os objetos não vão", () => {
    const b = corpoCobrancaInter({ ...CASO, descontoValor: 1.234 }) as any;
    expect(b.desconto).toEqual({ codigo: "VALORFIXODATAINFORMADA", valor: 1.23, quantidadeDias: 0 });
    const sem = corpoCobrancaInter({ ...CASO, multaPercentual: 0, jurosPercentualMes: 0 }) as any;
    expect(sem.multa).toBeUndefined(); expect(sem.mora).toBeUndefined(); expect(sem.desconto).toBeUndefined();
  });

  it("o pagador do caso real: só dígitos no documento e no CEP, UF em maiúscula, vazios fora, PJ pelo CNPJ", () => {
    const b = corpoCobrancaInter(CASO) as any;
    expect(b).toMatchObject({ seuNumero: "939", valorNominal: 5, dataVencimento: "2026-12-16", numDiasAgenda: 0 });
    expect(b.pagador).toEqual({
      cpfCnpj: "12345678000190", tipoPessoa: "JURIDICA", nome: "Cliente Teste Ltda",
      endereco: "1", cidade: "Aparecida de Goiânia", uf: "GO", cep: "74985010",
    });
    expect("numero" in b.pagador).toBe(false);
    expect("bairro" in b.pagador).toBe(false);
  });

  it("tipo de pessoa pelo documento; o cadastro só decide quando o documento não diz", () => {
    expect(tipoPessoaDoDocumento("123.456.789-01", "JURIDICA")).toBe("FISICA");
    expect(tipoPessoaDoDocumento("12345678000190", "FISICA")).toBe("JURIDICA");
    expect(tipoPessoaDoDocumento("123", "FISICA")).toBe("FISICA");
  });
});

describe("antes de chamar o banco", () => {
  const HOJE = "2026-12-09";
  it("o caso real passa (R$ 5,00, vencimento futuro, CEP de 8 dígitos)", () => {
    expect(problemasDaCobrancaInter(CASO, HOJE)).toEqual([]);
  });
  it("valor abaixo de R$ 2,50: diz o campo e o mínimo", () => {
    expect(VALOR_MINIMO_BOLETO_INTER).toBe(2.5);
    const f = problemasDaCobrancaInter({ ...CASO, valorNominal: 1 }, HOJE);
    expect(f).toHaveLength(1);
    expect(f[0]).toMatch(/^Valor: .*mínimo R\$\s2,50/);
    expect(problemasDaCobrancaInter({ ...CASO, valorNominal: 2.5 }, HOJE)).toEqual([]);
  });
  it("vencimento no passado, CEP curto, UF errada, nome longo: cada um com o campo", () => {
    const f = problemasDaCobrancaInter({
      ...CASO, dataVencimento: "2026-12-08",
      pagador: { ...CASO.pagador, cep: "7498-010", uf: "Goiás", nome: "x".repeat(101) },
    }, HOJE);
    expect(f.join(" | ")).toMatch(/Vencimento: a data já passou/);
    expect(f.join(" | ")).toMatch(/CEP do cliente: precisa ter 8 dígitos/);
    expect(f.join(" | ")).toMatch(/UF do cliente/);
    expect(f.join(" | ")).toMatch(/Nome do cliente: tem 101 caracteres; o banco aceita até 100/);
  });
  it("vencimento hoje passa", () => {
    expect(problemasDaCobrancaInter({ ...CASO, dataVencimento: HOJE }, HOJE)).toEqual([]);
  });
});

describe("recusas em português", () => {
  it("as violações do banco: o campo e o motivo de cada uma, em vez do texto genérico", () => {
    const t = textoErroInter({
      title: "Requisição inválida",
      detail: "Verifique se os dados informados estão de acordo com a documentação.",
      violacoes: [
        { propriedade: "pagador.endereco", razao: "tamanho deve ser entre 2 e 100", valor: "1" },
        { propriedade: "multa.codigo", razao: "não deve ser nulo" },
      ],
    });
    expect(t).toBe('Endereço do cliente: tamanho deve ser entre 2 e 100 (enviado: "1"); Multa: não deve ser nulo');
    expect(t).not.toMatch(/Verifique se os dados/);
  });
  it("sem violações: o detail; sem nada: diz que o banco não deu motivo", () => {
    expect(textoErroInter({ title: "Erro", detail: "Cobrança duplicada" })).toBe("Cobrança duplicada");
    expect(textoErroInter(null)).toBe("o banco não disse o motivo");
  });
  it("certificado recusado (unknown ca / alert 48) e 401 na autenticação", () => {
    expect(textoErroDeRede("write EPROTO 4C0B:error:0A000418:SSL routines:ssl3_read_bytes:tlsv1 alert unknown ca:../ssl/record/rec_layer_s3.c:1605:SSL alert number 48"))
      .toMatch(/^O banco recusou o certificado: confira se ele é do mesmo ambiente escolhido/);
    expect(textoErroDeRede("O banco não respondeu em 20 s.")).toBeNull();
    expect(textoErroAutenticacao(401, { title: "Unauthorized" })).toMatch(/^Client ID ou Client Secret não conferem, ou falta permissão na integração do Inter/);
    expect(textoErroAutenticacao(400, { error: "invalid_client" })).toMatch(/^Client ID ou Client Secret não conferem/);
  });
  it("conta corrente salva com um e-mail (preenchimento do navegador): recusa com o caminho", () => {
    expect(problemaDaContaCorrente("fulano@empresa.com.br")).toMatch(/não é um número de conta/);
    expect(problemaDaContaCorrente("123456789")).toBeNull();
    expect(problemaDaContaCorrente("")).toBeNull();
  });
});
