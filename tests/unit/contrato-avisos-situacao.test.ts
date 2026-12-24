/** O que o modal diz antes de mudar a situação do contrato: atrasada não é "em andamento", e a volta fala das cobranças. */
import { describe, expect, it } from "vitest";
import { avisosSaidaContrato, avisosVoltaContrato } from "@/lib/cadastros/regras-arquivar";

const sp = (xs: string[]) => xs.map((x) => x.replace(/\u00a0/g, " "));
const saida = { osACancelar: [], previsoes: 0, valorPrevisoes: 0, osSeguem: [] };

describe("sair de Ativo", () => {
  it("a visita atrasada que ninguém começou não aparece como em andamento", () => {
    expect(sp(avisosSaidaContrato({ ...saida, osSeguem: ["OS-9"], osAtrasadas: ["OS-1", "OS-2", "OS-3"] }))).toEqual([
      "Tem 1 OS já em andamento (OS-9): segue normalmente.",
      "Tem 3 OS atrasadas que não começaram (OS-1, OS-2, OS-3): continuam na agenda até concluir ou cancelar.",
    ]);
    expect(sp(avisosSaidaContrato({ ...saida, osAtrasadas: ["OS-1"] }))).toEqual(["Tem 1 OS atrasada que não começou (OS-1): continua na agenda até concluir ou cancelar."]);
  });
  it("a cobrança já emitida e em aberto é dita: a saída não mexe nela", () => {
    expect(sp(avisosSaidaContrato({ ...saida, emitidas: 1, valorEmitidas: 990.9 }))).toEqual(["Continua em aberto 1 cobrança já emitida (R$ 990,90): receba ou cancele em Contas a receber."]);
    expect(sp(avisosSaidaContrato({ ...saida, emitidas: 2, valorEmitidas: 1500 }))).toEqual(["Continuam em aberto 2 cobranças já emitidas (R$ 1.500,00): receba ou cancele em Contas a receber."]);
  });
});

describe("entrar em Ativo", () => {
  it("a retomada diz as cobranças que voltam", () => {
    expect(sp(avisosVoltaContrato({ osVoltam: ["OS-5"], osPassadas: 0, previstas: { quantas: 3, valor: 4500, desde: { ano: 2027, mes: 4 } }, semPrevisao: null }))).toEqual([
      "Volta para a agenda 1 OS cancelada quando o contrato saiu de Ativo (OS-5).",
      "Entram 3 cobranças previstas a partir de 04/2027 (R$ 4.500,00).",
    ]);
  });
  it("o contrato assinado depois do início avisa dos meses que a previsão não cria", () => {
    expect(sp(avisosVoltaContrato({
      osVoltam: [], osPassadas: 0, previstas: { quantas: 9, valor: 8010, desde: { ano: 2027, mes: 4 } },
      semPrevisao: { quantas: 3, valor: 2670, de: { ano: 2027, mes: 1 }, ate: { ano: 2027, mes: 3 } },
    }))).toEqual([
      "Entram 9 cobranças previstas a partir de 04/2027 (R$ 8.010,00).",
      "3 cobranças de 01/2027 a 03/2027 (R$ 2.670,00) já passaram e não entram na previsão: cobre pelo Faturar o mês.",
    ]);
    expect(sp(avisosVoltaContrato({ osVoltam: [], osPassadas: 0, previstas: null, semPrevisao: { quantas: 1, valor: 890, de: { ano: 2027, mes: 3 }, ate: { ano: 2027, mes: 3 } } }))).toEqual([
      "1 cobrança de 03/2027 (R$ 890,00) já passou e não entra na previsão: cobre pelo Faturar o mês.",
    ]);
  });
});
