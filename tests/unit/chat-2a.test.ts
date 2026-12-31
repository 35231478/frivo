/**
 * CHAT-2A — as regras PURAS de "Meu encarregado": quem vê cada canal (num lugar só), a chave da conversa no app, a
 * fila separada por conversa, o destino do envio, os endereços (o do push) e o formato da mensagem.
 */
import { describe, expect, it } from "vitest";
import {
  adminVeTodosOsCanais, donoDaMensagem, encarregadoDe, lerChaveConversa, membroDaChave, SO_PRINCIPAL, visivelNaOs,
} from "@/lib/chat/canais";
import {
  chaveNoAparelho, CHAVE_CONVERSA, destinoDoEnvio, filaDaConversa, iniciais, listaValida, placeholderEncarregado, temLista, urlDaConversa,
} from "@/lib/tecnico/chat";
import { comentarioSchema } from "@/lib/tecnico/comentarios";
import { urlConversaApp } from "@/lib/chat/regras";
import { lerVista, urlDaVista } from "@/components/tecnico/contexto";
import type { OperacaoFila } from "@/lib/tecnico/offline/tipos";

describe("quem vê cada canal (lib/chat/canais.ts)", () => {
  it("o admin vê todos (a decisão num ponto só); o resto, não", () => {
    expect(adminVeTodosOsCanais({ role: "ADMIN" })).toBe(true);
    for (const role of ["OPERADOR", "TECNICO", null, undefined]) expect(adminVeTodosOsCanais({ role })).toBe(false);
    expect(adminVeTodosOsCanais(null)).toBe(false);
  });

  it("a conversa do encarregado de um técnico: a que ele escreveu (sem destinatário) e a que o líder escreveu PARA ele", () => {
    expect(encarregadoDe(["uD"])).toEqual({ canal: "ENCARREGADO", OR: [{ paraUsuarioId: { in: ["uD"] } }, { paraUsuarioId: null, usuarioId: { in: ["uD"] } }] });
    // nenhuma conversa: um filtro que não acha nada (nunca "tudo")
    expect(encarregadoDe([])).toEqual({ id: { in: [] } });
    expect(donoDaMensagem({ usuarioId: "uL", paraUsuarioId: "uD" })).toBe("uD");
    expect(donoDaMensagem({ usuarioId: "uD", paraUsuarioId: null })).toBe("uD");
  });

  it("na OS: o admin tudo; quem vê conversas do encarregado, a principal e elas; os demais, só a principal", () => {
    // A26: tudo menos a conversa da OS (tela própria)
    expect(visivelNaOs({ role: "ADMIN" }, [])).toEqual({ canal: { not: "OS" } });
    expect(visivelNaOs({ role: "OPERADOR" }, [])).toEqual(SO_PRINCIPAL);
    expect(visivelNaOs({ role: "TECNICO" }, ["uD"])).toEqual({ OR: [SO_PRINCIPAL, encarregadoDe(["uD"])] });
    expect(SO_PRINCIPAL).toEqual({ canal: "PRINCIPAL" });
  });

  it("a chave da conversa no app: só as conhecidas; o resto é a principal", () => {
    expect(lerChaveConversa("encarregado")).toBe("encarregado");
    expect(lerChaveConversa("equipe:uD")).toBe("equipe:uD");
    for (const v of [null, undefined, "", "principal", "equipe:", "setor:", "ENCARREGADO"]) expect(lerChaveConversa(v)).toBe("principal");
    // CHAT-2 (PR B): a conversa de um setor
    expect(lerChaveConversa("setor:s1")).toBe("setor:s1");
    expect(membroDaChave("equipe:uD")).toBe("uD");
    expect(membroDaChave("encarregado")).toBeNull();
    expect(membroDaChave("principal")).toBeNull();
  });
});

