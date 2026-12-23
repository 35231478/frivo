// @vitest-environment happy-dom
/**
 * Loja de Módulos — PR 3, as telas: a TV do Desempenho PAUSADA (sem ranking, com a explicação) e as pontes
 * do núcleo que perguntam pelo módulo (app do técnico, Configurações, app › comissão da OS).
 */
import { afterEach, describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import path from "node:path";
import { itensAbertos } from "@/lib/navegacao/configuracoes-modulo";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const RAIZ = path.resolve(__dirname, "../..");
const ler = (arq: string) => readFileSync(path.join(RAIZ, arq), "utf8");

let root: Root | null = null, caixa: HTMLDivElement | null = null;
afterEach(async () => { await act(async () => root?.unmount()); caixa?.remove(); root = null; caixa = null; });

async function tv(painel: Record<string, unknown>) {
  const { PainelDaTv } = await import("@/components/desempenho/tv-client");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(PainelDaTv, { token: "t".repeat(30), inicial: painel as any })); });
}
const BASE = { empresa: "Clima Fictícia", competencia: "2026-12", premiacoes: [], atualizadoEm: "2026-12-03T15:00:00.000Z" };

describe("TV do Desempenho", () => {
  it("pausada: explica e não mostra ranking", async () => {
    await tv({ ...BASE, grupos: [], pausado: true });
    expect(document.querySelector("[data-tv-pausado]")?.textContent).toContain("Desempenho está desligado");
    expect(document.querySelector("[data-tv-vazio]")).toBeNull();
    expect(document.querySelector("[data-tv-empresa]")?.textContent).toBe("Clima Fictícia");
  });

  it("ligada: o ranking de sempre, sem a faixa de pausa", async () => {
    await tv({ ...BASE, grupos: [{ perfil: "Técnicos", linhas: [{ posicao: 1, nome: "Fulano Fictício", escore: 92, faixa: "Ouro" }] }] });
    expect(document.querySelector("[data-tv-pausado]")).toBeNull();
    expect(document.querySelector("[data-tv-linha='Fulano Fictício']")).not.toBeNull();
  });
});

describe("as pontes do núcleo perguntam pelo módulo", () => {
  it("app do técnico: a aba Desempenho depende do módulo", () => {
    expect(ler("app/tecnico/page.tsx")).toContain('temModulo(u.empresaId, "desempenho")');
  });
  it("app › retrato da atividade: a comissão só vai com o módulo (a conta continua)", () => {
    const src = ler("app/api/tecnico/atividades/[atividadeId]/route.ts");
    expect(src).toContain('temModulo(empresaId, "desempenho")');
    expect(src).toContain("sincronizarExecutor(empresaId"); // o cálculo não foi desligado
  });
  it("Configurações: o cartão com permissão própria some quando a permissão é de módulo desligado", () => {
    expect(ler("app/(dashboard)/configuracoes/page.tsx")).toContain("itensAbertos(permissoes, role, desligados)");
    const ids = (desligados: string[]) => itensAbertos(permissoesTotais(), "ADMIN", new Set(desligados)).map((i) => i.id);
    expect(ids([])).toContain("comissoes");
    expect(ids(["desempenho"])).not.toContain("comissoes");
    expect(ids(["desempenho"])).toEqual(ids([]).filter((id) => id !== "comissoes"));
  });
  it("o cálculo das comissões não consulta o módulo (é conta derivada do fato, como o material da OS)", () => {
    for (const f of ["lib/comissoes/servidor.ts", "lib/comissoes/executor-server.ts", "lib/comissoes/contrato-server.ts"]) {
      expect(ler(f), f).not.toContain("temModulo");
    }
  });
});
