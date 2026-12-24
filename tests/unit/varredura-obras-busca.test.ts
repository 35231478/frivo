/**
 * Varredura do operacional (22/12), Obras e as buscas das listas.
 *
 * VO-32: a busca de Obras (`<BuscaUrl lista="projetos">`) pedia sugestões a /api/listas/sugestoes?lista=projetos,
 * que não conhecia a lista e respondia 404 a cada letra digitada (erro no console). O mesmo valia para Notas de
 * compra e Notas recebidas. Regra: toda `BuscaUrl` aponta para uma lista registrada em SUGESTOES; a lista sem
 * sugestões próprias usa a `BuscaSimplesUrl`.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";

const chamadas: any[] = [];
vi.mock("@/lib/prisma", () => ({
  prisma: {
    $queryRaw: async () => [], // nenhuma outra forma gravada do texto (lib/busca-sem-acento)
    projeto: {
      findMany: async (args: any) => {
        chamadas.push(args);
        return [
          { id: "p1", numero: "OBR-4", titulo: "Sala limpa do laboratório", cliente: { nome: "Casa e Estilo Móveis Ltda", nomeFantasia: "Casa & Estilo" } },
          { id: "p2", numero: "OBR-9", titulo: "Sala de máquinas", cliente: { nome: "Hotel Sol", nomeFantasia: null } },
        ];
      },
    },
  },
}));

import { ehListaSugestao, sugerir } from "@/lib/listas/sugestoes";

const RAIZ = path.resolve(__dirname, "../..");
function arquivos(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === "node_modules" ? [] : arquivos(p);
    return /\.tsx?$/.test(e.name) ? [p] : [];
  });
}

describe("toda busca de lista com sugestões aponta para uma lista registrada (VO-32)", () => {
  const usos = [...arquivos(path.join(RAIZ, "components")), ...arquivos(path.join(RAIZ, "app"))].flatMap((arq) => {
    const src = fs.readFileSync(arq, "utf8");
    return [...src.matchAll(/<BuscaUrl\b[^>]*\blista="([a-z-]+)"/g)].map((m) => ({ arq: path.relative(RAIZ, arq), lista: m[1] }));
  });

  it("acha as buscas (o teste não está olhando para o lugar errado)", () => {
    expect(usos.map((u) => u.lista)).toEqual(expect.arrayContaining(["clientes", "projetos", "pmoc"]));
  });

  for (const u of usos) {
    it(`${u.arq}: lista="${u.lista}" existe em /api/listas/sugestoes`, () => {
      expect(ehListaSugestao(u.lista), `${u.arq}: registre "${u.lista}" em lib/listas/sugestoes.ts ou use BuscaSimplesUrl`).toBe(true);
    });
  }

  it("Notas fiscais de compra e Notas recebidas buscam sem sugestões (BuscaSimplesUrl)", () => {
    for (const arq of ["components/compras/topo-lista-notas.tsx", "components/fiscal/notas-recebidas.tsx"]) {
      const src = fs.readFileSync(path.join(RAIZ, arq), "utf8");
      expect(src, arq).toContain("<BuscaSimplesUrl");
      expect(src, arq).not.toContain("<BuscaUrl");
    }
  });
});

describe("sugestões de Obras", () => {
  beforeEach(() => { chamadas.length = 0; });
  const quem = { permissoes: null, role: "ADMIN" };

  it("usa o mesmo filtro da lista: a empresa da sessão, só as ativas e a busca por número, título, cliente e local", async () => {
    await sugerir("projetos", "emp-1", "sala", quem);
    const where = chamadas[0].where;
    expect(where.empresaId).toBe("emp-1");
    expect(where.ativo).toBe(true);
    const campos = JSON.stringify(where.AND);
    for (const c of ["numero", "titulo", "nomeFantasia", "unidade"]) expect(campos).toContain(c);
    expect(campos).toContain("sala");
  });

  it("mostra número e título, o nome que o cliente usa e abre a obra", async () => {
    const s = await sugerir("projetos", "emp-1", "sala", quem);
    expect(s.map((x) => [x.rotulo, x.detalhe, x.href])).toEqual(expect.arrayContaining([
      ["OBR-4 · Sala limpa do laboratório", "Casa & Estilo", "/projetos/p1"],
      ["OBR-9 · Sala de máquinas", "Hotel Sol", "/projetos/p2"],
    ]));
  });

  it("menos de duas letras não consulta o banco", async () => {
    expect(await sugerir("projetos", "emp-1", "s", quem)).toEqual([]);
    expect(chamadas).toHaveLength(0);
  });
});

describe("Gerar OS da obra: as três escolhas cabem (VO-33)", () => {
  it("a frequência ganha a coluna mais larga, para 'Uma OS para o período' não sair cortado", () => {
    const src = fs.readFileSync(path.join(RAIZ, "components/projetos/projeto-os.tsx"), "utf8");
    expect(src).toContain("sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)]");
  });
});
