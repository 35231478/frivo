/**
 * Etiquetas do cliente, como no Field (Geral › Adicionar etiquetas): marcas livres no próprio cliente, com filtro na
 * lista, coluna opcional e o Histórico de e para. SQL aditivo em prisma/sql/2027-06-01_cliente_etiquetas.sql.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ETIQUETAS_POR_CLIENTE_MAX, ETIQUETA_MAX, etiquetasDaEmpresa, lerEtiquetas, normalizarEtiqueta } from "@/lib/clientes/etiquetas";
import { diferencasDoCliente } from "@/lib/clientes/alteracoes";
import { whereClientes } from "@/lib/listas/filtros";

const ler = (f: string) => readFileSync(path.join(process.cwd(), f), "utf8");

describe("Etiquetas do cliente: as regras", () => {
  it("normaliza: espaços, tamanho, só texto", () => {
    expect(normalizarEtiqueta("  Contrato   anual \n")).toBe("Contrato anual");
    expect(normalizarEtiqueta("x".repeat(60))).toHaveLength(ETIQUETA_MAX);
    expect(normalizarEtiqueta(12)).toBe("");
  });

  it("a lista gravada: sem vazias nem repetidas (maiúsculas contam como a mesma), na ordem; até o máximo", () => {
    expect(lerEtiquetas(["VIP", " ", "vip", "Condomínio"])).toEqual({ ok: true, etiquetas: ["VIP", "Condomínio"] });
    expect(lerEtiquetas("VIP").ok).toBe(false);
    expect(lerEtiquetas(Array.from({ length: ETIQUETAS_POR_CLIENTE_MAX + 1 }, (_, i) => `e${i}`)).ok).toBe(false);
  });

  it("as da empresa: sem repetidas, em ordem alfabética", () => {
    expect(etiquetasDaEmpresa([["Varejo", "VIP"], ["vip", "Condomínio"], null])).toEqual(["Condomínio", "Varejo", "VIP"]);
  });

  it("o Histórico mostra de e para", () => {
    expect(diferencasDoCliente({ etiquetas: ["VIP"] }, { etiquetas: ["VIP", "Varejo"] }))
      .toEqual([{ campo: "etiquetas", rotulo: "Etiquetas", de: "VIP", para: "VIP, Varejo" }]);
    expect(diferencasDoCliente({ etiquetas: ["VIP"] }, { etiquetas: [] })[0]).toMatchObject({ de: "VIP", para: null });
  });

  it("o filtro da lista: ?etiqueta= vira has", () => {
    expect(whereClientes("e1", { etiqueta: "VIP" }).where).toMatchObject({ empresaId: "e1", etiquetas: { has: "VIP" } });
    expect(whereClientes("e1", {}).where).not.toHaveProperty("etiquetas");
  });
});

describe("Etiquetas do cliente: as telas", () => {
  it("SQL aditivo e idempotente", () => {
    const sql = ler("prisma/sql/2027-06-01_cliente_etiquetas.sql");
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS "etiquetas" TEXT[] NOT NULL DEFAULT');
    expect(sql).toContain("CREATE INDEX IF NOT EXISTS");
    expect(sql).not.toMatch(/DROP|DELETE|UPDATE/i);
    expect(ler("prisma/schema.prisma")).toMatch(/etiquetas\s+String\[\]\s+@default\(\[\]\)/);
  });

  it("a rota grava com Clientes › Editar, unifica a grafia da empresa e registra o histórico", () => {
    const r = ler("app/api/clientes/[id]/etiquetas/route.ts");
    expect(r).toContain('"clientes", "editar"');
    expect(r).toContain("etiquetasEmUso(empresaId)");
    expect(r).toContain('registrarAlteracaoClienteFora(id, "ATUALIZADO"');
    expect(ler("app/api/clientes/etiquetas/route.ts")).toContain('"clientes", "visualizar"');
  });

  it("na Geral, entre a imagem e o nome; sem <form> (fica dentro do formulário do cliente)", () => {
    const geral = ler("components/clientes/dados-cliente-field.tsx");
    expect(geral.indexOf("<EtiquetasCliente")).toBeGreaterThan(geral.indexOf("LogoUpload clienteId"));
    expect(geral.indexOf("<EtiquetasCliente")).toBeLessThan(geral.indexOf('rotulo="Nome"'));
    const c = ler("components/clientes/etiquetas-cliente.tsx");
    expect(c).not.toContain("<form");
    expect(c).toContain("Adicionar etiquetas");
    expect(c).toContain('ev.key === "Enter"');
  });

  it("na lista: filtro Etiqueta na gaveta e coluna opcional", () => {
    const topo = ler("components/clientes/topo-lista-clientes.tsx");
    expect(topo).toContain('"etiqueta"');
    expect(topo).toContain("data-filtro-etiqueta");
    const lista = ler("app/(dashboard)/clientes/page.tsx");
    expect(lista).toContain('{ id: "etiquetas", titulo: "Etiquetas", largura: 180, classe: "truncate", oculta: true }');
    expect(lista).toContain("etiquetasEmUso(empresaId)");
  });
});
