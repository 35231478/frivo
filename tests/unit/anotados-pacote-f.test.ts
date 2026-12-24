/**
 * Os anotados do dia de escritório do Pacote F (docs/varredura-16-12/pacote-f-juncao.md), corrigidos:
 *  N2  a NFS-e usa o código IBGE gravado no cliente (depois a lista do sistema; a busca de fora por último);
 *  O9  Gerar contrato pela licitação leva cliente, itens, valores e vigência da ata;
 *  O10 sem prazo no contrato, a cobrança vence 30 dias depois do faturamento, nunca no 1º dia da competência;
 *  O11 Encerrar como ganha, pela lista, sugere o nosso menor lance (a ficha já é do #1429);
 *  O3  perfil de Técnico sem ficha de técnico entra no app, que avisa; não cai na Agenda do escritório.
 */
import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import { codigoCidadeTomador, ufDoCodigoIbge } from "@/lib/nfse/cidade-tomador";
import { compradorEhOrgaoPublico, contratoDaLicitacao, mesesDaVigencia, porCobranca, type LicitacaoParaContrato } from "@/lib/licitacoes/contrato";
import { PRAZO_PADRAO_DIAS, vencimentoDaCompetencia } from "@/lib/financeiro/contrato-previsao";
import { contextoDoUsuario, resolverTelaInicial, tecnicoSemFicha } from "@/lib/inicio/tela-inicial";
import { PRESETS } from "@/lib/permissoes";

const ler = (p: string) => fs.readFileSync(p, "utf8");

describe("N2: código IBGE da cidade do cliente na NFS-e", () => {
  const fiscal = { codigoMunicipio: "5208707", municipioNome: "Goiânia", municipioUf: "GO" };
  const buscas = () => ({ daLista: vi.fn(async () => "5201108"), deFora: vi.fn(async () => "9999999") });

  it("o código gravado no cliente vale, sem busca nenhuma", async () => {
    const b = buscas();
    expect(await codigoCidadeTomador({ cidade: "Anápolis", estado: "GO", cep: "75000-000", codigoIbge: "5201108" }, fiscal, b)).toBe("5201108");
    expect(b.daLista).not.toHaveBeenCalled();
    expect(b.deFora).not.toHaveBeenCalled();
  });
  it("código gravado de outra UF (endereço trocado) não vale: usa a lista do sistema", async () => {
    const b = buscas();
    expect(await codigoCidadeTomador({ cidade: "Anápolis", estado: "GO", codigoIbge: "3550308" }, fiscal, b)).toBe("5201108");
    expect(b.deFora).not.toHaveBeenCalled();
  });
  it("mesma cidade do emitente: o código dos Dados fiscais", async () => {
    const b = buscas();
    expect(await codigoCidadeTomador({ cidade: "goiania", estado: "go" }, fiscal, b)).toBe("5208707");
    expect(b.daLista).not.toHaveBeenCalled();
  });
  it("a busca de fora só quando a lista não acha", async () => {
    const b = { daLista: vi.fn(async () => null), deFora: vi.fn(async () => "5201108") };
    expect(await codigoCidadeTomador({ cidade: "Anapolis", estado: "GO" }, null, b)).toBe("5201108");
    expect(b.deFora).toHaveBeenCalledOnce();
  });
  it("UF do código pelos 2 primeiros dígitos", () => {
    expect(ufDoCodigoIbge("5201108")).toBe("GO");
    expect(ufDoCodigoIbge("3550308")).toBe("SP");
    expect(ufDoCodigoIbge("12")).toBeNull();
  });
  it("a emissão usa esta ordem (com o código do cliente)", () => {
    const fonte = ler("lib/nfse/emissao-server.ts");
    expect(fonte).toContain("codigoCidadeTomador(c, fiscal, {");
    expect(fonte).toContain("daLista: codigoIbgeDaCidade");
  });
});

