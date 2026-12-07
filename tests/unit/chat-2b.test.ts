/**
 * CHAT-2 (PR B) — as regras PURAS dos setores: quem vê cada conversa de setor (num lugar só), o ✓✓ do outro lado, o
 * texto do aviso de transferência e o lugar dele na conversa, a fila e o envio do app, o formato do que se salva e o
 * ícone da notificação.
 */
import { describe, expect, it } from "vitest";
import {
  autoresQueLeio, encarregadoDe, lerChaveConversa, setorDaChave, setorDe, SO_PRINCIPAL, textoDoAviso, visivelNaOs, type AvisoTransferencia,
} from "@/lib/chat/canais";
import { intercalarAvisos, urlConversaApp, urlConversaSetor } from "@/lib/chat/regras";
import { destinoDoEnvio, filaDaConversa } from "@/lib/tecnico/chat";
import { comentarioSchema } from "@/lib/tecnico/comentarios";
import { paraEdicao, paraSalvar, setoresSchema, NOME_SETOR_MAX, SETORES_MAX } from "@/lib/chat/setores";
import { iconeSeguro } from "@/lib/push/sw";
import type { OperacaoFila } from "@/lib/tecnico/offline/tipos";

describe("quem vê a conversa de setor (lib/chat/canais.ts)", () => {
  it("as mensagens de setor: destes setores e, se pedido, só das conversas destes técnicos; lista vazia = nada", () => {
    expect(setorDe(["s1"])).toEqual({ canal: "SETOR", setorId: { in: ["s1"] } });
    expect(setorDe(null, ["uD"])).toEqual({ canal: "SETOR", OR: [{ paraUsuarioId: { in: ["uD"] } }, { paraUsuarioId: null, usuarioId: { in: ["uD"] } }] });
    expect(setorDe(["s1"], ["uD"])).toMatchObject({ canal: "SETOR", setorId: { in: ["s1"] } });
    expect(setorDe([])).toEqual({ id: { in: [] } });
    expect(setorDe(["s1"], [])).toEqual({ id: { in: [] } });
  });

  it("na OS: o admin tudo; o técnico as dele em qualquer setor; quem atende, as dos setores dele; o resto, só a principal", () => {
    // A26: tudo menos a conversa da OS (tela própria)
    expect(visivelNaOs({ role: "ADMIN" }, [], { atende: ["s1"] })).toEqual({ canal: { not: "OS" } });
    expect(visivelNaOs({ role: "OPERADOR" }, [], { atende: [] })).toEqual(SO_PRINCIPAL);
    expect(visivelNaOs({ role: "OPERADOR" }, [], { atende: ["s1"] })).toEqual({ OR: [SO_PRINCIPAL, setorDe(["s1"])] });
    expect(visivelNaOs({ role: "TECNICO" }, [], { dono: "uD" })).toEqual({ OR: [SO_PRINCIPAL, setorDe(null, ["uD"])] });
    // o líder (dono da equipe) vê o encarregado dela, mas não os setores dos membros
    expect(visivelNaOs({ role: "TECNICO" }, ["uD"], { dono: "uL" })).toEqual({ OR: [SO_PRINCIPAL, encarregadoDe(["uD"]), setorDe(null, ["uL"])] });
  });

  it("a chave do setor no app", () => {
    expect(lerChaveConversa("setor:s1")).toBe("setor:s1");
    expect(lerChaveConversa("setor:")).toBe("principal");
    expect(setorDaChave("setor:s1")).toBe("s1");
    expect(setorDaChave("encarregado")).toBeNull();
    expect(setorDaChave("principal")).toBeNull();
  });

  it("o ✓✓ é do outro lado: o técnico lê o que os outros escreveram; quem atende (ou o líder), só o que o técnico escreveu", () => {
    expect(autoresQueLeio("uD", "uD")).toEqual({ usuarioId: { not: "uD" } });
    expect(autoresQueLeio("uFin", "uD")).toEqual({ usuarioId: "uD" });
  });
});

describe("o aviso de transferência", () => {
  const a: AvisoTransferencia = { id: "t1", criadoEm: "2026-11-12T15:00:00.000Z", de: "Escritório", para: "Financeiro", por: "Ana Souza", motivo: "Folha de pagamento", destino: "setor:s1" };

  it("na de origem: 'Conversa passada para Financeiro', com o atalho; na de destino: 'Conversa recebida de Escritório'", () => {
    expect(textoDoAviso(a, "principal", false)).toEqual({ texto: "Conversa passada para Financeiro", abrir: "setor:s1" });
    expect(textoDoAviso(a, "setor:s1", false)).toEqual({ texto: "Conversa recebida de Escritório", abrir: null });
  });

  it("o escritório vê também quem passou e o motivo; o técnico não", () => {
    expect(textoDoAviso(a, "principal", true).texto).toBe("Conversa passada para Financeiro por Ana Souza · Motivo: Folha de pagamento");
    expect(textoDoAviso({ ...a, motivo: null }, "setor:s1", true).texto).toBe("Conversa recebida de Escritório por Ana Souza");
    expect(textoDoAviso(a, "principal", false).texto).not.toContain("Folha");
  });

  it("o aviso entra no lugar da hora dele (antes da 1ª mensagem mais nova); sem mensagens, aparece sozinho", () => {
    const m = (id: string, criadoEm: string) => ({ id, criadoEm });
    const av = (id: string, criadoEm: string) => ({ id, criadoEm, texto: id });
    const itens = intercalarAvisos([m("m1", "2026-11-12T10:00:00Z"), m("m2", "2026-11-12T12:00:00Z")], [av("depois", "2026-11-12T13:00:00Z"), av("meio", "2026-11-12T11:00:00Z")]);
    expect(itens.map((i) => (i.tipo === "aviso" ? `a:${i.a.id}` : `m:${i.m.id}`))).toEqual(["m:m1", "a:meio", "m:m2", "a:depois"]);
    expect(intercalarAvisos([], [av("so", "2026-11-12T10:00:00Z")]).map((i) => i.tipo)).toEqual(["aviso"]);
    expect(intercalarAvisos([m("m1", "2026-11-12T10:00:00Z")]).map((i) => i.tipo)).toEqual(["mensagem"]);
  });
});

