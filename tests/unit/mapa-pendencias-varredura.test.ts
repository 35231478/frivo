/**
 * Varredura operacional, grupo 5 (Mapa e Pendências):
 *  - MAP-01: o mapa confere o módulo uma vez (na rota ou na página) e lê em duas rodadas em paralelo, não em fila:
 *    configuração e chave ao vivo juntas; depois técnicos e OS juntos;
 *  - PEN-02: o (i) de Pendências em duas frases curtas;
 *  - GER-04: Pendências, Mapa, Projetos e Projeto com tela de carregamento.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";

const RAIZ = path.resolve(__dirname, "../..");
const fonte = (rel: string) => readFileSync(path.join(RAIZ, rel), "utf8");

/** Promessa que o teste resolve quando quiser: mostra quem começou antes de quem terminar */
function adiada<T>() {
  let resolver!: (v: T) => void;
  const promessa = new Promise<T>((r) => { resolver = r; });
  return { promessa, resolver };
}

const tecnicos = adiada<unknown[]>();
const configuracao = adiada<{ osAndamentoAoVivo: boolean } | null>();
const chamadas: string[] = [];

vi.mock("@/lib/prisma", () => ({
  prisma: {
    tecnico: { findMany: vi.fn(() => { chamadas.push("tecnicos"); return tecnicos.promessa; }) },
    atividadeOs: { findMany: vi.fn(async () => { chamadas.push("atividades"); return []; }) },
    feriado: { findMany: vi.fn(async () => []) },
    usuario: { findMany: vi.fn(async () => []) },
    configuracao: { findUnique: vi.fn(() => { chamadas.push("aoVivo"); return configuracao.promessa; }) },
  },
}));
vi.mock("@/lib/tecnico/config-app-server", () => ({
  carregarConfigApp: vi.fn(async () => { chamadas.push("configApp"); return { ...CONFIG_APP_PADRAO, rastrearLocalizacao: true }; }),
}));
vi.mock("@/lib/modulos/servidor", () => ({ temModulo: vi.fn(async () => { chamadas.push("modulo"); return true; }) }));

afterEach(() => { chamadas.length = 0; });

describe("MAP-01: o mapa lê em paralelo e confere o módulo uma vez", () => {
  it("a chave ao vivo não espera as posições, e as OS não esperam a lista de técnicos", async () => {
    const { mapaDoEscritorio } = await import("@/lib/os/andamento-ao-vivo-server");
    const pronto = mapaDoEscritorio("e1", new Date("2026-12-08T15:00:00Z"));
    await new Promise((r) => setTimeout(r, 5));
    // técnicos ainda sem resposta e a chave também: as OS e a chave já foram pedidas
    expect(chamadas).toEqual(expect.arrayContaining(["configApp", "aoVivo", "tecnicos", "atividades"]));
    expect(chamadas.filter((c) => c === "atividades")).toHaveLength(2);
    expect(chamadas).not.toContain("modulo");
    tecnicos.resolver([{ id: "t1", nome: "João Silva", posicao: null }]);
    configuracao.resolver({ osAndamentoAoVivo: true });
    expect(await pronto).toMatchObject({ rastreio: true, tecnicos: [{ id: "t1", nome: "João Silva", os: null, posicao: null }] });
  });

  it("sem o aviso de quem chama, o módulo ainda é conferido (a última linha de defesa fica)", async () => {
    const { posicoesDoMapa } = await import("@/lib/tecnico/posicao-server");
    await posicoesDoMapa("e1");
    expect(chamadas).toContain("modulo");
  });

  it("a rota e a página chamam o mapa uma vez, depois de conferir o módulo", () => {
    const rota = fonte("app/api/mapa/posicoes/route.ts");
    expect(rota).toMatch(/exigirModuloNaApi\([^)]*"mapa"\)[\s\S]*mapaDoEscritorio\(guard\.session\.user\.empresaId\)/);
    expect(rota).not.toContain("posicoesDoMapa");
    const pagina = fonte("app/(dashboard)/mapa/page.tsx");
    expect(pagina).toMatch(/exigirModuloNaPagina\("mapa"\)[\s\S]*mapaDoEscritorio\(u\.empresaId\)/);
    expect(pagina).not.toContain("posicoesDoMapa");
  });
});

describe("PEN-02: o (i) de Pendências curto", () => {
  it("duas frases, dentro do limite de texto na tela", () => {
    const ajuda = fonte("app/(dashboard)/pendencias/page.tsx").match(/^const AJUDA = "([^"]+)";/m)![1];
    expect(ajuda.split(". ").length).toBe(2);
    expect(ajuda.length).toBeLessThan(110);
  });
});

describe("GER-04: telas com carregamento", () => {
  // A lista de Obras saiu (VO-31, 22/12): com loading.tsx o clique que só muda a URL (ordenar) se perdia no build de
  // produção — ver navegacao-sem-loading.test.ts. A ficha da obra mantém o dela.
  it.each(["pendencias", "mapa", "projetos/[id]"])("%s tem loading.tsx", (rota) => {
    const arq = `app/(dashboard)/${rota}/loading.tsx`;
    expect(existsSync(path.join(RAIZ, arq))).toBe(true);
    expect(fonte(arq)).toMatch(/from "@\/components\/ui\/skeleton"/);
  });
});
