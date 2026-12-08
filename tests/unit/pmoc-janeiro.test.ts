/**
 * PMOC pronto pra janeiro (PR A) — as regras puras e os documentos:
 *  - o RT e a ART no relatório da OS: do PLANO quando a OS veio de um PMOC; senão, do contrato; o título "PMOC" só
 *    para a OS de um plano; o registro sem repetir o prefixo ("CREA CREA-GO…");
 *  - a assinatura do documento do PMOC: o nº da ART inteiro, numa linha própria;
 *  - o equipamento que o plano cobre: ativo e do mesmo cliente (inativo e "outro cliente" ficam de fora);
 *  - a lista vazia com filtro não manda criar o "primeiro" plano;
 *  - o que falta para publicar, por campo.
 * Os efeitos no banco (geração, documento, renovação, cópia, rotas) estão em pmoc-janeiro-pg.test.ts.
 */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import fs from "node:fs";
import path from "node:path";
import { pmocDaOs, registroRt, rtDoRelatorio, tipoRelatorioGeral, type PmocDaOs } from "@/lib/pmoc-rt-relatorio";
import { contarCobertos, cobertoPeloPlano, errosPublicacao, mensagemListaVazia, situacaoNoPlano } from "@/lib/pmoc";
import { linhasAssinaturaRt } from "@/lib/pmoc-documento-pdf";
import { montarRelatorioOs, type OsParaRelatorio } from "@/lib/relatorio-os/dados";
import { CONFIG_RELATORIO_PADRAO } from "@/lib/relatorio-os/config";
import { RelatorioOsDocumento } from "@/components/relatorio/relatorio-os-documento";
import { AtividadeDocumento } from "@/components/relatorio/atividade-documento";
import { AssinaturaRt, DadosClienteContrato } from "@/components/relatorio/cabecalho-relatorio";

const RAIZ = path.resolve(__dirname, "../..");
const fonte = (f: string) => fs.readFileSync(path.join(RAIZ, f), "utf8");
const PLANO: PmocDaOs = { nome: "PMOC 2027 — Clínica (fictícia)", rtNome: "Eng. Paula Rezende", rtCrea: "CREA-GO 000000", artNumero: "ART-0000-FICT" };
const CONTRATO = { numero: "CT-7", artNumero: "ART-CT-9", responsavelTecnico: { nome: "Eng. Paulo Lima", crea: "SP-12345" } };
const semTags = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("RT e ART no relatório da OS (lib/pmoc-rt-relatorio)", () => {
  it("OS de um plano: o RT, o registro e a ART DO PLANO (mesmo que haja contrato)", () => {
    expect(rtDoRelatorio({ pmoc: PLANO, contrato: null })).toEqual({ nome: "Eng. Paula Rezende", registro: "CREA-GO 000000", art: "ART-0000-FICT", origem: "PMOC" });
    expect(rtDoRelatorio({ pmoc: PLANO, contrato: CONTRATO })!.origem).toBe("PMOC");
  });
  it("OS de contrato: o RT e a ART do contrato; sem nenhum dos dois: null", () => {
    expect(rtDoRelatorio({ contrato: CONTRATO })).toEqual({ nome: "Eng. Paulo Lima", registro: "CREA SP-12345", art: "ART-CT-9", origem: "CONTRATO" });
    expect(rtDoRelatorio({ contrato: { artNumero: "ART-1", responsavelTecnico: null } })).toEqual({ nome: null, registro: null, art: "ART-1", origem: "CONTRATO" });
    expect(rtDoRelatorio({ contrato: { artNumero: "  ", responsavelTecnico: null } })).toBeNull();
    expect(rtDoRelatorio({})).toBeNull();
  });
  it("plano sem RT nem ART (rascunho antigo): vale o do contrato, quando há", () => {
    const vazio = { ...PLANO, rtNome: " ", rtCrea: null, artNumero: null };
    expect(rtDoRelatorio({ pmoc: vazio, contrato: CONTRATO })!.origem).toBe("CONTRATO");
    expect(rtDoRelatorio({ pmoc: vazio })).toBeNull();
    // Só a ART no plano já basta para ele valer
    expect(rtDoRelatorio({ pmoc: { ...vazio, artNumero: "A-1" }, contrato: CONTRATO })).toEqual({ nome: null, registro: null, art: "A-1", origem: "PMOC" });
  });
  it("o registro: 'CREA ' na frente só quando a pessoa não digitou o conselho", () => {
    expect(["SP-5061", "CREA-GO 0001", "crea sp 1", "CFT 123", "CRT-04 9", "  ", null, undefined].map(registroRt))
      .toEqual(["CREA SP-5061", "CREA-GO 0001", "crea sp 1", "CFT 123", "CRT-04 9", null, null, null]);
    expect(registroRt("CREAR-1")).toBe("CREA CREAR-1"); // a palavra inteira, não o começo
  });
  it("o título do relatório geral: PMOC só para a OS de um plano", () => {
    expect([tipoRelatorioGeral(true), tipoRelatorioGeral(false)]).toEqual(["PMOC", "MANUTENCAO"]);
  });
  it("o plano da OS vem da 1ª execução; sem execução, null", () => {
    expect(pmocDaOs({ pmocExecucoes: [{ pmoc: PLANO }] })).toEqual(PLANO);
    expect(pmocDaOs({ pmocExecucoes: [] })).toBeNull();
    expect(pmocDaOs({})).toBeNull();
  });
});

