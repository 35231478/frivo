/**
 * Frivo IA no celular do técnico, a parte pura:
 *  - o que está no celular responde a próxima visita, as visitas, o que levar e o endereço, com a contagem da tela;
 *  - palavra que a regra não conhece, período fora da lista ou com duas leituras: não responde (vai ao servidor);
 *  - elétrico, gás e pressão: o texto do modelo nunca aparece; medida que não veio do registro também não;
 *  - telefone, e-mail, documento e valor no meio de um texto não aparecem;
 *  - as perguntas guardadas: não repetem, vencem, têm limite.
 */
import { describe, expect, it } from "vitest";
import {
  MAX_PERGUNTAS_GUARDADAS, MAX_RESPOSTA_CURTA, MSG_SO_MANUAL, VALE_POR_MS, estadoDaPergunta, guardarPergunta, juntarListas, responderDoAparelho, respostaCurta,
  semContatoNemValor, textoDoAparelho, textoDoModeloPode, type PerguntaGuardada, type VisitaGuardada,
} from "@/lib/ia/campo";
import { montarResposta } from "@/lib/ia/campo-server";

// quinta-feira, 24/12/2026, 09:00 em Brasília
const AGORA = new Date("2026-12-24T12:00:00Z"), HOJE = "2026-12-24", AMANHA = "2026-12-25";
const mat = (descricao: string, quantidade: number) => ({ chave: `d:${descricao}|un`, descricao, unidade: "un", quantidade });
const v = (n: number, extra: Partial<VisitaGuardada> = {}): VisitaGuardada => ({
  atividadeId: `a${n}`, osId: `o${n}`, osNumero: `OS-${n}`, titulo: "Preventiva", tipoOs: { nome: "Preventiva" }, status: "AGENDADA", hora: "10:00", dia: HOJE,
  cliente: `Cliente ${n}`, unidade: null, endereco: `Rua ${n}, 10`, ...extra,
});
const visitas = [
  v(1, { hora: "08:00", status: "CONCLUIDA" }), v(2, { hora: "10:30", materiais: [mat("Filtro G4", 2)] }), v(3, { hora: null, materiais: [mat("Filtro G4", 1), mat("Correia", 1)] }),
];
const G = juntarListas({
  hoje: HOJE, oQueLevar: true,
  meuDia: { dia: HOJE, atividades: visitas, anteriores: [v(9, { status: "EM_ANDAMENTO", dia: "2026-12-22" })], em: Date.parse("2026-12-24T10:40:00Z") },
  agenda: { ate: "2027-01-06", em: Date.parse("2026-12-24T10:30:00Z"), anteriores: [], dias: [{ dia: HOJE, atividades: visitas }, { dia: AMANHA, atividades: [v(4, { dia: AMANHA, hora: "07:30", materiais: [mat("Gás", 1)] })] }] },
})!;
const r = (p: string, atividadeId?: string) => responderDoAparelho(p, G, AGORA, atividadeId);

