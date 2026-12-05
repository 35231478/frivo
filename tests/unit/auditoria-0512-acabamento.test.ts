/**
 * Auditoria 05/12 do app do técnico — PR 3 (acabamento): C2, C3, C4, C9 (regras puras).
 * C1 e C5 têm a prova nos testes de tela (aviso-cliente-ui, tecnico-acao-os, app-tecnico-ui, os-aceite-ui, app-campo-leva1-ui).
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null }) }));

import { motivoDaRespostaLista } from "@/lib/tecnico/offline/motor";
import { MSG_CHAT_SEM_PERMISSAO, textoDaCarga } from "@/components/tecnico/chat";
import { resumoDoDia, textoSemDadosDoDia } from "@/components/tecnico/meu-dia";
import { MSG_CONVERSA_SEM_SINAL } from "@/lib/tecnico/chat";
import type { CartaoTela } from "@/lib/tecnico/offline/tipos";

const resposta = (status: number, corpo: unknown) => ({ status, json: async () => { if (corpo === undefined) throw new Error("sem corpo"); return corpo; } });

describe("C2/C3 — o servidor respondeu com erro: o motivo dele, não 'Sem sinal'", () => {
  it("motivoDaRespostaLista: o `erro` (ou `error`) do servidor; sem corpo, o código", async () => {
    expect(await motivoDaRespostaLista(resposta(403, { erro: "Você não está mais nesta equipe." }))).toBe("Você não está mais nesta equipe.");
    expect(await motivoDaRespostaLista(resposta(400, { error: "Pedido inválido." }))).toBe("Pedido inválido.");
    expect(await motivoDaRespostaLista(resposta(500, undefined))).toBe("O servidor não respondeu (erro 500).");
    expect(await motivoDaRespostaLista(resposta(502, { erro: "  " }))).toBe("O servidor não respondeu (erro 502).");
  });

  it("Chat (C3): com o motivo do servidor, o aviso diz o motivo (e que mostra a conversa guardada); 'Sem sinal' só sem sinal", () => {
    const hora = new Date(2026, 11, 5, 9, 30).getTime();
    const guardada = { dados: {} as never, baixadoEm: hora };
    const recusa = textoDaCarga({ ...guardada, erro: "Você não está mais nesta equipe." }, false);
    expect(recusa).toContain("Você não está mais nesta equipe.");
    expect(recusa).toContain("Mostrando a conversa da última sincronização");
    expect(recusa).not.toMatch(/sem sinal/i);
    expect(textoDaCarga({ dados: null, baixadoEm: null, erro: "O servidor não respondeu (erro 500)." }, false))
      .toBe("O servidor não respondeu (erro 500). Toque em Atualizar para tentar de novo.");
    // sem sinal de verdade: como antes
    expect(textoDaCarga(guardada, true)).toMatch(/^Sem sinal: conversa da última sincronização \(às \d{2}:\d{2}\)\.$/);
    expect(textoDaCarga({ dados: null, baixadoEm: null }, true)).toBe(MSG_CONVERSA_SEM_SINAL);
  });

  it("Meu dia (C2): sem nada guardado — com o motivo do servidor, ele; sem sinal, o texto de sempre; com sinal e sem motivo, nunca 'Sem sinal'", () => {
    expect(textoSemDadosDoDia("O servidor não respondeu (erro 500).", false)).toEqual({ causa: "erro", titulo: "Não foi possível baixar o seu dia", texto: "O servidor não respondeu (erro 500). Toque em Tentar de novo." });
    expect(textoSemDadosDoDia(undefined, true)).toEqual({ causa: "sem-sinal", titulo: "Sem sinal e nada guardado ainda", texto: "Abra o app com internet uma vez para baixar o seu dia." });
    const comSinal = textoSemDadosDoDia(undefined, false);
    expect(comSinal.causa).toBe("erro");
    expect(`${comSinal.titulo} ${comSinal.texto}`).not.toMatch(/sem sinal/i);
  });
});

describe("C4 — a OS cancelada não vira a 'próxima' do Meu dia", () => {
  const cartao = (atividadeId: string, status: string) => ({ atividadeId, status, avisos: [] }) as unknown as CartaoTela;
  it("pula a CANCELADA como pula a CONCLUIDA", () => {
    expect(resumoDoDia([cartao("a1", "CANCELADA"), cartao("a2", "AGENDADA")], []).proxima).toBe("a2");
    expect(resumoDoDia([cartao("a1", "CONCLUIDA"), cartao("a2", "CANCELADA"), cartao("a3", "EM_ANDAMENTO")], []).proxima).toBe("a3");
    expect(resumoDoDia([cartao("a1", "CANCELADA")], []).proxima).toBeNull();
  });
});

describe("C9 — a permissão do chat cita as duas que valem", () => {
  it("OS › Editar ou OS › Concluir (o mesmo `podeGravar` do app)", () => {
    expect(MSG_CHAT_SEM_PERMISSAO).toBe("Para escrever no chat é preciso a permissão OS › Editar ou OS › Concluir.");
  });
});
