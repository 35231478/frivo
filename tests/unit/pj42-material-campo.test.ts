/**
 * PJ4.2 (item 17) — material de campo nas OS de contrato: as regras puras (lib/contratos/materiais-campo).
 *  - a opção padrão do contrato novo (empresa + jeito de faturar do cliente);
 *  - a regra que a OS do contrato usa (cobra nos dois modos que cobram; incluso não cobra; sem opção = como antes);
 *  - onde o material vai (fatura do mês × fatura à parte) e quem sai da consolidação;
 *  - a linha da fatura (produto, quantidade, valor unitário, total, o item) e a prévia por OS;
 *  - a data a partir da qual a opção vale (o material de antes nunca é cobrado duas vezes);
 *  - os avisos da OS e o filtro/pendência.
 */
import { describe, expect, it } from "vitest";
import {
  agruparPorOs, avisoDoModoNaOs, cobraAParte, ehModoMateriaisCampo, FILTRO_MATERIAL_CONFERIR, linhaDoMaterial,
  materiaisCampoDesde, materialTemCaminhoProprio, modoPadraoDoContrato, MODOS_MATERIAIS_CAMPO, MSG_ROTINA_MATERIAIS,
  regraDoContrato, ROTULO_MODO, totalDosMateriais, vaiNaFaturaDoMes, type MaterialConferido,
} from "@/lib/contratos/materiais-campo";
import { PENDENCIAS, itemPendencia, painelDePendencias } from "@/lib/alertas/pendencias";
import { escopoDoSino } from "@/lib/alertas/sino";
import { AVISOS_DO_NUMERO, totalDoSino } from "@/lib/alertas/lidos";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const m = (o: Partial<MaterialConferido> = {}): MaterialConferido => ({
  itemId: "i1", osId: "os1", osNumero: "OS-0001", descricao: "Capacitor 35 µF", produtoId: "p1", quantidade: 2, valorUnitario: 45, valorTotal: 90, ...o,
});

describe("as opções do contrato", () => {
  it("três opções, com os nomes da decisão do Zé", () => {
    expect(MODOS_MATERIAIS_CAMPO).toEqual(["JUNTO_FATURA", "A_PARTE", "INCLUSO"]);
    expect(ROTULO_MODO).toEqual({ JUNTO_FATURA: "Junto na fatura do mês", A_PARTE: "Cobrança à parte", INCLUSO: "Incluso no contrato" });
    expect(ehModoMateriaisCampo("A_PARTE")).toBe(true);
    expect(ehModoMateriaisCampo("a_parte")).toBe(false);
    expect(ehModoMateriaisCampo(null)).toBe(false);
  });
  it("o padrão do contrato novo: empresa Incluso → Incluso; cobrado → fatura única do cliente junta, senão à parte", () => {
    expect(modoPadraoDoContrato("INCLUSO", "FATURA_UNICA")).toBe("INCLUSO");
    expect(modoPadraoDoContrato(null, null)).toBe("INCLUSO");
    expect(modoPadraoDoContrato("A_PARTE", "FATURA_UNICA")).toBe("JUNTO_FATURA");
    expect(modoPadraoDoContrato("A_PARTE", "POR_CONTRATO")).toBe("A_PARTE");
    expect(modoPadraoDoContrato("A_PARTE", null)).toBe("A_PARTE");
  });
});

describe("a regra da OS do contrato", () => {
  it("cobra (vira item a conferir) nos dois modos que cobram; incluso não; sem opção = como antes (null)", () => {
    expect(regraDoContrato("JUNTO_FATURA")).toBe("A_PARTE");
    expect(regraDoContrato("A_PARTE")).toBe("A_PARTE");
    expect(regraDoContrato("INCLUSO")).toBe("INCLUSO");
    expect(regraDoContrato(null)).toBeNull();
    expect(regraDoContrato(undefined)).toBeNull();
  });
  it("onde vai: a fatura do mês só no Junto; à parte só no À parte; a consolidação deixa os dois de fora", () => {
    expect([vaiNaFaturaDoMes("JUNTO_FATURA"), vaiNaFaturaDoMes("A_PARTE"), vaiNaFaturaDoMes("INCLUSO"), vaiNaFaturaDoMes(null)]).toEqual([true, false, false, false]);
    expect([cobraAParte("JUNTO_FATURA"), cobraAParte("A_PARTE"), cobraAParte("INCLUSO"), cobraAParte(null)]).toEqual([false, true, false, false]);
    expect([materialTemCaminhoProprio("JUNTO_FATURA"), materialTemCaminhoProprio("A_PARTE"), materialTemCaminhoProprio("INCLUSO"), materialTemCaminhoProprio(null)]).toEqual([true, true, false, false]);
  });
  it("o aviso na OS diz onde o material conferido é cobrado (nada sem opção)", () => {
    expect(avisoDoModoNaOs("JUNTO_FATURA")).toMatch(/próxima medição do contrato/);
    expect(avisoDoModoNaOs("A_PARTE")).toMatch(/fatura só dos materiais/);
    expect(avisoDoModoNaOs("INCLUSO")).toMatch(/não é cobrado/);
    expect(avisoDoModoNaOs(null)).toBeNull();
  });
});