describe("do que está no celular", () => {
  it("a próxima visita, com hora, cliente e o link da OS no app", () => {
    for (const p of ["Próxima visita", "qual a próxima visita?", "pra onde vou agora", "que horas é o próximo atendimento", "qual o próximo cliente"]) {
      expect(r(p), p).toMatchObject({ resposta: "Hoje, às 10:30: Cliente 2 (OS-2).", linhas: [{ href: "/tecnico?ver=os&a=a2" }] });
    }
  });
  it("as visitas do dia: a mesma contagem do Meu dia, e a parada de outro dia à parte", () => {
    expect(r("quantas visitas tenho hoje")!.resposta).toBe("Hoje: 3 visitas, 1 concluída, 1 parada de outro dia.");
    expect(r("Visitas de amanhã")).toMatchObject({ resposta: "Amanhã: 1 visita.", linhas: [{ rotulo: "07:30 · Cliente 4", href: "/tecnico?ver=os&a=a4" }] });
    expect(r("o que falta fazer hoje")!.resposta).toBe("Hoje: 2 visitas por fazer, 1 parada de outro dia.");
    expect(r("agenda de sábado")!.resposta).toBe("Sábado, 26/12: nenhuma visita.");
    expect(r("visitas da próxima semana")!.resposta).toBe("28/12 a 03/01: nenhuma visita.");
  });
  it("o que levar: a soma da tela, por dia ou da OS aberta", () => {
    expect(r("o que levar hoje")).toMatchObject({ resposta: "Hoje: 2 materiais de 2 OS.", linhas: [{ rotulo: "Correia", detalhe: "1 un" }, { rotulo: "Filtro G4", detalhe: "3 un" }] });
    expect(r("que peça falta para amanhã")!.resposta).toBe("Amanhã: 1 material.");
    expect(r("O que levar", "a2")!.linhas).toEqual([{ rotulo: "Filtro G4", detalhe: "2 un" }]);
    expect(r("o que levar na os 3")!.resposta).toBe("OS-3: 2 materiais.");
    expect(responderDoAparelho("o que levar hoje", { ...G, oQueLevar: false }, AGORA)).toBeNull();
  });
  it("o endereço: o da próxima, o da OS aberta ou o da citada", () => {
    expect(r("qual o endereço da próxima visita")!.resposta).toBe("OS-2: Rua 2, 10.");
    expect(r("Endereço", "a3")!.resposta).toBe("OS-3: Rua 3, 10.");
    expect(r("endereço da os 4")!.resposta).toBe("OS-4: Rua 4, 10.");
  });
  it("palavra desconhecida, passado, fora da lista e duas leituras: não responde", () => {
    for (const p of [
      "próxima visita no Hospital Central", "quando foi a última limpeza do cassete", "qual o telefone do cliente", "visitas de ontem", "visitas de março",
      "quando tenho visita", "qual a pressão da próxima visita", "o que levar na os 777", "quanto custa a visita", "que horas são", "o que não levar hoje", "",
    ]) expect(r(p), p).toBeNull();
  });
  it("a hora da lista usada, e o dia quando ela não é de hoje", () => {
    expect(textoDoAparelho(r("visitas de hoje")!.doAparelhoDe, AGORA)).toBe("Do que está guardado no celular, às 07:40.");
    expect(textoDoAparelho(r("visitas de amanhã")!.doAparelhoDe, AGORA)).toBe("Do que está guardado no celular, às 07:30.");
    expect(textoDoAparelho(Date.parse("2026-12-23T20:00:00Z"), AGORA)).toBe("Do que está guardado no celular, em 23/12 às 17:00.");
  });
  it("lista de outro dia sem a Agenda: nada a afirmar de hoje; com a Agenda, vale ela", () => {
    const velha = { dia: "2026-12-23", atividades: visitas, anteriores: [], em: 1 };
    expect(juntarListas({ hoje: HOJE, oQueLevar: true, meuDia: velha, agenda: null })).toBeNull();
    const g = juntarListas({ hoje: HOJE, oQueLevar: true, meuDia: velha, agenda: { ate: AMANHA, em: 5, anteriores: [], dias: [{ dia: HOJE, atividades: [v(7)] }] } })!;
    expect([g.visitas.map((x) => x.osNumero), g.hojeEm]).toEqual([["OS-7"], 5]);
    const soMeuDia = juntarListas({ hoje: HOJE, oQueLevar: true, meuDia: { ...velha, dia: HOJE }, agenda: null })!;
    expect(responderDoAparelho("visitas de amanhã", soMeuDia, AGORA)).toBeNull();
  });
});

