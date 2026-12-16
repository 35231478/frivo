/**
 * OS igual ao Field, parte 4 — a aba Vínculos (regra pura): o que a OS já tem entra sozinho (contrato, PMOC, obra, o
 * orçamento que gerou a OS e os orçamentos ligados, sem repetir), as OS ligadas à mão vêm depois e só elas se
 * desfazem; "Filtrar por" mostra só os tipos que aparecem. E o servidor: a tabela nova, o par único e as permissões.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { filtrarVinculos, mesmoPar, nomeDaOs, tiposDeVinculo, vinculosDaOs, type OsLigada } from "@/lib/os/ficha/vinculos-field";

const OS = {
  contrato: { id: "ct1", numero: "CT-0007" },
  pmoc: { id: "pm1", nome: "PMOC Hospital bloco B" },
  obra: { projetoId: "pj1", numero: 12, titulo: "Retrofit da ala norte", etapa: "Instalação" },
  orcamentoOrigem: { id: "orc1", codigo: "ORC-0101" },
  orcamentos: [
    { orcamento: { id: "orc1", codigo: "ORC-0101", nome: "Troca de compressor", status: "APROVADO" } },
    { orcamento: { id: "orc2", codigo: "ORC-0140", nome: "Adicional de dreno", status: "ENVIADO" } },
  ],
};
const LIGADAS: OsLigada[] = [
  { vinculoId: "v1", id: "os9", numero: "OS-1180", status: "CONCLUIDA", titulo: "Atendimento anterior", cliente: "Hospital Santa Clara" },
  { vinculoId: "v2", id: "os9", numero: "OS-1180", status: "CONCLUIDA", titulo: null, cliente: null },
];

describe("vinculosDaOs", () => {
  it("o que a OS já tem, na ordem, com o orçamento de origem uma vez só; depois as OS ligadas (sem repetir)", () => {
    const l = vinculosDaOs(OS, LIGADAS);
    expect(l.map((v) => `${v.tipo}|${v.nome}|${v.detalhe}|${v.href}|${v.vinculoId ?? "-"}`)).toEqual([
      "contrato|Contrato CT-0007|Contrato da OS|/contratos/ct1|-",
      "pmoc|PMOC Hospital bloco B|Gerada pelo cronograma do PMOC|/pmoc/pm1|-",
      "obra|Obra 12 · Retrofit da ala norte|Etapa: Instalação|/projetos/pj1|-",
      "orcamento|Orçamento ORC-0101|Orçamento que gerou a OS|/orcamentos/orc1|-",
      "orcamento|Orçamento ORC-0140|Adicional de dreno · Enviado|/orcamentos/orc2|-",
      "os|OS-1180|Atendimento anterior · Hospital Santa Clara · Concluída|/ordens/os9|v1",
    ]);
  });
  it("OS sem nada ligado: lista vazia; o filtro só oferece os tipos que aparecem", () => {
    expect(vinculosDaOs({})).toEqual([]);
    const l = vinculosDaOs({ orcamentos: OS.orcamentos }, LIGADAS);
    expect(tiposDeVinculo(l)).toEqual(["orcamento", "os"]);
    expect(filtrarVinculos(l, "os").map((v) => v.chave)).toEqual(["os:os9"]);
    expect(filtrarVinculos(l, "todos")).toHaveLength(3);
  });
  it("o número que já começa com OS não repete", () => {
    expect([nomeDaOs("OS-1180"), nomeDaOs("1180"), nomeDaOs("os 77")]).toEqual(["OS-1180", "OS 1180", "os 77"]);
  });
  it("o par vale nos dois sentidos", () => {
    expect(mesmoPar({ ordemServicoId: "a", vinculadaId: "b" }, "a", "b")).toBe(true);
    expect(mesmoPar({ ordemServicoId: "a", vinculadaId: "b" }, "b", "a")).toBe(true);
    expect(mesmoPar({ ordemServicoId: "a", vinculadaId: "c" }, "a", "b")).toBe(false);
  });
});

describe("o servidor da aba Vínculos", () => {
  const raiz = path.resolve(__dirname, "../..");
  const ler = (f: string) => fs.readFileSync(path.join(raiz, f), "utf8");
  it("SQL aditivo e idempotente, igual ao schema", () => {
    const sql = ler("prisma/sql/2027-05-24_os_vinculos.sql");
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS "os_vinculos"');
    expect(sql).toContain('CREATE UNIQUE INDEX IF NOT EXISTS "os_vinculos_ordem_servico_id_vinculada_id_key"');
    // nenhum comando que apaga ou muda dado (fora dos comentários; o ON DELETE e o ON UPDATE das FKs não contam)
    const comandos = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n").replace(/ON (DELETE|UPDATE)/g, "");
    expect(comandos).not.toMatch(/\b(DROP|UPDATE|DELETE|INSERT|TRUNCATE)\b/);
    const schema = ler("prisma/schema.prisma");
    expect(schema).toContain('@@map("os_vinculos")');
    expect(schema).toContain("@@unique([ordemServicoId, vinculadaId])");
  });
  it("ver pede ordens.visualizar; ligar e desfazer pedem ordens.editar; empresa, escopo e o modo técnico valem; fica no histórico das duas OS", () => {
    const rota = ler("app/api/ordens/[id]/vinculos/route.ts");
    const get = rota.slice(rota.indexOf("export async function GET"), rota.indexOf("export async function POST"));
    const post = rota.slice(rota.indexOf("export async function POST"), rota.indexOf("export async function DELETE"));
    const del = rota.slice(rota.indexOf("export async function DELETE"));
    expect(get).toContain('exigirPermissao("ordens", "visualizar")');
    for (const t of [post, del]) expect(t).toContain('exigirPermissao("ordens", "editar")');
    for (const t of [get, post, del]) {
      expect(t).toContain('escopoBarra("ordem", id)');
      expect(t).toContain("bloqueioPainelTecnico(");
      expect(t).toContain("empresaId");
    }
    expect(get).toContain("filtroOrdens(");
    expect(post).toContain("comEscopo({ id: vinculadaId, empresaId }, escopo)");
    expect(post).toContain("Esta OS já está vinculada.");
    expect(post).toContain('acao: "Vínculo adicionado"');
    expect(del).toContain('acao: "Vínculo removido"');
  });
});
