/**
 * @vitest-environment happy-dom
 * A ETIQUETA DO FILTRO (43ª volta): nunca o valor do banco nem o código do cadastro.
 *  - lista fixa (status, situação): o valor que não existe é ignorado pela lista, então não tem etiqueta nem conta;
 *  - cadastro (cliente, cargo): a lista filtra por ele, então a etiqueta fica, com o nome (também do inativo) ou "não encontrado".
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ativoOuEscolhido, opcaoDoFiltro, soAtivos } from "@/lib/listagem/ativo-ou-escolhido";
import { etiquetaDeCadastro, etiquetaDeOpcao, nomesDosCadastros } from "@/lib/listagem/etiqueta-filtro";
import { filtrarQrcodes } from "@/lib/qrcodes/lista";
import { whereContratos } from "@/lib/listas/filtros";
import { LABELS_PERIODICIDADE, LABELS_STATUS_OS_PRAZO } from "@/lib/utils";

const nav = vi.hoisted(() => ({ busca: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/ordens/etapas", useSearchParams: () => new URLSearchParams(nav.busca),
}));
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const RAIZ = path.resolve(__dirname, "../..");
const telas = (dir: string): string[] => readdirSync(path.join(RAIZ, dir)).flatMap((n) => {
  const p = path.join(dir, n);
  return statSync(path.join(RAIZ, p)).isDirectory() ? telas(p) : p.endsWith(".tsx") ? [p] : [];
});

describe("o texto da etiqueta", () => {
  it("lista fixa: o nome da tela; o valor que não existe não tem etiqueta", () => {
    expect(etiquetaDeOpcao("Status", "ATRASADO", LABELS_STATUS_OS_PRAZO)).toBe("Status: Atrasado");
    expect(etiquetaDeOpcao("Status", "ATIVO,PENDENTE,ATRASADO", LABELS_STATUS_OS_PRAZO)).toBe("Status: Ativo, Atrasado");
    for (const v of ["PENDENTE", "toString", "", null, undefined]) expect(etiquetaDeOpcao("Status", v, LABELS_STATUS_OS_PRAZO)).toBeNull();
    expect(etiquetaDeOpcao("Garantia", "sem", [{ value: "sem", label: "Sem garantia" }])).toBe("Garantia: Sem garantia");
  });
  it("cadastro: o nome; o que não existe diz isso uma vez, sem o código", () => {
    const cargos = [{ value: "c1", label: "Auxiliar" }];
    expect(etiquetaDeCadastro("Cargo", "c1", cargos)).toBe("Cargo: Auxiliar");
    expect(etiquetaDeCadastro("Cargo", "cmx1,cmx2,c1", cargos)).toBe("Cargo: não encontrado, Auxiliar");
    expect(nomesDosCadastros("cmx1", undefined)).toBe("não encontrado");
  });
  it("nenhuma etiqueta volta para o valor do endereço quando não acha o nome", () => {
    const cruas = [...telas("components"), ...telas("app")].flatMap((a) => readFileSync(path.join(RAIZ, a), "utf8").split("\n")
      .filter((l) => /etiqueta: \(\) =>[^\n]*(label|rotulo|nome|\]) \?\? (sp\.|get\(|valor|f\.|filtro[A-Z]|v\b|t\b|x\b)/.test(l)).map((l) => `${a}: ${l.trim().slice(0, 120)}`));
    // Cidade, UF e País do cliente: o valor do endereço já é o nome
    expect(cruas.filter((c) => !c.startsWith("components/clientes/topo-lista-clientes.tsx: id, label, params: [id]"))).toEqual([]);
  });
});

describe("se a lista filtra pelo valor, a etiqueta aparece (mesmo fora das opções da tela)", () => {
  const ler = (a: string) => readFileSync(path.join(RAIZ, a), "utf8");
  it("Contratos: Inativo, Semanal e Quinzenal de link antigo", () => {
    const semFiltro = JSON.stringify(whereContratos("e1", {}));
    for (const sp of [{ status: "INATIVO" }, { frequencia: "SEMANAL" }, { frequencia: "QUINZENAL" }]) expect(JSON.stringify(whereContratos("e1", sp))).not.toBe(semFiltro);
    const tela = ler("components/contratos/contratos-lista-client.tsx");
    expect(tela).toContain('get("status"), [...status, INATIVO_ANTIGO])');
    expect(tela).toContain('get("frequencia"), { ...LABELS_PERIODICIDADE, [FREQUENCIA_OUTRA]');
    for (const p of ["SEMANAL", "QUINZENAL"]) expect(etiquetaDeOpcao("Frequência", p, LABELS_PERIODICIDADE)).toMatch(/^Frequência: [A-Z][a-z]+/);
  });
  it("a lista fixa que a página já filtrou (Função, Tipo) usa a regra da lista fixa: sem etiqueta vazia", () => {
    const erradas = [...telas("components"), ...telas("app")].flatMap((a) => ler(a).split("\n").filter((l) => /etiquetaDeCadastro\([^)]*f\.\w+\.join\(/.test(l)).map((l) => `${a}: ${l.trim().slice(0, 120)}`));
    expect(erradas).toEqual([]);
  });
  it("Orçamentos: o tipo, mesmo sem nenhuma proposta de contrato na empresa", () => {
    expect(ler("components/orcamento/topo-lista-orcamentos.tsx")).toContain('sp.get("tipo"), tipos.length ? tipos : LABELS_TIPO_ORCAMENTO)');
  });
});

describe("as opções trazem o inativo que já está no filtro", () => {
  it("só os ativos sem filtro; com filtro, eles e o escolhido", () => {
    expect(ativoOuEscolhido(undefined, "")).toEqual({ ativo: true });
    expect(ativoOuEscolhido("a,b", ["b", "c"], null)).toEqual({ OR: [{ ativo: true }, { id: { in: ["a", "b", "c"] } }] });
  });
  it("o inativo diz que é, e não aparece onde se escolhe alguém", () => {
    const ops = [opcaoDoFiltro("1", "Ana", true), opcaoDoFiltro("2", "Beto", false)];
    expect(ops.map((o) => o.label)).toEqual(["Ana", "Beto (inativo)"]);
    expect(soAtivos(ops).map((o) => o.value)).toEqual(["1"]);
  });
});

it("QR Codes: a situação que não existe é ignorada, como nas outras listas", () => {
  const l = ["ativo", "inativo", "cancelado"].map((status) => ({ codigo: status, status, equipamento: null, cancelamento: null })) as unknown as Parameters<typeof filtrarQrcodes>[0];
  const ver = (status: string) => filtrarQrcodes(l, { vinculo: "", status, q: "" }).map((x) => x.codigo);
  expect(ver("PENDENTE")).toEqual(ver(""));
  expect(ver("cancelado")).toEqual(["cancelado"]);
});

describe("na tela (Etapas com prazo)", () => {
  let root: Root, caixa: HTMLDivElement;
  beforeEach(() => { caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa); });
  afterEach(() => { act(() => root.unmount()); caixa.remove(); });
  const abrir = async (busca: string) => {
    nav.busca = busca;
    const { TopoListaPrazos } = await import("@/components/os/topo-lista-prazos");
    const { ListaUrl } = await import("@/components/listagem/lista-url");
    const status = Object.entries(LABELS_STATUS_OS_PRAZO).map(([value, label]) => ({ value, label }));
    await act(async () => root.render(createElement(ListaUrl, { chave: "prazos", paramBusca: "q", qAtual: "", children:
      createElement(TopoListaPrazos, { total: 3, status, modelos: [], campoStatus: null, campoModelo: null }) } as any)));
    return { etiquetas: [...caixa.querySelectorAll("[data-etiqueta-filtro]")].map((e) => e.textContent), limpar: !!caixa.querySelector("[data-limpar-filtros]"), texto: caixa.textContent ?? "" };
  };
  it("o status que existe aparece com o nome da tela", async () => {
    expect((await abrir("status=ATRASADO")).etiquetas).toEqual(["Status: Atrasado"]);
  });
  it("o que não existe não vira etiqueta nem conta no botão", async () => {
    const t = await abrir("status=PENDENTE");
    expect([t.etiquetas, t.limpar]).toEqual([[], false]);
    expect(t.texto).not.toMatch(/PENDENTE|Filtrar\s*1/);
  });
});