describe("o app: fila, envio e endereços do setor", () => {
  const op = (dados: Record<string, unknown>) => ({ seq: 1, tipo: "comentario", atividadeId: "sem-os", dados: { clientId: "x", texto: "t", ...dados }, estado: "pendente", criadoEm: "" }) as unknown as OperacaoFila;
  const fila = [op({ clientId: "p" }), op({ clientId: "e", canal: "ENCARREGADO" }), op({ clientId: "s1", canal: "SETOR", setorId: "s1" }), op({ clientId: "s2", canal: "SETOR", setorId: "s2" })];
  const ids = (f: OperacaoFila[]) => f.map((o) => (o.tipo === "comentario" ? o.dados.clientId : o.tipo));

  it("a fila separa cada setor (nenhuma mensagem aparece em outra conversa)", () => {
    expect(ids(filaDaConversa(fila, "principal"))).toEqual(["p"]);
    expect(ids(filaDaConversa(fila, "setor:s1"))).toEqual(["s1"]);
    expect(ids(filaDaConversa(fila, "setor:s2"))).toEqual(["s2"]);
    expect(ids(filaDaConversa(fila, "encarregado"))).toEqual(["e"]);
  });

  it("o envio leva o canal e o setor; o formato exige o setor no canal SETOR (e só nele)", () => {
    expect(destinoDoEnvio("setor:s1")).toEqual({ canal: "SETOR", setorId: "s1" });
    const base = { clientId: "c1", texto: "Oi" };
    expect(comentarioSchema.safeParse({ ...base, canal: "SETOR", setorId: "s1" }).success).toBe(true);
    expect(comentarioSchema.safeParse({ ...base, canal: "SETOR" }).success).toBe(false);
    expect(comentarioSchema.safeParse({ ...base, setorId: "s1" }).success).toBe(false);
    expect(comentarioSchema.safeParse({ ...base, canal: "ENCARREGADO", setorId: "s1" }).success).toBe(false);
  });

  it("os endereços: o app abre direto no setor; o escritório, a pessoa naquele setor", () => {
    expect(urlConversaApp(null, "setor:s1")).toBe("/tecnico?ver=chat&c=setor%3As1");
    expect(urlConversaSetor("uD", "s1")).toBe("/conversas?pessoa=uD&setor=s1");
  });

  it("o ícone da notificação aceita a imagem do setor (o endereço conhecido); o resto vira o do Frivo", () => {
    expect(iconeSeguro("/api/publico/setor-imagem/s1?v=123")).toBe("/api/publico/setor-imagem/s1?v=123");
    expect(iconeSeguro("/api/publico/conversa-imagem/e1?v=1")).toBe("/api/publico/conversa-imagem/e1?v=1");
    expect(iconeSeguro("https://exemplo.test/x.png")).toBe("/icons/icon-192.png");
    expect(iconeSeguro("/api/publico/setor-imagem/s1")).toBe("/icons/icon-192.png");
  });
});

describe("Configurações: o que se salva", () => {
  const ok = (setores: unknown[]) => setoresSchema.safeParse({ setores });

  it("o nome: aparado, obrigatório, até 30; nomes repetidos (sem distinguir maiúsculas) recusados; no máximo 20 setores", () => {
    const r = ok([{ nome: "  Financeiro  ", ativo: true, atendentes: [] }]);
    expect(r.success && r.data.setores[0].nome).toBe("Financeiro");
    expect(ok([{ nome: "   ", ativo: true, atendentes: [] }]).success).toBe(false);
    expect(ok([{ nome: "x".repeat(NOME_SETOR_MAX), ativo: true, atendentes: [] }]).success).toBe(true);
    expect(ok([{ nome: "x".repeat(NOME_SETOR_MAX + 1), ativo: true, atendentes: [] }]).success).toBe(false);
    expect(ok([{ nome: "RH", ativo: true, atendentes: [] }, { nome: "rh", ativo: true, atendentes: [] }]).success).toBe(false);
    expect(ok(Array.from({ length: SETORES_MAX + 1 }, (_, i) => ({ nome: `S${i}`, ativo: true, atendentes: [] }))).success).toBe(false);
    expect(ok([{ nome: "RH", ativo: true, atendentes: [], imagem: "data:image/svg+xml;base64,AA==" }]).success).toBe(false);
  });

  it("a tela: a imagem só vai quando mudou (null = tirar); o setor novo vai sem id", () => {
    const tela = paraEdicao({ setores: [{ id: "s1", nome: "RH", ativo: true, imagem: "/api/publico/setor-imagem/s1?v=1", atendentes: ["u1"] }], pessoas: [{ id: "u1", nome: "Ana" }] });
    expect(paraSalvar(tela)).toEqual({ setores: [{ id: "s1", nome: "RH", ativo: true, atendentes: ["u1"] }] });
    tela.setores[0].imagemNova = null;
    tela.setores.push({ chave: "novo-1", nome: "Financeiro", ativo: true, imagem: null, atendentes: [] });
    expect(paraSalvar(tela)).toEqual({ setores: [{ id: "s1", nome: "RH", ativo: true, atendentes: ["u1"], imagem: null }, { nome: "Financeiro", ativo: true, atendentes: [] }] });
  });
});
