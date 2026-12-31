/** Documentos em lote: as regras puras e o que a tela de novo envio deixa escolher. */
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { EMAILS_POR_VEZ, LOTE_MAX, lerPedidoDeLote, situacaoNoLote, textoDoLote } from "@/lib/documentos/lote";
import { NovoLote } from "@/components/documentos-em-lote/novo-lote";
import { enviarEmails, textoDosEmails } from "@/components/documentos-em-lote/email-a-quem-falta";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

describe("documentos em lote", () => {
  it("o andamento conta quem falta, sem os cancelados", () => {
    expect(textoDoLote({ total: 7, assinados: 1 })).toBe("Faltam 6 de 7");
    expect(textoDoLote({ total: 7, assinados: 6 })).toBe("Falta 1 de 7");
    expect(situacaoNoLote({ assinaturaEm: new Date(), canceladoEm: null })).toBe("ASSINADO");
    expect(situacaoNoLote({ assinaturaEm: null, canceladoEm: new Date() })).toBe("CANCELADO");
    expect(situacaoNoLote({ assinaturaEm: null, canceladoEm: null })).toBe("FALTA");
  });

  it("o pedido descarta o que não é texto e repetidos", () => {
    expect(lerPedidoDeLote({ modeloId: "m", valores: { a: "x" }, colaboradorIds: ["1", "1", 2, null] })).toMatchObject({ modeloId: "m", valores: { a: "x" }, colaboradorIds: ["1"] });
    expect(LOTE_MAX).toBe(200);
  });

  it("a tela mostra o motivo do modelo indisponível e não deixa escolher quem está sem CPF", () => {
    const html = renderToStaticMarkup(createElement(NovoLote, { emailAtivo: true, modelos: [{ id: "a", nome: "Aditivo", tipo: "ADITIVO", texto: "", motivo: null }, { id: "e", nome: "Ficha de EPI", tipo: "EPI", texto: "", motivo: "Pede lista de itens" }],
      colaboradores: [{ id: "1", nome: "Bruno Exemplo", cargoId: null, cargo: null, temCpf: true, temEmail: true }, { id: "2", nome: "Igor Modelo", cargoId: null, cargo: null, temCpf: false, temEmail: false }] }));
    expect(html).toContain("Ficha de EPI · Pede lista de itens");
    expect(html).toContain("Selecionar todos (1)");
    expect(html).toMatch(/<input[^>]*disabled=""[^>]*data-pessoa="2"/);
    expect(html).not.toMatch(/<input[^>]*disabled=""[^>]*data-pessoa="1"/);
  });

  it("os e-mails saem em blocos, e um erro geral interrompe", async () => {
    const blocos: string[][] = [], andamento: number[] = [], ids = Array.from({ length: 12 }, (_, i) => `d${i}`);
    vi.stubGlobal("fetch", vi.fn(async (_: string, o: any) => { const b = JSON.parse(o.body).ids; blocos.push(b); return new Response(JSON.stringify({ envios: b.map((id: string) => ({ id, ok: id !== "d1", erro: null })) }), { status: 200 }); }));
    const r = await enviarEmails("l1", ids, (n) => andamento.push(n));
    expect(blocos.map((b) => b.length)).toEqual([EMAILS_POR_VEZ, EMAILS_POR_VEZ, 2]);
    expect([r, andamento]).toEqual([{ enviados: 11, falhas: 1, erro: null }, [5, 10, 12]]);
    expect(textoDosEmails(r)).toBe("11 e-mails enviados, 1 não enviado.");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ erro: "Configure o e-mail." }), { status: 409 })));
    expect(await enviarEmails("l1", ids, () => {})).toEqual({ enviados: 0, falhas: 0, erro: "Configure o e-mail." });
    vi.unstubAllGlobals();
  });
});
