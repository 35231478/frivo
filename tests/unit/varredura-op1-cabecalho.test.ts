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

describe("trilha da frota (FR 9, FR 10)", () => {
  it("os modelos de checklist começam em Veículos (com link), não em Configurações", () => {
    const t = gerarBreadcrumb("/configuracoes/checklists-veiculo");
    expect(t.map((i) => i.label)).toEqual(["Veículos", "Checklists de veículo"]);
    expect(t[0]).toMatchObject({ href: "/veiculos", temPagina: true });
    // o resto de Configurações continua igual
    expect(rotulos("/configuracoes/tipos-os")[0]).toBe("Configurações");
  });
  it("a ficha do veículo mostra a placa no lugar de 'Detalhes'", () => {
    const id = "cmabc1234567890abcdefghij";
    expect(gerarBreadcrumb(`/veiculos/${id}/editar`, new Map([[id, "ABC1D23"]])).map((i) => i.label)).toEqual(["Veículos", "ABC1D23", "Editar"]);
    const pagina = readFileSync(path.resolve(__dirname, "../../app/(dashboard)/veiculos/[id]/editar/page.tsx"), "utf8");
    expect(pagina).toContain("<NomeNaTrilha id={veiculo.id} nome={veiculo.placa} />");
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
