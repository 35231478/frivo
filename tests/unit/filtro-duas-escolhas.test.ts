// @vitest-environment happy-dom
/**
 * O filtro de várias escolhas das listas (components/listagem/use-endereco-na-hora): marcar duas opções seguidas, antes
 * de a lista nova carregar, guarda as DUAS. O endereço aqui chega atrasado, como no navegador.
 *  - as peças comuns (FiltroEscolhas, FiltroMarcadores, CaixasEscolhas), com o valor do endereço ou do servidor;
 *  - dois filtros diferentes seguidos: o segundo não tira o primeiro;
 *  - o Limpar e o voltar valem sobre as marcas; marcar não muda a ordem das opções;
 *  - nenhuma lista volta a montar o endereço por conta própria.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement as h, startTransition, use, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
/** Um roteador que só troca o endereço quando `chegar()` é chamado (a lista nova terminou de carregar) */
const rede = vi.hoisted(() => ({ ir: (_: string) => {}, sp: new URLSearchParams(), pedidos: [] as string[], chegar: [] as (() => void)[] }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: (url: string) => rede.ir(url), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/ordens", useSearchParams: () => rede.sp,
}));
import { FiltroEscolhas, CaixasEscolhas } from "@/components/listagem/filtro-escolhas";
import { FiltroMarcadores } from "@/components/listagem/marcadores-lista";
import { useListagemUrl } from "@/components/listagem/use-listagem-url";

const OPCOES = [{ value: "a", label: "Alfa" }, { value: "b", label: "Beta" }, { value: "c", label: "Gama" }];
type Endereco = { qs: string; espera: Promise<void> | null };
let raiz: Root | undefined;
let trocar: (e: Endereco) => void;

function Tela({ filho }: { filho: (valor: (k: string) => string, navegar: (m: Record<string, string | null>) => void) => React.ReactNode }) {
  const [e, setE] = useState<Endereco>({ qs: rede.sp.toString(), espera: null });
  trocar = setE;
  if (e.espera) use(e.espera);
  if (e.qs !== rede.sp.toString()) rede.sp = new URLSearchParams(e.qs);
  return h(Lista, { filho });
}
function Lista({ filho }: { filho: Parameters<typeof Tela>[0]["filho"] }) {
  const { navegar, limpar, pendente } = useListagemUrl({ chave: "t", qAtual: "", lembrarFiltros: false });
  return h("div", { "data-carregando": String(pendente) }, filho((k) => rede.sp.get(k) ?? "", navegar), h("button", { onClick: limpar, "data-limpar": "" }));
}
async function abrir(qs: string, filho: Parameters<typeof Tela>[0]["filho"]) {
  rede.sp = new URLSearchParams(qs); rede.pedidos = []; rede.chegar = [];
  rede.ir = (url) => {
    const novo = url.split("?")[1] ?? "";
    rede.pedidos.push(novo);
    let solta = () => {};
    const espera = new Promise<void>((ok) => { solta = ok; });
    rede.chegar.push(solta);
    startTransition(() => trocar({ qs: novo, espera }));
  };
  raiz = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => raiz!.render(h(Tela, { filho })));
}
const clicar = (sel: string) => act(async () => { (document.querySelector(sel) as HTMLElement).click(); });
const chegar = () => act(async () => { rede.chegar.forEach((f) => f()); });
const param = (k: string) => new URLSearchParams(rede.pedidos.at(-1)).get(k);
const marcadas = () => [...document.querySelectorAll<HTMLInputElement>("input[type=checkbox]")].filter((i) => i.checked).map((i) => i.parentElement!.textContent);
afterEach(() => { if (raiz) act(() => raiz!.unmount()); raiz = undefined; document.body.innerHTML = ""; });

