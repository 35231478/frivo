/**
 * NF-e de produto (PR3) — a parte pura da emissão: indicador da IE do destinatário, pendências (cliente e emitente)
 * com o atalho para corrigir, frete e desconto rateados em centavos exatos, frete e transportadora opcionais,
 * meio de pagamento, status do resumo do PlugNotas e o corpo do POST /nfe (Simples Nacional: CSOSN; IBS/CBS só no
 * regime regular, no padrão da NFS-e).
 */
import { describe, expect, it } from "vitest";
import {
  aguardandoNfe, corpoNfePlugNotas, dataDoResumo, errosTransporte, instanteDaAutorizacao, icmsSimples, indicadorIe, juntarInformacoes, levaIbsCbsNfe, meioPagamento, nfeViva,
  pendenciasDestinatario, pendenciasEmitenteNfe, ratearPor, rotuloNumeroNfe, statusDoResumo, valoresDaNota,
  type DadosNfe, type DestinatarioNfe, type ItemNfe,
} from "@/lib/nfe/nota-nfe";

const CLIENTE: DestinatarioNfe = {
  id: "cli1", nome: "Escola Técnica Exemplo", cpfCnpj: "11.222.333/0001-81", inscricaoEstadual: null, indicadorInscricaoEstadual: "NAO_CONTRIBUINTE",
  orgaoPublico: false, email: "compras@exemplo.com.br", endereco: "Rua das Palmeiras", numero: "100", complemento: "Bloco B", bairro: "Centro",
  cidade: "Campinas", estado: "sp", cep: "13010-000", codigoCidade: "3509502",
};
const ITEM: ItemNfe = {
  produtoId: "p1", codigo: "12", descricao: "Compressor rotativo 12000 BTU", ncm: "84143011", cest: null, gtin: null, origem: "0",
  unidade: "UN", unidadeTributavel: "UN", quantidade: 2, valorUnitario: 1500, cfop: "5102", csosn: "102", aliquotaCreditoSn: null, cstPis: "49", cstCofins: "49",
  regraId: "r1", ibscbsClassTrib: "000001",
};

describe("destinatário", () => {
  it("indicador da IE: o cadastro manda; sem ele, decide pela IE", () => {
    expect(indicadorIe({ indicadorInscricaoEstadual: "CONTRIBUINTE", inscricaoEstadual: "123" })).toBe(1);
    expect(indicadorIe({ indicadorInscricaoEstadual: "ISENTO", inscricaoEstadual: null })).toBe(2);
    expect(indicadorIe({ indicadorInscricaoEstadual: null, inscricaoEstadual: "ISENTO" })).toBe(2);
    expect(indicadorIe({ indicadorInscricaoEstadual: "NAO_CONTRIBUINTE", inscricaoEstadual: "123" })).toBe(9);
    expect(indicadorIe({ indicadorInscricaoEstadual: null, inscricaoEstadual: "110.042.490.114" })).toBe(1);
    expect(indicadorIe({ indicadorInscricaoEstadual: null, inscricaoEstadual: "" })).toBe(9);
  });
  it("cliente completo: sem pendência", () => {
    expect(pendenciasDestinatario(CLIENTE)).toEqual([]);
  });
  it("o que falta no cliente vem com o atalho para editar o cliente", () => {
    const p = pendenciasDestinatario({ ...CLIENTE, cpfCnpj: "123", bairro: "", cep: "1", indicadorInscricaoEstadual: "CONTRIBUINTE" });
    expect(p.map((x) => x.texto)).toEqual([
      "CPF/CNPJ do cliente inválido: confira os dígitos.",
      "Endereço do cliente: bairro, CEP.",
      "O cliente é contribuinte do ICMS, mas está sem inscrição estadual.",
    ]);
    expect(p.every((x) => x.link === "/clientes/cli1/editar" && x.rotuloLink === "Editar o cliente")).toBe(true);
  });
  it("endereço completo mas sem código IBGE: pede para conferir CEP e cidade", () => {
    expect(pendenciasDestinatario({ ...CLIENTE, codigoCidade: null })[0].texto).toMatch(/código IBGE da cidade do cliente \(Campinas\/SP\)/);
  });
});

