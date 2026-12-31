/**
 * Loja de Módulos — PR 9, as regras puras do App do colaborador e do Mapa da equipe, e as portas que perguntam ao
 * módulo (um jeito só): o catálogo, cada rota de /api/tecnico e de /api/mapa, e o que NUNCA é barrado (a fila do
 * aparelho, a fila do checklist do veículo e a posição, que responde "rastreio desligado").
 */
import { describe, expect, it } from "vitest";
import { globSync, readFileSync } from "node:fs";
import path from "node:path";
import { comDependencias, moduloCatalogo, moduloDaRotaModular, permissaoDeModuloDesligado } from "@/lib/modulos/catalogo";

const RAIZ = path.resolve(__dirname, "../..");
const ler = (arq: string) => readFileSync(path.resolve(RAIZ, arq), "utf8");
/** "app/api/tecnico/meu-dia/route.ts" → "/api/tecnico/meu-dia" */
const rotaDoArquivo = (arq: string) => "/" + path.dirname(arq).replace(/^app\//, "");

describe("o App do colaborador e o Mapa da equipe no catálogo", () => {
  it("os dois têm gate; o Mapa depende do App; nenhum reivindica permissão da equipe", () => {
    const app = moduloCatalogo("app-tecnico")!;
    const mapa = moduloCatalogo("mapa")!;
    expect([app.gateAtivo, mapa.gateAtivo]).toEqual([true, true]);
    expect(mapa.dependeDe).toEqual(["app-tecnico"]);
    expect([app.permissoes, mapa.permissoes]).toEqual([[], []]);
    // Desligados, a OS, a equipe e as Configurações (do núcleo) não perdem nada na matriz de Perfis
    for (const [mod, a] of [["ordens", "visualizar"], ["ordens", "concluir"], ["equipes", "gerenciar"], ["configuracoes", "gerenciar"]] as const) {
      expect(permissaoDeModuloDesligado(new Set(["app-tecnico", "mapa"]), mod, a)).toBe(false);
    }
  });

  it("desligar o App leva o Mapa junto", () => {
    expect([...comDependencias(new Set(["app-tecnico"]))].sort()).toEqual(["app-tecnico", "mapa"]);
  });

  it("as rotas: /tecnico e /api/tecnico são do App; /mapa do Mapa; a fila, o checklist do veículo e a posição, de ninguém", () => {
    expect(moduloDaRotaModular("/tecnico")).toBe("app-tecnico");
    expect(moduloDaRotaModular("/api/tecnico/meu-dia")).toBe("app-tecnico");
    expect(moduloDaRotaModular("/mapa")).toBe("mapa");
    expect(moduloDaRotaModular("/api/mapa/posicoes")).toBe("mapa");
    for (const livre of ["/api/tecnico/sync", "/api/tecnico/checklist-diario", "/api/tecnico/posicao"]) expect(moduloDaRotaModular(livre)).toBeNull();
    // A tela "App do colaborador" também guarda as Conversas (núcleo e WhatsApp): fica no menu, com o aviso dentro
    expect(moduloDaRotaModular("/equipes/app-colaborador")).toBeNull();
  });
});

describe("as portas de /api/tecnico (um jeito só)", () => {
  const rotas = globSync("app/api/tecnico/**/route.ts", { cwd: RAIZ });
  const livres = new Set(moduloCatalogo("app-tecnico")!.foraDoGate);

  it("acha as rotas do app", () => {
    expect(rotas.length).toBeGreaterThanOrEqual(15);
    for (const l of livres) expect(rotas.map(rotaDoArquivo)).toContain(l);
  });

  it("toda rota do app pergunta pelo App do colaborador (direto ou pelo guarda das conversas ou dos documentos)", () => {
    const semPorta = rotas.filter((arq) => {
      if (livres.has(rotaDoArquivo(arq))) return false;
      const s = ler(arq);
      return !/exigirModuloNaApi\([^)]*"app-tecnico"\)/.test(s) && !s.includes("guardaTecnico()") && !s.includes("guardaDosMeusDocumentos()");
    });
    expect(semPorta).toEqual([]);
    expect(ler("lib/chat/rotas-server.ts")).toMatch(/guardaTecnico[\s\S]*exigirModuloNaApi\([^)]*"app-tecnico"\)/);
    expect(ler("lib/tecnico/documentos-app.ts")).toMatch(/guardaDosMeusDocumentos[\s\S]*exigirModuloNaApi\([^)]*"app-tecnico"\)/);
  });

  it("a fila do aparelho, o checklist do veículo e a posição NUNCA perguntam pelo App", () => {
    for (const l of livres) {
      const s = ler(`app${l}/route.ts`);
      expect([l, s.includes('"app-tecnico"')]).toEqual([l, false]);
      expect([l, s.includes("guardaTecnico")]).toEqual([l, false]);
    }
  });

  it("a posição pergunta pelo Mapa no servidor (responde 'rastreio desligado', nunca 403)", () => {
    const s = ler("lib/tecnico/posicao-server.ts");
    expect(s.match(/temModulo\([^)]*"mapa"\)/g)?.length).toBe(2); // gravar e ler
  });

  it("o mapa: a rota e a página perguntam pelo Mapa", () => {
    expect(ler("app/api/mapa/posicoes/route.ts")).toMatch(/exigirModuloNaApi\([^)]*"mapa"\)/);
    expect(ler("app/(dashboard)/mapa/page.tsx")).toContain('exigirModuloNaPagina("mapa")');
  });

  it("a página do app troca o app pelo aviso (nunca manda para /sem-permissao pelo módulo)", () => {
    const s = ler("app/tecnico/page.tsx");
    expect(s).toMatch(/temModulo\(u\.empresaId, "app-tecnico"\)[\s\S]*<AppDesligado/);
    expect(s).not.toContain("exigirModuloNaPagina");
  });
});
