/**
 * Caçada 27ª volta: quem filtra na própria tela (seletor, lista carregada inteira) também ignora acento. A trava lê o
 * código: `algo.toLowerCase().includes(q)` com o que a pessoa digitou volta a esconder "Manutenção" de quem escreve
 * "manutencao"; o certo é `semAcento` (lib/listagem) dos dois lados.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { filtrarQrcodes } from "@/lib/qrcodes/lista";
import { filtrarChecklists } from "@/components/veiculos/checklists-preenchidos";

const RAIZ = path.resolve(__dirname, "../..");
const arquivos = (dir: string): string[] => readdirSync(path.join(RAIZ, dir), { withFileTypes: true, recursive: true })
  .filter((f) => f.isFile() && /\.tsx?$/.test(f.name)).map((f) => path.relative(RAIZ, path.join(f.parentPath, f.name)));

describe("pesquisa na tela sem diferença de acento", () => {
  it("nenhum filtro de tela compara o texto digitado só em minúsculas", () => {
    const digitado = String.raw`(?:q|t|termo|alvo|(?:busca|texto|pesquisa|query)\w*(?:\.trim\(\))?\.toLowerCase\(\))`;
    const errado = new RegExp(String.raw`toLowerCase\(\)\.includes\(${digitado}\)`);
    // Só código, sem letra que leve acento
    const soCodigo = /codigoOrigem \?\? ""\)\.toLowerCase\(\)\.includes\(q\)/g;
    const achados = [...arquivos("components"), ...arquivos("app")].filter((f) => errado.test(readFileSync(path.join(RAIZ, f), "utf8").replace(soCodigo, "")));
    expect(achados).toEqual([]);
  });

  it("QR codes e checklists de veículo: com acento, sem acento e em maiúsculas", () => {
    const qr = { codigo: "FRV-1", status: "ativo", equipamento: { nome: "Condensadora", local: "Recepção" }, cancelamento: null };
    const f = (q: string) => filtrarQrcodes([qr] as never, { vinculo: "", status: "", q }).length;
    expect([f("recepcao"), f("RECEPÇÃO"), f("  recepção "), f("garagem")]).toEqual([1, 1, 1, 0]);
    const ck = { status: "OK", veiculo: { placa: "ABC1D23", modelo: "Fiorino" }, colaborador: { nome: "João" }, template: { nome: "Inspeção diária" } };
    const c = (q: string) => filtrarChecklists([ck], q, false).length;
    expect([c("joao"), c("inspecao"), c("abc1"), c("maria")]).toEqual([1, 1, 1, 0]);
  });
});
