// @vitest-environment happy-dom
/**
 * PC2-11 e PC2-12: a fatura que o cliente aprova no portal.
 *  - o cartão mostra o número sem o prefixo do escritório ("Fatura 9001"), as OS e os itens, e o "Ver a fatura";
 *  - sem a permissão de ver valores, os itens aparecem sem o valor;
 *  - a página pública aberta pelo portal (`?origem=portal`) diz Fatura no título, no cabeçalho e em "Fatura aprovada",
 *    e não oferece o envio por e-mail e WhatsApp (ação do escritório); o link do escritório segue "Medição".
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { abertaPeloPortal, ITENS_NO_CARTAO, linkDaFaturaNoPortal, resumoDaFatura, tituloDaFaturaNoPortal } from "@/lib/portal/fatura-portal";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/portal/financeiro", useSearchParams: () => new URLSearchParams(),
}));

const ler = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

let root: Root | null = null;
let caixa: HTMLDivElement;
function montar(el: ReturnType<typeof createElement>) {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  act(() => root!.render(el));
}
afterEach(() => { if (root) act(() => root!.unmount()); root = null; caixa?.remove(); });

const item = (descricao: string, os: string | null, quantidade = 1, valorTotal = 100) =>
  ({ descricao, quantidade, valorTotal, ordemServico: os ? { numero: os } : null });

describe("resumo da fatura (as OS e os itens)", () => {
  it("as OS sem repetir, na ordem dos itens, com o rótulo de sempre; itens que não couberam contam à parte", () => {
    const r = resumoDaFatura([
      item("Limpeza do split", "OS-1288"), item("Gás R410", "OS-1288", 2, 80), item("Troca do capacitor", "1290"),
      item("Visita extra", null), item("Filtro", "1290"), item("Dreno", "1291"), item("Selagem", "1291"),
    ]);
    expect(r.os).toEqual(["OS-1288", "OS 1290", "OS 1291"]);
    expect(r.itens).toHaveLength(ITENS_NO_CARTAO);
    expect(r.itens[1]).toEqual({ descricao: "Gás R410", quantidade: 2, valorTotal: 80 });
    expect(r.restantes).toBe(2);
    expect(resumoDaFatura([])).toEqual({ os: [], itens: [], restantes: 0 });
  });

  it("o número no portal vai sem o prefixo do escritório; o link marca a origem", () => {
    expect(tituloDaFaturaNoPortal("MED-9001")).toBe("Fatura 9001");
    expect(tituloDaFaturaNoPortal("2026-0012")).toBe("Fatura 2026-0012");
    expect(linkDaFaturaNoPortal("tk1")).toBe("/medicao/tk1?origem=portal");
    expect(abertaPeloPortal({ origem: "portal" })).toBe(true);
    expect(abertaPeloPortal({ origem: ["portal"] })).toBe(true);
    expect(abertaPeloPortal({ origem: "email" })).toBe(false);
    expect(abertaPeloPortal({})).toBe(false);
    expect(abertaPeloPortal(undefined)).toBe(false);
  });
});

describe("o cartão da fatura para aprovar", () => {
  const props = (extra: Record<string, unknown> = {}) => ({
    numero: "MED-9001", mes: 11, ano: 2026, valor: 480, token: "tk1", podeAprovar: true,
    resumo: resumoDaFatura([item("Limpeza do split", "OS-1288", 1, 400), item("Gás R410", "OS-1288", 2, 80)]),
    ...extra,
  });

  it("Fatura 9001 (nunca MED-), as OS, os itens com valor, o Ver a fatura e a aprovação", async () => {
    const { FaturaParaAprovar } = await import("@/components/portal/fatura-para-aprovar");
    montar(createElement(FaturaParaAprovar, props()));
    expect(txt(caixa.querySelector("[data-fatura-rotulo]"))).toBe("Fatura de novembro/2026");
    expect(txt(caixa.querySelector("[data-fatura-numero]"))).toBe("Fatura 9001");
    expect(txt(caixa)).not.toContain("MED-");
    expect(txt(caixa.querySelector("[data-fatura-os]"))).toBe("OS: OS-1288");
    const itens = [...caixa.querySelectorAll("[data-fatura-item]")].map(txt);
    expect(itens).toEqual(["Limpeza do splitR$ 400,00", "2 × Gás R410R$ 80,00"]);
    const ver = caixa.querySelector<HTMLAnchorElement>("[data-ver-fatura]")!;
    expect(txt(ver)).toBe("Ver a fatura");
    expect(ver.getAttribute("href")).toBe("/medicao/tk1?origem=portal");
    expect(ver.getAttribute("target")).toBe("_blank");
    expect(caixa.querySelector("form, [data-aprovacao-medicao], button")).not.toBeNull();
  });

  it("sem ver valores: os itens sem valor e sem o total; sem aprovar: o aviso e nenhum link (o documento tem os valores e a aprovação) — caçada P-1", async () => {
    const { FaturaParaAprovar } = await import("@/components/portal/fatura-para-aprovar");
    montar(createElement(FaturaParaAprovar, props({ valor: null, podeAprovar: false })));
    expect([...caixa.querySelectorAll("[data-fatura-item]")].map(txt)).toEqual(["Limpeza do split", "2 × Gás R410"]);
    expect(txt(caixa)).not.toContain("R$");
    expect(txt(caixa)).toContain("Sem permissão para aprovar faturas.");
    expect(caixa.querySelector("[data-ver-fatura]")).toBeNull();
    expect(caixa.innerHTML).not.toContain("tk1");
  });

  it("vê valores mas não aprova: Ver a fatura abre a impressão (sem o quadro Aprovar fatura) — caçada P-1", async () => {
    const { FaturaParaAprovar } = await import("@/components/portal/fatura-para-aprovar");
    montar(createElement(FaturaParaAprovar, props({ podeAprovar: false })));
    expect(caixa.querySelector("[data-ver-fatura]")!.getAttribute("href")).toBe("/medicao/tk1/imprimir?origem=portal");
    expect(caixa.querySelector("form, [data-aprovacao-medicao], button")).toBeNull();
    expect(txt(caixa)).toContain("Sem permissão para aprovar faturas.");
  });

  it("muitas OS: \"OS cobradas\"; itens além do cartão: \"Mais N itens na fatura\"", async () => {
    const { FaturaParaAprovar } = await import("@/components/portal/fatura-para-aprovar");
    const muitos = Array.from({ length: 7 }, (_, i) => item(`Item ${i + 1}`, `${100 + (i % 3)}`));
    montar(createElement(FaturaParaAprovar, props({ resumo: resumoDaFatura(muitos) })));
    expect(txt(caixa.querySelector("[data-fatura-os]"))).toBe("OS cobradas: OS 100, OS 101, OS 102");
    expect(caixa.querySelectorAll("[data-fatura-item]")).toHaveLength(ITENS_NO_CARTAO);
    expect(txt(caixa.querySelector("[data-fatura-restantes]"))).toBe("Mais 2 itens na fatura.");
  });

  it("a página Faturas usa o cartão, com os itens e as OS da medição", () => {
    const pagina = ler("app/(portal)/portal/(protegido)/financeiro/page.tsx");
    expect(pagina).toContain("<FaturaParaAprovar");
    expect(pagina).toContain("ordemServico: { select: { numero: true } }");
    expect(pagina).toContain("resumo={resumoDaFatura(m.itens)}");
    expect(pagina).not.toContain("{m.numero}</p>");
  });
});

describe("a página pública aberta pelo portal diz Fatura", () => {
  const med = { numero: "MED-9001", tipo: "MENSAL", status: "AGUARDANDO_APROVACAO", criadoEm: "2026-11-30", valorTotal: 480, descontoValor: 0, descontoPercent: 0, valorLiquido: 480, itens: [] };
  const empresa = { nome: "Polar Clima", cnpj: "12345678000190" } as any;
  const cliente = { nome: "Colégio", cpfCnpj: "11222333000181" } as any;
  const ident = (s: string) => txt(caixa.querySelector(`[data-identificacao-documento] ${s}`));

  it("cabeçalho: \"Fatura Nº 9001\" pelo portal; \"Medição Nº MED-9001\" pelo link do escritório", async () => {
    const { MedicaoDocumento } = await import("@/components/medicao/medicao-documento");
    montar(createElement(MedicaoDocumento, { medicao: med, empresa, cliente, fatura: true }));
    expect([ident("[data-rotulo-documento]"), ident("[data-numero-documento]")]).toEqual(["Fatura Nº", "9001"]);
    act(() => root!.render(createElement(MedicaoDocumento, { medicao: med, empresa, cliente })));
    expect([ident("[data-rotulo-documento]"), ident("[data-numero-documento]")]).toEqual(["Medição Nº", "MED-9001"]);
  });

  it("pelo portal, só o Imprimir / PDF (com a origem); o escritório segue com e-mail e WhatsApp", async () => {
    const { MedicaoEnvio } = await import("@/components/medicao/medicao-envio");
    montar(createElement(MedicaoEnvio, { token: "tk1", numero: "MED-9001", empresaNome: "Polar Clima", soImprimir: true }));
    const links = [...caixa.querySelectorAll("a")];
    expect(links.map(txt)).toEqual(["Imprimir / PDF"]);
    expect(links[0].getAttribute("href")).toBe("/medicao/tk1/imprimir?origem=portal");
    act(() => root!.render(createElement(MedicaoEnvio, { token: "tk1", numero: "MED-9001", empresaNome: "Polar Clima" })));
    expect([...caixa.querySelectorAll("a")].map(txt)).toEqual(["Imprimir / PDF", "Enviar por E-mail", "WhatsApp"]);
    expect(caixa.querySelector("a")!.getAttribute("href")).toBe("/medicao/tk1/imprimir");
  });

  it("o título, o aviso de aprovada e a aprovação seguem a origem; a impressão também", () => {
    const pagina = ler("app/(publico)/medicao/[token]/page.tsx");
    expect(pagina).toContain("abertaPeloPortal(sp) ? tituloDaFaturaNoPortal(m.numero) : referenciaNota(m)");
    expect(pagina).toContain('const doc = medicao.avulsa || peloPortal ? "Fatura" : "Medição";');
    expect(pagina).toContain("{doc} aprovada.");
    expect(pagina).not.toContain("Medição aprovada.");
    expect(pagina).toContain("soImprimir={peloPortal}");
    expect(pagina).toContain("fatura={peloPortal}");
    expect(pagina).toContain('documento={peloPortal ? "fatura" : "medicao"}');
    const impressao = ler("app/(publico)/medicao/[token]/imprimir/page.tsx");
    expect(impressao).toContain("metadataImpressaoMedicao(token, abertaPeloPortal(sp))");
    expect(impressao).toContain("fatura={peloPortal}");
  });
});
