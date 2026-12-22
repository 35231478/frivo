/**
 * Relatório único, passo (d) (plano aprovado pelo Edione em 21/12, linha 4): em todo lugar aparece o número da OS,
 * inclusive no cabeçalho, no portal, nas mensagens, no nome do PDF e em contas a receber. O REL-n fica só no banco.
 */
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
const ler = (p: string) => readFileSync(p, "utf8");

describe("Relatório único (d): o número da OS em todo lugar", () => {
  it("contas a receber: o selo do relatório leva o número da OS, um por OS", async () => {
    const { relatoriosDaOs } = await import("@/lib/financeiro/conta-receber-server");
    expect(relatoriosDaOs([
      { id: "r1", ordemServicoId: "os1", ordemServico: { numero: "OS-1287" } },
      { id: "r2", ordemServicoId: "os1", ordemServico: { numero: "OS-1287" } },
      { id: "r3", ordemServicoId: "os2", ordemServico: { numero: "OS-1290" } },
    ])).toEqual([{ id: "r1", numero: "OS-1287" }, { id: "r3", numero: "OS-1290" }]);
  });

  it("cabeçalho, envio, impressão, aba da OS, reabertura e medição completa nova: sem o REL-n", () => {
    // o cabeçalho do relatório da OS já mostra o número da OS; a linha "Relatório REL-n" saiu
    expect(ler("components/relatorio/relatorio-os-documento.tsx")).not.toContain("d.numeroRelatorio &&");
    expect(ler("app/(publico)/relatorio/os/[token]/page.tsx")).toContain("numero={dados.numeroOs}");
    // o título da impressão (o nome do PDF salvo): "Relatório OS-1287 - Cliente"
    expect(ler("lib/impressao/titulo-arquivo-server.ts")).toContain("[`Relatório ${r.ordemServico.numero}`, r.ordemServico.cliente?.nome]");
    expect(ler("components/os/os-relatorios.tsx")).not.toContain("${geral.numero}");
    expect(ler("lib/os/reabrir-server.ts")).toContain("numero: relatorio.ordemServico.numero");
    const fin = ler("lib/financeiro-server.ts");
    expect(fin).toContain("descricao: `Relatório ${relatorio.ordemServico.numero}`");
    expect(fin).toContain("linhasMedicaoCompleta(relatorio.ordemServico.numero,");
    // os documentos antigos (medição completa e o que a medição embute) com o número da OS no cabeçalho
    for (const f of ["components/relatorio/relatorio-documento.tsx", "components/relatorio/relatorio-geral-documento.tsx"]) {
      expect(ler(f)).toContain('rotulo="Ordem de serviço" numero={os.numero}');
    }
    expect(ler("app/(portal)/portal/(protegido)/documentos/page.tsx")).toContain('<span className="font-mono">{os?.numero ?? r.numero}</span>');
  });
});
