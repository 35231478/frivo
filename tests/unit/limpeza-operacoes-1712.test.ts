/**
 * 17/12: limpeza do Operacional 1 (docs/varredura-16-12/operacional-1.md), só o que nenhuma tela, teste de integração
 * ou app chamava.
 *  - OP B2: o cabeçalho antigo da OS (components/os/central/cabecalho-os.tsx) saiu; a OS usa o cabecalho-ficha.
 *  - OP B5: a rota legada POST /api/ordens/[id]/atividades/[atividadeId]/respostas saiu (a execução grava pelas rotas
 *    de execução). As outras três rotas do B5 ficam: os testes de integração com o banco as chamam.
 *  - OP B6: Pendências técnicas sem o "← Início" (levava ao Painel, para fora do grupo; a trilha já mostra o caminho).
 *  - OP B7: o campo Equipamento da nova pendência sem a dica "Opcional." (o seletor já tem "Sem equipamento").
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const raiz = path.join(__dirname, "../..");
const existe = (f: string) => fs.existsSync(path.join(raiz, f));
const ler = (f: string) => fs.readFileSync(path.join(raiz, f), "utf8");

describe("limpeza do Operacional 1 (17/12)", () => {
  it("OP B2 e B5: o cabeçalho antigo e a rota legada de respostas saíram", () => {
    expect(existe("components/os/central/cabecalho-os.tsx")).toBe(false);
    expect(existe("app/api/ordens/[id]/atividades/[atividadeId]/respostas/route.ts")).toBe(false);
    expect(ler("components/os/os-detalhe.tsx")).toContain("<CabecalhoFicha");
  });

  it("OP B5: as rotas que os testes de integração chamam continuam", () => {
    for (const r of ["ocorrencias/reclamacao-tecnico", "ordens/[id]/comentarios", "projetos/[id]/recebimento"]) {
      expect(existe(`app/api/${r}/route.ts`), r).toBe(true);
    }
  });

  it("OP B6 e B7: sem o link para o Painel e sem a dica que repete o óbvio", () => {
    const pagina = ler("app/(dashboard)/ocorrencias/page.tsx");
    expect(pagina).not.toContain('href="/dashboard"');
    expect(pagina).not.toContain("data-voltar");
    const painel = ler("components/ocorrencias/painel-ocorrencias.tsx");
    expect(painel).toContain('<FormField label="Equipamento">');
    expect(painel).not.toContain('dica="Opcional."');
  });
});
