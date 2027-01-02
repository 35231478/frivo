/** Retornos do orçamento enviado: a data que o envio preenche, o que a janela aceita, a mensagem pronta e o filtro. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { hojeDiaCivil } from "@/lib/fuso";
import { CICLO_RECOMECA } from "@/lib/orcamentos/ciclo";
import { NOTA_RETORNO_MAX, detalheDoRetorno, lerRetorno, mensagemDoRetorno, retornoDoEnvio, situacaoDoRetorno, textoDoRetorno, whereRetornos } from "@/lib/orcamentos/retorno";

// 23h30 em Brasília: em UTC já é o dia seguinte
const AGORA = new Date("2027-03-11T02:30:00Z");
const dia = (d: string) => new Date(`${d}T00:00:00Z`);

describe("o envio preenche o retorno pelo prazo do lembrete", () => {
  it("sem data: hoje (em Brasília) mais o prazo", () => {
    expect(retornoDoEnvio({ retornoEm: null }, 3, AGORA)).toEqual({ retornoEm: dia("2027-03-13") });
    expect(retornoDoEnvio({ retornoEm: null }, 7, AGORA)).toEqual({ retornoEm: dia("2027-03-17") });
  });
  it("reenvio: a data futura marcada pela pessoa fica; a de hoje e a atrasada andam", () => {
    expect(retornoDoEnvio({ retornoEm: dia("2027-03-11") }, 3, AGORA)).toEqual({});
    expect(retornoDoEnvio({ retornoEm: dia("2027-03-10") }, 3, AGORA)).toEqual({ retornoEm: dia("2027-03-13") });
    expect(retornoDoEnvio({ retornoEm: dia("2027-02-01") }, 3, AGORA)).toEqual({ retornoEm: dia("2027-03-13") });
  });
  it("recomeçar o ciclo limpa a data e a anotação", () => {
    expect(CICLO_RECOMECA).toMatchObject({ retornoEm: null, retornoNota: null });
  });
});

describe("a janela", () => {
  it("aceita hoje, futura e em branco; a anotação vira uma linha", () => {
    expect(lerRetorno({ retornoEm: "2027-03-10", retornoNota: "  falar com\n o síndico " }, AGORA)).toEqual({ ok: true, dados: { retornoEm: dia("2027-03-10"), retornoNota: "falar com o síndico" } });
    expect(lerRetorno({ retornoEm: "", retornoNota: "" }, AGORA)).toEqual({ ok: true, dados: { retornoEm: null, retornoNota: null } });
    expect(lerRetorno({ retornoEm: null }, AGORA)).toEqual({ ok: true, dados: { retornoEm: null, retornoNota: null } });
  });
  it("recusa passada, distante, inválida e a anotação comprida", () => {
    for (const retornoEm of ["2027-03-09", "2031-01-01", "31/12/2027", "2027-02-30", 20270310]) expect(lerRetorno({ retornoEm }, AGORA), String(retornoEm)).toMatchObject({ ok: false, campos: { retornoEm: expect.any(String) } });
    expect(lerRetorno({ retornoEm: "", retornoNota: "x".repeat(NOTA_RETORNO_MAX + 1) }, AGORA)).toMatchObject({ ok: false, campos: { retornoNota: expect.any(String) } });
  });
  it("o texto da data e da linha do tempo", () => {
    expect([dia("2027-03-09"), dia("2027-03-10"), dia("2027-03-11")].map((d) => [situacaoDoRetorno(d, AGORA), textoDoRetorno(d, AGORA)]))
      .toEqual([["ATRASADO", "09/03/2027, atrasado"], ["HOJE", "Hoje"], ["DEPOIS", "11/03/2027"]]);
    const antes = { retornoEm: dia("2027-03-10"), retornoNota: null };
    expect(detalheDoRetorno(antes, { ...antes })).toBeNull();
    expect(detalheDoRetorno(antes, { retornoEm: dia("2027-03-15"), retornoNota: "decide na segunda" })).toBe("15/03/2027. decide na segunda");
    expect(detalheDoRetorno(antes, { retornoEm: null, retornoNota: null })).toBe("sem data");
  });
});

describe("a mensagem pronta", () => {
  const base = { saudacao: "Olá, Helena.", numero: "2027-0102", empresa: "Vento Sul", enviadoEm: new Date("2027-03-08T15:00:00Z"), url: "https://x.exemplo/orcamento/t" };
  it("na validade: o link e a validade", () => {
    expect(mensagemDoRetorno({ ...base, validadeEm: dia("2027-03-10") }, AGORA)).toBe(
      "Olá, Helena.\n\nO orçamento Nº 2027-0102 de Vento Sul, enviado em 08/03/2027, aguarda resposta:\nhttps://x.exemplo/orcamento/t\n\nPelo link acima é possível aprovar, recusar ou pedir ajuste. A proposta é válida até 10/03/2027.");
  });
  it("vencido: sem o link, que não aprova mais", () => {
    const m = mensagemDoRetorno({ ...base, validadeEm: dia("2027-03-09") }, AGORA);
    expect(m).toContain("teve a validade encerrada em 09/03/2027");
    expect(m).not.toContain("https://");
  });
});

it("o filtro: só o enviado, com o retorno até hoje", () => {
  expect(whereRetornos(AGORA)).toEqual({ status: "ENVIADO", retornoEm: { lte: hojeDiaCivil(AGORA) } });
});
it("nada é enviado sozinho: nenhuma rotina automática lê o retorno", () => {
  const rotina = readFileSync("app/api/email/processar-lembretes/route.ts", "utf8");
  expect(rotina).not.toContain("retorno");
  expect(readFileSync("vercel.json", "utf8")).not.toContain("retorno");
});
