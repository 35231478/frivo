/**
 * QA-24 / QA-31: quem abriu a OS e por onde (lib/os/quem-abriu.ts), e o uso nas rotas do QR e do portal.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  ACAO_CHAMADO_PORTAL, ACAO_CHAMADO_QR, ACAO_ORCAMENTO_QR, ACOES_ABERTURA_CLIENTE,
  autorDoRegistro, canalDoCliente, quemAbriu, rotuloOrigemChamado, tituloAberturaCliente, nomeDoSolicitante,
} from "@/lib/os/quem-abriu";
import { ACAO_EMERGENCIA } from "@/lib/os/aceite";

const ler = (arq: string) => readFileSync(path.resolve(__dirname, "../..", arq), "utf8");
const gestor = { nome: "Marina Duarte" };

describe("quem abriu e por onde", () => {
  it("QR: \"Ana (QR Code)\" e \"Chamado pelo QR\"", () => {
    const os = { origem: "PORTAL_CLIENTE", canalAbertura: "QR_CODE", solicitanteNome: "Ana", criadoPor: gestor };
    expect(canalDoCliente(os)).toBe("QR_CODE");
    expect(quemAbriu(os)).toBe("Ana (QR Code)");
    expect(rotuloOrigemChamado(os)).toBe("Chamado pelo QR");
  });

  it("portal: o solicitante gravado ou, no chamado antigo, o contato de origem", () => {
    expect(quemAbriu({ origem: "PORTAL_CLIENTE", canalAbertura: "PORTAL", solicitanteNome: "Júlia", criadoPor: gestor })).toBe("Júlia (portal)");
    const antigo = { origem: "PORTAL_CLIENTE", contatoOrigem: { nome: "Júlia" }, criadoPor: gestor };
    expect(canalDoCliente(antigo)).toBe("PORTAL");
    expect(quemAbriu(antigo)).toBe("Júlia (portal)");
    expect(rotuloOrigemChamado(antigo)).toBe("Chamado do portal");
    // sem nenhum nome: "Cliente", nunca o gestor
    expect(quemAbriu({ origem: "PORTAL_CLIENTE", criadoPor: gestor })).toBe("Cliente (portal)");
  });

  it("aberta pela equipe (manual, recorrente, WhatsApp): o usuário que abriu", () => {
    for (const origem of ["MANUAL", "RECORRENTE", "WHATSAPP"]) {
      expect(canalDoCliente({ origem })).toBeNull();
      expect(quemAbriu({ origem, criadoPor: gestor })).toBe("Marina Duarte");
    }
    expect(rotuloOrigemChamado({ origem: "WHATSAPP" })).toBe("Chamado do WhatsApp");
    expect(rotuloOrigemChamado({ origem: "MANUAL" })).toBeNull();
  });

  it("histórico: os registros da abertura pelo cliente levam o solicitante; o resto, quem fez", () => {
    const os = { origem: "PORTAL_CLIENTE", canalAbertura: "QR_CODE", solicitanteNome: "Ana", criadoPor: gestor };
    expect(ACOES_ABERTURA_CLIENTE).toEqual([ACAO_CHAMADO_QR, ACAO_ORCAMENTO_QR, ACAO_CHAMADO_PORTAL, ACAO_EMERGENCIA]);
    expect(autorDoRegistro(ACAO_CHAMADO_QR, "Marina Duarte", os)).toBe("Ana (QR Code)");
    expect(autorDoRegistro(ACAO_ORCAMENTO_QR, "Marina Duarte", os)).toBe("Ana (QR Code)");
    expect(autorDoRegistro("Status automático", "Marina Duarte", os)).toBe("Marina Duarte");
    // OS da equipe com a mesma ação no texto (não acontece, mas não troca o autor)
    expect(autorDoRegistro(ACAO_CHAMADO_QR, "Marina Duarte", { origem: "MANUAL" })).toBe("Marina Duarte");
  });

  it("histórico do cliente: pelo QR Code ou pelo portal; da equipe, nada (o título de sempre)", () => {
    expect(tituloAberturaCliente("OS-12", { origem: "PORTAL_CLIENTE", canalAbertura: "QR_CODE" })).toBe("Cliente abriu a OS-12 pelo QR Code");
    expect(tituloAberturaCliente("OS-12", { origem: "PORTAL_CLIENTE", canalAbertura: "PORTAL" })).toBe("Cliente abriu a OS-12 pelo portal");
    // chamado antigo, sem o canal: continua "pelo portal", como antes
    expect(tituloAberturaCliente("OS-12", { origem: "PORTAL_CLIENTE" })).toBe("Cliente abriu a OS-12 pelo portal");
    expect(tituloAberturaCliente("OS-12", { origem: "MANUAL" })).toBeNull();
    expect(tituloAberturaCliente("OS-12", { origem: "WHATSAPP" })).toBeNull();
    const src = ler("lib/clientes/historico-server.ts");
    expect(src).toContain("canalAbertura: true, solicitanteNome: true, contatoOrigem: { select: { nome: true } },");
    expect(src).toContain("const doCliente = tituloAberturaCliente(os, x);");
    expect(src).toContain("autor: nomeDoSolicitante(x) ?? undefined");
    // o autor é só o nome de quem pediu; sem nome, nenhum (nunca o gestor gravado como criadoPor)
    expect(nomeDoSolicitante({ solicitanteNome: " Ana ", criadoPor: gestor })).toBe("Ana");
    expect(nomeDoSolicitante({ contatoOrigem: { nome: "Júlia" }, criadoPor: gestor })).toBe("Júlia");
    expect(nomeDoSolicitante({ criadoPor: gestor })).toBeNull();
  });
});

describe("as rotas gravam o canal e o solicitante, com as mesmas constantes", () => {
  it("QR: canal QR_CODE, o nome digitado e as ações de lib/os/quem-abriu", () => {
    const src = ler("app/api/qr/[token]/chamado/route.ts");
    expect(src).toMatch(/canalAbertura: "QR_CODE",\s*solicitanteNome: d\.nome\.trim\(\),/);
    expect(src).toContain("acao: d.tipo === \"ORCAMENTO\" ? ACAO_ORCAMENTO_QR : ACAO_CHAMADO_QR,");
  });
  it("portal: canal PORTAL e o nome do contato logado", () => {
    const src = ler("app/api/portal/chamados/route.ts");
    expect(src).toMatch(/canalAbertura: "PORTAL",\s*solicitanteNome: sessao\.user\.name\?\.trim\(\) \|\| null,/);
    expect(src).toContain("acao: ACAO_CHAMADO_PORTAL,");
  });
  it("a central da OS carrega o contato de origem", () => {
    expect(ler("app/(dashboard)/ordens/[id]/page.tsx")).toContain("contatoOrigem: { select: { nome: true } },");
  });
});