describe("o app: a conversa aberta", () => {
  const op = (dados: Record<string, unknown>, tipo = "comentario") => ({ seq: 1, tipo, atividadeId: "sem-os", dados: { clientId: "x", texto: "t", ...dados }, estado: "pendente", criadoEm: "" }) as unknown as OperacaoFila;
  const fila = [op({ clientId: "p" }), op({ clientId: "e", canal: "ENCARREGADO" }), op({ clientId: "m", canal: "ENCARREGADO", paraUsuarioId: "uD" }), op({ clientId: "n", canal: "ENCARREGADO", paraUsuarioId: "uE" }), op({}, "despesa")];
  const ids = (f: OperacaoFila[]) => f.map((o) => (o.tipo === "comentario" ? o.dados.clientId : o.tipo));

  it("a fila separa as mensagens de cada conversa (nenhuma aparece na outra; o resto da fila passa)", () => {
    expect(ids(filaDaConversa(fila, "principal"))).toEqual(["p", "despesa"]);
    expect(ids(filaDaConversa(fila, "encarregado"))).toEqual(["e", "despesa"]);
    expect(ids(filaDaConversa(fila, "equipe:uD"))).toEqual(["m", "despesa"]);
    expect(ids(filaDaConversa(fila, "equipe:uX"))).toEqual(["despesa"]);
  });

  it("o destino do envio: a principal exatamente como sempre; a do encarregado com o canal; a do membro com o destinatário", () => {
    expect(destinoDoEnvio("principal")).toEqual({});
    expect(destinoDoEnvio("encarregado")).toEqual({ canal: "ENCARREGADO" });
    expect(destinoDoEnvio("equipe:uD")).toEqual({ canal: "ENCARREGADO", paraUsuarioId: "uD" });
  });

  it("endereços e a guardada no aparelho: a principal como sempre (a guardada de antes vale); cada outra à parte", () => {
    expect(urlDaConversa("principal", null)).toBe("/api/tecnico/conversas");
    expect(urlDaConversa("principal", "m1")).toBe("/api/tecnico/conversas?ate=m1");
    expect(urlDaConversa("encarregado", null)).toBe("/api/tecnico/conversas?c=encarregado");
    expect(urlDaConversa("equipe:uD", "m1")).toBe("/api/tecnico/conversas?c=equipe%3AuD&ate=m1");
    expect(chaveNoAparelho("principal")).toBe(CHAVE_CONVERSA);
    expect(chaveNoAparelho("equipe:uD")).toBe("conversas:equipe:uD");
  });

  it("a lista só aparece com mais que a principal; o formato guardado é conferido", () => {
    const p = { chave: "principal" as const, nome: "Escritório", detalhe: null, imagem: null, naoLidas: 0 };
    expect(temLista(null)).toBe(false);
    expect(temLista([p])).toBe(false);
    expect(temLista([p, { ...p, chave: "encarregado" }])).toBe(true);
    expect(listaValida({ conversas: [] })).toBe(true);
    for (const x of [null, {}, { conversas: "x" }, []]) expect(listaValida(x)).toBe(false);
  });

  it("placeholder e iniciais (sem 'você')", () => {
    expect(placeholderEncarregado("encarregado", "Líder da equipe")).toBe("Escreva para o líder da equipe");
    expect(placeholderEncarregado("equipe:uD", "Diego Membro")).toBe("Escreva para Diego Membro");
    expect(iniciais("Diego Membro")).toBe("DM");
    expect(iniciais("  ana   maria souza ")).toBe("AS");
    expect(iniciais("Eva")).toBe("E");
    expect(iniciais("")).toBe("");
  });

  it("o endereço da vista e do push: abre direto na conversa (a principal escolhida na lista também)", () => {
    expect(urlConversaApp()).toBe("/tecnico?ver=chat");
    expect(urlConversaApp(null, "encarregado")).toBe("/tecnico?ver=chat&c=encarregado");
    expect(urlConversaApp(null, "equipe:uD")).toBe("/tecnico?ver=chat&c=equipe%3AuD");
    expect(lerVista("?ver=chat")).toEqual({ ver: "chat" });
    expect(lerVista("?ver=chat&c=encarregado")).toEqual({ ver: "chat", c: "encarregado" });
    expect(lerVista("?ver=chat&c=equipe%3AuD")).toEqual({ ver: "chat", c: "equipe:uD" });
    expect(lerVista("?ver=chat&c=principal")).toEqual({ ver: "chat", c: "principal" });
    expect(lerVista("?ver=chat&c=lixo")).toEqual({ ver: "chat", c: "principal" });
    expect(urlDaVista({ ver: "chat" })).toBe("/tecnico?ver=chat");
    expect(urlDaVista({ ver: "chat", c: "principal" })).toBe("/tecnico?ver=chat&c=principal");
    expect(urlDaVista({ ver: "chat", c: "equipe:uD" })).toBe("/tecnico?ver=chat&c=equipe%3AuD");
  });
});

describe("o formato da mensagem", () => {
  it("destinatário só na conversa do encarregado; o canal só pode ser ENCARREGADO (o setor vem no PR B)", () => {
    const base = { clientId: "c1", texto: "Oi" };
    expect(comentarioSchema.safeParse({ ...base, canal: "ENCARREGADO", paraUsuarioId: "uD" }).success).toBe(true);
    expect(comentarioSchema.safeParse({ ...base, canal: "ENCARREGADO" }).success).toBe(true);
    expect(comentarioSchema.safeParse(base).success).toBe(true);
    const r = comentarioSchema.safeParse({ ...base, paraUsuarioId: "uD" });
    expect(r.success).toBe(false);
    expect(r.error!.issues[0].message).toBe("Destinatário só na conversa com o líder da equipe.");
    expect(comentarioSchema.safeParse({ ...base, canal: "SETOR" }).success).toBe(false);
    expect(comentarioSchema.safeParse({ ...base, canal: "PRINCIPAL" }).success).toBe(false);
  });
});
