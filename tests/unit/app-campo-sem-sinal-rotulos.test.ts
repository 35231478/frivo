/**
 * Varredura do operacional (cobertura-operacional.md), app do técnico sem sinal:
 *  - VO-26: o Excluir de "Minhas despesas" sem sinal avisa "Exclusão guardada." (como "Correção guardada."), não
 *    "Despesa excluída." — a exclusão ainda está no aparelho;
 *  - VO-27: a mensagem do chat ainda na fila leva o local da OS, então o título do trecho ("Hoje · OS-1247 · Loja Norte")
 *    é o mesmo antes e depois de enviada (antes, na fila, saía o cliente e trocava ao subir).
 */
import { describe, expect, it } from "vitest";
import { avisoDaExclusao } from "@/lib/tecnico/despesas";
import { mapaDeAtividades } from "@/lib/tecnico/chat";
import { tituloDoTrecho, type OsDoDia } from "@/lib/chat/regras";

describe("VO-26: aviso do Excluir da despesa", () => {
  it("sem sinal diz que ficou guardada; com sinal, excluída", () => {
    expect(avisoDaExclusao(true)).toBe("Exclusão guardada.");
    expect(avisoDaExclusao(false)).toBe("Despesa excluída.");
  });
});

describe("VO-27: a OS da mensagem na fila leva o local", () => {
  const DIA: OsDoDia[] = [{ osId: "osA", numero: "OS-1247", cliente: "Academia Fictícia", local: "Loja Norte", emAndamento: false, atividadeId: "aA" }];

  it("da OS do dia: o título do trecho na fila é o mesmo de depois de enviada", () => {
    const os = mapaDeAtividades(DIA).get("aA")!;
    expect(os.local).toBe("Loja Norte");
    expect(tituloDoTrecho({ dia: "Hoje", comOs: true, os })).toBe("Hoje · OS-1247 · Loja Norte");
  });

  it("da OS que veio com a conversa (outro dia): também com o local", () => {
    const os = mapaDeAtividades([], [{ atividadeId: "aV", osId: "osV", osNumero: "OS-9", cliente: "Escola Fictícia", local: "Bloco B" }]).get("aV")!;
    expect(tituloDoTrecho({ dia: "Ontem", comOs: true, os })).toBe("Ontem · OS-9 · Bloco B");
  });

  it("sem local, segue o cliente (como antes)", () => {
    const os = mapaDeAtividades([{ ...DIA[0], local: undefined }]).get("aA")!;
    expect("local" in os).toBe(false);
    expect(tituloDoTrecho({ dia: "Hoje", comOs: true, os })).toBe("Hoje · OS-1247 · Academia Fictícia");
  });
});
