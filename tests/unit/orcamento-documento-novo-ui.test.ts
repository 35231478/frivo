// @vitest-environment happy-dom
/**
 * O documento novo do orçamento, da venda e da proposta: o desenho muda, a conta não. Os orçamentos sorteados são os
 * mesmos da prova em PDF (tests/pdfs/sorteio.ts), que confere as folhas no Chromium.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { OrcamentoDocumento } from "@/components/orcamento/orcamento-documento";
import { PropostaDocumento } from "@/components/orcamento/proposta-documento";
import { calcularOrcamento, versaoCliente, type EntradaCalculo } from "@/lib/orcamentos/calculo";
import { FOLHA_ORCAMENTO } from "@/lib/documentos/folhas-impressao";
import { comCpfMascarado } from "@/lib/publico/cpf-de-quem-assinou";
import { valorPorExtenso } from "@/lib/valor-por-extenso";
import { orcamentoSorteado } from "../pdfs/sorteio";

const montar = (C: unknown, props: object) => { const d = document.createElement("div"); d.innerHTML = renderToStaticMarkup(createElement(C as any, props as any)); return d; };
const texto = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const numero = (t: string | null | undefined) => Number((t ?? "").replace("−", "-").replace(/[^\d,-]/g, "").replace(",", "."));
const CSS_DA_FOLHA = readFileSync("components/orcamento/folha-orcamento.css", "utf8");
const centavos = (v: number) => Math.round(v * 100);

const EMPRESA = { nome: "Clima Fictícia Ltda", nomeFantasia: "Clima Fictícia", cnpj: "11222333000181" };
const CLIENTE = { nome: "Clínica Exemplo", cpfCnpj: "12345678000195" };
const item = (x: object = {}) => ({ descricao: "Limpeza", quantidade: 1, valorUnitario: 100, valorTotal: 100, ...x });
const BASE = { codigo: "ORC-2026-0042", nome: "Troca dos aparelhos", status: "ENVIADO", criadoEm: "2026-12-23T14:30:00-03:00", servicos: [item()], produtos: [], despesas: [] };
const doc = (o: object = {}, resto: object = {}) => montar(OrcamentoDocumento, { orcamento: { ...BASE, ...o }, empresa: EMPRESA, cliente: CLIENTE, versao: "cliente", ...resto });

describe("nenhuma conta muda", () => {
  it("em 120 orçamentos sorteados: total, ISS, descontos e linhas são os do cálculo de sempre, e a folha fecha", () => {
    for (let n = 1; n <= 120; n++) {
      const { orcamento: o, equipamento } = orcamentoSorteado(n);
      const entrada = o as unknown as EntradaCalculo, t = calcularOrcamento(entrada), vc = versaoCliente(entrada);
      const abrir = (versao: string) => montar(OrcamentoDocumento, { orcamento: { ...o, empresa: undefined }, empresa: o.empresa, cliente: o.cliente, versao, equipamentos: equipamento });
      for (const [versao, d] of [["cliente", abrir("cliente")], ["interna", abrir("interna")]] as const) {
        const total = d.querySelector("[data-total-geral]");
        expect(numero(total?.textContent), `${n} ${versao}`).toBe(t.totalGeral);
        expect(texto(d.querySelector("[data-valor-por-extenso]"))).toBe(valorPorExtenso(t.totalGeral));
        const itens = [...d.querySelectorAll("[data-total-item]")].map((e) => centavos(numero(e.textContent)));
        expect(itens).toHaveLength(o.servicos.length + o.produtos.length);
        const contas = [...d.querySelectorAll("[data-desconto-documento], [data-arredondamento], [data-linha-iss-documento]")].map((e) => centavos(numero(e.querySelector("span:last-child")?.textContent)));
        expect([...itens, ...contas].reduce((s, v) => s + v, 0), `${n} ${versao}: linhas e contas`).toBe(centavos(t.totalGeral));
        const desconto = [...d.querySelectorAll("[data-desconto-documento]")].reduce((s, e) => s - centavos(numero(e.querySelector("span:last-child")?.textContent)), 0);
        expect(desconto).toBe(centavos(versao === "cliente" ? vc.descontoServicos + vc.descontoProdutos : t.descontoServicos + t.descontoProdutos));
      }
      const iss = abrir("interna").querySelector("[data-linha-iss-documento] span:last-child");
      expect(iss ? numero(iss.textContent) : 0).toBe(t.valorIss);
      expect(texto(abrir("cliente"))).not.toMatch(/ISS/);
    }
  });
});

describe("cabeçalho", () => {
  it("o CREA da empresa sai com os documentos, uma vez só; sem ele, nada muda", () => {
    const linha = (registroCrea: string | null) => texto(doc({}, { empresa: { ...EMPRESA, registroCrea } }).querySelector("[data-timbre-documentos]"));
    expect(linha(null)).toBe("CNPJ 11.222.333/0001-81");
    expect(linha("12345/D-GO")).toBe("CNPJ 11.222.333/0001-81, CREA 12345/D-GO");
    expect(linha("CREA-GO 12345")).toBe("CNPJ 11.222.333/0001-81, CREA-GO 12345");
  });
  it("sem logo, só o nome: nenhuma inicial no lugar; o tipo e o número à direita", () => {
    const d = doc();
    expect(d.querySelector("[data-timbre] img")).toBeNull();
    expect(texto(d.querySelector("[data-timbre]"))).toMatch(/^Clima Fictícia/);
    expect(texto(d.querySelector("[data-identificacao-documento]"))).toBe("Orçamento2026-0042Emitido em 23/12/2026");
  });
  it("a cor é a do portal da empresa, já legível; da 2ª folha em diante, o cabeçalho curto com empresa, número e cliente", () => {
    const d = doc({}, { empresa: { ...EMPRESA, configuracao: { portalCorPrimaria: "#1f4e63" } } });
    expect(d.querySelector("[data-folha]")!.getAttribute("style")).toContain("--orc-cor:#1f4e63");
    const css = d.querySelector("[data-cabecalho-das-folhas]")!.textContent!;
    expect(css).toMatch(/@page folha-2026-0042 \{[^}]*@top-left \{ content: "Clima Fictícia"/);
    expect(css).toContain("Orçamento 2026-0042, Clínica Exemplo");
    expect(css).toMatch(/@page folha-2026-0042:first \{ margin-top: 10mm; @top-left \{ content: none/);
  });
  it("a medida da folha no ajuste da impressão é a mesma do @page", () => {
    const [, topo, lado, pe] = /margin: (\d+)mm (\d+)mm (\d+)mm/.exec(doc().querySelector("[data-cabecalho-das-folhas]")!.textContent!)!.map(Number), mm = (v: number) => (v / 25.4) * 96;
    expect(FOLHA_ORCAMENTO.largura).toBeCloseTo(mm(210 - 2 * lado)); expect(FOLHA_ORCAMENTO.altura).toBeCloseTo(mm(297 - topo - pe)); expect(FOLHA_ORCAMENTO.recuo).toBeCloseTo(mm(topo - 10));
  });
});

describe("equipamentos", () => {
  const eq = (id: string, tipo: string, localizacao: string) => ({ id, nome: id, tipo: "OUTRO", tipoEquipamento: { nome: tipo }, capacidade: "12000", fluido: "R-32", tensao: "220", localizacao });
  const equipamentos = [1, 2, 3].map((n) => eq(`s${n}`, "Split hi-wall", `Consultório ${n}`)).concat(eq("c1", "Cassete", "Recepção"));
  it("grupo com letra no quadro, a letra na linha e na legenda da foto", () => {
    const foto = (id: string, equipamentoId: string | null) => ({ id, tipo: "FOTO", nome: id, mime: "image/png", tamanho: 1, legenda: "Serpentina", origem: "OS-31", url: "/f", equipamentoId });
    const d = doc({ servicos: [item({ equipamentoIds: ["c1"] }), item({ equipamentoIds: ["s1", "s2", "s3"] }), item()] }, { equipamentos, anexos: [foto("f1", "s2"), foto("f2", null)] });
    expect([...d.querySelectorAll("[data-equipamentos-documento] [data-grupo-equipamento]")].map(texto)).toEqual(["A Cassete 12.000 BTU/h, R-32, 220 V, Recepção", "B Split hi-wall 12.000 BTU/h, R-32, 220 V (3), Consultório 1 a 3"]);
    expect([...d.querySelectorAll("[data-equipamento-item]")].map(texto)).toEqual(["A", "B", ""]);
    expect([...d.querySelectorAll("figcaption")].map(texto)).toEqual(["B Serpentina, OS-31", "Serpentina, OS-31"]);
  });
  it("sem vínculo, ou com o equipamento já excluído, nem a linha nem a coluna aparecem", () => {
    for (const d of [doc({}, { equipamentos }), doc({ servicos: [item({ equipamentoIds: ["sumiu"] })] })]) {
      expect(d.querySelector("[data-equipamentos-documento]")).toBeNull();
      expect(texto(d.querySelector("thead"))).not.toContain("Equip.");
    }
  });
  it("com mais de seis grupos, a lista vira tabela depois dos itens", () => {
    const muitos = Array.from({ length: 7 }, (_, i) => eq(`m${i}`, `Tipo ${i}`, `Sala ${i}`));
    const d = doc({ servicos: [item({ equipamentoIds: muitos.map((m) => m.id) })] }, { equipamentos: muitos });
    const lista = d.querySelector("[data-equipamentos-documento]")!;
    expect(lista.tagName).toBe("SECTION");
    expect(lista.querySelectorAll("tbody tr")).toHaveLength(7);
    expect(d.querySelector("[data-itens-documento]")!.compareDocumentPosition(lista) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(texto(d.querySelector("[data-equipamento-item]"))).toBe("7 tipos");
  });
});

describe("unidade, assinatura e condições", () => {
  it("a unidade vem do cadastro do serviço ou do produto; item digitado à mão é 'un'", () => {
    const d = doc({ servicos: [item({ servicoId: "s", servico: { nome: "Limpeza", unidade: "m2" } })], produtos: [item({ produtoId: "p", produto: { nome: "Fluido", unidade: "kg" } }), item()] });
    expect([...d.querySelectorAll("[data-unidade-item]")].map(texto)).toEqual(["m²", "kg", "un"]);
  });
  it("sem aprovação, o De acordo em branco; quem vende assina à esquerda", () => {
    const d = doc({ vendedor: { nome: "Pessoa Vendedora" } });
    expect(texto(d.querySelector("[data-de-acordo]"))).toBe("De acordo, Clínica ExemploNome, cargo e assinaturaData");
    expect(texto(d.querySelector("[data-vendedor-documento]"))).toBe("Pessoa VendedoraClima Fictícia");
    expect(texto(doc({ criadoPor: { nome: "Quem Fez" } }).querySelector("[data-vendedor-documento]"))).toBe("Quem FezClima Fictícia");
  });
  it("aprovado: nome, CPF e data no lugar; no link do cliente o CPF vai mascarado", () => {
    const o = { ...BASE, status: "APROVADO", assinadoPor: "Marina Teste", assinadoCpf: "52998224725", assinadoEm: "2026-12-28T10:12:00-03:00" };
    const d = doc(comCpfMascarado(o));
    expect(d.querySelector("[data-de-acordo]")).toBeNull();
    expect(texto(d.querySelector("[data-aprovado-documento]"))).toMatch(/^Aprovado pelo clienteMarina TesteCPF \*\*\*\.982\.247-\*\*, 28\/12\/2026 às 10:12$/);
    expect(d.innerHTML).not.toContain("52998224725");
  });
  it("aprovado, a assinatura fica ao lado dos dados, e não embaixo: o quadro não abre outra folha", () => {
    const quadro = doc({ status: "APROVADO", assinadoPor: "Marina Teste", assinadoEm: "2026-12-28T10:12:00-03:00", assinaturaUrl: "data:image/png;base64,AA" }).querySelector("[data-aprovado-documento]")!;
    expect(quadro.classList.contains("orc-aprovado")).toBe(true);
    expect([...quadro.children].map((e) => e.tagName)).toEqual(["DIV", "IMG"]);
    expect(CSS_DA_FOLHA).toMatch(/\.orc-aprovado \{ min-height: 89px; display: flex;/);
  });
  it("com os botões de resposta na tela, as linhas de assinar só saem impressas", () => {
    const bloco = (resto: object) => doc({}, resto).querySelector("[data-assinatura-documento]")!;
    expect(bloco({ respondeNaTela: true }).classList.contains("orc-so-no-papel")).toBe(true);
    expect(texto(bloco({ respondeNaTela: true }))).toContain("De acordo, Clínica Exemplo");
    expect(bloco({}).classList.contains("orc-so-no-papel")).toBe(false);
    expect(CSS_DA_FOLHA).toContain("@media screen { .orc-so-no-papel { display: none; } }");
    const pagina = readFileSync("app/(publico)/orcamento/[token]/page.tsx", "utf8");
    expect(pagina.match(/respondeNaTela=\{podeAprovar\}/g)).toHaveLength(2);
    expect(readFileSync("app/(publico)/orcamento/[token]/imprimir/page.tsx", "utf8")).not.toContain("respondeNaTela");
  });
  it("a UF do responsável técnico sai uma vez quando o registro já traz", () => {
    const rt = (crea: string) => texto(doc({ responsavelTecnico: { nome: "Paulo Nunes", crea, registroUf: "GO", rnp: null } }).querySelector("[data-rt-registro]"));
    expect(rt("GO-54321")).toBe("CREA GO-54321");
    expect(rt("54321")).toBe("CREA 54321, UF GO");
  });
  it("a assinatura fica no bloco das últimas condições", () => {
    const d = doc({ prazoExecucao: "15 dias", garantiaServico: "90 dias", naoIncluso: "Alvenaria\nPintura" });
    const bloco = d.querySelector("[data-assinatura-documento]")!.closest("[data-bloco]")!;
    expect(bloco.className).toBe("orc-junto");
    expect([...bloco.querySelectorAll("dt")].map(texto)).toEqual(["Garantia", "Não incluso"]);
  });
  it("a entrada e o saldo saem com a data, o valor e a forma", () => {
    const d = doc({ dataVenda: "2026-12-22T00:00:00Z", parcelasPlano: [{ vencimento: "2027-01-08", valor: 60 }, { vencimento: "2027-02-08", valor: 40 }] });
    expect([...d.querySelectorAll("[data-vencimentos-documento] tr")].map(texto)).toEqual(["Parcela 1 de 208/01/2027R$ 60,00", "Parcela 2 de 208/02/2027R$ 40,00"]);
  });
  it("as fotos têm folha própria e ficam fora da medida da última folha", () => {
    const d = doc({}, { anexos: [{ id: "f", tipo: "FOTO", nome: "Foto 1", mime: "image/png", tamanho: 1, legenda: null, origem: null, url: "/f" }] });
    expect(d.querySelector("[data-fotos-documento]")!.closest("[data-fora-da-medida]")).toBeTruthy();
  });
  it("cancelado leva a faixa, e a observação interna nunca sai para o cliente", () => {
    expect(texto(doc({ status: "CANCELADO" }))).toMatch(/cancelado/i);
    expect(texto(doc({ observacao: "Margem apertada" }))).not.toContain("Margem");
    expect(texto(doc({ observacao: "Margem apertada" }, { versao: "interna" }))).toContain("Margem apertada");
  });
});

describe("proposta de contrato, no mesmo desenho", () => {
  it("valor da cobrança com extenso, equipamentos agrupados e condições", () => {
    const d = montar(PropostaDocumento, {
      orcamento: { ...BASE, tipo: "PROPOSTA_CONTRATO", valorMensal: 1850, frequenciaContrato: "MENSAL", diaExecucao: 5, vigenciaMeses: 12, dataInicioContrato: "2027-01-01T12:00:00Z", dataFimContrato: "2027-12-31T12:00:00Z", prazoNormal: 24 },
      empresa: EMPRESA, cliente: CLIENTE, responsavelTecnico: null, equipamentos: [1, 2, 3].map((n) => ({ id: `q${n}`, nome: "x", tipo: "OUTRO", tipoEquipamento: { nome: "Split" }, capacidade: "9000", localizacao: `Sala ${n}` })),
    });
    expect(texto(d.querySelector("[data-rotulo-documento]"))).toBe("Proposta");
    expect(texto(d.querySelector("[data-valor-mensal]"))).toBe("R$ 1.850,00");
    expect(texto(d.querySelector("[data-valor-por-extenso]"))).toBe("Mil, oitocentos e cinquenta reais.");
    expect(texto(d.querySelector("[data-equipamentos-proposta]"))).toContain("Equipamentos cobertos (3)");
    expect(texto(d.querySelector("[data-equipamentos-proposta] tbody"))).toBe("Split 9.000 BTU/hSala 1 a 33");
    expect(texto(d.querySelector("[data-vigencia-proposta]"))).toBe("1 ano, de 01/01/2027 a 31/12/2027");
    expect(texto(d.querySelector("[data-visitas-proposta]"))).toBe("Mensais, no dia 5");
    expect(texto(d.querySelector("[data-atendimento-proposta]"))).toBe("Normal em até 24 horas");
  });
});
