/**
 * Frivo IA, Fase 7: a regra que roda ANTES do modelo (lib/ia/entender) e a conferência DEPOIS dele (lib/ia/conferir),
 * sem banco. "Agora" é terça, 15/12/2026, 10:00 em Brasília.
 */
import { describe, expect, it } from "vitest";
import { melhores, nomesCitados, normalizarFala, numeroOsDaFala, periodoDaFala, pontuarNome } from "@/lib/ia/entender";
import { numerosSemFonte } from "@/lib/ia/conferir";
import { duvidaDoPeriodo } from "@/lib/ia/duvida";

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
  it("rua com nome de data não é período", () => {
    for (const f of ["cadastra a padaria da Rua 18 de Maio, 205", "visita na avenida sete de setembro, 10", "cliente na r. vinte e quatro de outubro"]) expect(periodoDaFala(normalizarFala(f), AGORA), f).toBeNull();
    expect(periodoDaFala(normalizarFala("OS da rua 15 de novembro em julho de 2026"), AGORA)).toMatchObject({ mes: "2026-07" });
    expect(periodoDaFala(normalizarFala("contas até 15 de novembro"), AGORA)).not.toBeNull();
  });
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

  it.each([
    // o verbo diz se passou ou se vem
    ["que cliente está para voltar em janeiro", ["2027-01-01", "2027-01-31", false]],
    ["e em janeiro, o que tem pra entrar?", ["2027-01-01", "2027-01-31", false]],
    ["quanto recebi em janeiro", ["2026-01-01", "2026-01-31", false]],
    ["margem de março", ["2026-03-01", "2026-03-31", false]],
    ["vencendo dia 28", ["2026-12-28", "2026-12-28", false]],
    ["quanto entrou dia 28", ["2026-11-28", "2026-11-28", false]],
    ["vencimento 15/01", ["2027-01-15", "2027-01-15", false]],
    ["quem atendeu 15/01", ["2026-01-15", "2026-01-15", false]],
    ["quanto entrou na sexta", ["2026-12-11", "2026-12-11", false]],
    ["agenda de sexta", ["2026-12-18", "2026-12-18", false]],
    // o mês que acabou de passar e o dia desta semana são o natural
    ["fluxo de caixa de novembro", ["2026-11-01", "2026-11-30", false]],
    ["OS do dia 10", ["2026-12-10", "2026-12-10", false]],
    ["vencimento 20/12/2026", ["2026-12-20", "2026-12-20", false]],
    // de um mês a outro
    ["quanto deu de outubro a dezembro", ["2026-10-01", "2026-12-31", false]],
    ["vendas de novembro e dezembro", ["2026-11-01", "2026-12-31", false]],
    ["vendas de novembro de 2025 a fevereiro de 2026", ["2025-11-01", "2026-02-28", false]],
    // duas leituras, sem verbo que resolva
    ["fluxo de caixa de janeiro", ["2027-01-01", "2027-01-31", true]],
    ["contas a receber de novembro", ["2027-11-01", "2027-11-30", true]],
    ["OS do dia 2", ["2026-12-02", "2026-12-02", true]],
    ["contas de 15/01", ["2027-01-15", "2027-01-15", true]],
    ["o que vence até dia 10", ["2026-12-15", "2027-01-10", true]],
  ])("o ano e o mês que faltam: %s", (fala, esperado) => {
    expect(per(fala)).toEqual(esperado);
  });

  it("'segunda via' e 'segunda visita' não são o dia da semana", () => {
    expect(per("manda a segunda via do boleto")).toBeNull();
    expect(per("quem fez a segunda visita da os 107")).toBeNull();
    expect(per("agenda de segunda")).toEqual(["2026-12-21", "2026-12-21", false]);
  });

  it("a bitola do tubo não é data; o vencimento continua", () => {
    for (const f of ["1 metro do tubo de 1/4 já resolve na padaria", "tubo de cobre 3/8 pra instalação", "quanto tem de tubo 1/2?", "conexão de 5/8", "1/4 de polegada"]) expect(periodoDaFala(normalizarFala(f), AGORA), f).toBeNull();
    for (const f of ["a conta do tubo vence 1/4", "despesas de 1/4", "tubo de cobre comprado em 15/12"]) expect(periodoDaFala(normalizarFala(f), AGORA), f).not.toBeNull();
  });

  it("sem período na fala, nada", () => {
    expect(per("quem ta me devendo?")).toBeNull();
  });
});