describe("os documentos da OS mostram o RT e a ART do plano", () => {
  const os = (extra: Partial<OsParaRelatorio> = {}): OsParaRelatorio => ({
    numero: "OS-25", status: "CONCLUIDA", descricao: "Preventiva", observacoes: null,
    criadoEm: new Date("2026-11-29T12:00:00Z"), dataInicio: null, dataConclusao: null, previsaoConclusao: null,
    empresa: { nome: "Ventura (fictícia)", nomeFantasia: null, cnpj: "04252011000110", email: null, telefone: null, logo: null } as any,
    cliente: { nome: "Clínica Boa Saúde (fictícia)", nomeFantasia: null, cpfCnpj: "11222333000181" } as any,
    unidade: { nome: "Sede Centro", logradouro: null, numero: null, bairro: null, cidade: null, estado: null, cep: null },
    contrato: null, equipamento: null, atividades: [], ...extra,
  });

  it("relatório da OS (por equipamento): o plano, a ART e a assinatura com nome e registro", () => {
    const dados = montarRelatorioOs(os({ pmoc: PLANO }), null);
    expect(dados.pmoc).toEqual({ nome: PLANO.nome });
    const html = semTags(renderToStaticMarkup(createElement(RelatorioOsDocumento, { dados, config: CONFIG_RELATORIO_PADRAO, versao: "cliente" })));
    expect(html).toContain("PMOC PMOC 2027 — Clínica (fictícia)");
    expect(html).toContain("ART ART-0000-FICT");
    expect(html).toContain("Eng. Paula Rezende CREA-GO 000000");
    expect(html).not.toContain("CREA CREA-GO");
  });
  it("relatório da OS sem plano nem contrato: sem linha de RT (DOC-20: nada de 'Responsável técnico' sem nome) e sem linha de ART", () => {
    const dados = montarRelatorioOs(os(), null);
    expect(dados.pmoc).toBeNull();
    expect(dados.assinaturas.responsavel).toBeNull();
    const html = semTags(renderToStaticMarkup(createElement(RelatorioOsDocumento, { dados, config: CONFIG_RELATORIO_PADRAO, versao: "cliente" })));
    expect(html).not.toContain("Responsável técnico");
    expect(html).toContain("Cliente"); // a linha do cliente, que ainda não assinou
    expect(html).not.toMatch(/\bART\b/);
  });
  it("relatório da OS de contrato: 'Contrato CT-7' e a ART do contrato (antes juntos na mesma linha)", () => {
    const dados = montarRelatorioOs(os({ contrato: CONTRATO }), null);
    const html = semTags(renderToStaticMarkup(createElement(RelatorioOsDocumento, { dados, config: CONFIG_RELATORIO_PADRAO, versao: "cliente" })));
    expect(html).toContain("Contrato CT-7");
    expect(html).toContain("ART ART-CT-9");
    expect(html).toContain("Eng. Paulo Lima CREA SP-12345");
  });
  it("relatório da ATIVIDADE e o cabeçalho comum: PMOC, ART e Resp. técnico do plano", () => {
    const html = semTags(renderToStaticMarkup(createElement(AtividadeDocumento, {
      empresa: os().empresa, os: { numero: "OS-25", criadoEm: new Date("2026-11-29T12:00:00Z"), cliente: os().cliente, pmoc: PLANO }, numero: "REL-3",
      atividade: { id: "a1", titulo: "Preventiva", status: "CONCLUIDA", criadoEm: new Date(), tecnico: null, tipoOs: null, respostas: [], tecnicosEquipe: [] } as any, equipamentos: [], fotosServico: [],
    })));
    expect(html).toContain("PMOC: PMOC 2027 — Clínica (fictícia)");
    expect(html).toContain("ART: ART-0000-FICT");
    expect(html).toContain("Resp. técnico: Eng. Paula Rezende (CREA-GO 000000)");
    const cab = semTags(renderToStaticMarkup(createElement(DadosClienteContrato, { cliente: os().cliente, contrato: CONTRATO })));
    expect(cab).toContain("Contrato: CT-7");
    expect(cab).toContain("ART: ART-CT-9");
    expect(cab).not.toContain("PMOC:");
  });
  it("a assinatura do RT: nome, registro e ART; sem RT, o rótulo de sempre", () => {
    expect(semTags(renderToStaticMarkup(createElement(AssinaturaRt, { rt: rtDoRelatorio({ pmoc: PLANO }) })))).toBe(" Eng. Paula Rezende CREA-GO 000000 ART ART-0000-FICT ");
    expect(semTags(renderToStaticMarkup(createElement(AssinaturaRt, { rt: null })))).toBe(" Responsável técnico ");
  });
  it("todo documento da OS usa a regra única: nenhum lê o RT direto do contrato", () => {
    for (const f of ["components/relatorio/relatorio-documento.tsx", "components/relatorio/relatorio-geral-documento.tsx", "components/relatorio/cabecalho-relatorio.tsx", "components/relatorio/relatorio-os-documento.tsx", "lib/relatorio-os/dados.ts"]) {
      expect(fonte(f), f).not.toMatch(/contrato\??\.responsavelTecnico\??\.(nome|crea)/);
    }
    expect(fonte("lib/relatorio-server.ts")).not.toMatch(/tipo: "PMOC",/);
  });
});