describe("emitente", () => {
  const OK = { status: "ATIVO", cnpj: "12345678000190", regime: "SIMPLES_NACIONAL", inscricaoEstadual: "123456789", uf: "SP", certificadoValidoAte: new Date("2030-01-01"), tokenDisponivel: true };
  it("pronto: sem pendência", () => expect(pendenciasEmitenteNfe(OK)).toEqual([]));
  it("sem IE, fora do Simples, certificado vencido, sem token: cada um com o motivo", () => {
    const p = pendenciasEmitenteNfe({ ...OK, inscricaoEstadual: null, regime: "LUCRO_PRESUMIDO", certificadoValidoAte: new Date("2020-01-01"), tokenDisponivel: false }, new Date("2026-12-22"));
    expect(p.map((x) => x.texto)).toEqual([
      "A NF-e de produto sai só para o Simples Nacional.",
      "A empresa está sem inscrição estadual: a NF-e de produto exige.",
      "O certificado digital venceu: envie o novo em Dados fiscais.",
      "A emissão de NF-e não está ligada. Fale com o suporte do Frivo.",
    ]);
  });
});

describe("valores", () => {
  it("frete e desconto rateados pelo valor dos itens, somando exatamente", () => {
    const v = valoresDaNota([{ quantidade: 1, valorUnitario: 100 }, { quantidade: 1, valorUnitario: 200 }, { quantidade: 3, valorUnitario: 33.33 }], 10, 7.77);
    expect(v.valorProdutos).toBe(399.99);
    expect(v.itens.reduce((s, i) => s + Math.round(i.valorFrete * 100), 0)).toBe(1000);
    expect(v.itens.reduce((s, i) => s + Math.round(i.valorDesconto * 100), 0)).toBe(777);
    expect(v.valorTotal).toBe(402.22);
  });
  it("desconto maior que os produtos fica no total dos produtos; frete não tem teto", () => {
    const v = valoresDaNota([{ quantidade: 1, valorUnitario: 50 }], 500, 80);
    expect(v).toMatchObject({ valorDesconto: 50, valorFrete: 500, valorTotal: 500 });
  });
  it("ratearPor: sobra vai para as maiores frações; sem peso vai tudo no primeiro", () => {
    expect(ratearPor([1, 1, 1], 0.1)).toEqual([0.04, 0.03, 0.03]);
    expect(ratearPor([0, 0], 5)).toEqual([5, 0]);
    expect(ratearPor([10], 0)).toEqual([0]);
  });
});

describe("frete e transportadora (opcionais)", () => {
  it("sem frete e sem transportadora: nada a corrigir", () => expect(errosTransporte({ modalidadeFrete: 9 }, 0)).toEqual([]));
  it("valor de frete sem dizer quem paga, transportadora sem nome, UF e documento inválidos", () => {
    expect(errosTransporte({ modalidadeFrete: 9, transpCpfCnpj: "11111111111111", transpUf: "São Paulo" }, 20)).toEqual([
      "Com valor de frete, escolha quem paga o frete.",
      "CPF/CNPJ da transportadora inválido: confira os dígitos.",
      "Informe o nome da transportadora.",
      "UF da transportadora: duas letras.",
    ]);
  });
});