describe("O9: contrato preenchido com a licitação ganha", () => {
  const base: LicitacaoParaContrato = {
    licitacao: { id: "l1", numero: "PE 45/2027", objeto: "Manutenção de climatização", clienteId: "c1", ataNumero: "ARP 7/2027", ataAssinadaEm: "2027-02-20", ataValidaAte: "2028-02-19" },
    itens: [
      { descricao: "Manutenção preventiva", unidade: "un", quantidade: 1440, precoFinal: 52.08, preco: 56.81 },
      { descricao: "Hora técnica", unidade: "h", quantidade: 120, precoFinal: 110, preco: 120 },
    ],
  };
  it("órgão público só pela Lei 14.133 (o Sistema S compra por regulamento próprio)", () => {
    expect(["LEI_14133", "SISTEMA_S", "OUTRO", null].map(compradorEhOrgaoPublico)).toEqual([true, false, false, false]);
  });
  it("vigência da ata em meses inteiros", () => {
    expect(mesesDaVigencia("2027-02-20", "2028-02-19")).toBe(12);
    expect(mesesDaVigencia("2027-01-01", "2027-12-31")).toBe(12);
    expect(mesesDaVigencia("2027-01-01", "2027-06-30")).toBe(6);
    expect(mesesDaVigencia("2027-01-01", "2027-12-15")).toBeNull();
    expect(mesesDaVigencia(null, "2027-12-31")).toBeNull();
  });
  it("cliente, vigência, descrição, itens com o preço final e a quantidade do mês", () => {
    const c = contratoDaLicitacao(base)!;
    expect(c).toMatchObject({ licitacaoId: "l1", clienteId: "c1", dataInicio: "2027-02-20", dataFim: "2028-02-19", meses: 12, porMes: true, precoFinal: true });
    expect(c.descricaoServicos).toBe("PE 45/2027: Manutenção de climatização\nAta de registro de preços ARP 7/2027.");
    expect(c.itens).toEqual([
      { servicoId: null, descricao: "Manutenção preventiva (un)", quantidade: 120, valorUnitario: 52.08 },
      { servicoId: null, descricao: "Hora técnica (h)", quantidade: 10, valorUnitario: 110 },
    ]);
    // 120 × 52,08 + 10 × 110 = 7.349,60 por mês; × 12 = 88.195,20 (a soma da planilha com o preço final)
    const mes = c.itens.reduce((s, i) => s + i.quantidade * i.valorUnitario, 0);
    expect(Math.round(mes * 12 * 100) / 100).toBe(Math.round((1440 * 52.08 + 120 * 110) * 100) / 100);
  });
  it("quantidade que não divide pelos meses: vai a total, e a tela pede ajuste", () => {
    const c = contratoDaLicitacao({ ...base, itens: [{ descricao: "Visita", unidade: null, quantidade: 7, precoFinal: null, preco: 300 }] })!;
    expect(c.porMes).toBe(false);
    expect(c.precoFinal).toBe(false);
    expect(c.itens).toEqual([{ servicoId: null, descricao: "Visita", quantidade: 7, valorUnitario: 300 }]);
  });
  it("sem cliente do órgão: não preenche", () => {
    expect(contratoDaLicitacao({ ...base, licitacao: { ...base.licitacao, clienteId: null } })).toBeNull();
  });
  it("a página, o formulário, a rota e a aba Execução estão ligados", () => {
    expect(ler("app/(dashboard)/contratos/novo/page.tsx")).toContain("contratoDaLicitacaoNaTela(session.user, licitacaoId)");
    expect(ler("components/forms/contrato-form.tsx")).toContain("origemLicitacaoId: daLicitacao?.licitacaoId ?? null");
    const rota = ler("app/api/contratos/route.ts");
    expect(rota).toContain("licitacaoParaLigar(session.user!, origemLicitacaoId, resto.clienteId)");
    expect(rota).toContain("ligarContratoNaLicitacao(empresaId, licitacaoId, contrato.id)");
    expect(ler("components/licitacoes/ficha/aba-execucao.tsx")).toContain("/contratos/novo?licitacaoId=${l.id}");
  });
});

