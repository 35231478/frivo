/**
 * O endereço IP de quem confirmou o serviço não aparece no relatório da OS (link, portal, impressão e tela da empresa):
 * fica no comprovante do aceite dentro da OS e no histórico interno (decisão do Edione, 24/12).
 */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { montarRelatorioOs, type OsParaRelatorio } from "@/lib/relatorio-os/dados";
import { CONFIG_RELATORIO_PADRAO } from "@/lib/relatorio-os/config";
import { RelatorioOsDocumento } from "@/components/relatorio/relatorio-os-documento";
import { comoFoiOAceite, provaDoAceite } from "@/lib/os/aceite";

const IP = "200.10.20.30";
const os = (metodo: "REMOTO" | "LOCAL") => ({
  numero: "OS-5000", status: "CONCLUIDA", descricao: "Higienização", observacoes: null,
  criadoEm: new Date("2026-12-20T11:00:00Z"), dataInicio: null, dataConclusao: new Date("2026-12-20T18:00:00Z"), previsaoConclusao: null,
  empresa: { nome: "Polar", nomeFantasia: null, cnpj: "11222333000181", email: null, telefone: null, logo: null },
  cliente: { nome: "Colégio Horizonte Azul", nomeFantasia: null, cpfCnpj: "11444777000161" }, unidade: null,
  contrato: null, equipamento: null, atividades: [], itensOrcamento: [],
  aceite: { situacao: "CONFIRMADO", nome: "Sônia Albuquerque", confirmadoEm: new Date("2026-12-21T12:12:00Z"), metodo, ip: IP, assinatura: null, ressalva: null, colhidoPor: metodo === "LOCAL" ? { nome: "Rafael Moura" } : null },
}) as unknown as OsParaRelatorio;

describe("relatório da OS sem o endereço IP", () => {
  it.each(["REMOTO", "LOCAL"] as const)("aceite %s: quem, quando e como aparecem; o IP não está no texto nem nos dados", (metodo) => {
    const dados = montarRelatorioOs(os(metodo), null);
    const h = renderToStaticMarkup(createElement(RelatorioOsDocumento, { dados, config: CONFIG_RELATORIO_PADRAO }));
    expect(h).toContain("Confirmado por Sônia Albuquerque em 21/12/2026 às 09:12");
    expect(h).toContain(metodo === "LOCAL" ? "no local, com assinatura colhida por Rafael Moura" : "pelo link de confirmação");
    expect(h).not.toContain(IP);
    expect(JSON.stringify(dados)).not.toContain(IP);
  });

  it("no comprovante do aceite dentro da OS o IP continua", () => {
    expect(comoFoiOAceite({ metodo: "REMOTO", colhidoPor: null })).toBe("pelo link de confirmação");
    expect(provaDoAceite({ metodo: "REMOTO", ip: IP, colhidoPor: null })).toBe(`pelo link de confirmação · IP ${IP}`);
  });
});
