/**
 * "OS sem técnico" (sino e Pendências) passou a listar os status em aberto (STATUS_OS_EM_ABERTO) em vez de "não é
 * final": com a lista o banco usa o índice de status, e o resultado só é o mesmo enquanto a lista e os finais cobrem
 * todo o enum. Status novo no schema sem entrar em um dos dois quebra este teste.
 */
import { describe, expect, it } from "vitest";
import { StatusOS } from "@prisma/client";
import { STATUS_OS_EM_ABERTO } from "@/lib/os/sem-tecnico";
import { STATUS_FINAIS_OS } from "@/lib/os/prazo-execucao";

describe("STATUS_OS_EM_ABERTO", () => {
  it("em aberto + finais = todo o enum StatusOS, sem repetir", () => {
    const juntos = [...STATUS_OS_EM_ABERTO, ...STATUS_FINAIS_OS];
    expect(new Set(juntos).size).toBe(juntos.length);
    expect([...juntos].sort()).toEqual(Object.values(StatusOS).sort());
  });
});
