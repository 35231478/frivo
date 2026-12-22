/** Varredura de acesso 22/12 (docs/varredura/acesso-22-12.md): quem não edita não vê o botão, nem a moldura dele. */
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { opcoesVisiveis } from "@/lib/inicio/tela-inicial";
import type { Permissoes } from "@/lib/permissoes";

const quem = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => quem.atual) }));
vi.mock("@/lib/acesso/exigir-sessao", () => ({ exigirSessao: vi.fn(async () => quem.atual) }));
vi.mock("@/lib/modulos/pagina", () => ({ exigirModuloNaPagina: vi.fn(async () => quem.atual) }));
vi.mock("next/navigation", async (orig) => ({ ...(await orig<typeof import("next/navigation")>()), redirect: (url: string) => { throw new Error(`redirect ${url}`); } }));

const ler = (p: string) => readFileSync(p, "utf8");

it("OS: a moldura do lápis do cliente e do local some quando não há lápis", () => {
  expect(ler("components/os/ficha/geral-field.tsx")).toMatch(/function LapisQuadrado[\s\S]{0,200}empty:hidden/);
});
it("Atividades: sem Ordens › editar, a coluna e o botão dizem Abrir", () => {
  const t = ler("components/atividades/atividades-lista-client.tsx");
  expect(t).toContain('titulo: pode("ordens", "editar") ? "Editar" : "Abrir"');
  expect(t).toContain('podeEditar ? "Editar" : "Abrir"');
});
it("Contratos: Próximo vencimento só para quem vê as cobranças", () => {
  expect(ler("components/contratos/contratos-lista-client.tsx")).toMatch(/veCobrancas/);
});

const SO_AGENDA = { calendario: { visualizar: true } } as unknown as Permissoes;
const AGENDA_E_OS = { calendario: { visualizar: true }, ordens: { visualizar: true } } as unknown as Permissoes;
it("Agenda e Linha do tempo: sem OS › Visualizar, a página não abre", async () => {
  quem.atual = { user: { id: "u", empresaId: "e", role: "GERENTE", permissoes: SO_AGENDA } };
  const agenda = (await import("@/app/(dashboard)/calendario/page")).default;
  const linha = (await import("@/app/(dashboard)/linha-do-tempo/page")).default;
  await expect(agenda({ searchParams: Promise.resolve({}) })).rejects.toThrow("redirect /sem-permissao");
  await expect(linha({ searchParams: Promise.resolve({}) })).rejects.toThrow("redirect /sem-permissao");
}, 60_000);
it("Agenda: sem OS › Visualizar, sai da tela inicial, do menu e da barra do celular", () => {
  const ids = (permissoes: Permissoes) => opcoesVisiveis("escritorio", { role: "GERENTE", permissoes } as any).map((o) => o.id);
  expect(ids(SO_AGENDA)).not.toContain("calendario");
  expect(ids(AGENDA_E_OS)).toContain("calendario");
  const menu = ler("components/layout/sidebar.tsx");
  for (const rota of ["/calendario", "/linha-do-tempo"]) expect(menu).toMatch(new RegExp(`href: "${rota}"[^\\n]*juntoCom: \\["ordens", "visualizar"\\]`));
  expect(ler("components/layout/mobile-bottom-nav.tsx")).toContain('i.modulo !== "calendario" || pode("ordens")');
});
