/**
 * IMPORTAÇÕES — as regras puras da fila: as abas, os grupos por data (dia de Brasília, semana de segunda), a regra de
 * automação da conciliação que casa com o documento, o lançamento inicial e o motivo de não lançar.
 */
import { describe, expect, it } from "vitest";
import {
  abaValida, agruparPorData, mensagemVaiParaFila, dadosIniciais, grupoDaData, motivoNaoLancar, regraQueCasa, situacaoDaAba, textoDuplicada, tituloDoDocumento,
  type RegraFila,
} from "@/lib/importacoes/fila";
import { textoCriadas } from "@/lib/importacoes/fila";
import { ladoDoDocumento, observacaoDaConta, paginaDoLancamento, receitaDaDespesa, semRepetidos, situacaoDoDocumento } from "@/lib/importacoes/lancamentos";
import { sanearLancamentosIa } from "@/lib/importacoes/ler-lancamentos-ia";
import type { LeituraDocumento } from "@/lib/financeiro/documento-despesa";

const leitura = (o: Partial<LeituraDocumento> = {}) => ({
  origem: "ia", tipo: "BOLETO", fornecedorDocumento: "11.444.777/0001-61", fornecedorNome: "NUVEMCONTA Sistemas Ltda", numeroDocumento: "88231",
  dataEmissao: "2026-12-13", valor: 412.9, vencimento: "2026-12-16", parcelas: [], linhaDigitavel: null, codigoBarras: null, chaveNfe: null,
  destinatarioDocumento: null, fornecedorTelefone: null, fornecedorEmail: null, fornecedorEndereco: null, duvidosos: [], ...o,
}) as LeituraDocumento;
const quem = (o: Partial<LeituraDocumento> = {}) => { const l = leitura(o); return { nome: l.fornecedorNome, documento: l.fornecedorDocumento }; };
const doisLados = (o: Partial<LeituraDocumento> = {}) => { const despesa = leitura(o); return { despesa, receita: receitaDaDespesa(despesa) }; };
const regra = (o: Partial<RegraFila>): RegraFila => ({ id: "r", tipo: "DESPESA", texto: "", descricao: null, categoriaId: "cat", contraparteId: null, centroCustoId: null, ativo: true, ...o });

