/** O aviso "Alterado por Fulano às HH:MM": a comparação (lib/ao-mesmo-tempo/edicao) e a pergunta da tela (gravar) */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { compararEdicao, fraseDaMudanca } from "@/lib/ao-mesmo-tempo/edicao";
import { instanteBR } from "@/lib/fuso";

const confirmar = vi.hoisted(() => vi.fn());
vi.mock("@/components/ui/avisos", () => ({ confirmar }));
import { gravarConferindoMudanca } from "@/lib/ao-mesmo-tempo/gravar";

describe("compararEdicao", () => {
  const atual = { valor: { rotulo: "Valor", valor: "150.00", texto: "R$ 150,00", tipo: "numero" as const }, venc: { rotulo: "Vencimento", valor: new Date("2027-02-10T00:00:00Z"), tipo: "dia" as const }, obs: { rotulo: "Observação", valor: null } };
  it("sem o que a tela abriu, não compara nada (integração, tela antiga)", () => {
    expect(compararEdicao(undefined, { valor: 1 }, atual)).toEqual({ intocados: [], conflitos: [] });
  });
  it("o mesmo valor escrito de outro jeito não é mudança", () => {
    expect(compararEdicao({ valor: 150, venc: "2027-02-10", obs: "" }, { valor: 150, venc: "2027-02-10", obs: null }, atual)).toEqual({ intocados: [], conflitos: [] });
  });
  it("campo que só o outro mudou fica com ele; campo que os dois mudaram é conflito; os dois com o mesmo valor, não", () => {
    expect(compararEdicao({ valor: 100, venc: "2027-02-05" }, { valor: 100, venc: "2027-02-20" }, atual)).toEqual({ intocados: ["valor"], conflitos: [{ campo: "venc", rotulo: "Vencimento", agora: "10/02/2027" }] });
    expect(compararEdicao({ valor: 100 }, { valor: 150 }, atual).conflitos).toEqual([]);
  });
  it("o rateio é comparado pelas linhas, em qualquer ordem", () => {
    const linhas = [{ categoriaId: "a", valor: 60, centros: [] }, { categoriaId: "b", valor: 40, centros: [{ centroCustoId: "x", valor: 40 }] }];
    const r = { rateio: { rotulo: "Rateio", valor: linhas, tipo: "rateio" as const } };
    expect(compararEdicao({ rateio: [...linhas].reverse() }, { rateio: linhas }, r)).toEqual({ intocados: [], conflitos: [] });
  });
  it("a frase: quem, a hora e o que mudou; o dia aparece quando não foi hoje", () => {
    const agora = instanteBR(2027, 1, 10, 15, 0);
    expect(fraseDaMudanca({ nome: "Ana Souza", em: instanteBR(2027, 1, 10, 14, 32) }, ["Valor: R$ 150,00"], agora)).toBe("Alterado por Ana Souza às 14:32. Valor: R$ 150,00.");
    expect(fraseDaMudanca({ nome: "Ana Souza", em: instanteBR(2027, 1, 9, 14, 32) }, [], agora)).toContain("09/02");
    expect(fraseDaMudanca(null)).toBe("Alterado por outra pessoa.");
  });
});

describe("gravarConferindoMudanca", () => {
  const resposta = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status });
  const erro = "Alterado por Ana Souza às 14:32. Valor: R$ 150,00.";
  afterEach(() => { vi.unstubAllGlobals(); confirmar.mockReset(); });

  it("sozinho: grava uma vez, sem pergunta", async () => {
    const f = vi.fn(async () => resposta(200, {})); vi.stubGlobal("fetch", f);
    expect((await gravarConferindoMudanca("/x", { a: 1 })).status).toBe(200);
    expect([f.mock.calls.length, confirmar.mock.calls.length]).toEqual([1, 0]);
  });
  it("mudou: mostra a frase; confirmado, reenvia por cima; Voltar devolve a recusa e não grava", async () => {
    const f = vi.fn(async (_u: string, o: RequestInit) => (JSON.parse(String(o.body)).gravarPorCima ? resposta(200, {}) : resposta(409, { mudou: true, erro }))); vi.stubGlobal("fetch", f);
    confirmar.mockResolvedValueOnce(true);
    expect((await gravarConferindoMudanca("/x", { a: 1 })).status).toBe(200);
    expect(confirmar.mock.calls[0][0].mensagem).toContain(erro);
    confirmar.mockResolvedValueOnce(false);
    const r = await gravarConferindoMudanca("/x", { a: 1 });
    expect([r.status, (await r.json()).erro, f.mock.calls.length]).toEqual([409, erro, 3]);
  });
  it("outra recusa 409 segue sem pergunta", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => resposta(409, { erro: "Conta conciliada." })));
    expect((await gravarConferindoMudanca("/x", {})).status).toBe(409);
    expect(confirmar).not.toHaveBeenCalled();
  });
});

describe("o lápis do detalhe", () => {
  // Um "antes" vazio com a categoria preenchida no banco faria o aviso aparecer para quem trabalha sozinho
  it.each(["pagar", "receber"])("conta a %s: manda a categoria e o centro gravados na conta", (lado) => {
    const tela = readFileSync(`components/financeiro/detalhe/detalhe-conta-${lado}.tsx`, "utf8");
    expect(tela).toContain("categoriaId: d.categoriaId, centroCustoId: d.centroCustoId }");
  });
});
