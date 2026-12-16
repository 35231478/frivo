/**
 * Varredura do Operacional 1 (16/12), OP B1, B3, B4 e B9: código morto de Operações.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const fonte = (p: string) => readFileSync(p, "utf8");

describe("código morto de Operações", () => {
  it("B1: a Nova OS não tem mais o modo 'Aceitar solicitação' (o aceite é na gaveta da Agenda)", () => {
    const nova = fonte("app/(dashboard)/ordens/nova/page.tsx");
    expect(nova).not.toMatch(/solicitacao|Solicitacao|Aceitar e agendar/);
    expect(fonte("components/calendario/aceitar-na-gaveta.tsx")).toContain("/aceitar");
  });

  it("B3 e B9: sem export que ninguém importa", () => {
    expect(fonte("components/os/os-separacao.tsx")).not.toContain("resumoDaLista");
    expect(fonte("components/ordens/ordens-lista-client.tsx")).not.toContain("export const TITULO_PRAZO_HERDADO");
    expect(fonte("components/atividades/atividades-lista-client.tsx")).not.toContain("export const ROTA_ATIVIDADES");
  });

  it("B4: os contadores rápidos da lista de OS voltam a explicar o filtro (as dicas importadas eram ignoradas)", () => {
    const lista = fonte("components/ordens/ordens-lista-client.tsx");
    for (const d of ["DICA_FILTRO_AGUARDANDO", "DICA_FILTRO_CONFERIR", "DICA_SEM_AGENDAMENTO", "DICA_MATERIAIS_A_CONFERIR", "DICA_OS_A_FATURAR", "DICA_FILTRO_MATERIAL", "DICA_FILTRO_ORCAMENTO"]) {
      expect(lista).toContain(`dica: ${d} }`);
    }
    expect(lista).toContain("ativo: ligado, dica: r.dica,");
  });
});