describe("a linha da fatura e a prévia", () => {
  it("produto, quantidade, valor unitário e total conferidos; a descrição leva a OS; a linha guarda o item", () => {
    expect(linhaDoMaterial(m())).toEqual({ tipo: "PRODUTO", descricao: "OS-0001 — Capacitor 35 µF", produtoId: "p1", quantidade: 2, valorUnitario: 45, valorTotal: 90, osItemId: "i1" });
    expect(linhaDoMaterial(m({ descricao: "x".repeat(600) })).descricao).toHaveLength(500);
    // número sem o "OS" na frente ganha o prefixo; com ele, não repete ("OS OS-0001")
    expect(linhaDoMaterial(m({ osNumero: "1234" })).descricao).toBe("OS 1234 — Capacitor 35 µF");
  });
  it("a prévia agrupa por OS, na ordem, com o total de cada uma; o total geral soma tudo (centavos certos)", () => {
    const lista = [m(), m({ itemId: "i2", osId: "os2", osNumero: "OS-0002", valorTotal: 10.1 }), m({ itemId: "i3", valorTotal: 0.2 })];
    const g = agruparPorOs(lista);
    expect(g.map((x) => [x.osNumero, x.itens.map((i) => i.itemId), x.total])).toEqual([["OS-0001", ["i1", "i3"], 90.2], ["OS-0002", ["i2"], 10.1]]);
    expect(totalDosMateriais(lista)).toBe(100.3);
    expect(totalDosMateriais([])).toBe(0);
  });
});

describe("a data a partir da qual a opção vale", () => {
  const agora = new Date("2027-03-03T12:00:00Z");
  it("ausente: não mexe; voltar a \"como antes\": limpa", () => {
    expect(materiaisCampoDesde(undefined, { materiaisCampo: "A_PARTE", materiaisCampoDesde: new Date(0) }, agora)).toEqual({});
    expect(materiaisCampoDesde(null, { materiaisCampo: "A_PARTE", materiaisCampoDesde: new Date(0) }, agora)).toEqual({ materiaisCampoDesde: null });
  });
  it("escolher pela 1ª vez: agora; trocar de uma opção para outra: a data fica", () => {
    expect(materiaisCampoDesde("JUNTO_FATURA", { materiaisCampo: null, materiaisCampoDesde: null }, agora)).toEqual({ materiaisCampoDesde: agora });
    expect(materiaisCampoDesde("A_PARTE", { materiaisCampo: "JUNTO_FATURA", materiaisCampoDesde: new Date(5) }, agora)).toEqual({});
    // opção gravada sem data (não deveria acontecer): ganha a data agora, para o corte valer
    expect(materiaisCampoDesde("A_PARTE", { materiaisCampo: "JUNTO_FATURA", materiaisCampoDesde: null }, agora)).toEqual({ materiaisCampoDesde: agora });
  });
});

describe("a pendência no sino e no painel", () => {
  const dados = (n: number, osId: string | null = null) => ({
    osSemTecnico: 0, osSemTecnicoId: null, atendimentosAtraso: 0, atividadesEsquecidas: 0, atividadeEsquecidaOsId: null,
    comentariosCampo: 0, comentarioCampoOsId: null, pmocsVencendo: 0, orcamentosVencendo: 0, orcamentoVencendoId: null,
    despesasCampo: 0, estoqueNegativoCampo: 0, materiaisConferir: n, materialConferirOsId: osId,
  });
  it("uma OS: abre ela na aba Comercial; várias: a lista de OS filtrada", () => {
    expect(itemPendencia("materiaisConferir", dados(1, "osX")).href).toBe("/ordens/osX?aba=comercial");
    expect(itemPendencia("materiaisConferir", dados(3)).href).toBe(`/ordens?material=${FILTRO_MATERIAL_CONFERIR}&periodo=todos`);
    expect(PENDENCIAS.materiaisConferir.rotulo).toBe("Material de campo a conferir");
  });
  it("só para quem confere (OS › Editar), nunca no modo técnico; entra no número do sino", () => {
    const so = (perm: ReturnType<typeof montarPermissoes>, restrito = false) => escopoDoSino({ permissoes: perm, role: "OPERADOR", restrito }).materiaisConferir;
    expect(so(montarPermissoes({ ordens: ["visualizar", "editar"] }))).toBe(true);
    expect(so(montarPermissoes({ ordens: ["visualizar"] }))).toBe(false);
    expect(so(permissoesTotais(), true)).toBe(false);
    expect(AVISOS_DO_NUMERO.materiaisConferir).toBe("materialConferirOsId");
    expect(totalDoSino({ materiaisConferir: 2 })).toBe(2);
    const escopo = escopoDoSino({ permissoes: montarPermissoes({ ordens: ["visualizar", "editar"] }), role: "OPERADOR", restrito: false });
    expect(painelDePendencias(dados(2), escopo).flatMap((a) => a.itens.map((i) => i.id))).toContain("materiaisConferir");
    expect(painelDePendencias(dados(0), escopo).flatMap((a) => a.itens.map((i) => i.id))).not.toContain("materiaisConferir");
  });
  it("a rotina diz o que fazer, sem jargão", () => {
    expect(MSG_ROTINA_MATERIAIS).toMatch(/confira os materiais na medição e envie \(ou aprove\)/);
  });
});
