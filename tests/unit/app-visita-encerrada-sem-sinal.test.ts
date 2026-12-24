/**
 * 23/12 — encerrar a visita sem concluir, sem sinal: a OS sai do Meu dia e da Agenda na hora (antes, voltava como
 * "Próxima / Continuar"); reagendada para o mesmo dia, a chegada antiga guardada no aparelho não reabre a OS.
 * Dados fictícios.
 */
import { describe, expect, it } from "vitest";
import { situacaoDoCartao, visitaEncerradaAqui } from "@/lib/tecnico/chegada";
import { avisosDepoisDe } from "@/lib/tecnico/aviso-cliente";
import { estadoDaAtividade } from "@/lib/tecnico/offline/estado";
import type { CartaoTela, OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

const h = (hora: string) => `2027-01-04T${hora}:00.000Z`;
const ms = (hora: string) => new Date(h(hora)).getTime();
const op = (tipo: string, hora: string, extra: object = {}) =>
  ({ seq: ms(hora), id: tipo + hora, tipo, atividadeId: "a1", criadoEm: h(hora), em: h(hora), estado: "pendente", tentativas: 0, dados: {}, ...extra }) as unknown as OperacaoFila;
const cartao = (extra: object = {}) => ({ atividadeId: "a1", status: "AGENDADA", dia: "2027-01-04", avisos: {}, ...extra }) as unknown as CartaoTela;
const chegou = (hora: string) => ({ CHEGOU: { em: h(hora), status: "ENVIADO" as const } });

describe("visita encerrada sem concluir, no aparelho", () => {
  it("sai do dia enquanto a lista na tela não souber; recusada ou de outra OS, fica", () => {
    expect(visitaEncerradaAqui("a1", [op("naoConcluida", "13:00")], ms("12:00"))).toBe(true);
    expect(visitaEncerradaAqui("a1", [op("naoConcluida", "13:00", { estado: "enviada" })], ms("12:00"))).toBe(true);
    // Lista baixada depois do envio: vale o que o servidor disser (reagendada, ela volta)
    expect(visitaEncerradaAqui("a1", [op("naoConcluida", "13:00", { estado: "enviada" })], ms("14:00"))).toBe(false);
    expect(visitaEncerradaAqui("a1", [op("naoConcluida", "13:00", { estado: "erro" })], ms("12:00"))).toBe(false);
    expect(visitaEncerradaAqui("a2", [op("naoConcluida", "13:00")], ms("12:00"))).toBe(false);
  });

  it("reagendada para o mesmo dia: o Cheguei de antes (na fila já enviada e na cópia guardada) não reabre; o novo, sim", () => {
    const fila = [op("avisoCliente", "11:00", { estado: "enviada", dados: { evento: "CHEGOU" } }), op("naoConcluida", "11:30", { estado: "enviada" })];
    const guardado = { status: "EM_ANDAMENTO", avisos: chegou("11:00"), salvoEm: ms("11:10") };
    const base = { guardado: guardado as any, listaEm: ms("12:00"), agora: ms("12:30") };
    expect(situacaoDoCartao(cartao(), fila, base)).toMatchObject({ estado: "antes", entra: false });
    const nova = [...fila, op("avisoCliente", "12:20", { dados: { evento: "CHEGOU" } })];
    expect(situacaoDoCartao(cartao(), nova, base)).toMatchObject({ estado: "chegou", entra: true });
  });

  it("avisosDepoisDe: só o que veio depois do encerramento", () => {
    expect(avisosDepoisDe({ A_CAMINHO: { em: h("12:00"), status: null }, ...chegou("10:00") }, h("11:00"))).toEqual({ A_CAMINHO: { em: h("12:00"), status: null } });
    expect(avisosDepoisDe(null, h("11:00"))).toEqual({});
  });
});

describe("chegar sem sinal já começa a atividade (como no servidor)", () => {
  const retrato = (extra: object = {}, cartao: object = {}) => ({
    execucao: { atividade: { id: "a1", status: "AGENDADA", titulo: "x", tipoOs: null }, equipamentos: [], avisos: {}, bloqueada: false, conclusao: { ok: false, pendencias: [] }, os: { id: "o1" }, ...extra },
    cartao: { atividadeId: "a1", ...cartao }, equipamentosUnidade: [], checklistsPorTipo: {},
  }) as unknown as RetratoAtividade;
  const status = (r: RetratoAtividade, fila: OperacaoFila[]) => estadoDaAtividade(r, fila).atividade.status;
  const cheguei = (extra: object = {}) => op("avisoCliente", "11:00", { dados: { evento: "CHEGOU" }, ...extra });

  it("Cheguei: em andamento na hora, e a pausa entra (cliente ausente); recusado, a caminho ou sem o pedido do cliente, não", () => {
    expect(status(retrato(), [cheguei()])).toBe("EM_ANDAMENTO");
    const pausada = estadoDaAtividade(retrato(), [cheguei(), op("pausar", "11:05", { dados: { clientId: "p1", motivo: "Cliente ausente", impedimento: true } })]);
    expect(pausada.pausa).toMatchObject({ motivo: "Cliente ausente" });
    expect(status(retrato(), [cheguei({ estado: "erro" })])).toBe("AGENDADA");
    expect(status(retrato(), [op("avisoCliente", "10:30", { dados: { evento: "A_CAMINHO" } })])).toBe("AGENDADA");
    expect(status(retrato({}, { aguardandoPedido: true }), [cheguei()])).toBe("AGENDADA");
  });
});
