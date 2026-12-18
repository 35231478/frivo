/**
 * PC2-19: os links do portal para o orçamento e o relatório da OS levam `?origem=portal`, e nenhum link do portal
 * monta o endereço público à mão (assim nenhum escapa do topo da empresa).
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { abertaPeloPortal, comOrigemDoPortal, linkDoOrcamentoNoPortal, linkDoRelatorioNoPortal } from "@/lib/portal/paginas-publicas";

const RAIZ = path.resolve(__dirname, "../..");
const arquivos = (dir: string): string[] =>
  readdirSync(path.join(RAIZ, dir)).flatMap((n) => {
    const rel = path.join(dir, n);
    return statSync(path.join(RAIZ, rel)).isDirectory() ? arquivos(rel) : /\.tsx?$/.test(n) ? [rel] : [];
  });

describe("PC2-19: os links do portal", () => {
  it("o orçamento e o relatório com a origem do portal", () => {
    expect(linkDoOrcamentoNoPortal("tk1")).toBe("/orcamento/tk1?origem=portal");
    expect(linkDoRelatorioNoPortal("tk2")).toBe("/relatorio/os/tk2?origem=portal");
    expect(abertaPeloPortal({ origem: "portal" })).toBe(true);
    expect(abertaPeloPortal({})).toBe(false);
    expect(abertaPeloPortal(undefined)).toBe(false);
    expect(comOrigemDoPortal("/relatorio/os/tk3")).toBe("/relatorio/os/tk3?origem=portal");
    expect(comOrigemDoPortal("/orcamento/tk4?x=1")).toBe("/orcamento/tk4?x=1&origem=portal");
  });

  it("nenhuma tela do portal monta /orcamento/ ou /relatorio/os/ à mão", () => {
    // lib/pedido-cliente/portal-server.ts fica de fora de propósito: a lista de pendências também vai no e-mail de
    // lembrete (para quem não usa o portal), então guarda o caminho puro e só a tela do portal acrescenta a origem
    const lista = [...arquivos("app/(portal)"), ...arquivos("components/portal"), ...arquivos("lib/portal")]
      .filter((f) => f !== path.join("lib", "portal", "paginas-publicas.ts")); // onde os links moram
    const amao = lista.filter((f) => /[`"']\/(orcamento|relatorio\/os)\/\$\{/.test(readFileSync(path.join(RAIZ, f), "utf8")));
    expect(amao).toEqual([]);
  });
});
