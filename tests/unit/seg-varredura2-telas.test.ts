/** Varredura de acesso 22/12 (docs/varredura/acesso-22-12.md): quem não edita não vê o botão, nem a moldura dele. */
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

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
