/**
 * Comparação com o Field, lote 2 (linhas 90 a 107): as regras puras das listas de Equipamentos, Veículos, Colaboradores
 * e Equipes, e o QR Code do veículo.
 */
import { describe, expect, it } from "vitest";
import { lerFiltros, montarOrderBy, pesoDaSituacao } from "@/lib/equipamento-listagem";
import { LABELS_STATUS_VEICULO, lerFiltrosVeiculos, montarOrderByVeiculos, whereStatus } from "@/lib/veiculo-listagem";
import { lerFiltrosColaboradores, montarOrderByColaboradores } from "@/lib/colaborador-listagem";
import { lerFiltrosEquipes, montarOrderByEquipes, whereEquipes } from "@/lib/equipes/listagem";
import { urlQrDoVeiculo, veiculoDoQr } from "@/lib/veiculos/qrcode";
import { destinoDoQr } from "@/lib/tecnico/qr-campo";

describe("equipamentos (90 e 91)", () => {
  it.each([
    ["ambiente", "setor"], ["garantiaInicio", "garantiaInicio"], ["criadoEm", "criadoEm"], ["serie", "numeroSerie"], ["modelo", "modelo"],
  ])("ordena por %s no banco e desempata pelo id", (ordem, campo) => {
    const o = montarOrderBy(lerFiltros({ ordem, dir: "desc" }));
    expect(Object.keys(o[0])).toEqual([campo]);
    expect(o.at(-1)).toEqual({ id: "asc" });
  });
  it("situação: Parado, Atenção, Ativo e Inativo, nessa ordem", () => {
    expect(lerFiltros({ ordem: "situacao" }).ordem).toBe("situacao");
    expect([pesoDaSituacao(true, "PARADO"), pesoDaSituacao(true, "COM_RESTRICAO"), pesoDaSituacao(true, null), pesoDaSituacao(false, "PARADO")]).toEqual([0, 1, 2, 3]);
  });
});

describe("veículos (98 a 100)", () => {
  it("um nome só para cada situação; o filtro Disponíveis não traz os em manutenção", () => {
    expect(LABELS_STATUS_VEICULO).toEqual({ ATIVO: "Disponível", INATIVO: "Inativo", MANUTENCAO: "Em manutenção" });
    expect(whereStatus(lerFiltrosVeiculos({ status: "disponivel" }).status)).toEqual({ status: "ATIVO" });
    expect(whereStatus(lerFiltrosVeiculos({}).status)).toEqual({ status: { not: "INATIVO" } });
  });
  it.each(["modelo", "marca", "tipo", "status", "responsavel", "renavam", "criadoEm"])("ordena por %s", (ordem) => {
    const f = lerFiltrosVeiculos({ ordem });
    expect(f.ordem).toBe(ordem);
    expect(Object.keys(montarOrderByVeiculos(f)[0])).toEqual([ordem]);
  });
  it("o QR leva ao checklist do veículo, e a câmera do app reconhece o endereço", () => {
    const url = urlQrDoVeiculo("https://frivo.exemplo/", "cmxVeiculo1");
    expect(url).toBe("https://frivo.exemplo/veiculos/checklist?veiculoId=cmxVeiculo1");
    expect(veiculoDoQr(` ${url} `)).toBe("cmxVeiculo1");
    expect(veiculoDoQr("https://outro/veiculos/checklist?aba=diario&veiculoId=v2#x")).toBe("v2");
    expect(destinoDoQr(url, [])).toEqual({ tipo: "veiculo", veiculoId: "cmxVeiculo1" });
  });
  it("etiqueta de equipamento, código solto e endereço estranho não viram veículo", () => {
    for (const v of ["QR-1", "https://x/qr/tok", "https://x/veiculos/checklist", "https://x/veiculos/checklist?veiculoId=../../a", ""]) expect(veiculoDoQr(v), v).toBeNull();
    expect(destinoDoQr("QR-1", [])).toEqual({ tipo: "ficha", valor: "QR-1" });
  });
});

describe("colaboradores (101)", () => {
  it.each([["email", "email"], ["cpf", "cpf"], ["demissao", "dataDemissao"], ["admissao", "dataAdmissao"], ["atividades", "atividadesOs"]])("ordena por %s", (ordem, campo) => {
    expect(Object.keys(montarOrderByColaboradores(lerFiltrosColaboradores({ ordem }))[0])).toEqual([campo]);
  });
  it("perfil que oculta o CPF não ordena por ele", () => {
    expect(montarOrderByColaboradores({ ...lerFiltrosColaboradores({ ordem: "cpf" }), semDadosPessoais: true })[0]).toEqual({ nome: "asc" });
  });
});

describe("equipes (107)", () => {
  it("ativas por padrão; o endereço antigo ?inativas=1 mostra todas; a busca vale para equipe, líder e colaborador", () => {
    expect(lerFiltrosEquipes({}).status).toBe("ativa");
    expect(lerFiltrosEquipes({ inativas: "1" }).status).toBe("todas");
    expect(whereEquipes("e1", { q: "", status: "ativa" })).toEqual({ empresaId: "e1", status: "ATIVA" });
    const w = whereEquipes("e1", { q: "ana", status: "todas" });
    expect(w.empresaId).toBe("e1");
    expect(w.OR).toHaveLength(3);
  });
  it("ordem desconhecida volta ao nome", () => {
    expect(montarOrderByEquipes(lerFiltrosEquipes({ ordem: "x" }))[0]).toEqual({ nome: "asc" });
    expect(montarOrderByEquipes(lerFiltrosEquipes({ ordem: "membros", dir: "desc" }))[0]).toEqual({ membros: { _count: "desc" } });
  });
});
