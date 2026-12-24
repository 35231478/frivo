/**
 * Field, parte 1b: a OS num painel por cima da lista. As regras puras do X e das páginas fixas de /ordens, e a
 * estrutura das rotas (a camada interceptada) conferida contra as pastas de verdade.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PAGINAS_FIXAS_ORDENS, ROTA_LISTA_OS, ehIdDeOs, escFechaPainelOs, fecharPainelOs, origemDaOs } from "@/lib/os/painel";
import { valorCamada } from "@/lib/ui/camadas";

const raiz = path.resolve(__dirname, "../..");
const ORDENS = path.join(raiz, "app/(dashboard)/ordens");
const ler = (rel: string) => fs.readFileSync(path.join(ORDENS, rel), "utf8");

describe("o X do painel", () => {
  it("aberta pela lista volta no histórico (a lista como estava); aberta por link vai para a lista", () => {
    expect(fecharPainelOs("sobre-lista")).toBe("voltar");
    expect(fecharPainelOs("direto")).toBe("ir-para-lista");
    expect(ROTA_LISTA_OS).toBe("/ordens");
  });
  it("aberta de outra tela do sistema, volta para ela; uma OS aberta de dentro de outra mantém a origem da primeira", () => {
    const linha = { url: "/linha-do-tempo?dia=2026-12-24" }, inicio = { url: "/dashboard" };
    expect(origemDaOs(linha, null)).toBe(linha);
    expect(origemDaOs(inicio, linha)).toBe(inicio);
    expect(origemDaOs({ url: "/ordens/abc?aba=vinculos" }, linha)).toBe(linha);
    expect(origemDaOs({ url: "/ordens/abc" }, null)).toBeNull();
    // A mesma OS montada de novo: não há clique novo, vale a origem que já estava
    expect(origemDaOs(null, linha)).toBe(linha);
    // A lista com filtros e as páginas fixas são tela de origem como as outras
    for (const url of ["/ordens?status=AGENDADA", "/ordens/etapas"]) expect(origemDaOs({ url }, linha)).toEqual({ url });
  });
  it("o Esc fecha como o X, só quando nada mais quer o Esc (campo, outra camada por cima, já tratado)", () => {
    expect(escFechaPainelOs({ jaTratado: false, digitando: false, outrasCamadas: 0 })).toBe(true);
    expect(escFechaPainelOs({ jaTratado: true, digitando: false, outrasCamadas: 0 })).toBe(false);
    expect(escFechaPainelOs({ jaTratado: false, digitando: true, outrasCamadas: 0 })).toBe(false);
    expect(escFechaPainelOs({ jaTratado: false, digitando: false, outrasCamadas: 1 })).toBe(false);
  });
});

describe("páginas fixas de /ordens", () => {
  it("o id de uma OS abre o painel; as páginas fixas não", () => {
    expect(ehIdDeOs("cmxevs04g023o7dgkulb8qu2l")).toBe(true);
    for (const fixa of PAGINAS_FIXAS_ORDENS) expect(ehIdDeOs(fixa)).toBe(false);
    expect(ehIdDeOs("")).toBe(false);
  });

  it("a lista bate com as pastas de app/(dashboard)/ordens: uma página fixa nova precisa entrar nela", () => {
    const pastas = fs.readdirSync(ORDENS, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !/^[[@(]/.test(d.name))
      .map((d) => d.name).sort();
    expect(pastas).toEqual([...PAGINAS_FIXAS_ORDENS].sort());
  });

  it("a rota interceptada mostra cada página fixa no lugar (o Next intercepta todo /ordens/<algo>)", () => {
    const interceptada = ler("@camada/(.)[id]/page.tsx");
    for (const fixa of PAGINAS_FIXAS_ORDENS) {
      expect(interceptada).toContain(`from "../../${fixa}/page"`);
      expect(interceptada).toMatch(new RegExp(`^\\s+"?${fixa}"?: \\{ titulo`, "m"));
    }
    // a Nova OS confere a permissão no layout dela: no lugar, vai junto
    expect(interceptada).toContain("<NovaOsLayout><NovaOrdemPage /></NovaOsLayout>");
    expect(interceptada).toContain("<OsSobreLista><OsDetalhePage {...props} /></OsSobreLista>");
  });
});

describe("a camada do painel", () => {
  it("fica abaixo da gaveta e do modal (o que abre de dentro da OS aparece por cima) e acima da página", () => {
    expect(valorCamada("painelPagina")).toBe(50);
    expect(valorCamada("painelPagina")).toBeLessThan(valorCamada("gaveta"));
    const painel = fs.readFileSync(path.join(raiz, "components/os/ficha/painel-os.tsx"), "utf8");
    expect(painel).toContain('cn("fixed inset-0 print:static print:z-auto", CAMADA.painelPagina)');
    expect(ler("@camada/(.)[id]/loading.tsx")).toContain('cn("fixed inset-0", CAMADA.painelPagina)');
  });
});

describe("as rotas do painel", () => {
  it("o layout de /ordens põe a camada junto da lista e guarda a rolagem", () => {
    const layout = ler("layout.tsx");
    expect(layout).toContain('<div className="contents" data-lista-sob-painel>{children}</div>');
    expect(layout).toContain("{camada}");
    expect(layout).toContain("<MemoriaDaRolagem />");
  });

  it("fora da OS a camada é vazia; num link direto, a lista vem por baixo, inerte e depois da OS", () => {
    for (const vazia of ["default.tsx", "page.tsx", "[...resto]/page.tsx"]) expect(ler(`@camada/${vazia}`)).toMatch(/return null;/);
    const porBaixo = ler("@camada/[id]/page.tsx");
    expect(porBaixo).toContain("if (!ehIdDeOs(id)) return null;");
    expect(porBaixo).toMatch(/<div inert aria-hidden data-lista-sob-os>\s*<Suspense fallback=\{null\}>/);
  });
});
