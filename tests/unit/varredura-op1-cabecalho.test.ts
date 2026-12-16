/**
 * Varredura do Operacional, parte 1 (16/12): a trilha do topo com o nome do menu e o sino levando à lista certa.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { gerarBreadcrumb } from "@/components/layout/header";

const rotulos = (rota: string) => gerarBreadcrumb(rota).map((i) => i.label);
const header = readFileSync(path.resolve(__dirname, "../../components/layout/header.tsx"), "utf8");

describe("trilha do topo com o nome do menu", () => {
  it("ARTs, Conferir cadastro e Cumprimento de prazos", () => {
    expect(rotulos("/arts")).toEqual(["ARTs"]);
    expect(rotulos("/equipamentos/conferir")).toEqual(["Equipamentos", "Conferir cadastro"]);
    expect(rotulos("/ordens/cumprimento")).toEqual(["Ordens de serviço", "Cumprimento de prazos"]);
  });
});

describe("sino leva à lista do aviso", () => {
  it("'Etapas vencendo hoje' abre só as que vencem hoje (não todas as ativas)", () => {
    expect(header).toMatch(/href="\/ordens\/etapas\?status=VENCE_HOJE"[^>]*label="Etapas vencendo hoje"/);
  });
  it("'Checklists pendentes' abre os veículos sem checklist hoje", () => {
    expect(header).toMatch(/href="\/veiculos\?aviso=sem_checklist"[^>]*label="Checklists pendentes"/);
  });
});