describe("pagamento e status", () => {
  it("meio pela forma da receita; remessa e devolução vão sem pagamento", () => {
    expect(meioPagamento("PIX", "VENDA")).toEqual({ meio: "17" });
    expect(meioPagamento("BOLETO", "VENDA")).toEqual({ meio: "15" });
    expect(meioPagamento(null, "VENDA")).toEqual({ meio: "99", descricaoMeio: "A combinar" });
    expect(meioPagamento("PIX", "REMESSA")).toEqual({ meio: "90" });
  });
  it("status do resumo; vazio = sem resposta", () => {
    expect(statusDoResumo({ status: "CONCLUIDO" })).toBe("CONCLUIDO");
    expect(statusDoResumo({ status: "rejeitado" })).toBe("REJEITADO");
    expect(statusDoResumo({ status: "DENEGADO" })).toBe("DENEGADO");
    expect(statusDoResumo({ status: "EM_PROCESSAMENTO" })).toBe("PROCESSANDO");
    expect(statusDoResumo(null)).toBeNull();
    expect(aguardandoNfe("ENVIANDO") && aguardandoNfe("PROCESSANDO") && !aguardandoNfe("CONCLUIDO")).toBe(true);
    expect(nfeViva("CONCLUIDO") && !nfeViva("REJEITADO") && !nfeViva("CANCELADO")).toBe(true);
  });
  it("data do resumo em dd/mm/aaaa ou ISO; inválida = null", () => {
    expect(dataDoResumo("29/10/2026 10:00:00")?.toISOString().slice(0, 10)).toBe("2026-10-29");
    expect(dataDoResumo("2026-10-29T13:00:00Z")?.toISOString().slice(0, 10)).toBe("2026-10-29");
    expect(dataDoResumo("ontem")).toBeNull();
  });
  it("rótulo do número", () => expect(rotuloNumeroNfe(1, 123)).toBe("Série 001, nº 000.000.123"));
});

describe("ICMS do Simples e informações complementares", () => {
  it("CSOSN 101 leva o crédito sobre o valor da operação; 900 vai com alíquota 0; os outros só origem e CSOSN", () => {
    expect(icmsSimples({ origem: "0", csosn: "101", aliquotaCreditoSn: 2.56 }, 1234.5)).toEqual({ origem: "0", cst: "101", creditoSimplesNacional: { percentual: 2.56, valor: 31.6 } });
    expect(icmsSimples({ origem: "1", csosn: "900", aliquotaCreditoSn: null }, 100)).toEqual({ origem: "1", cst: "900", aliquota: 0 });
    expect(icmsSimples({ origem: "0", csosn: "102", aliquotaCreditoSn: 3 }, 100)).toEqual({ origem: "0", cst: "102" });
  });
  it("junta o texto da tela (ou da natureza) com as observações das regras, sem repetir", () => {
    expect(juntarInformacoes(" Pedido 12 ", ["Documento emitido por ME ou EPP optante pelo Simples Nacional.", null, "Documento emitido por ME ou EPP optante pelo Simples Nacional."]))
      .toBe("Pedido 12 Documento emitido por ME ou EPP optante pelo Simples Nacional.");
    expect(juntarInformacoes(null, [])).toBeNull();
  });
});

