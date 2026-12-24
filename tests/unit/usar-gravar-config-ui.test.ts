// @vitest-environment happy-dom
/** 41ª volta: o gancho das telas de configuração manda o que a tela abriu e pergunta antes de gravar por cima. */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, expect, it, vi } from "vitest";

const confirmar = vi.hoisted(() => vi.fn());
vi.mock("@/components/ui/avisos", () => ({ confirmar }));
import { useGravarConfig } from "@/lib/ao-mesmo-tempo/gravar";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let gravar: (c: any) => Promise<Response>;
const enviados: any[] = [];
const respostas: Response[] = [];
function Tela({ corpo, pronto }: { corpo: any; pronto?: boolean }) { gravar = useGravarConfig("/x", corpo, { pronto }); return null; }
const raiz = createRoot(document.createElement("div"));
const mostrar = (corpo: any, pronto?: boolean) => act(async () => raiz.render(createElement(Tela, { corpo, pronto })));

beforeEach(() => {
  enviados.length = 0; respostas.length = 0; confirmar.mockReset();
  vi.stubGlobal("fetch", vi.fn(async (_u: string, i: any) => { enviados.push(JSON.parse(i.body)); return respostas.shift() ?? new Response("{}"); }));
});

it("manda o que abriu, passa a valer o que salvou, e pergunta quando outra pessoa mudou", async () => {
  await mostrar({ dias: 1 }, false); // ainda carregando: não é o que ela abriu
  await mostrar({ dias: 5, texto: "a" });
  await mostrar({ dias: 7, texto: "a" }); // digitou
  await gravar({ dias: 7, texto: "a", senha: "s3" });
  expect(enviados[0]).toEqual({ dias: 7, texto: "a", senha: "s3", antes: { dias: 5, texto: "a" } });
  await gravar({ dias: 8, texto: "a" });
  expect(enviados[1].antes, "a senha digitada não volta").toEqual({ dias: 7, texto: "a" });

  const recusa = () => new Response(JSON.stringify({ erro: "Dias: 9. Alterado por outra pessoa.", mudou: true }), { status: 409 });
  respostas.push(recusa()); confirmar.mockResolvedValueOnce(false);
  expect((await gravar({ dias: 6, texto: "a" })).status).toBe(409);
  expect(enviados).toHaveLength(3);
  respostas.push(recusa()); confirmar.mockResolvedValueOnce(true);
  expect((await gravar({ dias: 6, texto: "a" })).status).toBe(200);
  expect(enviados[4]).toMatchObject({ dias: 6, gravarPorCima: true, antes: { dias: 8 } });
});
