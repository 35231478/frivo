/**
 * Contrato — a aba "Planos de manutenção" no lugar da "Recorrência de OS" (anotação do dono, 30/11):
 *  - o atalho "Novo plano de manutenção" abre o plano novo com o cliente, o contrato e — quando o contrato cobre um local
 *    só — o local; a página /pmoc/novo passa o contrato ao editor (o vínculo já vem marcado) e a vigência dele (a mesma
 *    regra do "Criar planos para os locais": anual, sem passar do fim do contrato);
 *  - sem plano: diz que não há; sem PMOC › Criar: sem o atalho; o aviso da recorrência antiga só quando ela existia;
 *  - o plano (o último de cada local) que termina antes do contrato ganha o aviso (o contrato renovado).
 * O formulário com e sem a aba está em contrato-form-ui; o servidor que não gera mais OS, em contrato-sem-os-periodica-pg.
 */
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { permissoesTotais } from "@/lib/permissoes";
import { textoDosLocais, visitasParadas } from "@/lib/contratos/locais";
import { hrefNovoPlanoDoContrato, PlanosManutencaoDoContrato } from "@/components/pmoc/pmoc-do-contrato";

const editor = vi.hoisted(() => ({ props: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "uA", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais() } })) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }), redirect: (u: string) => { throw new Error(`redirect ${u}`); } }));
vi.mock("@/lib/pmoc-documento-server", () => ({ configPmoc: vi.fn(async () => ({})) }));
vi.mock("@/components/pmoc/pmoc-editor", () => ({ PmocEditor: (p: any) => { editor.props = p; return null; } }));
vi.mock("@/components/ui/proteger-saida", () => ({ ProtegerSaida: ({ children }: any) => children }));
// O Novo PMOC abre em tela cheia: aqui só interessa o que a página passa ao editor
vi.mock("@/components/ui/tela-cheia", () => ({ TelaCheia: ({ children }: any) => children }));
const contratos = vi.hoisted((): Record<string, { empresaId: string; dataInicio: Date; dataFim: Date }> => ({ ct1: { empresaId: "e1", dataInicio: new Date("2027-01-01T00:00:00Z"), dataFim: new Date("2027-06-30T00:00:00Z") } }));
vi.mock("@/lib/prisma", () => ({ prisma: { contrato: { findFirst: vi.fn(async ({ where }: any) => {
  const c = contratos[where.id];
  return c && c.empresaId === where.empresaId ? { dataInicio: c.dataInicio, dataFim: c.dataFim } : null;
}) } } }));

