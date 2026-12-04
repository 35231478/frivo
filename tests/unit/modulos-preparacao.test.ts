/**
 * Loja de Módulos — PR 2 (preparação), as travas puras que precisam valer ANTES de qualquer módulo novo ganhar
 * gate. O levantamento achou dois módulos que, ligados ao gate como estavam, trancariam a empresa:
 *  - App do colaborador ↔ "Configurações › Gerenciar": desligar o App daria 403 em 37 APIs do núcleo —
 *    inclusive na tela de Módulos, a que religa o App;
 *  - Mapa ↔ "Equipes › Gerenciar": desligar o Mapa travaria o cadastro de colaborador e de equipe.
 * A trava geral: um módulo OPCIONAL nunca reivindica permissão de módulo do NÚCLEO, e dois opcionais nunca
 * reivindicam o mesmo par (módulo, ação) — senão `moduloDaPermissao` escolheria um deles por acaso.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { MODULOS_CATALOGO, moduloCatalogo, moduloDaPermissao } from "@/lib/modulos/catalogo";
import { MODULOS as MODULOS_RBAC } from "@/lib/permissoes";

const RAIZ = path.resolve(__dirname, "../..");
const ler = (arq: string) => readFileSync(path.join(RAIZ, arq), "utf8");
const acoesDo = new Map(MODULOS_RBAC.map((m) => [m.id, m.acoes as readonly string[]]));

/** Os pares (rbac.acao) que um módulo do catálogo reivindica — sem ação = todas as ações daquele RBAC. */
const paresDe = (id: string) =>
  (moduloCatalogo(id)?.permissoes ?? []).flatMap(([rbac, acao]) => (acao ? [`${rbac}.${acao}`] : (acoesDo.get(rbac) ?? []).map((a) => `${rbac}.${a}`)));

describe("Nenhum módulo opcional reivindica permissão do núcleo", () => {
  const RBAC_DO_NUCLEO = ["dashboard", "clientes", "ordens", "calendario", "equipes", "configuracoes"];

  it("o núcleo declara só permissões dele (o relatório da OS não disputa mais 'relatorios')", () => {
    for (const m of MODULOS_CATALOGO.filter((x) => x.nucleo)) {
      for (const [rbac] of m.permissoes ?? []) expect(RBAC_DO_NUCLEO, `${m.id} → ${rbac}`).toContain(rbac);
    }
    expect(moduloCatalogo("relatorio-os")!.permissoes).toEqual([]);
  });

  it("nenhum opcional — com ou sem gate — usa par de RBAC do núcleo", () => {
    for (const m of MODULOS_CATALOGO.filter((x) => !x.nucleo)) {
      for (const [rbac, acao] of m.permissoes ?? []) {
        expect(RBAC_DO_NUCLEO, `${m.id} reivindica ${rbac}.${acao ?? "*"}, que é do núcleo`).not.toContain(rbac);
      }
    }
  });

  it("App do colaborador e Mapa não têm par de RBAC: o gate deles é pela rota", () => {
    expect(moduloCatalogo("app-tecnico")!.permissoes).toEqual([]);
    expect(moduloCatalogo("mapa")!.permissoes).toEqual([]);
    // mesmo quando ganharem gate, as permissões do núcleo nunca vão parar neles
    expect(moduloDaPermissao("configuracoes", "gerenciar")).toBeNull();
    expect(moduloDaPermissao("equipes", "gerenciar")).toBeNull();
  });

  it("dois opcionais nunca disputam o mesmo par (módulo, ação)", () => {
    const dono = new Map<string, string>();
    for (const m of MODULOS_CATALOGO.filter((x) => !x.nucleo)) {
      for (const par of paresDe(m.id)) {
        expect(dono.get(par), `${par} reivindicado por ${dono.get(par)} e por ${m.id}`).toBeUndefined();
        dono.set(par, m.id);
      }
    }
  });
});

describe("O catálogo aponta para o módulo certo", () => {
  it("/api/termo-templates (termos de referência da proposta) não é de Documentos do colaborador", () => {
    expect(moduloCatalogo("documentos")!.rotas).not.toContain("/api/termo-templates");
    // é da proposta: a tela de editar orçamento lê, e a rota confere "Configurações"
    expect(ler("app/(dashboard)/orcamentos/[id]/editar/page.tsx")).toContain("termo");
  });
});

describe("exigirModuloNaApi recebe o ID DO CATÁLOGO", () => {
  it("decide pelo catálogo (gate, núcleo), não pelo mapa de permissões", () => {
    const src = ler("lib/permissoes-server.ts");
    const fn = src.slice(src.indexOf("export async function exigirModuloNaApi"));
    expect(fn).toContain("moduloCatalogo(modulo)");
    expect(fn).toContain("def.gateAtivo");
    expect(fn).toContain("def.nucleo");
    expect(fn).not.toContain("moduloBarra(");
  });

  it("todos os que chamam passam um id que existe no catálogo", () => {
    const chamadas = execGrep();
    expect(chamadas.length).toBeGreaterThan(5);
    for (const [arquivo, id] of chamadas) expect(moduloCatalogo(id), `${arquivo} → "${id}"`).not.toBeNull();
  });
});

/** As chamadas `exigirModuloNaApi(..., "id")` com id literal, varrendo app/ e lib/. */
function execGrep(): [string, string][] {
  const { execFileSync } = require("node:child_process") as typeof import("node:child_process");
  const saida = execFileSync("grep", ["-rnoE", "exigirModuloNaApi\\([^,]+, \"[a-z-]+\"", "app", "lib"], { cwd: RAIZ, encoding: "utf8" });
  return saida.trim().split("\n").filter(Boolean).map((l) => [l.split(":")[0], l.match(/"([a-z-]+)"/)![1]]);
}