describe("a assinatura do documento do PMOC", () => {
  it("o nº da ART inteiro numa linha própria (antes: 'ART ART-...' cortado); o CREA sem repetir o prefixo", () => {
    expect(linhasAssinaturaRt({ rt: { nome: "Eng. Paula Rezende", crea: "CREA-GO 000000" }, art: { numero: "ART-0000-FICT-2027-0001", arquivo: null } }))
      .toEqual(["Eng. Paula Rezende", "Responsável Técnico · CREA-GO 000000", "ART nº ART-0000-FICT-2027-0001"]);
    expect(linhasAssinaturaRt({ rt: { nome: "", crea: "SP-1" }, art: { numero: "", arquivo: null } }))
      .toEqual(["Responsável Técnico", "Responsável Técnico · CREA SP-1"]);
    expect(linhasAssinaturaRt({ rt: { nome: "", crea: "" }, art: { numero: "", arquivo: null } })).toEqual(["Responsável Técnico", "Responsável Técnico"]);
  });
});

describe("o equipamento que o plano cobre (lib/pmoc › situacaoNoPlano)", () => {
  const e = (ativo: boolean, clienteId: string | null | undefined) => ({ ativo, unidade: clienteId === null ? null : { clienteId } });
  it("ativo e do mesmo cliente: COBERTO; inativo: INATIVO; de outro cliente: OUTRO_CLIENTE (mesmo inativo)", () => {
    expect([e(true, "c1"), e(false, "c1"), e(true, "c2"), e(false, "c2")].map((x) => situacaoNoPlano(x, "c1")))
      .toEqual(["COBERTO", "INATIVO", "OUTRO_CLIENTE", "OUTRO_CLIENTE"]);
  });
  it("sem o cliente da unidade (dado que não veio): não acusa outro cliente", () => {
    expect([e(true, null), e(true, undefined), e(false, null)].map((x) => situacaoNoPlano(x, "c1"))).toEqual(["COBERTO", "COBERTO", "INATIVO"]);
  });
  it("conta só os cobertos", () => {
    expect(contarCobertos([e(true, "c1"), e(false, "c1"), e(true, "c2"), e(true, "c1")], "c1")).toBe(2);
    expect(contarCobertos([], "c1")).toBe(0);
    expect(cobertoPeloPlano(e(true, "c2"), "c1")).toBe(false);
  });
});

describe("lista de PMOC: a mensagem do vazio", () => {
  it("com busca: nada combina; com filtro de situação: troque o filtro; sem filtro: o convite (ou o aviso a quem não cria)", () => {
    expect(mensagemListaVazia({ busca: "Delta", status: "EXPIRADO" }, true)).toBe("Nada combina com “Delta”.");
    expect(mensagemListaVazia({ busca: "", status: "EXPIRADO" }, true)).toBe("Nenhum plano nesta situação. Troque o filtro de status para ver os outros.");
    expect(mensagemListaVazia({ busca: "", status: "" }, true)).toBe("Crie o primeiro plano em “Novo PMOC”.");
    expect(mensagemListaVazia({ busca: "", status: "" }, false)).toBe("Ainda não há planos cadastrados.");
  });
  it("a página usa a mensagem, conta só os cobertos e mostra 'Inativo' também no celular", () => {
    const f = fonte("app/(dashboard)/pmoc/page.tsx");
    expect(f).toMatch(/mensagemListaVazia\(f, podeCriar\)/);
    expect(f).toMatch(/contarCobertos\(/);
    expect(f).not.toMatch(/_count: \{ select: \{ equipamentos/);
    expect(f.slice(f.indexOf("data-cartoes"), f.indexOf("TabelaProUrl", f.indexOf("data-cartoes")))).toMatch(/data-selo-inativo/);
  });
});

describe("publicar: o que falta, por campo", () => {
  it("RT, CREA e ART no próprio campo; o equipamento na faixa, dizendo onde resolver", () => {
    expect(errosPublicacao({ rtNome: "", rtCrea: " ", artNumero: null }, 0)).toEqual({
      campos: {
        rtNome: "Para publicar, informe o nome do Responsável Técnico.",
        rtCrea: "Para publicar, informe o registro (CREA/CFT/CRT) do Responsável Técnico.",
        artNumero: "Para publicar, informe o número da ART.",
      },
      geral: "Para publicar, inclua pelo menos 1 equipamento coberto (aba Equipamentos AVAC).",
    });
    expect(errosPublicacao({ rtNome: "A", rtCrea: "B", artNumero: "C" }, 1)).toEqual({ campos: {}, geral: null });
  });
});
