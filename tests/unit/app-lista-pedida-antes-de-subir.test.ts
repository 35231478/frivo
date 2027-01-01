/**
 * Um dia do técnico (31/12), sinal ruim: o sinal volta por um instante, a lista do dia é pedida, a conclusão sobe em
 * seguida e o sinal cai. A OS concluída e assinada não volta a "Em andamento" nem segura a próxima. Dados fictícios.
 */
import { describe, expect, it } from "vitest";
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { situacaoDoCartao, visitaEncerradaAqui } from "@/lib/tecnico/chegada";
import { ocupadasNoAparelho } from "@/lib/tecnico/simultaneas-aparelho";
import { emAndamentoAgora } from "@/components/tecnico/meu-dia";
import { situacaoNoInicio } from "@/components/tecnico/inicio-dia";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import type { CartaoTela, OperacaoFila } from "@/lib/tecnico/offline/tipos";

const ms = (hora: string) => Date.parse(`2027-01-05T${hora}:00.000Z`);
const op = (tipo: string, feita: string, subiu: string | null, extra: object = {}) => ({
  seq: ms(feita), id: tipo + feita, tipo, atividadeId: "a1", criadoEm: new Date(ms(feita)).toISOString(), em: new Date(ms(feita)).toISOString(),
  estado: subiu ? "enviada" : "pendente", enviadaEm: subiu ? ms(subiu) : null, tentativas: 0, dados: {}, ...extra,
}) as unknown as OperacaoFila;
const cartao = (status: string) => ({ atividadeId: "a1", osNumero: "OS-1", status, dia: "2027-01-05", avisos: {}, pausa: null }) as unknown as CartaoTela;

describe("a lista pedida antes de a conclusão subir", () => {
  const concluida = [op("concluir", "11:00", "14:31")]; // feita sem sinal às 11:00; subiu às 14:31
  it("a OS continua concluída, com a lista das 14:30 ainda dizendo Em andamento", () => {
    expect(situacaoDoCartao(cartao("EM_ANDAMENTO"), concluida, { listaEm: ms("14:30") }).status).toBe("CONCLUIDA");
    expect(ocupadasNoAparelho([cartao("EM_ANDAMENTO")], concluida, new Map(), ms("14:30"))).toEqual([]);
    expect(emAndamentoAgora(cartao("EM_ANDAMENTO"), concluida, { listaEm: ms("14:30") })).toBe(false);
  });
  it("a lista pedida depois manda: a OS reaberta pelo escritório volta a Em andamento", () => {
    expect(situacaoDoCartao(cartao("EM_ANDAMENTO"), concluida, { listaEm: ms("15:00") }).status).toBe("EM_ANDAMENTO");
    expect(ocupadasNoAparelho([cartao("EM_ANDAMENTO")], concluida, new Map(), ms("15:00"))).toHaveLength(1);
  });
  it("o início e o encerramento sem concluir seguem a mesma regra", () => {
    expect(situacaoDoCartao(cartao("AGENDADA"), [op("iniciar", "11:00", "14:31")], { listaEm: ms("14:30") }).status).toBe("EM_ANDAMENTO");
    const encerrada = [op("naoConcluida", "11:00", "14:31")];
    expect(visitaEncerradaAqui("a1", encerrada, ms("14:30"))).toBe(true);
    expect(visitaEncerradaAqui("a1", encerrada, ms("15:00"))).toBe(false);
    expect(ocupadasNoAparelho([cartao("EM_ANDAMENTO")], encerrada, new Map(), ms("14:30"))).toEqual([]);
    expect(situacaoNoInicio(cartao("EM_ANDAMENTO"), encerrada, { listaEm: ms("14:30") })).toBe("a-fazer");
  });
});

describe("a hora da lista", () => {
  it("é a do pedido, e não a da chegada: o que subiu no meio ainda conta", async () => {
    (globalThis as any).indexedDB = new IDBFactory();
    let relogio = ms("14:30");
    const banco = await BancoTecnico.abrir("uL");
    const buscar = (async () => { relogio = ms("14:32"); return new Response(JSON.stringify({ atividades: [], anteriores: [] }), { status: 200, headers: { "Content-Type": "application/json" } }); }) as unknown as typeof fetch;
    const motor = new MotorSync(banco, { fetch: buscar, online: () => true, agora: () => relogio });
    expect((await motor.baixarLista("meuDia", "/api/tecnico/meu-dia")).baixadoEm).toBe(ms("14:30"));
    expect(((await banco.ler("meuDia")) as any).baixadoEm).toBe(ms("14:30"));
  });
});
