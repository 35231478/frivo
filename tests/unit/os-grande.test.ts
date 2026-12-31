import { describe, expect, it } from "vitest";
import {
  LIMITE_LISTA, aDecidirDaVisita, contarEquipamentos, ehOsGrande, feitosDaVisita, filtrarEquipamentos, grupoDoEquipamento,
  pendentesDaOs, precisaDeVoce, visitasAbertasDeInicio, type LinhaEquip,
} from "@/lib/os/ficha/os-grande";

const L = (equipamentoId: string, estado: LinhaEquip["estado"], sala = `Sala ${equipamentoId}`, linha = "Split 9.000 · Consul"): LinhaEquip => ({ equipamentoId, estado, sala, linha });
const nada = new Set<string>();

describe("parte 6: quem precisa de você", () => {
  it("Atenção, Parado e Não atendido precisam; o resto não, salvo com adicional a decidir", () => {
    expect(["atencao", "parado", "nao-atendido"].every((e) => precisaDeVoce(L("a", e as any), nada))).toBe(true);
    expect(["a-fazer", "andamento", "feito"].some((e) => precisaDeVoce(L("a", e as any), nada))).toBe(false);
    expect(precisaDeVoce(L("a", "feito"), new Set(["a"]))).toBe(true);
  });

  it("cada equipamento em um grupo só, e os grupos somam o Todos", () => {
    const linhas = [L("1", "feito"), L("2", "feito"), L("3", "parado"), L("4", "a-fazer"), L("5", "andamento"), L("6", "feito")];
    const n = contarEquipamentos(linhas, new Set(["6"]));
    expect(n).toEqual({ todos: 6, precisa: 2, feitos: 2, afazer: 2 });
    expect(n.precisa + n.feitos + n.afazer).toBe(n.todos);
    expect(grupoDoEquipamento(L("5", "andamento"), nada)).toBe("afazer");
  });

  it("o adicional a decidir é o A avaliar com equipamento", () => {
    expect([...aDecidirDaVisita([
      { equipamentoId: "1", statusCobranca: "A_AVALIAR" }, { equipamentoId: "2", statusCobranca: "COBRAR" },
      { equipamentoId: null, statusCobranca: "A_AVALIAR" }, { equipamentoId: "3", statusCobranca: "NAO_COBRAR" },
    ])]).toEqual(["1"]);
  });
});

describe("parte 6: filtro e busca", () => {
  const linhas = [L("1", "feito", "UTI 2", "Split 12.000 · LG · TAG 7"), L("2", "parado", "Recepção"), L("3", "a-fazer", "Sala de reunião", "Cassete · QR 0042")];

  it("filtra pelo grupo e mantém a ordem da visita", () => {
    expect(filtrarEquipamentos(linhas, "todos", "", nada).map((l) => l.equipamentoId)).toEqual(["1", "2", "3"]);
    expect(filtrarEquipamentos(linhas, "precisa", "", nada).map((l) => l.equipamentoId)).toEqual(["2"]);
    expect(filtrarEquipamentos(linhas, "feitos", "", nada).map((l) => l.equipamentoId)).toEqual(["1"]);
    expect(filtrarEquipamentos(linhas, "afazer", "", nada).map((l) => l.equipamentoId)).toEqual(["3"]);
  });

  it("busca na sala e na linha, sem acento, sem caixa e com espaço sobrando", () => {
    expect(filtrarEquipamentos(linhas, "todos", "recepcao", nada).map((l) => l.equipamentoId)).toEqual(["2"]);
    expect(filtrarEquipamentos(linhas, "todos", "  utí   2 ", nada).map((l) => l.equipamentoId)).toEqual(["1"]);
    expect(filtrarEquipamentos(linhas, "todos", "tag 7", nada).map((l) => l.equipamentoId)).toEqual(["1"]);
    expect(filtrarEquipamentos(linhas, "todos", "0042", nada).map((l) => l.equipamentoId)).toEqual(["3"]);
    expect(filtrarEquipamentos(linhas, "feitos", "recepção", nada)).toEqual([]);
  });
});

