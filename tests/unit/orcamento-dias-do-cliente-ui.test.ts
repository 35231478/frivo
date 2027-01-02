// @vitest-environment happy-dom
/** Aprovação pelo link: os dias de preferência são opcionais, até três, e só aparecem quando há serviço a agendar. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
vi.mock("react-signature-canvas", async () => {
  const React = await import("react");
  return { default: React.forwardRef((_p: any, ref: any) => {
    React.useImperativeHandle(ref, () => ({ isEmpty: () => false, clear: () => {}, getCanvas: () => ({ toDataURL: () => "data:image/png;base64,QUJD" }) }));
    return React.createElement("canvas");
  }) };
});
const { AprovacaoPublica } = await import("@/components/orcamento/aprovacao-publica");

let root: Root, caixa: HTMLDivElement;
const busca = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2027-01-11T15:00:00Z")); busca.mockClear(); vi.stubGlobal("fetch", busca);
  caixa = document.body.appendChild(document.createElement("div")); root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ""; vi.useRealTimers(); vi.unstubAllGlobals(); });
const ver = (s: string) => document.querySelector<HTMLElement>(s)!;
const clicar = async (s: string) => { await act(async () => { ver(s).click(); }); };
const digitar = async (el: Element, v: string) => { await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); }); };
const campos = () => [...document.querySelectorAll("[data-dias-de-preferencia] [data-input-data]")];
async function abrir(comDias?: boolean) {
  await act(async () => root.render(createElement(AprovacaoPublica, { token: "t", comDias, noAparelho: { nome: "Helena Prado", aoAprovar: () => {} } })));
  await digitar(document.querySelector("input[inputmode=numeric][placeholder='000.000.000-00']")!, "52998224725");
}
const enviado = () => JSON.parse(String((busca.mock.calls as any)[0][1].body));

describe("dias de preferência", () => {
  it("até três dias e um período; o que se marca de novo desmarca", async () => {
    await abrir(true);
    expect(campos()).toHaveLength(1);
    await clicar("[data-outro-dia]"); await clicar("[data-outro-dia]");
    expect(campos()).toHaveLength(3);
    expect(ver("[data-outro-dia]")).toBeNull();
    await digitar(campos()[0], "14/01/2027"); await digitar(campos()[2], "12/01/2027");
    await clicar("[data-periodo=TARDE]"); await clicar("[data-periodo=TARDE]"); await clicar("[data-periodo=MANHA]");
    expect(ver("[data-periodo=MANHA]").getAttribute("aria-pressed")).toBe("true");
    await clicar("[data-confirmar-aprovacao]");
    expect(enviado()).toMatchObject({ dias: ["2027-01-12", "2027-01-14"], periodo: "MANHA" });
  });
  it("em branco aprova; dia passado avisa antes de enviar", async () => {
    await abrir(true);
    await digitar(campos()[0], "10/01/2027");
    await clicar("[data-confirmar-aprovacao]");
    expect(ver("[role=alert]").textContent).toContain("este dia já passou");
    expect(busca).not.toHaveBeenCalled();
    await digitar(campos()[0], "");
    await clicar("[data-confirmar-aprovacao]");
    expect(enviado()).toMatchObject({ dias: [], periodo: null });
  });
  it("sem serviço a agendar: sem o campo, e o envio de sempre", async () => {
    await abrir();
    expect(ver("[data-dias-de-preferencia]")).toBeNull();
    await clicar("[data-confirmar-aprovacao]");
    expect(enviado()).toMatchObject({ nome: "Helena Prado" });
    for (const k of ["dias", "periodo"]) expect(enviado()).not.toHaveProperty(k);
  });
});