describe("duvidaDoPeriodo: a pergunta de volta, com a pergunta refeita em cada opção", () => {
  const duvida = (q: string) => duvidaDoPeriodo(q, periodoDaFala(normalizarFala(q), AGORA)!);
  it.each([
    ["Fluxo de caixa de janeiro?", "Qual período: janeiro de 2026 ou janeiro de 2027?", ["Fluxo de caixa de janeiro de 2026?", "Fluxo de caixa de janeiro de 2027?"]],
    ["OS do dia 2", "Qual período: 02/12/2026 ou 02/01/2027?", ["OS do dia 02/12/2026", "OS do dia 02/01/2027"]],
    ["o que vence até dia 10", "Qual período: 10/12/2026 ou 10/01/2027?", ["o que vence até dia 10/12/2026", "o que vence até dia 10/01/2027"]],
    ["fluxo de março e abril", "Qual período: 01/03/2026 a 30/04/2026 ou 01/03/2027 a 30/04/2027?", ["fluxo de 01/03/2026 a 30/04/2026", "fluxo de 01/03/2027 a 30/04/2027"]],
    ["OS do dia dois", "Qual período: 02/12/2026 ou 02/01/2027?", ["OS do dia dois (02/12/2026)", "OS do dia dois (02/01/2027)"]],
  ])("%s", (q, resposta, opcoes) => {
    const d = duvida(q);
    expect(d?.resposta).toBe(resposta);
    expect(d?.opcoes.map((o) => o.pergunta)).toEqual(opcoes);
    // a opção escolhida não volta a perguntar, e vale o período escolhido
    const anos = d!.opcoes.map((o) => periodoDaFala(normalizarFala(o.pergunta), AGORA)!);
    for (const p of anos) expect(p.ambiguo).toBeUndefined();
    expect(anos[0].ate < anos[1].ate).toBe(true);
  });

  it("lançamento novo não pergunta o ano, nem escrito errado", () => {
    for (const q of ["lansa 900 da refrigeração em 3x primeira dia 10/01", "põe o aluguel de 4500 todo dia 20, começa em janeiro", "bota 300 de gasolina pra 10/01"]) expect(duvidaDoPeriodo(q, periodoDaFala(normalizarFala(q), AGORA)!), q).toBeNull();
  });
  it("sem dúvida, nada", () => expect(duvida("fluxo de caixa de novembro")).toBeNull());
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
    // o ano no fim da linha não vira contagem da linha de baixo; o milhar conta inteiro
    expect(numerosSemFonte("Garantia até 01/03/2027\nEquipamentos: 1", [{ garantia: "01/03/2027" }], "", AGORA)).toEqual([]);
    expect(numerosSemFonte("São 1.250 contas.", [{ total: 1250 }])).toEqual([]);
    expect(numerosSemFonte("Prejuízo de R$ 340,00: -R$ 340,00.", [{ resultado: -340 }])).toEqual([]);
    expect(numerosSemFonte("São 1.250 contas.", [{ total: 250 }])).toEqual(["1.250 contas"]);
  });

  it("data, porcentagem e código de registro também têm de vir do sistema", () => {
    const d = [{ os: "OS-115", data: "22/09/2026", margem: 45.6, em: "2026-10-01T02:00:00.000Z" }];
    expect(numerosSemFonte("Foi em 22/09/2026, na OS-115, com margem de 46%.", d, "", AGORA)).toEqual([]);
    expect(numerosSemFonte("Foi em 22/09, na OS 115. A baixa saiu em 30/09/2026.", d, "", AGORA)).toEqual([]);
    expect(numerosSemFonte("Foi em 23/09/2026, na OS-116, com margem de 60%.", d, "", AGORA)).toEqual(["60%", "23/09/2026", "OS-116"]);
    // hoje, os dias em volta e a data que a pessoa disse
    expect(numerosSemFonte("Hoje, 15/12, não há nada; amanhã, 16/12/2026, também não.", [], "", AGORA)).toEqual([]);
    expect(numerosSemFonte("Nenhuma conta até 28/02/2027.", [], "contas até 28/02/2027", AGORA)).toEqual([]);
    expect(numerosSemFonte("A OS-107 não foi encontrada.", [], "cadê a os 107", AGORA)).toEqual([]);
    expect(numerosSemFonte("O plantão é 24/7.", [], "", AGORA)).toEqual([]);
  });

  it("o número que a própria pergunta trouxe passa (a cobrança de 980)", () => {
    expect(numerosSemFonte("Preparei a cobrança de R$ 980,00.", [], "lança uma cobrança de 980")).toEqual([]);
  });
});