describe("O10: vencimento da cobrança do contrato", () => {
  const ymd = (d: Date) => d.toISOString().slice(0, 10);
  const c = { diaFaturamento: null, diaFixoMes: null, diaVencimento: null, tipoVencimento: "DIAS_APOS_FATURAMENTO", diasAposVencimento: null, ajusteFinsDeSemana: "MANTER" };
  it("sem dia no contrato nem no cliente (o CT-1): 30 dias depois, nunca no 1º dia da competência", () => {
    expect(PRAZO_PADRAO_DIAS).toBe(30);
    expect(ymd(vencimentoDaCompetencia(c, 2027, 1))).toBe("2027-01-31");
    expect(ymd(vencimentoDaCompetencia(c, 2027, 1, 1))).toBe("2027-01-31");
    // faturar no dia 1 não é vencer no dia 1
    expect(ymd(vencimentoDaCompetencia({ ...c, diaFaturamento: 1 }, 2027, 1))).toBe("2027-01-31");
  });
  it("o dia do contrato ou o do cliente, sem dias: vence nesse dia, como sempre (nada muda para quem já cobra)", () => {
    expect(ymd(vencimentoDaCompetencia({ ...c, diaFaturamento: 10 }, 2027, 1))).toBe("2027-01-10");
    expect(ymd(vencimentoDaCompetencia(c, 2027, 1, 10))).toBe("2027-01-10");
  });
  it("o que o contrato diz vale (até 0 dias e o dia fixo)", () => {
    expect(ymd(vencimentoDaCompetencia({ ...c, diasAposVencimento: 0, diaFaturamento: 5 }, 2027, 1))).toBe("2027-01-05");
    expect(ymd(vencimentoDaCompetencia({ ...c, diasAposVencimento: 15, diaFaturamento: 5 }, 2027, 1))).toBe("2027-01-20");
    expect(ymd(vencimentoDaCompetencia({ ...c, tipoVencimento: "DIA_FIXO_MES", diaFixoMes: 10 }, 2027, 1))).toBe("2027-01-10");
  });
  it("contrato antigo, sem tipo e só com o dia de vencimento: vence nesse dia", () => {
    expect(ymd(vencimentoDaCompetencia({ ...c, tipoVencimento: null, diaVencimento: 7 }, 2027, 1))).toBe("2027-01-07");
  });
  it("o contrato novo já abre com 30 dias no campo (não só de exemplo)", () => {
    expect(ler("components/forms/contrato-form.tsx")).toContain("diasAposVencimento: 30,");
  });
});

describe("O11: Encerrar como ganha pela lista sugere o nosso menor lance", () => {
  it("a lista traz o menor lance nosso e o formulário usa ele", () => {
    expect(ler("lib/licitacoes/servidor.ts")).toMatch(/licitacaoLance\.groupBy\(\{ by: \["licitacaoId"\], where: \{ empresaId, licitacaoId: \{ in: ids \}, nosso: true/);
    expect(ler("components/licitacoes/licitacoes-tela.tsx")).toContain("valorProposta: encerrar.menorLance ?? encerrar.valorProposta");
  });
});

describe("O3: perfil de Técnico sem ficha de técnico", () => {
  it("vai ao app (que avisa), não à Agenda do escritório", () => {
    const tiago = { role: "OPERADOR", permissoes: PRESETS.TECNICO, tecnicoId: null };
    expect(tecnicoSemFicha(tiago)).toBe(true);
    expect(contextoDoUsuario(tiago)).toBe("campo");
    expect(resolverTelaInicial({ quem: tiago, empresa: null, preferencia: null }).rota).toBe("/tecnico");
  });
  it("com ficha ligada, papel TECNICO, administrador ou perfil só de consulta: como antes", () => {
    expect(tecnicoSemFicha({ role: "OPERADOR", permissoes: PRESETS.TECNICO, tecnicoId: "t1" })).toBe(false);
    expect(tecnicoSemFicha({ role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: null })).toBe(false);
    expect(tecnicoSemFicha({ role: "ADMIN", permissoes: PRESETS.TECNICO, tecnicoId: null })).toBe(false);
    const consulta = { role: "OPERADOR", permissoes: { ordens: { visualizar: true }, calendario: { visualizar: true } } as never, tecnicoId: null };
    expect(tecnicoSemFicha(consulta)).toBe(false);
  });
  it("o app mostra o aviso de quem não está ligado a um técnico", () => {
    expect(ler("lib/tecnico/sessao.ts")).toContain("não está ligado a um colaborador ativo");
    // o guia do primeiro acesso não cobre o aviso: só abre com a ficha ligada
    expect(ler("app/tecnico/page.tsx")).toContain("configApp.primeiroAcesso.ativo && tecnico");
  });
});

describe("licitação sem ata: a quantidade do edital vira a de cada cobrança", () => {
  it("divide a quantidade quando dá exato; senão, o preço; uma cobrança só não muda nada", () => {
    const l = (quantidade: number, valorUnitario: number) => ({ quantidade, valorUnitario });
    expect(porCobranca([l(240, 345.67), l(12, 3086.43), l(1, 120000), l(100, 50)], 12)).toEqual([l(20, 345.67), l(1, 3086.43), l(1, 10000), l(100, 4.17)]);
    expect(porCobranca([l(240, 10)], 1)).toEqual([l(240, 10)]);
  });
});
