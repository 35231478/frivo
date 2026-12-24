/**
 * Marcadores do cliente (as etiquetas do cliente no Field, linha 137): a mesma lista da OS e do orçamento, com campo no
 * cadastro, coluna opcional e filtro em Clientes, OS e Orçamentos. No banco: clientes-marcadores-pg.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { diferencasDoCliente } from "@/lib/clientes/alteracoes";
import { whereClientes, whereOrdens } from "@/lib/listas/filtros";
import { condicoesChips } from "@/lib/orcamentos/filtros-chips";

const ler = (f: string) => readFileSync(path.join(process.cwd(), f), "utf8");
const algum = (...ids: string[]) => ({ some: { marcadorId: { in: ids } } });

describe("Marcadores do cliente: os filtros", () => {
  it("em Clientes: qualquer um dos escolhidos; o link antigo por nome continua achando", () => {
    expect(whereClientes("e1", { marcadorId: "m1,m2" }).where).toMatchObject({ empresaId: "e1", marcadores: algum("m1", "m2") });
    expect(whereClientes("e1", { etiqueta: "VIP" }).where.marcadores).toEqual({ some: { marcador: { nome: { equals: "VIP", mode: "insensitive" } } } });
    expect(whereClientes("e1", {}).where).not.toHaveProperty("marcadores");
  });

  it("em OS e em Orçamentos: separado do marcador do próprio documento", () => {
    const os = whereOrdens("e1", { marcadorClienteId: "m1", marcadorId: "m2" });
    expect(os.cliente).toEqual({ marcadores: algum("m1") });
    expect(os.marcadores).toEqual(algum("m2"));
    expect(condicoesChips({ marcadorClienteId: "m1" }, new Date())).toEqual([{ cliente: { marcadores: algum("m1") } }]);
  });

  it("o Histórico mostra de e para", () => {
    expect(diferencasDoCliente({ marcadores: ["VIP"] }, { marcadores: ["VIP", "Varejo"] }))
      .toEqual([{ campo: "marcadores", rotulo: "Marcadores", de: "VIP", para: "VIP, Varejo" }]);
  });
});

describe("Marcadores do cliente: telas e banco", () => {
  it("SQL aditivo e idempotente; o preenchimento só inclui", () => {
    const tabela = ler("prisma/sql/2027-07-05_cliente_marcadores.sql"), preencher = ler("prisma/sql/2027-07-05_cliente_marcadores_preencher.sql");
    expect(tabela).toContain('CREATE TABLE IF NOT EXISTS "cliente_marcador_vinculos"');
    const semComentario = (s: string) => s.replace(/^--.*$/gm, "").replace(/ON (DELETE|UPDATE) CASCADE/g, "");
    expect(semComentario(tabela)).not.toMatch(/\b(DROP|DELETE|UPDATE|INSERT|RENAME)\b/i);
    expect(semComentario(preencher)).not.toMatch(/\b(DROP|DELETE|UPDATE|ALTER)\b/i);
    expect(preencher.match(/ON CONFLICT DO NOTHING/g)).toHaveLength(2);
  });

  it("o mesmo componente da OS, na ficha e no formulário; as etiquetas em texto saem da tela", () => {
    const geral = ler("components/clientes/dados-cliente-field.tsx");
    expect(geral.indexOf("<MarcadoresOs")).toBeGreaterThan(geral.indexOf("LogoUpload clienteId"));
    expect(geral.indexOf("<MarcadoresOs")).toBeLessThan(geral.indexOf("{podeEditar ? <CamposDaGeral"));
    expect(ler("components/forms/cliente-form.tsx")).toContain("<MarcadoresOs");
    expect(existsSync(path.join(process.cwd(), "components/clientes/etiquetas-cliente.tsx"))).toBe(false);
  });

  it("coluna opcional; e o tipo do cadastro (Cliente e Fornecedor) continua à parte", () => {
    const lista = ler("app/(dashboard)/clientes/page.tsx");
    expect(lista).toContain('titulo: "Marcadores", largura: 200, oculta: true');
    expect(lista).toContain('{ id: "perfis", titulo: "Tipo"');
  });
});
