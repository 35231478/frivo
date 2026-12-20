/**
 * Jornada do cliente (QA, 20/12): o aceite abria com o logo da empresa (POLAR) e o link do relatório, que o cliente
 * recebe pelo Compartilhar, abria com o logo do Frivo. Os dois links do relatório agora têm o topo da empresa da OS.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const ler = (p: string) => readFileSync(p, "utf8");

describe("Jornada 20/12: o topo do relatório é o da empresa", () => {
  it("/relatorio/os/<token>: o topo da empresa nos dois casos (portal e link), sem o logo do Frivo", () => {
    const p = ler("app/(publico)/relatorio/os/[token]/page.tsx");
    expect(p).not.toContain("FrivoLogo");
    expect(p).toContain("getPortalBranding(r.empresaId),");
    expect(p.match(/<TopoDaEmpresa /g)?.length).toBe(2);
    // pelo portal continua só com "Imprimir / PDF"; pelo link, o idioma e o envio ao lado do topo da empresa
    expect(p).toContain("{peloPortal ? (");
    expect(p).toContain("<SeletorIdioma");
  });

  it("/relatorio/<token>: o topo da empresa, sem o logo do Frivo", () => {
    const p = ler("app/(publico)/relatorio/[token]/page.tsx");
    expect(p).not.toContain("FrivoLogo");
    expect(p).toContain("getPortalBranding(relatorio.empresaId)");
    expect(p).toContain("<TopoDaEmpresa empresaNome={marca.empresaNome} logo={marca.logo} />");
  });
});