describe("o atalho Novo plano de manutenção", () => {
  it("leva o cliente e o contrato; o local só quando o contrato cobre um só", () => {
    expect(hrefNovoPlanoDoContrato({ id: "ct1", clienteId: "c1", unidadeIds: ["u1"] })).toBe("/pmoc/novo?clienteId=c1&contratoId=ct1&unidadeId=u1");
    expect(hrefNovoPlanoDoContrato({ id: "ct1", clienteId: "c1", unidadeIds: ["u1", "u2"] })).toBe("/pmoc/novo?clienteId=c1&contratoId=ct1");
    expect(hrefNovoPlanoDoContrato({ id: "ct1", clienteId: "c1", unidadeIds: [] })).toBe("/pmoc/novo?clienteId=c1&contratoId=ct1");
  });

  it("a página /pmoc/novo passa o contrato (e o cliente e o local) ao editor; id torto é descartado", async () => {
    // Antes do começo do contrato: com ele já em curso o plano vai de hoje em diante (o caso seguinte)
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-20T15:00:00Z"));
    const { default: Novo } = await import("@/app/(dashboard)/pmoc/novo/page");
    renderToStaticMarkup(await Novo({ searchParams: Promise.resolve({ clienteId: "c1", contratoId: "ct1", unidadeId: "u1" }) }));
    // o contrato de 01/01 a 30/06/2027: o plano nasce com a vigência dele (antes: hoje e mais um ano)
    expect(editor.props.daObra).toEqual({ clienteId: "c1", unidadeId: "u1", equipamentoIds: [], numero: null, contratoId: "ct1", vigencia: { dataInicio: "2027-01-01", dataExpiracao: "2027-06-30" } });
    renderToStaticMarkup(await Novo({ searchParams: Promise.resolve({ clienteId: "c1", contratoId: "x'; drop" }) }));
    expect(editor.props.daObra.contratoId).toBe("");
    expect(editor.props.daObra.vigencia).toBeNull();
    vi.useRealTimers();
  });

  it("contrato longo, já começado: o plano vai de hoje a um ano; contrato de outra empresa não empresta a vigência", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-20T15:00:00Z"));
    contratos.ct2 = { empresaId: "e1", dataInicio: new Date("2026-12-01T00:00:00Z"), dataFim: new Date("2028-11-30T00:00:00Z") };
    contratos.ct9 = { empresaId: "e2", dataInicio: new Date("2027-01-01T00:00:00Z"), dataFim: new Date("2027-06-30T00:00:00Z") };
    const { default: Novo } = await import("@/app/(dashboard)/pmoc/novo/page");
    renderToStaticMarkup(await Novo({ searchParams: Promise.resolve({ clienteId: "c1", contratoId: "ct2" }) }));
    expect(editor.props.daObra.vigencia).toEqual({ dataInicio: "2026-12-20", dataExpiracao: "2027-12-19" });
    renderToStaticMarkup(await Novo({ searchParams: Promise.resolve({ clienteId: "c1", contratoId: "ct9" }) }));
    expect(editor.props.daObra.vigencia).toBeNull();
    vi.useRealTimers();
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
    expect(html).toMatch(/Plano novo<\/span>[\s\S]*?01\/01\/2027 – 31\/12\/2027 · Rascunho/);
    expect(html).toMatch(/Plano 2020<\/span>[\s\S]*?· Expirado/);
    expect(html).toContain('href="/pmoc/novo?clienteId=c1&amp;contratoId=ct1"');
  });

  it("contrato renovado: o plano que termina antes ganha o aviso; o local com plano renovado, não", () => {
    const planos = [
      { id: "pA", nome: "PMOC Torre A", status: "PUBLICADO", unidadeId: "uA", dataInicio: "2026-12-20", dataExpiracao: "2027-11-30" },
      { id: "pB", nome: "PMOC Torre B", status: "PUBLICADO", unidadeId: "uB", dataInicio: "2026-12-20", dataExpiracao: "2027-11-30" },
      { id: "pB2", nome: "PMOC Torre B 2028", status: "RASCUNHO", unidadeId: "uB", dataInicio: "2027-12-01", dataExpiracao: "2028-11-30" },
    ];
    const html = renderToStaticMarkup(createElement(PlanosManutencaoDoContrato, { planos, novoHref: null, contratoFim: "2028-11-30" }));
    expect(html).toContain('data-planos-terminam-antes="1"');
    expect(html).toContain("1 plano termina antes do fim do contrato (30/11/2028).");
    expect(html.match(/data-termina-antes/g)).toHaveLength(1);
    expect(html).toMatch(/PMOC Torre A<\/span>[\s\S]*?termina antes do contrato/);
    // contrato sem fim, ou com os planos até o fim: nada
    expect(renderToStaticMarkup(createElement(PlanosManutencaoDoContrato, { planos, novoHref: null, contratoFim: null }))).not.toContain("termina");
    expect(renderToStaticMarkup(createElement(PlanosManutencaoDoContrato, { planos, novoHref: null, contratoFim: "2027-11-30" }))).not.toContain("termina");
  });

  it("local que saiu do contrato: o plano dele em dia ganha o aviso; o vencido, o encerrado junto e o contrato sem local, não", () => {
    const planos = [
      { id: "p5", nome: "PMOC Loja 05", status: "PUBLICADO", unidadeId: "u5", dataInicio: "2027-01-04", dataExpiracao: "2999-05-31" },
      { id: "p6", nome: "PMOC Loja 06", status: "PUBLICADO", unidadeId: "u6", dataInicio: "2027-01-04", dataExpiracao: "2999-05-31" },
      { id: "p5a", nome: "PMOC Loja 05 antigo", status: "PUBLICADO", unidadeId: "u5", dataInicio: "2020-01-04", dataExpiracao: "2020-12-31" },
    ];
    const aba = (x: object) => renderToStaticMarkup(createElement(PlanosManutencaoDoContrato, { planos, novoHref: null, locaisIds: ["u6", "u13"], ...x }));
    const html = aba({});
    expect(html).toContain('data-planos-fora-do-contrato="1"');
    expect(html).toContain("1 local com plano fora do contrato.");
    expect(html.match(/data-local-fora/g)).toHaveLength(1);
    // sai do outro aviso: renovar o plano do local que saiu não é o caminho
    expect(aba({ contratoFim: "2999-12-31" })).toContain('data-planos-terminam-antes="1"');
    for (const x of [{ contratoStatus: "ENCERRADO" }, { contratoStatus: "SUSPENSO" }, { locaisIds: [] }, { locaisIds: ["u5", "u6"] }]) expect(aba(x)).not.toContain("data-planos-fora-do-contrato");
  });

  it("a linha do histórico diz o local que saiu e o que entrou", () => {
    expect(textoDosLocais(["Loja 05"], ["Loja 13"])).toBe("Locais: saiu Loja 05; entrou Loja 13");
    expect(textoDosLocais([], ["A", "B"])).toBe("Locais: entraram A, B");
    expect(textoDosLocais(["1", "2", "3", "4", "5", "6", "7"], [])).toBe("Locais: saíram 1, 2, 3, 4, 5 e mais 2");
  });

  it("contrato em vigor com os planos vencidos: diz quantos locais ficaram sem visita e desde quando", () => {
    const planos = [
      { unidadeId: "u1", dataExpiracao: "2027-05-31" }, { unidadeId: "u2", dataExpiracao: "2027-06-30" },
      { unidadeId: "u3", dataExpiracao: "2027-05-31" }, { unidadeId: "u3", dataExpiracao: "2028-05-31" }, // o da Loja 3 foi renovado
      { unidadeId: "u9", dataExpiracao: "2027-01-31" }, // saiu do contrato
    ];
    const c = { status: "ATIVO", dataFim: "2028-05-31", locais: ["u1", "u2", "u3", "u4"] };
    expect(visitasParadas(planos, c, "2027-07-15")).toEqual({ locais: 2, desde: "2027-05-31" });
    expect(visitasParadas(planos, { ...c, dataFim: null }, "2027-06-10")).toEqual({ locais: 1, desde: "2027-05-31" });
    // Os que vencem antes do contrato nos próximos 60 dias avisam antes de parar; vence junto do contrato, não
    expect(visitasParadas(planos, c, "2027-05-10")).toEqual({ locais: 2, desde: "2027-05-31" });
    expect(visitasParadas(planos, c, "2027-05-31")).toEqual({ locais: 2, desde: "2027-05-31" });
    expect(visitasParadas(planos, c, "2027-03-31")).toBeNull();
    expect(visitasParadas([{ unidadeId: "u3", dataExpiracao: "2028-05-31" }], c, "2028-05-10")).toBeNull();
    for (const x of [{ status: "SUSPENSO" }, { dataFim: "2027-06-30" }]) expect(visitasParadas(planos, { ...c, ...x }, "2027-07-15")).toBeNull();
  });
});
