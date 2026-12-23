/**
 * Frivo IA, Fase 7: a regra que roda ANTES do modelo (lib/ia/entender) e a conferência DEPOIS dele (lib/ia/conferir),
 * sem banco. "Agora" é terça, 15/12/2026, 10:00 em Brasília.
 */
import { describe, expect, it } from "vitest";
import { melhores, nomesCitados, normalizarFala, numeroOsDaFala, periodoDaFala, pontuarNome } from "@/lib/ia/entender";
import { numerosSemFonte } from "@/lib/ia/conferir";

const AGORA = new Date("2026-12-15T13:00:00.000Z");
const per = (fala: string) => {
  const p = periodoDaFala(normalizarFala(fala), AGORA);
  return p ? [p.de, p.ate, !!p.ambiguo] : null;
};

describe("normalizarFala: celular, voz e erro de digitação", () => {
  it.each([
    ["Qto a Padaria São João me deve???", "quanto a padaria sao joao me deve"],
    ["minhas os de hj", "minhas os de hoje"],
    ["o s cento e sete foi concluída", "os 107 foi concluida"],
    ["ordem de serviço nº 104", "os numero 104"],
    ["e semana q vem o q eu tenho", "e semana que vem o que eu tenho"],
    ["cobra 1.200 da escola", "cobra 1200 da escola"],
    ["faz o laudo da ordem cento e um", "faz o laudo da os 101"],
  ])("%s", (fala, esperado) => {
    expect(normalizarFala(fala)).toBe(esperado);
  });

  it("'um' e 'uma' sozinhos continuam palavra (não viram 1)", () => {
    expect(normalizarFala("abre uma OS")).toBe("abre uma os");
  });
});

describe("periodoDaFala: o período em datas, com a semana de segunda a domingo", () => {
  it.each([
    ["resumo de hj", ["2026-12-15", "2026-12-15", false]],
    ["o que eu tenho amanha", ["2026-12-16", "2026-12-16", false]],
    ["quanto entra essa semana", ["2026-12-14", "2026-12-20", false]],
    ["como foi a semana até agora", ["2026-12-14", "2026-12-20", false]],
    ["agenda da semana q vem", ["2026-12-21", "2026-12-27", false]],
    ["fechou o caixa do mês passado", ["2026-11-01", "2026-11-30", false]],
    ["quanto entra até sexta", ["2026-12-15", "2026-12-18", false]],
    ["recebimentos ate o fim do mes", ["2026-12-15", "2026-12-31", false]],
    ["agenda pra quinta as 14h", ["2026-12-17", "2026-12-17", false]],
  ])("%s", (fala, esperado) => {
    expect(per(fala)).toEqual(esperado);
  });

  it("mês sem o ano e dia solto são ambíguos: vale o mais perto de hoje, com o aviso", () => {
    expect(per("e em janeiro, o que tem pra entrar?")).toEqual(["2027-01-01", "2027-01-31", true]);
    expect(per("fluxo de caixa de novembro")).toEqual(["2026-11-01", "2026-11-30", true]);
    expect(per("vencendo dia 28")).toEqual(["2026-12-28", "2026-12-28", true]);
  });

  it("data sem o ano vira a do ano mais perto (15/01 em dezembro é o janeiro que vem), com o aviso", () => {
    expect(per("vencimento 15/01")).toEqual(["2027-01-15", "2027-01-15", true]);
    expect(per("vencimento 20/12/2026")).toEqual(["2026-12-20", "2026-12-20", false]);
  });

  it("sem período na fala, nada", () => {
    expect(per("quem ta me devendo?")).toBeNull();
  });
});

describe("numeroOsDaFala", () => {
  it.each([
    ["a OS 104 ta parada por que?", "104"],
    ["o s cento e seis é de quem", "106"],
    ["status da OS-2026-0107", "OS-2026-0107"],
    ["quem ta me devendo?", null],
  ])("%s", (fala, esperado) => {
    expect(numeroOsDaFala(normalizarFala(fala))).toBe(esperado);
  });
});

describe("nomes: erro de digitação, nome parecido e nome curto de pessoa", () => {
  const clientes = [
    { id: "c1", nomes: ["Hospital Santa Clara"] },
    { id: "c3", nomes: ["Condomínio Jardim das Flores"] },
    { id: "c4", nomes: ["Residencial Jardim das Flores"] },
    { id: "c6", nomes: ["Bom Preço", "Supermercado Bom Preço Ltda"] },
  ];
  const tecnicos = [{ id: "t1", nomes: ["Rafael Lima"] }, { id: "t2", nomes: ["Rafaela Souza"] }, { id: "t3", nomes: ["Ana Costa"] }];
  const ids = (fala: string, cadastro: { id: string; nomes: string[] }[], pessoa = false) =>
    melhores(nomesCitados(normalizarFala(fala), cadastro, { pessoa })).map((a) => a.item.id).sort();

  it("acha com erro de digitação e pelo nome fantasia", () => {
    expect(ids("ospital santa clra tem contrato?", clientes)).toEqual(["c1"]);
    expect(ids("mercado bom preco ta devendo?", clientes)).toEqual(["c6"]);
  });

  it("dois parecidos empatam (a IA pergunta qual); com a palavra que separa, só um", () => {
    expect(ids("como ta o jardim das flores", clientes)).toEqual(["c3", "c4"]);
    expect(ids("residencial jardim das flores tem OS?", clientes)).toEqual(["c4"]);
  });

  it("pessoa: 'rafa' são dois; 'rafael' é um; 'rafel' (erro) é o Rafael; 'a ana' basta", () => {
    expect(ids("e o rafa? tem coisa essa semana?", tecnicos, true)).toEqual(["t1", "t2"]);
    expect(ids("o rafael tem o que essa semana", tecnicos, true)).toEqual(["t1"]);
    expect(ids("o rafel ta na rua hoje?", tecnicos, true)).toEqual(["t1"]);
    expect(ids("o que a ana tem amanha", tecnicos, true)).toEqual(["t3"]);
  });

  it("palavra genérica sozinha não é nome ('cliente', 'padaria' não acham ninguém)", () => {
    expect(pontuarNome(normalizarFala("quem é o cliente"), "Hospital Santa Clara")).toBeNull();
    expect(ids("quanto o cliente deve", clientes)).toEqual([]);
  });
});

describe("numerosSemFonte: a resposta não pode inventar dinheiro nem contagem", () => {
  const dados = [{ quantidade: 4, total: 7400, itens: [{ rotulo: "Hospital", valor: 4200 }, { rotulo: "Bom Preço", valor: 2750 }, { rotulo: "Padaria", valor: 450 }] }];

  it("o que veio das ferramentas passa", () => {
    expect(numerosSemFonte("São 4 contas vencidas, R$ 7.400,00 no total. O Hospital deve R$ 4.200,00.", dados)).toEqual([]);
  });

  it("dinheiro ou contagem que não veio do banco é pego", () => {
    expect(numerosSemFonte("São R$ 9.150,00 vencidos.", dados)).toEqual(["R$ 9.150,00"]);
    expect(numerosSemFonte("São 7 contas vencidas.", dados).length).toBe(1);
  });

  it("o número que a própria pergunta trouxe passa (a cobrança de 980)", () => {
    expect(numerosSemFonte("Preparei a cobrança de R$ 980,00.", [], "lança uma cobrança de 980")).toEqual([]);
  });
});