describe("Importações: as regras da fila", () => {
  it("as abas: só as conhecidas; o resto cai em Pendentes", () => {
    expect([abaValida("lancados"), abaValida("descartados"), abaValida("x"), abaValida(null)]).toEqual(["lancados", "descartados", "pendentes", "pendentes"]);
    expect(["pendentes", "lancados", "descartados"].map((a) => situacaoDaAba(a as never))).toEqual(["PENDENTE", "LANCADO", "DESCARTADO"]);
  });

  it("os grupos por data: o dia de Brasília e a semana começando na segunda", () => {
    // Quarta, 23/12/2026, 10h em Brasília
    const agora = new Date("2026-12-23T13:00:00Z");
    expect(grupoDaData(new Date("2026-12-23T03:30:00Z"), agora)).toBe("Hoje"); // 00h30 de Brasília
    expect(grupoDaData(new Date("2026-12-23T02:30:00Z"), agora)).toBe("Esta semana"); // 23h30 de terça
    expect(grupoDaData(new Date("2026-12-21T12:00:00Z"), agora)).toBe("Esta semana"); // segunda
    expect(grupoDaData(new Date("2026-12-20T12:00:00Z"), agora)).toBe("Semana passada"); // domingo
    expect(grupoDaData(new Date("2026-12-14T12:00:00Z"), agora)).toBe("Semana passada");
    expect(grupoDaData(new Date("2026-12-13T12:00:00Z"), agora)).toBe("Mais antigos");
    const g = agruparPorData([
      { id: "a", criadoEm: "2026-12-01T12:00:00Z" }, { id: "b", criadoEm: "2026-12-23T12:00:00Z" }, { id: "c", criadoEm: "2026-12-15T12:00:00Z" },
    ], agora);
    expect(g.map((x) => [x.grupo, x.itens.map((i) => i.id)])).toEqual([["Hoje", ["b"]], ["Semana passada", ["c"]], ["Mais antigos", ["a"]]]);
  });

  it("a regra da conciliação: despesa ativa, pelo nome (sem acento) ou pelo CNPJ; o texto mais longo vence", () => {
    const regras = [
      regra({ id: "curta", texto: "nuvemconta" }),
      regra({ id: "longa", texto: "Nuvemconta Sistemas" }),
      regra({ id: "receita", tipo: "RECEITA", texto: "NUVEMCONTA Sistemas Ltda" }),
      regra({ id: "inativa", ativo: false, texto: "NUVEMCONTA Sistemas Ltda" }),
    ];
    expect(regraQueCasa(regras, quem())?.id).toBe("longa");
    // Na receita, só a regra de receita (o texto procurado no cliente)
    expect(regraQueCasa(regras, quem(), "RECEITA")?.id).toBe("receita");
    expect(regraQueCasa([regra({ id: "cnpj", texto: "11.444.777/0001-61" })], quem({ fornecedorNome: null }))?.id).toBe("cnpj");
    // Só os dígitos do CNPJ não bastam se o texto tem letras; o CNPJ diferente não casa
    expect(regraQueCasa([regra({ texto: "11444777000199" })], quem())).toBeNull();
    expect(regraQueCasa([regra({ texto: "Refrigas" })], quem())).toBeNull();
    expect(regraQueCasa(regras, null)).toBeNull();
  });

  it("o lançamento inicial: a descrição e a categoria da regra vêm antes do histórico do fornecedor", () => {
    const l = leitura();
    expect(dadosIniciais(l, { categoriaHistorico: "hist" })).toEqual({ descricao: "Boleto 88231 · NUVEMCONTA Sistemas Ltda", valor: 412.9, vencimento: "2026-12-16", categoriaId: "hist" });
    expect(dadosIniciais(l, { regra: regra({ categoriaId: "da-regra", descricao: "Assinatura do sistema" }), categoriaHistorico: "hist" }))
      .toMatchObject({ descricao: "Assinatura do sistema", categoriaId: "da-regra" });
    expect(dadosIniciais(null)).toEqual({ descricao: "", valor: null, vencimento: null, categoriaId: null });
  });

  it("o motivo de não lançar, na ordem em que a tela mostra", () => {
    const ok = { situacao: "PENDENTE", valor: 10, vencimento: "2026-12-30", descricao: "x" };
    expect(motivoNaoLancar(ok)).toBeNull();
    expect(motivoNaoLancar({ ...ok, situacao: "LANCADO" })).toBe("Este documento já virou conta a pagar.");
    expect(motivoNaoLancar({ ...ok, situacao: "DESCARTADO" })).toBe("Este documento foi descartado. Restaure antes de lançar.");
    expect(motivoNaoLancar({ ...ok, valor: 0 })).toBe("Falta o valor.");
    expect(motivoNaoLancar({ ...ok, vencimento: null })).toBe("Falta o vencimento.");
    expect(motivoNaoLancar({ ...ok, descricao: "  " })).toBe("Falta a descrição.");
  });

  it("o título na lista e o aviso de possível duplicada", () => {
    const um = { lado: "DESPESA" as const, leituras: doisLados() };
    expect(tituloDoDocumento("boleto.pdf", [um])).toBe("NUVEMCONTA Sistemas Ltda");
    expect(tituloDoDocumento("boleto.pdf", [{ ...um, leituras: null }])).toBe("boleto.pdf");
    expect(tituloDoDocumento("notas.pdf", [um, um])).toBe("notas.pdf");
    expect(textoDuplicada({ tipo: "conta", numero: "CP-0042", valor: 10, vencimento: null, motivo: "boleto" })).toBe("A conta CP-0042 tem o mesmo boleto.");
    expect(textoDuplicada({ tipo: "nota", numero: "4800", valor: 10, vencimento: null, motivo: "chave" })).toBe("A NF-e 4800 de Notas de compra tem a mesma chave da NF-e.");
  });

  it("o lado pelo CNPJ: a empresa emitiu é receita, recebeu é despesa; sem nenhum dos dois, a sugestão", () => {
    const empresa = "12.345.678/0001-95";
    const lado = (emitente: string | null, destinatario: string | null, sugestao: "DESPESA" | "RECEITA" | null = null) => ladoDoDocumento({ emitente, destinatario, empresa, sugestao });
    expect(lado("12345678000195", "11444777000161", "DESPESA")).toBe("RECEITA");
    expect(lado("12345678000276", null)).toBe("RECEITA"); // a filial é a mesma empresa
    expect(lado("11444777000161", "12345678000195", "RECEITA")).toBe("DESPESA");
    expect([lado(null, null, "RECEITA"), lado(null, null), lado("11444777000161", null)]).toEqual(["RECEITA", "DESPESA", "DESPESA"]);
    expect(ladoDoDocumento({ emitente: "11444777000161", destinatario: null, empresa: null, sugestao: "RECEITA" })).toBe("RECEITA");
  });

  it("a página: a do texto do PDF vence a informada; sem texto, só a que existe no arquivo", () => {
    const chave = "35261233444555000162550010000048001000048005";
    const textos = ["capa", `DANFE ${chave.replace(/(\d{4})/g, "$1 ")}`, "11.444.777/0001-61 total R$ 412,90", "11.444.777/0001-61 total R$ 412,90"];
    expect(paginaDoLancamento(doisLados({ chaveNfe: chave }), 1, textos, 4)).toBe(2);
    expect(paginaDoLancamento(doisLados(), 1, textos, 4)).toBe(3);
    expect(paginaDoLancamento(doisLados(), 4, textos, 4)).toBe(4); // duas iguais: a informada desempata
    expect(paginaDoLancamento(doisLados(), 2, ["", ""], 2)).toBe(2);
    expect([paginaDoLancamento(doisLados(), 9, ["", ""], 2), paginaDoLancamento(doisLados(), 0, [], 2), paginaDoLancamento(doisLados(), 1, [], 0)]).toEqual([null, null, null]);
    // A 2ª via da mesma nota não vira outro lançamento; duas notas parecidas, sim
    expect(semRepetidos([{ leituras: doisLados({ chaveNfe: chave }) }, { leituras: doisLados({ chaveNfe: chave }) }, { leituras: doisLados() }, { leituras: doisLados() }])).toHaveLength(3);
  });

  it("o lado sai do CNPJ como está escrito: a nota que a empresa emitiu é receita, mesmo com um dígito que não confere", () => {
    const nota = (emitente: string, destinatario: string, lado: string | null = null) => ({
      pagina: 1, lado, tipo: "NFSE", emitente_documento: emitente, emitente_nome: "Emitente", destinatario_documento: destinatario, destinatario_nome: "Destinatário",
      numero_documento: "312", data_emissao: "2026-12-18", valor_total: 890, vencimento: "2027-01-10", parcelas: [], linha_digitavel: null, codigo_barras: null, chave_nfe: null, descricao: null, duvidosos: [],
    });
    const ler = (n: ReturnType<typeof nota>) => sanearLancamentosIa({ legivel: true, problema_imagem: null, lancamentos: [n] }, { empresaCnpj: "90.341.722/0001-01", hoje: new Date("2026-12-23T12:00:00Z") })[0].lado;
    expect(ler(nota("90341722000101", "22143099000113"))).toBe("RECEITA");
    expect(ler(nota("11.444.777/0001-61", "90.341.722/0001-01", "RECEITA"))).toBe("DESPESA");
    // Nenhum dos dois é a empresa: vale o que a leitura sugeriu e, sem sugestão, despesa
    expect([ler(nota("11444777000161", "22143099000113", "RECEITA")), ler(nota("11444777000161", "22143099000113"))]).toEqual(["RECEITA", "DESPESA"]);
  });

  it("a situação do arquivo, a observação da conta e o aviso do lote", () => {
    const s = (...x: string[]) => situacaoDoDocumento(x.map((situacao) => ({ situacao })));
    expect([s(), s("LANCADO", "PENDENTE"), s("LANCADO", "DESCARTADO"), s("DESCARTADO")]).toEqual(["PENDENTE", "PENDENTE", "LANCADO", "DESCARTADO"]);
    expect([observacaoDaConta("notas.pdf", 3, true), observacaoDaConta("nota.pdf", 1, false), observacaoDaConta("nota.xml", null, true)])
      .toEqual(["Importado de notas.pdf, página 3.", "Importado de nota.pdf.", "Importado de nota.xml."]);
    expect(textoCriadas([{ ok: true, lado: "DESPESA" }, { ok: true, lado: "DESPESA" }, { ok: true, lado: "RECEITA" }])).toBe("2 contas a pagar criadas e 1 conta a receber criada.");
    expect(textoCriadas([{ ok: true, lado: "RECEITA" }, { ok: false, erro: "Falta o valor." }, { ok: false, erro: "Falta o valor." }])).toBe("1 conta a receber criada. 2 ficaram na fila: Falta o valor.");
    expect(textoCriadas([{ ok: false, erro: "Falta o cliente." }])).toBe("Nenhuma conta criada. 1 ficou na fila: Falta o cliente.");
    expect(motivoNaoLancar({ situacao: "PENDENTE", valor: 1, vencimento: "2026-12-30", descricao: "x", lado: "RECEITA" })).toBe("Falta o cliente.");
    expect(motivoNaoLancar({ situacao: "LANCADO", valor: 1, vencimento: null, lado: "RECEITA" })).toBe("Este documento já virou conta a receber.");
  });

  it("WhatsApp: só a foto ou o documento recebido, já baixado, de um tipo que a fila aceita", () => {
    const m = (o: Partial<{ direcao: string; tipo: string; situacao: string | null; mime: string | null }> = {}) => ({
      direcao: o.direcao ?? "ENTRADA", tipo: o.tipo ?? "documento", midia: { situacao: o.situacao === undefined ? "OK" : o.situacao, mime: o.mime === undefined ? "application/pdf" : o.mime },
    });
    expect(mensagemVaiParaFila(m())).toBe(true);
    expect(mensagemVaiParaFila(m({ tipo: "imagem", mime: "image/jpeg" }))).toBe(true);
    expect(mensagemVaiParaFila(m({ mime: "text/xml; charset=utf-8" }))).toBe(true);
    expect(mensagemVaiParaFila(m({ direcao: "SAIDA" }))).toBe(false);
    expect(mensagemVaiParaFila(m({ situacao: "PENDENTE" }))).toBe(false);
    expect(mensagemVaiParaFila(m({ tipo: "audio", mime: "audio/ogg" }))).toBe(false);
    expect(mensagemVaiParaFila(m({ mime: "application/vnd.ms-excel" }))).toBe(false);
    expect(mensagemVaiParaFila({ direcao: "ENTRADA", tipo: "texto", midia: null })).toBe(false);
  });
});
