/**
 * COBERTURA DO OPERACIONAL — VO-14: "Abrir no financeiro" na aba Despesas da OS.
 * O filtro `os` de Financeiro › Despesas de campo é o campo "Nº da OS" (busca pelo número). O link mandava o id
 * interno da OS: a lista abria com 0 despesas, embora a aba mostrasse 1 a aprovar. Agora manda o número e "Todas".
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { hrefDespesasDaOs } from "@/components/os/despesas-campo-os";

describe("VO-14 — link da aba Despesas para o financeiro", () => {
  it("manda o número da OS no campo Nº da OS e abre em Todas", () => {
    const u = new URL(hrefDespesasDaOs("OS-1256"), "http://x");
    expect(u.pathname).toBe("/financeiro/despesas-campo");
    expect(u.searchParams.get("os")).toBe("OS-1256");
    expect(u.searchParams.get("situacao")).toBe("TODAS");
  });

  it("o número com caractere especial vai escapado", () => {
    expect(new URL(hrefDespesasDaOs("OS 12/A"), "http://x").searchParams.get("os")).toBe("OS 12/A");
  });

  it("a ficha da OS passa o número; o financeiro lê `os` e `situacao` da URL", () => {
    expect(readFileSync("components/os/os-detalhe.tsx", "utf8")).toContain("osNumero={os.numero}");
    const aba = readFileSync("components/os/despesas-campo-os.tsx", "utf8");
    expect(aba).toContain("hrefDespesasDaOs(osNumero ?? osId)");
    expect(aba).not.toContain("despesas-campo?os=${osId}");
    const fin = readFileSync("components/financeiro/despesas-campo-view.tsx", "utf8");
    expect(fin).toContain('paramBusca="os"');
    expect(fin).toContain('useFiltroUrl("situacao"');
  });
});