describe("corpo do POST /nfe", () => {
  const dados = (extra: Partial<DadosNfe> = {}): DadosNfe => ({
    id: "nota1", emitenteCnpj: "12.345.678/0001-90", naturezaNome: "Venda de mercadoria a não contribuinte", tipoNatureza: "VENDA",
    finalidade: 1, consumidorFinal: true, serie: 1, numero: 57, destinatario: CLIENTE, itens: [ITEM],
    valores: valoresDaNota([ITEM], 0, 0), transporte: { modalidadeFrete: 9 }, formaPagamento: "BOLETO",
    informacoesComplementares: null, ibscbsRegimeRegular: false, ...extra,
  });
  it("Simples Nacional: CSOSN no ICMS, série e número nossos, sem grupo IBS/CBS", () => {
    const c = corpoNfePlugNotas(dados());
    expect(c).toMatchObject({
      idIntegracao: "nota1", serie: 1, numero: "57", finalidade: "1", saida: true, consumidorFinal: true,
      emitente: { cpfCnpj: "12345678000190" },
      destinatario: { cpfCnpj: "11222333000181", razaoSocial: "Escola Técnica Exemplo", indicadorInscricaoEstadual: 9,
        endereco: { tipoLogradouro: "Rua", logradouro: "das Palmeiras", codigoCidade: "3509502", estado: "SP", cep: "13010000", codigoPais: "1058" } },
      transporte: { modalidadeFrete: "9" },
      pagamentos: [{ meio: "15", valor: 3000 }],
    });
    expect(c.destinatario).not.toHaveProperty("inscricaoEstadual");
    expect(c.itens[0]).toMatchObject({ ncm: "84143011", cfop: "5102", codigoBarras: "SEM GTIN", valor: 3000,
      tributos: { icms: { origem: "0", cst: "102" }, pis: { cst: "49" }, cofins: { cst: "49" } } });
    expect(c.itens[0].tributos).not.toHaveProperty("ibscbs");
    expect(c.itens[0]).not.toHaveProperty("valorFrete");
  });
  it("regime regular com classificação: grupo IBS/CBS no item (CST = 3 primeiros dígitos)", () => {
    expect(levaIbsCbsNfe(true, "000001")).toBe(true);
    expect(levaIbsCbsNfe(true, "0001")).toBe(false);
    expect(levaIbsCbsNfe(false, "000001")).toBe(false);
    expect(corpoNfePlugNotas(dados({ ibscbsRegimeRegular: true })).itens[0].tributos).toMatchObject({ ibscbs: { cst: "000", classificacao: "000001" } });
  });
  it("contribuinte leva a IE; transportadora e volumes quando informados; remessa sem pagamento", () => {
    const c = corpoNfePlugNotas(dados({
      destinatario: { ...CLIENTE, indicadorInscricaoEstadual: "CONTRIBUINTE", inscricaoEstadual: "244.123.456.111" },
      tipoNatureza: "REMESSA",
      transporte: { modalidadeFrete: 0, transpNome: "Transportes Exemplo", transpCpfCnpj: "11.222.333/0001-81", transpUf: "sp", volumesQuantidade: 2, pesoBruto: 30.5 },
      valores: valoresDaNota([ITEM], 45, 0),
      informacoesComplementares: "  Pedido 778  ",
    }));
    expect(c.destinatario).toMatchObject({ indicadorInscricaoEstadual: 1, inscricaoEstadual: "244123456111" });
    expect(c.transporte).toEqual({ modalidadeFrete: "0", transportador: { cnpj: "11222333000181", nome: "Transportes Exemplo", endereco: { uf: "SP" } }, volumes: [{ quantidade: 2, pesoBruto: 30.5 }] });
    expect(c.itens[0]).toMatchObject({ valorFrete: 45 });
    expect(c.pagamentos).toEqual([{ meio: "90", valor: 0 }]);
    expect(c.informacoesComplementares).toBe("Pedido 778");
  });

  it("caçada NF-e N-4: o instante da autorização nunca estica o prazo de cancelamento", async () => {
    const { podeCancelarNfe } = await import("@/lib/nfe/nota-nfe");
    // só a data, consultada no mesmo dia (logo depois da autorização): vale a consulta
    const consulta = new Date("2026-12-22T04:00:00Z"); // 01:00 em Brasília
    const a = instanteDaAutorizacao("22/12/2026", consulta);
    expect(a.toISOString()).toBe("2026-12-22T04:00:00.000Z");
    // antes, o meio-dia (15:00Z) deixava cancelar até 23/12 15:00Z, 11 h além das 24 h reais
    const nota = { status: "CONCLUIDO", cancelamentoStatus: null, autorizadaEm: a, correcoes: [] } as never;
    expect(podeCancelarNfe(nota, new Date("2026-12-23T10:00:00Z")).ok).toBe(false);
    expect(podeCancelarNfe(nota, new Date("2026-12-23T03:00:00Z")).ok).toBe(true);
    // só a data, consultada noutro dia: o início do dia em Brasília (nunca passa do prazo)
    expect(instanteDaAutorizacao("22/12/2026", new Date("2026-12-24T12:00:00Z")).toISOString()).toBe("2026-12-22T03:00:00.000Z");
    // com a hora: a hora de Brasília
    expect(instanteDaAutorizacao("22/12/2026 14:30:00", consulta).toISOString()).toBe("2026-12-22T17:30:00.000Z");
    expect(instanteDaAutorizacao("2026-12-22T13:00:00Z", consulta).toISOString()).toBe("2026-12-22T13:00:00.000Z");
    expect(instanteDaAutorizacao(undefined, consulta)).toBe(consulta);
  });
});
