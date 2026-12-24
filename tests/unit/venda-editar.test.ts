/** Editar a venda aprovada e as ações da lista: as regras puras (lib/orcamentos/editar-venda e acoes-da-lista) */
import { describe, expect, it } from "vitest";
import { motivoNaoEditarVenda, motivoNaoMudar, retratoDosItens, type FatosDaVenda } from "@/lib/orcamentos/editar-venda";
import { motivoCriarVenda, motivoEditarNaLista, type LinhaNegociacao } from "@/lib/orcamentos/acoes-da-lista";
import { naturezaDoPerfil } from "@/lib/nfe/natureza-sugerida";
import { bloqueioEnvio } from "@/lib/orcamentos/ciclo";
import { motivoSemCompartilhar } from "@/lib/orcamentos/painel";
import { lerPlano, planoNoTotal } from "@/lib/orcamentos/venda";

const LIVRE: FatosDaVenda = { status: "APROVADO", tipo: "COMUM", notas: [], cobrancas: [], faturaTravada: null, assinadaNoLink: false, os: null };
const TUDO = { itens: true, valor: true, cliente: true };

describe("editar a venda aprovada", () => {
  it("sem nota e sem recebimento, edita; com um deles, diz qual", () => {
    expect(motivoNaoEditarVenda(LIVRE)).toBeNull();
    expect(motivoNaoEditarVenda({ ...LIVRE, notas: ["259"] })).toContain("259");
    expect(motivoNaoEditarVenda({ ...LIVRE, cobrancas: ["CR-7"] })).toContain("CR-7");
    expect(motivoNaoEditarVenda({ ...LIVRE, faturaTravada: "Fatura paga." })).toBe("Fatura paga.");
    expect(motivoNaoEditarVenda({ ...LIVRE, tipo: "PROPOSTA_CONTRATO" })).toContain("contrato");
    expect(motivoNaoEditarVenda({ ...LIVRE, status: "CANCELADO" })).not.toBeNull();
  });
  it("aprovada no link: itens, valor e cliente ficam; as datas e a classificação mudam", () => {
    const f = { ...LIVRE, assinadaNoLink: true };
    expect(motivoNaoMudar(f, TUDO)).toContain("link");
    expect(motivoNaoMudar(f, { itens: false, valor: false, cliente: false })).toBeNull();
  });
  it("com OS: o cliente não muda; os itens, só se a OS não começou", () => {
    const f = { ...LIVRE, os: { numero: "12", travaItens: null } };
    expect(motivoNaoMudar(f, { itens: false, valor: false, cliente: true })).toContain("12");
    expect(motivoNaoMudar(f, { itens: true, valor: true, cliente: false })).toBeNull();
    expect(motivoNaoMudar({ ...f, os: { numero: "12", travaItens: "A OS começou." } }, { itens: true, valor: true, cliente: false })).toBe("A OS começou.");
  });
  it("retrato: texto e número iguais em outro formato não contam como mudança", () => {
    const s = (v: object) => ({ servicos: [{ servicoId: "s1", descricao: "Instalação", quantidade: 1, valorTotal: 1000, ...v }], produtos: [] });
    expect(retratoDosItens(s({}))).toBe(retratoDosItens(s({ quantidade: "1.000", valorTotal: "1000.00", descricao: " Instalação ", id: "outro" })));
    expect(retratoDosItens(s({}))).not.toBe(retratoDosItens(s({ valorTotal: 1001 })));
  });
});

describe("ações da lista", () => {
  const linha = (x: Partial<LinhaNegociacao>): LinhaNegociacao => ({ id: "o1", codigo: "ORC-1", tokenPublico: "t", status: "RASCUNHO", etapa: "RASCUNHO", venda: false, proposta: false, ...x });
  const P = { editar: true, aprovar: true };
  it("Editar: rascunho, já enviado e venda aprovada abrem; os outros dizem o caminho", () => {
    expect(motivoEditarNaLista(linha({}), P)).toBeNull();
    expect(motivoEditarNaLista(linha({ etapa: "APROVADO", venda: true }), P)).toBeNull();
    expect(motivoEditarNaLista(linha({ etapa: "APROVADO", venda: true }), { ...P, aprovar: false })).toContain("Aprovar");
    expect(motivoEditarNaLista(linha({ etapa: "APROVADO" }), P)).toContain("Criar venda");
    for (const etapa of ["ENVIADO", "VISUALIZADO", "EXPIRADO", "RECUSADO"] as const) expect(motivoEditarNaLista(linha({ etapa }), P), etapa).toBeNull();
    expect(motivoEditarNaLista(linha({ etapa: "CANCELADO" }), P)).toContain("Reabrir");
    expect(motivoEditarNaLista(linha({ etapa: "CONVERTIDO" }), P)).toContain("contrato");
    expect(motivoEditarNaLista(linha({}), { ...P, editar: false })).toContain("permissão");
  });
  it("Criar venda: do rascunho e do aprovado; o enviado espera a aprovação e a proposta vira contrato", () => {
    expect(motivoCriarVenda(linha({}), P)).toBeNull();
    expect(motivoCriarVenda(linha({ etapa: "APROVADO" }), P)).toBeNull();
    expect(motivoCriarVenda(linha({ etapa: "ENVIADO" }), P)).toContain("aprovação do cliente");
    expect(motivoCriarVenda(linha({ proposta: true }), P)).toContain("Gerar contrato");
  });
});

it("a forma de cada parcela é lida, conferida e mantida quando o total muda", () => {
  const plano = lerPlano([{ vencimento: "2027-01-05", valor: 100, forma: "PIX" }, { vencimento: "2027-02-05", valor: 100, forma: "FIADO" }])!;
  expect(plano.map((p) => p.forma ?? null)).toEqual(["PIX", null]);
  expect(planoNoTotal(plano, 400).map((p) => [p.valor, p.forma ?? null])).toEqual([[200, "PIX"], [200, null]]);
});

it("enviar: a venda aprovada vai ao cliente; o orçamento aprovado, não", () => {
  expect(bloqueioEnvio({ status: "APROVADO", validadeEm: null, dataVenda: new Date("2026-12-20") })).toBeNull();
  expect(bloqueioEnvio({ status: "APROVADO", validadeEm: null })).not.toBeNull();
  expect(bloqueioEnvio({ status: "CANCELADO", validadeEm: null, dataVenda: new Date("2026-12-20") })).not.toBeNull();
  expect(motivoSemCompartilhar("APROVADO", true, true)).toBeNull();
  expect(motivoSemCompartilhar("APROVADO", true)).not.toBeNull();
  expect(motivoSemCompartilhar("APROVADO", false, true)).toContain("permissão");
});

it("natureza: a do perfil; sem ela, a primeira de venda", () => {
  const n = [{ id: "d", tipo: "DEVOLUCAO", destinatario: null }, { id: "v", tipo: "VENDA", destinatario: "NAO_CONTRIBUINTE" }, { id: "o", tipo: "VENDA", destinatario: "ORGAO_PUBLICO" }];
  expect(naturezaDoPerfil(n, "ORGAO_PUBLICO")!.id).toBe("o");
  expect(naturezaDoPerfil(n, "CONTRIBUINTE")!.id).toBe("v");
  expect(naturezaDoPerfil([], "CONTRIBUINTE")).toBeNull();
});
