/**
 * Auditoria 05/12 do app do técnico — PR 3 (acabamento): C2, C3, C4, C6–C9 (regras puras).
 * C1 e C5 têm a prova nos testes de tela (aviso-cliente-ui, tecnico-acao-os, app-tecnico-ui, os-aceite-ui, app-campo-leva1-ui).
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null }) }));

import { motivoDaRespostaLista } from "@/lib/tecnico/offline/motor";
import { MSG_CHAT_SEM_PERMISSAO, textoDaCarga } from "@/components/tecnico/chat";
import { resumoDoDia, textoSemDadosDoDia } from "@/components/tecnico/meu-dia";
import { MSG_CONVERSA_SEM_SINAL } from "@/lib/tecnico/chat";
import type { CartaoTela, OperacaoFila } from "@/lib/tecnico/offline/tipos";
import { gravacaoRecusada, LEGENDA_DESPESAS_PENDENTES, MSG_A_RECEBER, MSG_SAIR_SEM_SINAL, nomesDosRetratos, semSinalParaSair } from "@/components/tecnico/perfil";
import { ROTULO_SITUACAO, SEM_OS } from "@/lib/tecnico/despesas";

const resposta = (status: number, corpo: unknown) => ({ status, json: async () => { if (corpo === undefined) throw new Error("sem corpo"); return corpo; } });

describe("C2/C3 — o servidor respondeu com erro: o motivo dele, não 'Sem sinal'", () => {
  it("motivoDaRespostaLista: o `erro` (ou `error`) do servidor; sem corpo, o código", async () => {
    expect(await motivoDaRespostaLista(resposta(403, { erro: "Você não está mais nesta equipe." }))).toBe("Você não está mais nesta equipe.");
    expect(await motivoDaRespostaLista(resposta(400, { error: "Pedido inválido. Atualize a página e tente de novo." }))).toBe("Pedido inválido. Atualize a página e tente de novo.");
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
    // A Agenda usa o mesmo cartão (A9): a mesma regra, com o nome dela
    expect(textoSemDadosDoDia("O servidor não respondeu (erro 502).", false, "a sua agenda").titulo).toBe("Não foi possível baixar a sua agenda");
    expect(textoSemDadosDoDia(undefined, true, "a sua agenda").texto).toBe("Abra o app com internet uma vez para baixar a sua agenda.");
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

describe("C6 — os termos do resumo são os do detalhe", () => {
  it("o 'a receber' se explica nos termos do extrato; o total das despesas usa o rótulo das linhas", () => {
    expect(MSG_A_RECEBER).toBe("A receber = prevista + liberada.");
    expect(LEGENDA_DESPESAS_PENDENTES).toBe(ROTULO_SITUACAO.PENDENTE.toLowerCase());
  });
});

describe("C7 — Sair sem sinal avisa (antes falhava calado)", () => {
  it("offline pelo motor ou pelo navegador = sem sinal para sair", () => {
    expect(semSinalParaSair("offline")).toBe(true);
    expect(semSinalParaSair("sincronizado")).toBe(false);
    expect(MSG_SAIR_SEM_SINAL).toMatch(/^Sem sinal: .*Nada foi perdido\.$/);
  });
});

describe("C8 — Não enviadas: qual equipamento, qual item, e 'sem OS'", () => {
  const retrato = {
    execucao: { equipamentos: [{ equipamento: { id: "eq1", titulo: "Split Sala 1" }, itens: [{ id: "it1", texto: "Pressão de sucção" }] }] },
    equipamentosUnidade: [{ id: "eq2", titulo: "Cassete Recepção" }],
  } as never;
  const nomes = nomesDosRetratos([{ retrato }]);
  const op = (o: Record<string, unknown>) => ({ seq: 1, estado: "erro", erro: "Atividade concluída.", ...o }) as unknown as OperacaoFila;

  it("o título diz o equipamento e o item do checklist (o técnico sabe o que refazer depois de descartar)", () => {
    expect(nomes).toEqual({ equipamentos: { eq1: "Split Sala 1", eq2: "Cassete Recepção" }, itens: { it1: "Pressão de sucção" } });
    expect(gravacaoRecusada(op({ tipo: "resposta", atividadeId: "a1", equipamentoId: "eq1", itemId: "it1" }), { a1: "OS-123 · Bom Preço" }, nomes).titulo)
      .toBe("Resposta do checklist — Split Sala 1 · “Pressão de sucção” — OS-123 · Bom Preço");
    expect(gravacaoRecusada(op({ tipo: "vincular", atividadeId: "a1", equipamentoId: "eq2" }), { a1: "OS-123" }, nomes).titulo)
      .toBe("Equipamento vinculado — Cassete Recepção — OS-123");
    // sem a cópia da OS no aparelho: como antes (nunca um id cru)
    expect(gravacaoRecusada(op({ tipo: "resposta", atividadeId: "a9", equipamentoId: "x", itemId: "y" }), {}).titulo).toBe("Resposta do checklist");
  });

  it("o rótulo que faltava ('fotoChatEquipamento' aparecia cru) e 'sem OS' no que não é de OS", () => {
    expect(gravacaoRecusada(op({ tipo: "fotoChatEquipamento", atividadeId: "a1" }), { a1: "OS-123" }).titulo).toBe("Equipamento da foto do chat — OS-123");
    expect(gravacaoRecusada(op({ tipo: "despesa", atividadeId: SEM_OS }), {}).titulo).toBe("Despesa de campo — sem OS");
  });
});

describe("C9 — a permissão do chat cita as duas que valem", () => {
  it("OS › Editar ou OS › Concluir (o mesmo `podeGravar` do app)", () => {
    expect(MSG_CHAT_SEM_PERMISSAO).toBe("Para escrever no chat é preciso a permissão OS › Editar ou OS › Concluir.");
  });
});
