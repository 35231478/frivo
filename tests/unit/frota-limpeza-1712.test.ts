/**
 * Varredura 16/12, rodada de 17/12 — Frota, correções sem mudar regra (FR 8, FR 11, FR 13 e FR 16):
 *  - FR 8: a dica do vencimento do seguro dizia "30 dias" fixos e "dashboard"; agora usa os dias de aviso da empresa.
 *  - FR 11: o atalho do CRLV no cadastro novo (página única, sem abas) não fala mais em "aba Documentos".
 *  - FR 13: o catálogo de módulos lista a rota do checklist diário na Frota e tira a do áudio da OS
 *    (`/api/checklist-respostas` é do checklist do equipamento). O portão das rotas de escrita está em checklist-diario-pg.
 *  - FR 16: código morto — a aba "só na edição" que nunca desativava, o selo "Sem checklist hoje" que ninguém
 *    pedia, a contagem de checklists PENDENTE (status que nunca é gravado), o apelido DIAS_AVISO_VEICULO, o
 *    `import { auth }` sem uso nas páginas de veículo e o `onEditar={() => {}}` do Diário.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { moduloDaRotaModular } from "@/lib/modulos/catalogo";

const ler = (p: string) => readFileSync(p, "utf8");

describe("17/12 — Frota: limpeza", () => {
  it("FR 8: a dica do seguro usa os dias de aviso da empresa", () => {
    const form = ler("components/forms/veiculo-form.tsx");
    expect(form).not.toContain("30 dias antes de vencer");
    expect(form).toContain("dica={`Avisa no sino ${diasAviso} dias antes de vencer.`}");
  });

  it("FR 11: o CRLV no cadastro novo não aponta para uma aba que lá não existe", () => {
    expect(ler("components/veiculos/crlv-por-foto.tsx")).not.toContain("na aba Documentos");
  });

  it("FR 13: checklist diário é da Frota; o áudio do checklist da OS não", () => {
    expect(moduloDaRotaModular("/api/checklist-diario/config")).toBe("veiculos");
    expect(moduloDaRotaModular("/api/checklist-templates/x")).toBe("veiculos");
    expect(moduloDaRotaModular("/api/checklist-respostas/a1/audio")).not.toBe("veiculos");
    expect(moduloDaRotaModular("/api/tecnico/checklist-diario")).toBeNull();
    for (const rota of ["app/api/checklist-templates/route.ts", "app/api/checklist-templates/[id]/route.ts", "app/api/checklist-diario/config/route.ts"])
      expect(ler(rota)).toContain('exigirModuloNaApi(guard.session.user!.empresaId, "veiculos")');
  });

  it("FR 16: sem o código morto", () => {
    const form = ler("components/forms/veiculo-form.tsx");
    expect(form).not.toMatch(/soEdicao|desativada/);
    expect(ler("components/veiculos/selos.tsx")).not.toContain("Sem checklist hoje");
    expect(ler("lib/inativacao-server.ts")).not.toContain('status: "PENDENTE"');
    expect(ler("lib/veiculo-listagem.ts")).not.toContain("DIAS_AVISO_VEICULO");
    expect(ler("components/veiculos/checklist-diario.tsx")).not.toContain("onEditar={() => {}}");
    for (const p of ["app/(dashboard)/veiculos/page.tsx", "app/(dashboard)/veiculos/novo/page.tsx", "app/(dashboard)/veiculos/[id]/editar/page.tsx"])
      expect(ler(p)).not.toContain('import { auth } from "@/lib/auth"');
  });
});