describe("filtro de várias escolhas: a segunda marca não tira a primeira", () => {
  it("FiltroEscolhas: duas marcas antes de carregar ficam, aparecem na hora e chegam no endereço", async () => {
    await abrir("", (v, navegar) => h(FiltroEscolhas, { opcoes: OPCOES, valor: v("tipoOsId"), onChange: (x) => navegar({ tipoOsId: x }), rotulo: "Tipo de OS" }));
    await clicar('[data-escolha="b"]');
    expect(document.querySelector("[data-carregando]")!.getAttribute("data-carregando")).toBe("true");
    expect(marcadas()).toEqual(["Beta"]);
    await clicar('[data-escolha="c"]');
    expect(marcadas()).toEqual(["Beta", "Gama"]);
    expect(param("tipoOsId")).toBe("b,c");
    await chegar();
    expect(rede.sp.get("tipoOsId")).toBe("b,c");
    expect(marcadas()).toEqual(["Beta", "Gama"]);
    // marcar não muda a ordem: o próximo clique cai na opção que a pessoa vê
    expect([...document.querySelectorAll("li")].map((l) => l.textContent)).toEqual(["Alfa", "Beta", "Gama"]);
  });

  it("dois cliques no mesmo instante, sem a tela se refazer entre eles: as duas ficam", async () => {
    await abrir("", (v, navegar) => h(CaixasEscolhas, { opcoes: OPCOES, valor: v("tipos"), onChange: (x) => navegar({ tipos: x }), rotulo: "Tipo" }));
    await act(async () => { document.querySelectorAll<HTMLElement>("input")[0].click(); document.querySelectorAll<HTMLElement>("input")[2].click(); });
    expect(param("tipos")).toBe("a,c");
  });

  it("FiltroMarcadores: marcar dois e desmarcar o primeiro deixa só o segundo", async () => {
    await abrir("", (v, navegar) => h(FiltroMarcadores, { opcoes: OPCOES, valor: v("marcadorId"), onChange: (x) => navegar({ marcadorId: x }) }));
    await clicar('[data-filtro-marcador="Alfa"]');
    await clicar('[data-filtro-marcador="Beta"]');
    await clicar('[data-filtro-marcador="Alfa"]');
    expect(param("marcadorId")).toBe("b");
    await chegar();
    expect([...document.querySelectorAll('[aria-pressed="true"]')].map((b) => b.textContent)).toEqual(["Beta"]);
  });

  it("dois filtros diferentes seguidos: o segundo leva o primeiro junto, e a página volta para a 1", async () => {
    await abrir("pagina=3&por=50", (v, navegar) => [
      h("button", { key: 1, id: "um", onClick: () => navegar({ clienteId: "c1" }) }), h("button", { key: 2, id: "dois", onClick: () => navegar({ status: "ABERTA" }) }),
    ]);
    await clicar("#um");
    await clicar("#dois");
    expect(rede.pedidos.at(-1)).toBe("por=50&clienteId=c1&status=ABERTA");
  });

  it("o Limpar tira as marcas, e a marca seguinte começa do zero", async () => {
    await abrir("tipoOsId=a,b", (v, navegar) => h(FiltroEscolhas, { opcoes: OPCOES, valor: v("tipoOsId"), onChange: (x) => navegar({ tipoOsId: x }), rotulo: "Tipo de OS" }));
    expect(marcadas()).toEqual(["Alfa", "Beta"]);
    await clicar("[data-limpar]");
    await chegar();
    expect(marcadas()).toEqual([]);
    await clicar('[data-escolha="c"]');
    expect(param("tipoOsId")).toBe("c");
  });

  it("as listas usam a peça comum: nenhuma monta o endereço a partir do antigo", () => {
    for (const f of ["components/ordens/ordens-lista-client.tsx", "components/atividades/atividades-lista-client.tsx", "components/contratos/contratos-lista-client.tsx",
      "components/cadastros/cadastro-padrao.tsx", "components/ocorrencias/painel-ocorrencias.tsx"]) {
      const t = readFileSync(f, "utf8");
      expect(t, f).toContain("useEnderecoNaHora(");
      expect(t, f).not.toMatch(/new URLSearchParams\(sp\.toString\(\)\)/);
    }
    for (const f of ["components/orcamento/topo-lista-orcamentos.tsx", "components/financeiro/contas-receber-view.tsx"]) expect(readFileSync(f, "utf8"), f).toContain("useEscolhasNaHora(");
    for (const f of ["equipamentos/equipamentos", "veiculos/veiculos", "colaboradores/colaboradores"]) expect(readFileSync(`app/(dashboard)/${f}-lista-client.tsx`, "utf8"), f).toContain("<CaixasEscolhas");
  });
});