describe("parte 6: OS grande e visitas recolhidas", () => {
  const eq = (n: number) => Array.from({ length: n }, () => ({}));
  const v = (id: string, status: string, n: number, concluidaEm?: string) => ({ id, status, equipamentos: eq(n), concluidaEm });

  it("grande é mais que LIMITE_LISTA equipamentos, sem as visitas canceladas", () => {
    expect(ehOsGrande([v("a", "CONCLUIDA", LIMITE_LISTA)])).toBe(false);
    expect(ehOsGrande([v("a", "CONCLUIDA", LIMITE_LISTA), v("b", "AGENDADA", 1)])).toBe(true);
    expect(ehOsGrande([v("a", "CONCLUIDA", LIMITE_LISTA), v("b", "CANCELADA", 5)])).toBe(false);
  });

  it("OS pequena: abrem todas as visitas que começaram, como antes", () => {
    expect(visitasAbertasDeInicio([v("a", "CONCLUIDA", 2), v("b", "EM_ANDAMENTO", 2), v("c", "AGENDADA", 2)])).toEqual(["a", "b"]);
  });

  it("OS grande: abre a em andamento e recolhe as concluídas", () => {
    expect(visitasAbertasDeInicio([v("a", "CONCLUIDA", 14), v("b", "EM_ANDAMENTO", 14), v("c", "AGENDADA", 14)])).toEqual(["b"]);
  });

  it("OS grande sem visita em andamento: abre a última concluída", () => {
    expect(visitasAbertasDeInicio([v("a", "CONCLUIDA", 14, "2026-11-02"), v("b", "CONCLUIDA", 14, "2026-11-20"), v("c", "AGENDADA", 14)])).toEqual(["b"]);
  });

  it("OS grande com uma visita começada só: ela abre", () => {
    expect(visitasAbertasDeInicio([v("a", "CONCLUIDA", 20), v("b", "AGENDADA", 20)])).toEqual(["a"]);
  });

  it("o cabeçalho da visita diz quantos estão feitos", () => {
    expect(feitosDaVisita([L("1", "feito"), L("2", "parado"), L("3", "feito")])?.texto).toBe("2 de 3 feitos");
    // o atendido em Atenção ou Parado conta como feito, como no app; o não atendido e o que está em andamento, não
    const atendido = (id: string, estado: Parameters<typeof L>[1]) => ({ ...L(id, estado), atendido: true });
    expect(feitosDaVisita([atendido("1", "feito"), atendido("2", "atencao"), atendido("3", "parado")])?.texto).toBe("3 de 3 feitos");
    expect(feitosDaVisita([atendido("1", "feito"), atendido("2", "nao-atendido"), atendido("3", "andamento")])?.texto).toBe("1 de 3 feitos");
    expect(feitosDaVisita([L("1", "feito")])?.texto).toBe("1 de 1 feito");
    expect(feitosDaVisita([])).toBeNull();
  });
});

describe("parte 6: o bloco Precisa de você", () => {
  it("junta as visitas na ordem, com os adicionais a decidir de cada uma", () => {
    const p = pendentesDaOs(
      [
        { atividadeId: "v1", linhas: [L("1", "feito"), L("2", "parado")] },
        { atividadeId: "v2", linhas: [L("1", "feito"), L("3", "atencao"), L("4", "andamento")] },
      ],
      [
        { equipamentoId: "1", atividadeId: "v2", statusCobranca: "A_AVALIAR" },
        { equipamentoId: "1", atividadeId: "v1", statusCobranca: "COBRAR" },
        { equipamentoId: "3", atividadeId: "v2", statusCobranca: "A_AVALIAR" },
        { equipamentoId: "3", atividadeId: "v2", statusCobranca: "A_AVALIAR" },
      ],
    );
    expect(p.map((x) => [x.atividadeId, x.linha.equipamentoId, x.aDecidir])).toEqual([["v1", "2", 0], ["v2", "1", 1], ["v2", "3", 2]]);
  });
});
