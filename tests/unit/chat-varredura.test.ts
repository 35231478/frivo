/**
 * VARREDURA DO CHAT — as regras puras das correções (dados fictícios):
 *  - o motivo da recusa da CONVERSA (sem encarregado, fora da equipe, setor sumido ou inativo) aparece como o servidor
 *    disse — não "Esta OS não está atribuída…" nem "OS não encontrada.";
 *  - a mensagem do chat não espera a atividade travada; a correção do equipamento da foto, recusada, não trava;
 *  - o tempo real avisa quando a presença/situação dos técnicos muda (sem mensagem nova);
 *  - o ✓✓ do outro lado e a principal "para mim" (os filtros).
 */
import { describe, expect, it, vi } from "vitest";
import { motivoDaRecusa } from "@/lib/tecnico/chat";
import { MSG_FORA_DA_EQUIPE, MSG_SEM_ENCARREGADO, MSG_SETOR_INATIVO, MSG_SETOR_NAO_ENCONTRADO } from "@/lib/chat/canais";
import { NAO_ESPERAM, NAO_TRAVAM } from "@/lib/tecnico/offline/trava";
import { travaAtividade } from "@/lib/tecnico/offline/motor";
import { LacoNovidades, type AmbienteLaco } from "@/lib/chat/novidades-cliente";
import { doOutroLado, principalParaMim } from "@/lib/execucao/comentarios";

describe("o motivo da recusa no app", () => {
  it("a recusa da conversa fala por si (com ou sem OS); a da OS continua dizendo o que fazer", () => {
    expect(motivoDaRecusa(403, MSG_SEM_ENCARREGADO, false)).toBe(MSG_SEM_ENCARREGADO);
    expect(motivoDaRecusa(403, MSG_SEM_ENCARREGADO, true)).toBe(MSG_SEM_ENCARREGADO);
    expect(motivoDaRecusa(403, MSG_FORA_DA_EQUIPE, false)).toBe(MSG_FORA_DA_EQUIPE);
    expect(motivoDaRecusa(404, MSG_SETOR_NAO_ENCONTRADO, false)).toBe(MSG_SETOR_NAO_ENCONTRADO);
    expect(motivoDaRecusa(409, MSG_SETOR_INATIVO, true)).toBe(MSG_SETOR_INATIVO);
    // a da OS, como sempre
    expect(motivoDaRecusa(403, "Sem permissão para esta ação. Fale com o administrador.", true)).toBe("Esta OS é de outro colaborador.");
    expect(motivoDaRecusa(404, "Atividade não encontrada. Atualize a página.", true)).toBe("OS não encontrada. Envie sem OS ou troque a OS.");
  });
});

describe("a fila do app", () => {
  it("a mensagem do chat não espera a atividade travada; a correção do equipamento da foto, recusada, não trava o serviço", () => {
    expect(NAO_ESPERAM.has("comentario")).toBe(true);
    expect(NAO_ESPERAM.has("concluir")).toBe(false);
    expect(travaAtividade({ estado: "erro", tipo: "fotoChatEquipamento" })).toBe(false);
    expect(travaAtividade({ estado: "erro", tipo: "concluir" })).toBe(true);
    expect(NAO_TRAVAM.has("fotoChatEquipamento")).toBe(true);
  });
});

describe("o tempo real do escritório", () => {
  it("avisa quando a presença ou a situação de um técnico muda, mesmo sem mensagem nova", async () => {
    const respostas: (() => Promise<Response>)[] = [];
    const amb: AmbienteLaco = {
      fetch: vi.fn(async () => { const r = respostas.shift(); return r ? r() : new Promise<Response>(() => {}); }) as any,
      escondida: () => false, aoAparecer: () => () => {}, dormir: async () => {}, agora: () => 0,
    };
    const ok = (corpo: object) => async () => new Response(JSON.stringify(corpo), { status: 200 });
    const estado = (tipo: string) => [{ usuarioId: "uI", situacao: { tipo }, contatoEm: null, online: false }];
    respostas.push(
      ok({ marca: "1.0", mudou: false, naoLidas: 0, tecnicos: estado("SEM_ATIVIDADE") }),
      ok({ marca: "1.0", mudou: false, naoLidas: 0, tecnicos: estado("SEM_ATIVIDADE") }),
      ok({ marca: "1.0", mudou: false, naoLidas: 0, tecnicos: estado("EM_EXECUCAO") }),
    );
    const laco = new LacoNovidades("/api/conversas/novidades", amb);
    const recebidas: any[] = [];
    const sair = laco.assinar((r) => recebidas.push(r));
    for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0));
    expect(recebidas.map((r) => r.tecnicos[0].situacao.tipo)).toEqual(["SEM_ATIVIDADE", "EM_EXECUCAO"]);
    expect(recebidas.every((r) => r.mudou === false)).toBe(true);
    sair(); laco.parar();
  });
});

describe("os filtros do ✓✓ e da OS", () => {
  it("o escritório lê o que veio do app; o técnico lê o do escritório para ele ou para todos", () => {
    expect(doOutroLado("ESCRITORIO", "uO")).toEqual({ origem: "APP" });
    expect(doOutroLado("APP", "uI")).toEqual({ origem: { not: "APP" }, OR: [{ paraUsuarioId: null }, { paraUsuarioId: "uI" }] });
  });
  it("da principal, o técnico vê a para todos, a para ele e a dele; os outros canais passam", () => {
    expect(principalParaMim("uI")).toEqual({ OR: [{ canal: { not: "PRINCIPAL" } }, { paraUsuarioId: null }, { paraUsuarioId: "uI" }, { usuarioId: "uI" }] });
  });
});
