/**
 * IMPORTAÇÕES — as regras puras da fila: as abas, os grupos por data (dia de Brasília, semana de segunda), a regra de
 * automação da conciliação que casa com o documento, o lançamento inicial e o motivo de não lançar.
 */
import { describe, expect, it } from "vitest";
import {
  abaValida, agruparPorData, mensagemVaiParaFila, dadosIniciais, grupoDaData, motivoNaoLancar, regraQueCasa, situacaoDaAba, textoDuplicada, tituloDoDocumento,
  type RegraFila,
} from "@/lib/importacoes/fila";
import type { LeituraDocumento } from "@/lib/financeiro/documento-despesa";

const leitura = (o: Partial<LeituraDocumento> = {}) => ({
  origem: "ia", tipo: "BOLETO", fornecedorDocumento: "11.444.777/0001-61", fornecedorNome: "NUVEMCONTA Sistemas Ltda", numeroDocumento: "88231",
  dataEmissao: "2026-12-13", valor: 412.9, vencimento: "2026-12-16", parcelas: [], linhaDigitavel: null, codigoBarras: null, chaveNfe: null,
  destinatarioDocumento: null, fornecedorTelefone: null, fornecedorEmail: null, fornecedorEndereco: null, duvidosos: [], ...o,
}) as LeituraDocumento;
const regra = (o: Partial<RegraFila>): RegraFila => ({ id: "r", tipo: "DESPESA", texto: "", descricao: null, categoriaId: "cat", fornecedorId: null, centroCustoId: null, ativo: true, ...o });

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
    expect(regraQueCasa(regras, leitura())?.id).toBe("longa");
    expect(regraQueCasa([regra({ id: "cnpj", texto: "11.444.777/0001-61" })], leitura({ fornecedorNome: null }))?.id).toBe("cnpj");
    // Só os dígitos do CNPJ não bastam se o texto tem letras; o CNPJ diferente não casa
    expect(regraQueCasa([regra({ texto: "11444777000199" })], leitura())).toBeNull();
    expect(regraQueCasa([regra({ texto: "Refrigas" })], leitura())).toBeNull();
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
    expect(tituloDoDocumento("boleto.pdf", leitura())).toBe("NUVEMCONTA Sistemas Ltda");
    expect(tituloDoDocumento("boleto.pdf", null)).toBe("boleto.pdf");
    expect(textoDuplicada({ tipo: "conta", numero: "CP-0042", valor: 10, vencimento: null, motivo: "boleto" })).toBe("A conta CP-0042 tem o mesmo boleto.");
    expect(textoDuplicada({ tipo: "nota", numero: "4800", valor: 10, vencimento: null, motivo: "chave" })).toBe("A NF-e 4800 de Notas de compra tem a mesma chave da NF-e.");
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
