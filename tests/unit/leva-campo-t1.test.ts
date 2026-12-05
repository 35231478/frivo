/**
 * Leva "teste de campo 05/12" — T1 (telas e navegação do app do técnico): as regras puras de cada item.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null }) }));

import { localizacaoNoTopo } from "@/lib/tecnico/localizacao-topo";
import { progressoDaOs, progressoDoDia } from "@/lib/tecnico/linha-os";
import { equipamentosResolvidos } from "@/lib/tecnico/chegada";
import { barraDoDia } from "@/components/tecnico/meu-dia";
import type { CartaoTela, EquipamentoTela } from "@/lib/tecnico/offline/tipos";

describe("T1 (4): a barra do dia conta de verdade (antes: só as concluídas, vazia com 2 OS em andamento)", () => {
  it("cada OS é uma sequência: chegar, cada equipamento resolvido e concluir", () => {
    expect(progressoDaOs({ estado: "antes", equipamentos: 3, resolvidos: 0 })).toBe(0);
    expect(progressoDaOs({ estado: "a-caminho", equipamentos: 3, resolvidos: 0 })).toBe(0);
    expect(progressoDaOs({ estado: "chegou", equipamentos: 3, resolvidos: 0 })).toBe(1 / 5);
    expect(progressoDaOs({ estado: "em-andamento", equipamentos: 3, resolvidos: 2 })).toBe(3 / 5);
    // todos os equipamentos prontos não é 100%: falta concluir
    expect(progressoDaOs({ estado: "em-andamento", equipamentos: 1, resolvidos: 1 })).toBe(2 / 3);
    // sem equipamento, em andamento: meia
    expect(progressoDaOs({ estado: "em-andamento", equipamentos: 0, resolvidos: 0 })).toBe(1 / 2);
    expect(progressoDaOs({ estado: "concluida", equipamentos: 3, resolvidos: 1 })).toBe(1);
    expect(progressoDaOs({ estado: "cancelada", equipamentos: 3, resolvidos: 0 })).toBeNull();
  });

  it("o dia: a média das OS (cancelada fora); sem nada começado, a barra não aparece", () => {
    expect(progressoDoDia([])).toEqual({ fracao: 0, mostrar: false });
    expect(progressoDoDia([{ estado: "antes", equipamentos: 3, resolvidos: 0 }, { estado: "antes", equipamentos: 1, resolvidos: 0 }])).toEqual({ fracao: 0, mostrar: false });
    // o caso do campo: 2 OS em andamento (3 e 1 equipamentos), nada pronto ainda — a barra já não fica vazia
    const dia = progressoDoDia([{ estado: "em-andamento", equipamentos: 3, resolvidos: 0 }, { estado: "em-andamento", equipamentos: 1, resolvidos: 0 }]);
    expect(dia.mostrar).toBe(true);
    expect(dia.fracao).toBeCloseTo((1 / 5 + 1 / 3) / 2);
    expect(progressoDoDia([{ estado: "concluida", equipamentos: 1, resolvidos: 1 }, { estado: "cancelada", equipamentos: 1, resolvidos: 0 }])).toEqual({ fracao: 1, mostrar: true });
  });

  it("equipamento resolvido = atendido e completo, ou marcado como não atendido", () => {
    const eq = (feito: boolean, completo: boolean, observacao: string | null = null) => ({ feito, completo, observacao, fotos: [], respostas: {} }) as unknown as EquipamentoTela;
    expect(equipamentosResolvidos([eq(true, true), eq(true, false), eq(false, false), eq(false, false, "cliente fechado")])).toEqual({ total: 4, resolvidos: 2 });
  });

  it("barraDoDia: usa a fila do aparelho (iniciar ainda a enviar já conta) e, sem retrato guardado, o número da lista", () => {
    const c = (atividadeId: string, status: string, equipamentos: number, atendidos = 0) => ({ atividadeId, status, equipamentos, atendidos, avisos: {} }) as unknown as CartaoTela;
    const fila = [{ tipo: "iniciar", atividadeId: "a1", estado: "pendente", criadoEm: "", tentativas: 0, seq: 1 }] as never;
    const b = barraDoDia([c("a1", "AGENDADA", 3), c("a2", "EM_ANDAMENTO", 2, 1)], fila, new Map(), null);
    expect(b.mostrar).toBe(true);
    expect(b.fracao).toBeCloseTo((1 / 5 + 2 / 4) / 2);
    // o retrato guardado (com a fila) vale mais que a lista
    const g = new Map([["a2", { status: "EM_ANDAMENTO", salvoEm: 1, equipamentos: { total: 2, resolvidos: 2 } }]]);
    expect(barraDoDia([c("a2", "EM_ANDAMENTO", 2, 1)], [], g, 0).fracao).toBeCloseTo(3 / 4);
  });
});

describe("T1 (3): localização vira ícone no topo; a faixa só volta com problema", () => {
  it("rastreamento desligado (ou a empresa desligou): nem ícone nem faixa", () => {
    expect(localizacaoNoTopo(null)).toEqual({ icone: false, faixa: null });
    expect(localizacaoNoTopo({ desligado: true, leitura: "sem-permissao" })).toEqual({ icone: false, faixa: null });
  });
  it("lendo normalmente (ou ainda sem a primeira leitura): só o ícone, sem faixa", () => {
    expect(localizacaoNoTopo({ desligado: false, leitura: "ok" })).toEqual({ icone: true, faixa: null });
    expect(localizacaoNoTopo({ desligado: false, leitura: "nunca" })).toEqual({ icone: true, faixa: null });
  });
  it("permissão negada ou GPS sem posição: a faixa volta", () => {
    expect(localizacaoNoTopo({ desligado: false, leitura: "sem-permissao" })).toEqual({ icone: true, faixa: "bloqueada" });
    expect(localizacaoNoTopo({ desligado: false, leitura: "sem-gps" })).toEqual({ icone: true, faixa: "sem-gps" });
  });
});
