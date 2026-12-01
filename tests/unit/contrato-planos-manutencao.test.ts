/**
 * Contrato — a aba "Planos de manutenção" no lugar da "Recorrência de OS" (anotação do dono, 30/11):
 *  - o atalho "Novo plano de manutenção" abre o plano novo com o cliente, o contrato e — quando o contrato cobre um local
 *    só — o local; a página /pmoc/novo passa o contrato ao editor (o vínculo já vem marcado);
 *  - sem plano: diz que não há; sem PMOC › Criar: sem o atalho; o aviso da recorrência antiga só quando ela existia.
 * O formulário com e sem a aba está em contrato-form-ui; o servidor que não gera mais OS, em contrato-sem-os-periodica-pg.
 */
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { permissoesTotais } from "@/lib/permissoes";
import { hrefNovoPlanoDoContrato, PlanosManutencaoDoContrato } from "@/components/pmoc/pmoc-do-contrato";

const editor = vi.hoisted(() => ({ props: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "uA", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais() } })) }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`redirect ${u}`); } }));
vi.mock("@/lib/pmoc-documento-server", () => ({ configPmoc: vi.fn(async () => ({})) }));
vi.mock("@/components/pmoc/pmoc-editor", () => ({ PmocEditor: (p: any) => { editor.props = p; return null; } }));
vi.mock("@/components/ui/proteger-saida", () => ({ ProtegerSaida: ({ children }: any) => children }));

describe("o atalho Novo plano de manutenção", () => {
  it("leva o cliente e o contrato; o local só quando o contrato cobre um só", () => {
    expect(hrefNovoPlanoDoContrato({ id: "ct1", clienteId: "c1", unidadeIds: ["u1"] })).toBe("/pmoc/novo?clienteId=c1&contratoId=ct1&unidadeId=u1");
    expect(hrefNovoPlanoDoContrato({ id: "ct1", clienteId: "c1", unidadeIds: ["u1", "u2"] })).toBe("/pmoc/novo?clienteId=c1&contratoId=ct1");
    expect(hrefNovoPlanoDoContrato({ id: "ct1", clienteId: "c1", unidadeIds: [] })).toBe("/pmoc/novo?clienteId=c1&contratoId=ct1");
  });

  it("a página /pmoc/novo passa o contrato (e o cliente e o local) ao editor; id torto é descartado", async () => {
    const { default: Novo } = await import("@/app/(dashboard)/pmoc/novo/page");
    renderToStaticMarkup(await Novo({ searchParams: Promise.resolve({ clienteId: "c1", contratoId: "ct1", unidadeId: "u1" }) }));
    expect(editor.props.daObra).toEqual({ clienteId: "c1", unidadeId: "u1", equipamentoIds: [], numero: null, contratoId: "ct1" });
    renderToStaticMarkup(await Novo({ searchParams: Promise.resolve({ clienteId: "c1", contratoId: "x'; drop" }) }));
    expect(editor.props.daObra.contratoId).toBe("");
  });
});

describe("a aba Planos de manutenção", () => {
  it("sem plano diz que não há; sem permissão de criar, sem o atalho; sem recorrência antiga, sem o aviso", () => {
    const html = renderToStaticMarkup(createElement(PlanosManutencaoDoContrato, { planos: [], novoHref: null }));
    expect(html).toContain("Nenhum plano de manutenção ligado a este contrato.");
    expect(html).not.toContain("data-novo-plano");
    expect(html).not.toContain("data-recorrencia-antiga");
  });

  it("o plano em rascunho e o expirado aparecem com a situação", () => {
    const html = renderToStaticMarkup(createElement(PlanosManutencaoDoContrato, {
      planos: [
        { id: "p1", nome: "Plano novo", status: "RASCUNHO", dataInicio: "2027-01-01", dataExpiracao: "2027-12-31" },
        { id: "p2", nome: "Plano 2020", status: "PUBLICADO", dataInicio: "2020-01-01", dataExpiracao: "2020-12-31" },
      ],
      novoHref: "/pmoc/novo?clienteId=c1&contratoId=ct1",
    }));
    expect(html).toMatch(/Plano novo<\/a>[\s\S]*?01\/01\/2027 – 31\/12\/2027 · Rascunho/);
    expect(html).toMatch(/Plano 2020<\/a>[\s\S]*?· Expirado/);
    expect(html).toContain('href="/pmoc/novo?clienteId=c1&amp;contratoId=ct1"');
  });
});
