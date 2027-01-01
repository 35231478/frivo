/**
 * Faturar o mês (docs/faturar-o-mes.md): as regras puras da tela "A faturar" — competência padrão (corte no dia 10),
 * a competência da URL, o que pode ser marcado (a OS do contrato depende do contrato), os totais e o perfil
 * "Com aprovação" do cadastro do cliente.
 */
import { describe, expect, it } from "vitest";
import {
  abrirAFaturar, aConferirMarcadas, antesDoFrivo, chavesValidas, compactarAFaturar, competenciaPadrao, competenciaVizinha, lerCompetencia, marcacaoCompleta, marcacaoInicial, perfilDaAprovacao, podeMarcar, rotuloCompetencia,
  selecaoDaPagina, totaisDoCliente, totaisGerais, type AFaturar, type LinhaAFaturar,
} from "@/lib/faturamento/faturar-mes";

const linha = (chave: string, valor: number, extra: Partial<LinhaAFaturar> = {}): LinhaAFaturar => ({
  chave, tipo: chave.split(":")[0] as LinhaAFaturar["tipo"], id: chave.split(":")[1], titulo: chave, detalhe: "", valor, retencoes: 0, bloqueio: null, href: "/", ...extra,
});

describe("competência", () => {
  it("até o dia 10 (horário de Brasília), o mês anterior; depois, o mês atual; janeiro volta para dezembro", () => {
    expect(competenciaPadrao(new Date("2026-12-08T15:00:00Z"))).toEqual({ ano: 2026, mes: 11 });
    expect(competenciaPadrao(new Date("2026-12-10T23:00:00Z"))).toEqual({ ano: 2026, mes: 11 }); // 20h do dia 10 em Brasília
    expect(competenciaPadrao(new Date("2026-12-11T13:00:00Z"))).toEqual({ ano: 2026, mes: 12 });
    expect(competenciaPadrao(new Date("2027-01-05T13:00:00Z"))).toEqual({ ano: 2026, mes: 12 });
  });
  it("a da URL: AAAA-MM válida; o resto, null", () => {
    expect(lerCompetencia("2026-11")).toEqual({ ano: 2026, mes: 11 });
    for (const t of ["2026-13", "2026-1", "nov", "", null, undefined]) expect(lerCompetencia(t)).toBeNull();
  });
  it("vizinhas e rótulo", () => {
    expect(competenciaVizinha({ ano: 2026, mes: 12 }, 1)).toEqual({ ano: 2027, mes: 1 });
    expect(competenciaVizinha({ ano: 2027, mes: 1 }, -1)).toEqual({ ano: 2026, mes: 12 });
    expect(rotuloCompetencia({ ano: 2026, mes: 3 })).toBe("março de 2026");
  });
});

describe("marcar e somar", () => {
  const cliente = {
    id: "c1", nome: "Hospital", comAprovacao: false, porContrato: false,
    linhas: [
      linha("contrato:ct", 1500, { retencoes: 30 }),
      linha("os:a", 300, { dentroDe: "contrato:ct" }),
      linha("os:b", 200),
      linha("orcamento:o", 1000, { bloqueio: "Aguardando o pedido de compra." }),
    ],
  };
  const dados: AFaturar = { competencia: { ano: 2026, mes: 11 }, clientes: [cliente] };

  it("tudo o que pode ser cobrado vem marcado; o travado não", () => {
    expect([...marcacaoInicial(dados)]).toEqual(["contrato:ct", "os:a", "os:b"]);
  });
  it("a OS do contrato só vale com o contrato marcado", () => {
    const sem = new Set(["os:a", "os:b"]);
    expect(podeMarcar(cliente.linhas[1], sem)).toBe(false);
    expect(chavesValidas(cliente, sem)).toEqual(["os:b"]);
    expect(chavesValidas(cliente, new Set(["contrato:ct", "os:a", "orcamento:o"]))).toEqual(["contrato:ct", "os:a"]);
  });
  it("totais do cliente e gerais (bruto, retenções previstas, líquido)", () => {
    const tudo = marcacaoInicial(dados);
    expect(totaisDoCliente(cliente, tudo)).toEqual({ clientes: 1, itens: 3, bruto: 2000, retencoes: 30, liquido: 1970 });
    expect(totaisGerais(dados, new Set())).toEqual({ clientes: 0, itens: 0, bruto: 0, retencoes: 0, liquido: 0 });
    expect(totaisGerais(dados, new Set(["os:b"]))).toMatchObject({ clientes: 1, itens: 1, bruto: 200 });
  });
});

describe("mês anterior à entrada do contrato no Frivo", () => {
  const cliente = {
    id: "c1", nome: "Hospital", comAprovacao: false, porContrato: false,
    linhas: [linha("contrato:velho", 900, { href: "/contratos/velho", conferir: true }), linha("os:a", 300, { href: "/ordens/a", dentroDe: "contrato:velho" })],
  };
  const dados: AFaturar = { competencia: { ano: 2026, mes: 12 }, clientes: [cliente] };

  it("vale o mês do cadastro no horário de Brasília", () => {
    const entrou = new Date("2027-01-01T02:00:00Z"); // 31/12, 23h em Brasília
    expect([11, 12].map((mes) => antesDoFrivo(entrou, { ano: 2026, mes }))).toEqual([true, false]);
    expect(antesDoFrivo(new Date("2027-01-04T12:00:00Z"), { ano: 2026, mes: 12 })).toBe(true);
  });
  it("vem desmarcada com a OS de dentro; Selecionar todos marca e a confirmação sabe quantas são; viaja até a tela", () => {
    const inicial = marcacaoInicial(dados);
    expect(chavesValidas(cliente, inicial)).toEqual([]);
    expect(selecaoDaPagina(dados, [cliente], inicial)).toMatchObject({ pagina: false, alguma: false, tudo: false });
    const todas = marcacaoCompleta(dados);
    expect([chavesValidas(cliente, todas), aConferirMarcadas(dados, inicial), aConferirMarcadas(dados, todas)]).toEqual([["contrato:velho", "os:a"], 0, 1]);
    expect(abrirAFaturar(compactarAFaturar(dados))).toEqual(dados);
  });
});

describe("Fatura com aprovação do cliente (cadastro)", () => {
  it("liga = COM_APROVACAO; desliga só limpa o COM_APROVACAO; sem o campo, nada muda", () => {
    expect(perfilDaAprovacao(true, null)).toEqual({ tipoFaturamento: "COM_APROVACAO" });
    expect(perfilDaAprovacao(false, "COM_APROVACAO")).toEqual({ tipoFaturamento: null });
    expect(perfilDaAprovacao(false, "FATURA_UNICA")).toEqual({});
    expect(perfilDaAprovacao(undefined, "COM_APROVACAO")).toEqual({});
  });
});