describe("elétrico, gás e pressão", () => {
  it("pergunta perigosa: o texto do modelo não aparece, nem com registro", () => {
    const dados = [{ atendimentos: [{ medicoes: ["Pressão de sucção: 118 psi"] }] }];
    expect(textoDoModeloPode("qual a pressão certa do R-410A", "Use 130 psi.", dados)).toBe(false);
    expect(montarResposta("como recarregar o gás", { resposta: "Abra a válvula e carregue 900 g.", dados: [] }).resposta).toBe(MSG_SO_MANUAL);
    const comRegistro = montarResposta("qual foi a última pressão medida", { resposta: "118 psi", dados: [{ linhas: [{ rotulo: "10/12/2026 · Preventiva", detalhe: "Pressão de sucção: 118 psi" }] }] });
    expect(comRegistro.resposta).toMatch(/^Registros abaixo\./);
    expect(comRegistro.linhas[0].detalhe).toContain("118 psi");
  });
  it("pergunta comum: conselho de gás ou medida que não veio do registro não aparece; o que veio, aparece", () => {
    const dados = [{ atendimentos: [{ observacao: "vazamento na flange, sucção 118 psi" }] }];
    expect(textoDoModeloPode("o que foi feito na última visita", "Vazamento na flange; sucção em 118 psi.", dados)).toBe(true);
    expect(textoDoModeloPode("o que foi feito na última visita", "Sucção em 125 psi.", dados)).toBe(false);
    expect(textoDoModeloPode("o que eu faço no split", "Confira o capacitor.", dados)).toBe(false);
    expect(textoDoModeloPode("o que foi feito na última visita", "Limpeza dos filtros.", dados)).toBe(true);
  });
  it("trecho do manual: aparece literal, com a frase fixa", () => {
    const t = { texto: "E4: sensor de temperatura", fonte: "Manual, p. 12", href: "/api/manuais/m1/arquivo" };
    expect(montarResposta("erro E4", { resposta: "Troque a placa.", dados: [{ trechos: [t] }] })).toMatchObject({ resposta: "Trecho do manual abaixo, como o fabricante escreveu.", trechos: [t] });
    expect(montarResposta("erro E4", { resposta: "x", dados: [{ trechos: [t] }] }).avisos).toBeUndefined();
    expect(montarResposta("quanto de gás coloco", { resposta: "x", dados: [{ trechos: [t] }] }).avisos).toEqual(["Elétrica, fluido refrigerante e pressão: siga só o manual do fabricante. Nada aqui foi deduzido."]);
  });
});

describe("curta e sem dado que o app não mostra", () => {
  it("corta em frase inteira e avisa que há mais", () => {
    expect(respostaCurta("Curta.")).toEqual({ curta: "Curta.", cortada: false });
    const longa = "Limpeza completa em 10/12, com troca dos filtros. ".repeat(8);
    const c = respostaCurta(longa);
    expect(c.cortada).toBe(true);
    expect(c.curta.length).toBeLessThanOrEqual(MAX_RESPOSTA_CURTA);
    expect(c.curta.endsWith(".")).toBe(true);
  });
  it("telefone, e-mail, documento e valor saem; medida, série, data e nº de OS ficam", () => {
    expect(semContatoNemValor("Ligar (11) 98888-7777 ou 11988887777, ana@x.com.br, CPF 123.456.789-09, CNPJ 12.345.678/0001-90, cobrar R$ 1.250,00"))
      .toBe("Ligar [telefone] ou [telefone], [e-mail], CPF [documento], CNPJ [documento], cobrar [valor]");
    const fica = "OS-2026-0107 em 10/12/2026, série 402TKAB12345, sucção 118 psi, 24.000 BTU";
    expect(semContatoNemValor(fica)).toBe(fica);
  });
});

describe("perguntas guardadas", () => {
  const p = (n: number, extra: Partial<PerguntaGuardada> = {}): PerguntaGuardada => ({ id: `p${n}`, pergunta: `Pergunta ${n}`, atividadeId: null, em: AGORA.toISOString(), ...extra });
  it("a mais nova primeiro, sem repetir a que espera, até o limite", () => {
    let l: PerguntaGuardada[] = [];
    for (let i = 0; i < 14; i++) l = guardarPergunta(l, p(i));
    expect([l.length, l[0].id]).toEqual([MAX_PERGUNTAS_GUARDADAS, "p13"]);
    expect(guardarPergunta(l, p(99, { pergunta: "Pergunta 12" })).filter((x) => x.pergunta === "Pergunta 12")).toHaveLength(1);
  });
  it("vence: a de ontem não sai sozinha", () => {
    expect(estadoDaPergunta(p(1), AGORA.getTime() + VALE_POR_MS)).toBe("aguardando");
    expect(estadoDaPergunta(p(1), AGORA.getTime() + VALE_POR_MS + 1)).toBe("vencida");
    expect(estadoDaPergunta(p(1, { erro: "x" }), AGORA.getTime())).toBe("erro");
  });
});
