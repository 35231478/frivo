// @vitest-environment happy-dom
/**
 * O que sai do sistema, documento a documento, com pouco dado, com campo faltando e com valor quebrado (dados
 * fictícios). Cada caso é um defeito visto no papel em 22/12: docs/varredura/VARREDURA-SAIDAS.md.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
import { versaoCliente } from "@/lib/orcamentos/calculo";
import { destinatarioOrcamento, enderecoEmLinha } from "@/lib/orcamentos/proposta";
import { valoresDoRecibo } from "@/lib/financeiro/recibo";
import { ambienteEquipamento } from "@/lib/equipamento-descricao";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { Desenho } from "@/lib/pdf/desenho";
import { documentoDoCliente, empresaDaObra, linhasDaEmpresa } from "@/lib/projetos/cabecalho-documento";
import { rotuloArt } from "@/lib/pmoc-documento-pdf";
import { MedicaoDocumento } from "@/components/medicao/medicao-documento";
import { PedidoCompraDocumento } from "@/components/compras/pedido-compra-documento";
import { PropostaDocumento } from "@/components/orcamento/proposta-documento";

const tela = (c: unknown, props: Record<string, unknown>) => {
  const d = document.createElement("div");
  d.innerHTML = renderToStaticMarkup(createElement(c as any, props));
  return d;
};
/** Nenhum rótulo sem valor, nenhuma variável crua */
const semSobra = (d: HTMLElement) => expect(d.textContent).not.toMatch(/undefined|null|NaN|\{\{|\[object/);
const empresa = { nome: "Polar Climatização Ltda", nomeFantasia: "Polar", cnpj: "90341722000101", email: "contato@polar.exemplo", telefone: null, logo: null };
const cliente = { nome: "João Araújo", cpfCnpj: "" };

describe("orçamento", () => {
  it("o unitário é o digitado, não o recalculado pelo total arredondado", () => {
    const v = versaoCliente({ servicos: [], produtos: [{ quantidade: 0.5, valorUnitario: 87.33 }], despesas: [{ quantidade: 0.5, valorUnitario: 87.33 }] } as any);
    expect(v.produtos[0]).toMatchObject({ valorUnitario: 87.33, valorTotal: 43.67 });
  });
  it("cliente sem documento: nada de 'CPF' sozinho; CEP com o traço", () => {
    expect(JSON.stringify(destinatarioOrcamento(cliente as any, null, null as any))).not.toMatch(/CPF|CNPJ/);
    expect(enderecoEmLinha({ endereco: "Rua A", numero: "1", cep: "74230010" } as any)).toBe("Rua A, 1 — CEP 74230-010");
  });
});

describe("recibo: quanto o cliente pagou", () => {
  const data = new Date("2026-12-01T12:00:00Z");
  it("juros e multa somam, desconto diminui, com a composição escrita", () => {
    expect(valoresDoRecibo({ valor: 1000, recebimentos: [{ valor: 1000, jurosMulta: 33.4, data, formaPagamento: "PIX" }] })).toMatchObject({
      total: 1033.4, linhas: [{ rotulo: "Valor da cobrança", valor: 1000 }, { rotulo: "Juros e multa", valor: 33.4 }],
    });
    expect(valoresDoRecibo({ valor: 100, recebimentos: [{ valor: 100, desconto: 10, data, formaPagamento: null }] }).total).toBe(90);
  });
  it("dois pagamentos: a soma e cada um; sem baixa registrada, o valor da conta", () => {
    const r = valoresDoRecibo({ valor: 1000, recebimentos: [{ valor: 400, data, formaPagamento: "PIX" }, { valor: 600, data, formaPagamento: "BOLETO" }] });
    expect([r.total, r.linhas, r.pagamentos.map((p) => p.valor)]).toEqual([1000, [], [400, 600]]);
    expect(valoresDoRecibo({ valor: "150.00", recebimentos: [] })).toEqual({ total: 150, linhas: [], pagamentos: [] });
  });
});

describe("fatura", () => {
  const medicao = { numero: "2026-0001", avulsa: true, tipo: "MENSAL", status: "AGUARDANDO_APROVACAO", criadoEm: new Date("2026-12-01T12:00:00Z"), valorTotal: 1000, descontoValor: 0, descontoPercent: 0, valorLiquido: 1000,
    itens: [{ descricao: "Limpeza", quantidade: 1.5, valorUnitario: 666.67, valorTotal: 1000, tipo: "SERVICO" }] };
  it("com retenção na fonte, mostra quanto o cliente paga; sem, não", () => {
    const com = tela(MedicaoDocumento, { medicao: { ...medicao, retIssAliquota: 5 }, empresa, cliente });
    expect(com.querySelector("[data-valor-a-pagar]")!.textContent!.replace(/\s/g, " ")).toContain("R$ 950,00");
    const sem = tela(MedicaoDocumento, { medicao, empresa, cliente });
    expect(sem.querySelector("[data-valor-a-pagar]")).toBeNull();
    expect(sem.textContent).toContain("1,5");
    expect(sem.textContent).not.toMatch(/CPF|1\.5/);
    semSobra(com); semSobra(sem);
  });
});

describe("pedido de compra", () => {
  const pedido = { numero: "PC-1", emitidoEm: new Date("2026-12-01T12:00:00Z"), prazoNecessario: null, observacao: null, motivo: null, origem: { os: null, orcamento: null, obra: null }, comprador: null, fornecedor: null,
    itens: [{ descricao: "Gás R-410A", quantidade: 1, unidade: "kg" }] };
  it("sem prazo, origem e fornecedor: o rótulo some junto; nada de 'Avulso' nem traço", () => {
    const d = tela(PedidoCompraDocumento, { pedido, empresa });
    expect(d.querySelector("[data-prazo-documento]")).toBeNull();
    expect(d.textContent).not.toMatch(/Avulso|Referente a|Por favor/i);
    semSobra(d);
  });
});

describe("proposta", () => {
  it("sem capa e sem seção vazia; o cliente não lê o perfil de faturamento (interno)", () => {
    const orcamento = { codigo: "ORC-2026-0001", tipo: "PROPOSTA_CONTRATO", status: "ENVIADO", titulo: "Limpeza", criadoEm: new Date("2026-12-01T12:00:00Z"), validade: null, valorTotal: 100, valorServicos: 100, desconto: 0,
      servicos: [{ id: "s", descricao: "Limpeza", quantidade: 1, valorUnitario: 100, valorTotal: 100 }], produtos: [], despesas: [], equipamentosCobertos: [], parcelas: [] };
    const d = tela(PropostaDocumento, { orcamento, empresa, cliente, responsavelTecnico: null, equipamentos: [] });
    expect(d.textContent).not.toMatch(/perfil de faturamento/i);
    expect(d.textContent).not.toMatch(/:\s*—/);
    semSobra(d);
  });
});

describe("equipamento e PMOC", () => {
  it("sala igual ao setor sai uma vez", () => {
    expect(ambienteEquipamento({ localizacao: "Portaria", setor: "portaria " })).toMatchObject({ principal: "Portaria", complemento: null });
    expect(ambienteEquipamento({ localizacao: "Sala 2", setor: "Térreo" }).complemento).toBe("Térreo");
  });
  it("a sigla ART não se repete", () => {
    expect([rotuloArt("1020250000417"), rotuloArt("ART-1020")]).toEqual(["ART nº 1020250000417", "ART-1020"]);
  });
});

describe("documentos da obra", () => {
  const desenho = async () => {
    const doc = await PDFDocument.create();
    const d = new Desenho(doc, await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold), { empresa: "Polar", titulo: "T", geradoEm: "22/12/2026" });
    d.novaPagina(true);
    return d;
  };
  const cadastro = { nome: "Polar Ltda", nomeFantasia: "Polar", cnpj: "90341722000101", telefone: "62900001001", celular: null, email: null, endereco: "Av. das Acácias", numero: "1200", complemento: null, bairro: "Setor Bueno", cidade: "Goiânia", estado: "GO", cep: null, logo: null };
  it("CNPJ, telefone e documento do cliente com pontuação; endereço com número e bairro", () => {
    const e = empresaDaObra(cadastro as unknown as Parameters<typeof empresaDaObra>[0]);
    const tudo = JSON.stringify(e);
    for (const t of ["90.341.722/0001-01", "(62) 90000-1001", "1200", "Setor Bueno"]) expect(tudo).toContain(t);
    expect(documentoDoCliente("11222333000181")).toContain("11.222.333/0001-81");
  });
  it("o endereço longo quebra em linhas que cabem no cabeçalho", async () => {
    const d = await desenho();
    const e = empresaDaObra({ ...cadastro, endereco: "Avenida Doutor José Hermano da Conceição Magalhães e Albuquerque", complemento: "Edifício Comercial Águas Claras, bloco B, sala 1204" } as unknown as Parameters<typeof empresaDaObra>[0]);
    const linhas = linhasDaEmpresa(d, e, 220, 8);
    expect(linhas.length).toBeGreaterThan(2);
    for (const l of linhas) expect(d.normal.widthOfTextAtSize(l, 8)).toBeLessThanOrEqual(220);
  });
  it("o valor em reais não quebra em duas linhas na coluna estreita", async () => {
    const d = await desenho();
    const escritos: string[] = [];
    const original = d.escrever.bind(d);
    d.escrever = ((t: string, ...r: unknown[]) => { escritos.push(t); return (original as (...a: unknown[]) => unknown)(t, ...r); }) as typeof d.escrever;
    d.tabela([{ titulo: "Item", largura: 100 }, { titulo: "Saldo", largura: 62, direita: true }], [["Total", "R$ 73.637.529,30"]], { tamanho: 8, linhaDeTotal: true });
    expect(escritos).toContain("R$ 73.637.529,30");
    expect(escritos).not.toContain("Saldo");
  });
});

describe("os PDFs desenhados (lib/pdf/desenho): nome longo e fim de folha", () => {
  const folha = async (m: { empresa: string; titulo: string }) => {
    const doc = await PDFDocument.create();
    const d = new Desenho(doc, await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold), { ...m, geradoEm: "22/12/2026" });
    const escritos: { t: string; x: number; y: number; fim: number }[] = [];
    const original = d.escrever.bind(d);
    d.escrever = (t, x, y, op = {}) => { escritos.push({ t, x, y, fim: x + (op.fonte ?? d.normal).widthOfTextAtSize(t.replace(/\n/g, " "), op.tamanho ?? 10) }); original(t, x, y, op); };
    return { d, escritos };
  };
  const LONGO = "Associação Beneficente de Climatização e Engenharia Térmica São João Batista da Conceição do Araguaia Ltda";

  it("no topo da folha, o nome da empresa para antes do título", async () => {
    const { d, escritos } = await folha({ empresa: LONGO, titulo: `Contrato assinado — ${LONGO}` });
    d.novaPagina();
    expect(escritos).toHaveLength(2);
    expect(escritos[0].t).toMatch(/^Contrato|^Associação/);
    const [esq, dir] = [...escritos].sort((a, b) => a.x - b.x);
    expect(esq.fim).toBeLessThan(dir.x);
  });
  it("o título grande quebra em linhas e não passa da margem", async () => {
    const { d, escritos } = await folha({ empresa: "Polar", titulo: "Termo" });
    d.novaPagina(); escritos.length = 0;
    const y = d.y;
    d.tituloGrande(LONGO, 18, 26);
    expect(escritos.length).toBeGreaterThan(1);
    for (const e of escritos) expect(e.fim).toBeLessThanOrEqual(d.largura - 42);
    expect(d.y).toBeGreaterThan(y + 26);
  });
  it("o título da seção não fica sozinho no fim da folha", async () => {
    const { d } = await folha({ empresa: "Polar", titulo: "Ficha" });
    d.novaPagina(); d.y = d.fim - 70;
    d.secao(5, "Dependentes");
    const folhaDoTitulo = d.paginas.length;
    d.tabela([{ titulo: "Nome", largura: 200 }], [["Ana\nBia\nCaio"]]);
    expect(folhaDoTitulo).toBe(2);
    expect(d.paginas.length).toBe(2);
  });
  it("número com o percentual embaixo (ICMS da DANFE) diminui a letra em vez de partir o valor", async () => {
    const { d, escritos } = await folha({ empresa: "Polar", titulo: "DANFE" });
    d.novaPagina(); escritos.length = 0;
    d.tabela([{ titulo: "ICMS", largura: 50, direita: true }], [["2.743.449,10\n18%"]], { tamanho: 7.5 });
    expect(escritos.map((e) => e.t)).toEqual(["ICMS", "2.743.449,10", "18%"]);
  });
});

describe("relatório mensal do contrato", () => {
  it("os prazos são só dos chamados: as OS do cronograma do PMOC ficam fora", async () => {
    const { whereCumprimento } = await import("@/lib/prazos/cumprimento-server");
    expect(whereCumprimento("e1", { contratoId: "c1", semPmoc: true })).toMatchObject({ pmocExecucoes: { none: {} } });
    expect(whereCumprimento("e1", { contratoId: "c1" })).not.toHaveProperty("pmocExecucoes");
  });
});

describe("página pública impressa direto pelo navegador", () => {
  it.each(["orcamento", "medicao", "relatorio", "relatorio/os"])("%s: o topo e os botões de resposta não vão para o papel", (p) => {
    const s = readFileSync(`app/(publico)/${p}/[token]/page.tsx`, "utf8");
    expect(s).toMatch(/<header className="[^"]*print:hidden"/);
    for (const c of ["RespostaPublica", "AprovacaoMedicao", "AprovacaoRelatorio", "ConfirmarRecebimento"]) {
      for (const m of s.matchAll(new RegExp(`.{26}<${c}\\b`, "g"))) expect(m[0]).toContain("print:hidden");
    }
  });
});
