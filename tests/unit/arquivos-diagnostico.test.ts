// @vitest-environment happy-dom
/**
 * ARQUIVOS FORA DO BANCO — a linha de diagnóstico do super admin: "Armazenamento de arquivos: ligado/desligado ·
 * N arquivos fora · N ainda no banco". Conta as duas tabelas, nunca mostra o token, e nunca derruba a página.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { readFileSync } from "node:fs";

const contagens = vi.hoisted(() => ({ anexoFora: 2, fotoFora: 1, anexoBanco: 3400, fotoBanco: 6, anexoPend: 1, fotoPend: 0 }));
vi.mock("@/lib/prisma", () => {
  const conta = (fora: keyof typeof contagens, banco: keyof typeof contagens, pend: keyof typeof contagens) => vi.fn(async ({ where }: { where: Record<string, unknown> }) =>
    where.arquivoPendente ? contagens[pend] : (where.chaveArquivo === null ? contagens[banco] : contagens[fora]));
  return { prisma: { osAnexo: { count: conta("anexoFora", "anexoBanco", "anexoPend") }, osComentarioFoto: { count: conta("fotoFora", "fotoBanco", "fotoPend") } } };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {}, replace() {} }), usePathname: () => "/admin/empresas", useSearchParams: () => new URLSearchParams() }));

import { diagnosticoArmazenamento, textoDiagnostico } from "@/lib/arquivos/diagnostico";

afterEach(() => { vi.unstubAllEnvs(); document.body.innerHTML = ""; });

describe("diagnóstico do armazenamento", () => {
  it("desligado sem o token; soma anexos e fotos do chat", async () => {
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "");
    const d = await diagnosticoArmazenamento();
    expect(d).toEqual({ ligado: false, fora: 3, noBanco: 3406, pendentes: 1 });
    expect(textoDiagnostico(d)).toBe("Armazenamento de arquivos: desligado · 3 arquivos fora · 3.406 ainda no banco");
  });
  it("ligado com o token, e o texto nunca leva o token", async () => {
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "vercel_blob_rw_SEGREDO_FICTICIO");
    const t = textoDiagnostico(await diagnosticoArmazenamento());
    expect(t).toMatch(/^Armazenamento de arquivos: ligado · /);
    expect(t).not.toMatch(/SEGREDO|vercel_blob/);
  });
  it("singular", () => {
    expect(textoDiagnostico({ ligado: true, fora: 1, noBanco: 0, pendentes: 0 })).toBe("Armazenamento de arquivos: ligado · 1 arquivo fora · 0 ainda no banco");
  });
  it("a tela do super admin mostra a linha (e só ela tem o diagnóstico)", async () => {
    const { EmpresasAdmin } = await import("@/components/admin/empresas-admin");
    const el = document.createElement("div"); document.body.appendChild(el);
    await act(async () => { createRoot(el).render(createElement(EmpresasAdmin, { inicial: [], armazenamento: "Armazenamento de arquivos: desligado · 0 arquivos fora · 5 ainda no banco" })); });
    expect(el.querySelector("[data-diagnostico-armazenamento]")?.textContent).toBe("Armazenamento de arquivos: desligado · 0 arquivos fora · 5 ainda no banco");
    await act(async () => { createRoot(el).render(createElement(EmpresasAdmin, { inicial: [] })); });
  });
  it("a página é do dono do Frivo e a contagem que falhar não derruba a página", () => {
    const pg = readFileSync("app/(dashboard)/admin/empresas/page.tsx", "utf8");
    expect(pg).toMatch(/ehDonoDoFrivo\(session\.user\)\) redirect/);
    expect(pg).toMatch(/diagnosticoArmazenamento\(\)\.then\(textoDiagnostico\)\.catch\(\(\) => null\)/);
  });
});
