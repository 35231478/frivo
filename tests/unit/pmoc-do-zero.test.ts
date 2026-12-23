/**
 * PMOC do zero (regras puras): a busca e o agrupamento dos equipamentos da proposta, o andamento dos planos, a linha de
 * cada plano, a impressão do que foi assinado e o que o documento diz da assinatura.
 */
import { describe, expect, it } from "vitest";
import { agruparPorLocal } from "@/components/orcamento/equipamentos-cobertos";
import { situacaoDoPlano } from "@/components/pmoc/planos-da-proposta";
import { cpfMascarado, impressaoDoConteudo, mensagemAssinatura, type ConteudoAssinado } from "@/lib/pmoc-assinatura";
import { andamentoDosPlanos, type LocalDoContrato } from "@/lib/pmoc-do-contrato";
import { assinaturaNoDocumento } from "@/lib/pmoc-documento";

describe("agruparPorLocal", () => {
  const lista = [
    { id: "b10", rotulo: "Split LG", localId: "u1", local: "Sede", detalhe: "Sala 10" },
    { id: "b2", rotulo: "Split LG", localId: "u1", local: "Sede", detalhe: "Sala 2" },
    { id: "a", rotulo: "Cassete Daikin", localId: "u0", local: "Anexo", detalhe: "Recepção" },
  ];
  it("agrupa por local, em ordem natural", () => {
    expect(agruparPorLocal(lista, "").map((g) => [g.nome, g.itens.map((e) => e.id)])).toEqual([["Anexo", ["a"]], ["Sede", ["b2", "b10"]]]);
  });
  it("busca sem acento, por palavras soltas, em rótulo, sala e local", () => {
    expect(agruparPorLocal(lista, "recepcao").flatMap((g) => g.itens.map((e) => e.id))).toEqual(["a"]);
    expect(agruparPorLocal(lista, "sede 10").flatMap((g) => g.itens.map((e) => e.id))).toEqual(["b10"]);
    expect(agruparPorLocal(lista, "nada")).toEqual([]);
  });
});

const SEM = { situacao: "SEM" as const, nome: null, em: null };
const ASSINADO = { situacao: "ASSINADO" as const, nome: "Ana Souza", em: "2026-12-22T15:00:00.000Z" };
const local = (id: string, plano: Partial<NonNullable<LocalDoContrato["plano"]>> | null): LocalDoContrato => ({ unidadeId: id, nome: id, plano: plano && { id: `p${id}`, nome: `PMOC ${id}`, ...plano } });

it("andamentoDosPlanos: o que falta publicar e assinar, e se a ART e o RT precisam ser pedidos", () => {
  const a = andamentoDosPlanos([
    local("1", { status: "RASCUNHO", falta: ["número da ART"] }), local("2", { status: "PUBLICADO", assinatura: SEM }),
    local("3", { status: "PUBLICADO", assinatura: ASSINADO }), local("4", { status: "PUBLICADO", assinatura: { ...ASSINADO, situacao: "ALTERADO" } }), local("5", null),
  ]);
  expect([a.rascunhos.length, a.publicados.length, a.semAssinatura.map((p) => p.id), a.faltaArt, a.faltaRt]).toEqual([1, 3, ["p2", "p4"], true, false]);
});

it("situacaoDoPlano: o local não se repete na segunda linha", () => {
  const plano = { id: "p", nome: "PMOC 2026 — Loja 01", status: "RASCUNHO" as const, equipamentos: 17 };
  expect(situacaoDoPlano(plano, "Loja 01")).toBe("PMOC 2026 · 17 equipamentos · Rascunho");
  // Nome escolhido pela empresa, sem o local no fim: fica inteiro
  expect(situacaoDoPlano({ ...plano, nome: "Climatização do prédio" }, "Loja 01")).toBe("Climatização do prédio · 17 equipamentos · Rascunho");
});

it("situacaoDoPlano: a linha de cada plano", () => {
  expect(situacaoDoPlano({ id: "p", nome: "P", status: "RASCUNHO", equipamentos: 17, falta: ["número da ART"] })).toBe("P · 17 equipamentos · Rascunho · Falta: número da ART");
  expect(situacaoDoPlano({ id: "p", nome: "P", status: "PUBLICADO", equipamentos: 1, falta: [], assinatura: ASSINADO })).toBe("P · 1 equipamento · Publicado · Assinado por Ana Souza em 22/12/2026");
  expect(situacaoDoPlano({ id: "p", nome: "P", status: "PUBLICADO", equipamentos: 2, assinatura: { ...ASSINADO, situacao: "ALTERADO" } })).toContain("Alterado depois da assinatura de 22/12/2026");
});

describe("assinatura do cliente", () => {
  const base: ConteudoAssinado = {
    dataInicio: "2027-01-01", dataExpiracao: "2027-12-31", rtNome: "Eng.", rtCrea: "1", artNumero: "A", descricao: null, equipamentos: ["q1", "q2"],
    cronograma: [{ tipoOsId: "t", tipoEquipamentoId: null, equipamentoId: null, dataInicio: "2027-01-01", intervaloMeses: 3 }, { tipoOsId: "u", tipoEquipamentoId: null, equipamentoId: null, dataInicio: "2027-01-01", intervaloMeses: 1 }],
  };
  it("a ordem não muda a impressão; equipamento, ART, vigência ou serviço mudam", () => {
    const i = impressaoDoConteudo(base);
    expect(impressaoDoConteudo({ ...base, equipamentos: ["q2", "q1"], cronograma: [...base.cronograma].reverse() })).toBe(i);
    for (const m of [{ equipamentos: ["q1"] }, { artNumero: "B" }, { dataExpiracao: "2028-01-01" }, { cronograma: base.cronograma.slice(1) }]) expect(impressaoDoConteudo({ ...base, ...m })).not.toBe(i);
  });
  it("o CPF sai mascarado e a mensagem respeita singular e plural", () => {
    expect(cpfMascarado("52998224725")).toBe("***.982.247-**");
    expect(cpfMascarado(null)).toBe("");
    expect(mensagemAssinatura({ contato: null, planos: 1, empresa: "E", url: "U" })).toContain("o plano de manutenção está disponível");
    expect(mensagemAssinatura({ contato: "Ana", planos: 12, empresa: "E", url: "U" })).toContain("Ana, os 12 planos de manutenção estão disponíveis");
  });
  it("no documento: quem assinou e quando; alterado depois, sem o desenho", () => {
    const a = { situacao: "ASSINADO" as const, nome: "Ana Souza", cpf: "***.982.247-**", em: "2026-12-22T15:00:00.000Z", imagem: "data:image/png;base64,x" };
    expect(assinaturaNoDocumento(a)).toEqual({ linhas: ["Ana Souza · CPF ***.982.247-**", expect.stringMatching(/^Assinado no sistema em 22\/12\/2026/)], imagem: a.imagem });
    const alterado = assinaturaNoDocumento({ ...a, situacao: "ALTERADO" });
    expect([alterado.linhas[0], alterado.imagem]).toEqual([expect.stringMatching(/^Plano alterado depois da assinatura de 22\/12\/2026/), null]);
  });
});
