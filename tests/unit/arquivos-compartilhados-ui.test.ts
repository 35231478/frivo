// @vitest-environment happy-dom
/** Arquivo recebido (Compartilhar do Android): vai à fila de Importações ou abre a Nova despesa, sem perder arquivo */
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ArquivosCompartilhados } from "@/components/compartilhar/arquivos-compartilhados";
import { documentoPendente } from "@/components/financeiro/lancamento/documento-pendente";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const push = vi.fn();
const avisos = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: avisos.toast }));
const guardados = vi.hoisted(() => ({ lista: [] as File[], leitura: false }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams("") }));
vi.mock("@/components/providers/modulos-provider", () => ({ useModulos: () => ({ tem: () => guardados.leitura, desligados: [] }) }));
vi.mock("@/lib/compartilhar/guardados", () => ({
  lerCompartilhados: async () => guardados.lista,
  guardarCompartilhados: async (a: File[]) => { guardados.lista = a; },
}));

const pdf = (nome: string) => new File([`%PDF ${nome}`], nome, { type: "application/pdf" });
const zip = new File(["x"], "fotos.zip", { type: "application/zip" });
let raiz: Root;
let caixa: HTMLDivElement;
const espera = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
async function montar(arquivos: File[], comLeitura: boolean, resposta?: (url: string) => Response) {
  guardados.lista = arquivos;
  guardados.leitura = comLeitura;
  vi.stubGlobal("fetch", vi.fn(async (url: string) => resposta?.(url) ?? new Response("{}", { status: 200 })));
  caixa = document.createElement("div");
  raiz = createRoot(caixa);
  await act(async () => { raiz.render(h(ArquivosCompartilhados, {})); });
  await espera();
}
const tocar = async (s: string) => { await act(async () => { caixa.querySelector<HTMLElement>(s)!.click(); }); await espera(); };
const chamadas = () => (fetch as any).mock.calls.map((c: any[]) => c[0]);

beforeEach(() => { push.mockClear(); });
afterEach(() => { act(() => raiz.unmount()); });

describe("Arquivo recebido", () => {
  it("nada sai do aparelho antes do toque; depois envia só os aceitos, lê cada um e abre o primeiro", async () => {
    await montar([pdf("a.pdf"), pdf("b.pdf"), zip], true, (url) =>
      Response.json(url.endsWith("/importacoes") ? { recebidos: [{ id: "i1" }, { id: "i2" }], repetidos: [], recusados: [] } : {}));
    expect(chamadas()).toEqual([]);
    await tocar("[data-mandar-fila]");
    expect(chamadas()).toEqual(["/api/contas-pagar/importacoes", "/api/contas-pagar/importacoes/i1/ler", "/api/contas-pagar/importacoes/i2/ler"]);
    expect((fetch as any).mock.calls[0][1].body.getAll("arquivo").map((f: File) => f.name)).toEqual(["a.pdf", "b.pdf"]);
    expect(push).toHaveBeenCalledWith("/financeiro/importacoes?aba=pendentes&doc=i1");
    expect(guardados.lista).toEqual([]);
  });

  it("falhou o envio: os arquivos continuam no aparelho", async () => {
    await montar([pdf("a.pdf")], true, () => Response.json({ erro: "fora do ar" }, { status: 500 }));
    await tocar("[data-mandar-fila]");
    expect(push).not.toHaveBeenCalled();
    expect(guardados.lista.map((f) => f.name)).toEqual(["a.pdf"]);
  });

  it("Nova despesa, sem leitura: abre a Nova despesa com o arquivo no Anexo, e os outros ficam para depois", async () => {
    await montar([pdf("a.pdf"), pdf("b.pdf")], false);
    await tocar("[data-lancar-um]");
    expect(chamadas()).toEqual([]);
    const id = new URL(push.mock.calls[0][0], "http://x").searchParams.get("documento");
    expect(documentoPendente(id)).toMatchObject({ leitura: null });
    expect(documentoPendente(id)!.arquivo!.name).toBe("a.pdf");
    expect(guardados.lista.map((f) => f.name)).toEqual(["b.pdf"]);
  });

  it("Nova despesa, leitura fora do ar: abre com o arquivo no Anexo e o aviso diz onde ele está", async () => {
    await montar([pdf("a.pdf")], true, () => Response.json({ erro: "Leitura de foto e PDF indisponível. Preencha à mão ou tente de novo." }, { status: 503 }));
    await tocar("[data-lancar-um]");
    expect(avisos.toast.mock.calls.map((c: unknown[]) => c[0])).toContain("Leitura de foto e PDF indisponível. Preencha à mão ou tente de novo. O arquivo está no Anexo.");
    const id = new URL(push.mock.calls[0][0], "http://x").searchParams.get("documento");
    expect(documentoPendente(id)!.arquivo!.name).toBe("a.pdf");
  });

  it("todos recusados pelo servidor: continuam no aparelho", async () => {
    await montar([pdf("a.pdf")], true, () => Response.json({ recebidos: [], repetidos: [], recusados: [{ nome: "a.pdf", erro: "Arquivo vazio. Envie outro." }] }, { status: 201 }));
    await tocar("[data-mandar-fila]");
    expect(push).not.toHaveBeenCalled();
    expect(guardados.lista.map((f) => f.name)).toEqual(["a.pdf"]);
  });

  it("nada compartilhado: diz isso, sem botão", async () => {
    await montar([], false);
    expect(caixa.textContent).toBe("Nenhum arquivo compartilhado.");
    expect(caixa.querySelector("button")).toBeNull();
  });
});
