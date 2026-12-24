/** IMPORTAÇÕES (auditoria de 23/12): as regras puras dos lançamentos de um arquivo e a conferência da leitura em lista */
import { describe, expect, it } from "vitest";
import { leituraVazia } from "@/lib/financeiro/documento-despesa";
import { automacaoDoDocumento, contraparteDaLeitura, filtroTipo, leituraReceitaDe, lerArquivoDaFila, motivoNaoGravarSozinha, telaDeAjuste, tipoSugerido } from "@/lib/importacoes/lancamentos";
import { PROMPT_VARIOS, SCHEMA_VARIOS, lerDocumentosComIa, sanearVarios } from "@/lib/financeiro/documentos-varios-ia";
import { observacaoDaConta, paginaDoLancamento, semSegundaVia } from "@/lib/importacoes/pagina-lancamento";
import { PDFDocument, StandardFonts } from "pdf-lib";
import type { Automacao } from "@/lib/financeiro/conciliacao";
import { xmlNfseNacional } from "./helpers/nfse-nacional";

const HOJE = new Date("2026-12-20T15:00:00Z");
const item = (o: Record<string, unknown> = {}) => ({
  tipo: "RECIBO", fornecedor_documento: null, fornecedor_nome: "Posto Avenida", numero_documento: null, data_emissao: "2026-12-10", valor_total: 100, vencimento: "2026-12-28",
  parcelas: [], linha_digitavel: null, codigo_barras: null, chave_nfe: null, destinatario_documento: null, duvidosos: [], destinatario_nome: null, descricao: null, ...o,
});
const lista = (documentos: unknown[], o = {}) => ({ legivel: true, problema_imagem: null, documentos, ...o });

describe("a leitura em lista", () => {
  it("um item por lançamento, cada um conferido; o que não serve para uma conta fica de fora", () => {
    const l = sanearVarios(lista([item({ descricao: "  Diesel   S10 " }), item({ fornecedor_nome: null, valor_total: null, vencimento: null }), item({ valor_total: 42.5, destinatario_documento: "11222333000182", destinatario_nome: "Clima Total" })]), HOJE);
    expect(l.map((x) => [x.valor, x.descricao, x.destinatarioDocumento, x.destinatarioNome])).toEqual([[100, "Diesel S10", null, null], [42.5, null, null, "Clima Total"]]);
  });
  it("ilegível, vazio ou fora do formato: erro claro; no máximo 40 itens", () => {
    expect(() => sanearVarios(lista([], { legivel: false, problema_imagem: "foto escura" }), HOJE)).toThrow(/foto escura/);
    expect(() => sanearVarios(lista([]), HOJE)).toThrow(/não tem os dados/);
    expect(() => sanearVarios({ legivel: true }, HOJE)).toThrow();
    expect(sanearVarios(lista(Array.from({ length: 60 }, () => item())), HOJE)).toHaveLength(40);
  });
  it("o pedido leva o arquivo, o esquema da lista e a regra da fatura do cartão", async () => {
    const pedidos: any[] = [];
    const cliente = { beta: { messages: { create: async (p: any) => { pedidos.push(p); return { stop_reason: "end_turn", model: "m", content: [{ type: "text", text: JSON.stringify(lista([item(), item()])) }], usage: { input_tokens: 1, output_tokens: 1 } }; } } } };
    const r = await lerDocumentosComIa({ bytes: new TextEncoder().encode("%PDF-1.4"), tipo: "pdf" }, { cliente: cliente as never, hoje: HOJE });
    expect(r.leituras).toHaveLength(2);
    expect(JSON.stringify(pedidos[0])).toContain("Fatura de cartão");
    expect(PROMPT_VARIOS).toContain("total da fatura");
    expect(SCHEMA_VARIOS.properties.documentos.items.required).toContain("descricao");
  });
});

describe("a página de onde o lançamento saiu", () => {
  const CHAVE = "35261233444555000162550010000048001000048005";
  const l = (o = {}) => ({ ...leituraVazia("ia", "NFSE"), fornecedorDocumento: "11444777000161", valor: 412.9, ...o });
  it("a do texto do PDF vence a informada; sem texto, só a que existe no arquivo", () => {
    const textos = ["capa", `DANFE ${CHAVE.replace(/(\d{4})/g, "$1 ")}`, "11.444.777/0001-61 total R$ 412,90", "11.444.777/0001-61 total R$ 412,90"];
    expect(paginaDoLancamento(l({ chaveNfe: CHAVE }), 1, textos, 4)).toBe(2);
    expect(paginaDoLancamento(l(), 1, textos, 4)).toBe(3);
    expect(paginaDoLancamento(l(), 4, textos, 4)).toBe(4); // duas iguais: a informada desempata
    expect(paginaDoLancamento(l(), 2, ["", ""], 2)).toBe(2); // digitalizado
    expect([9, 0, 1.5, null, "2"].map((p) => paginaDoLancamento(l(), p, ["", ""], 2))).toEqual([null, null, null, null, null]);
    expect(paginaDoLancamento(l(), 1, [], 0)).toBeNull(); // não deu para contar as páginas
  });
  it("a 2ª via da mesma nota não é outro lançamento; duas compras iguais, sim", () => {
    expect(semSegundaVia([l({ chaveNfe: CHAVE }), l({ chaveNfe: CHAVE }), l(), l()])).toHaveLength(3);
    // As compras da fatura do cartão, todas com o boleto da fatura: ficam
    const linhaDigitavel = "23793381286000000001234567890104788310000041290";
    expect(semSegundaVia(["Diesel", "Pedágio"].map((descricao) => l({ linhaDigitavel, descricao })))).toHaveLength(2);
  });
  it("um PDF de cinco notas: a leitura disse página 1 em todas, e o texto do arquivo corrige", async () => {
    const pdf = await PDFDocument.create();
    const fonte = await pdf.embedFont(StandardFonts.Helvetica);
    const valores = [110.1, 220.2, 330.3, 440.4, 1550.5];
    for (const v of valores) pdf.addPage([595, 842]).drawText(`Emitente CNPJ 11.444.777/0001-61 Valor total R$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`, { x: 40, y: 780, size: 12, font: fonte });
    const resposta = lista(valores.map((valor_total) => item({ tipo: "NFSE", fornecedor_documento: "11444777000161", valor_total, pagina: 1 })));
    const cliente = { beta: { messages: { create: async () => ({ stop_reason: "end_turn", model: "m", content: [{ type: "text", text: JSON.stringify(resposta) }], usage: { input_tokens: 1, output_tokens: 1 } }) } } };
    const r = await lerDocumentosComIa({ bytes: new Uint8Array(await pdf.save()), tipo: "pdf" }, { cliente: cliente as never, hoje: HOJE });
    expect(r.leituras.map((x) => [x.valor, x.pagina])).toEqual(valores.map((v, i) => [v, i + 1]));
    expect(SCHEMA_VARIOS.properties.documentos.items.required).toContain("pagina");
  });
  it("a observação da conta só leva a página quando o arquivo tem mais de um lançamento", () => {
    expect([observacaoDaConta("notas.pdf", 3, true), observacaoDaConta("nota.pdf", 1, false), observacaoDaConta("nota.xml", null, true)])
      .toEqual(["Importado de notas.pdf, página 3.", "Importado de nota.pdf.", "Importado de nota.xml."]);
  });
});

describe("receita, despesa e as regras", () => {
  it("a nota da própria empresa com um dígito mal lido continua receita; a de outra empresa, despesa", () => {
    const [propria, outra] = sanearVarios(lista([item({ tipo: "NFSE", fornecedor_documento: "11.444.777/0001-60" }), item({ tipo: "NFSE", fornecedor_documento: "22.333.444/0001-00" })]), HOJE);
    expect(propria).toMatchObject({ fornecedorDocumento: null, emitenteLido: "11444777000160" });
    expect([propria, outra].map((x) => tipoSugerido(x, "11.444.777/0001-61"))).toEqual(["RECEITA", "DESPESA"]);
  });
  it("a nota da própria empresa (ou de uma filial) é receita; o cliente é quem recebeu", () => {
    const l = { ...leituraVazia("xml_nfse", "NFSE"), fornecedorDocumento: "12345678000190", destinatarioDocumento: "44555666000181", destinatarioNome: "Hospital", valor: 10 };
    expect(tipoSugerido(l, "12.345.678/0001-90")).toBe("RECEITA");
    expect(tipoSugerido(l, "98765432000110")).toBe("DESPESA");
    expect(tipoSugerido({ fornecedorDocumento: null }, "12345678000190")).toBe("DESPESA");
    expect(leituraReceitaDe(l)).toMatchObject({ clienteDocumento: "44555666000181", clienteNome: "Hospital", emitenteDocumento: "12345678000190", valor: 10 });
    expect(contraparteDaLeitura(l, "RECEITA").nome).toBe("Hospital");
  });
  it("o XML da NFS-e é lido sem custo; outro XML é recusado", () => {
    const r = lerArquivoDaFila(new TextEncoder().encode(xmlNfseNacional({ valor: "1850.00" })));
    expect(r).toMatchObject({ ok: true, leitura: { origem: "xml_nfse", tipo: "NFSE", valor: 1850, numeroDocumento: "12" } });
    expect(lerArquivoDaFila(new TextEncoder().encode("<a/>")).ok).toBe(false);
  });
  it("a regra: todas as condições, a primeira na ordem, só ligada e do mesmo tipo; sem valor lido, condição de valor não vale", () => {
    const regra = (id: string, o: Partial<Automacao>) => ({ id, tipo: "DESPESA", nome: id, texto: "", ordem: 1, ativo: true, conciliar: false, descricao: null, categoriaId: null, contraparteId: null, centroCustoId: null, condicoes: [], ...o }) as unknown as Automacao;
    const l = { ...leituraVazia("ia", "RECIBO"), fornecedorNome: "Auto Posto Sol", fornecedorDocumento: "33444555000162", valor: 200 };
    const posto = { campo: "CONTRAPARTE", operador: "CONTEM", valor: "posto" } as const, menor = { campo: "VALOR", operador: "MENOR", valor: "500" } as const;
    const regras = [regra("b", { ordem: 2, condicoes: [posto] }), regra("a", { ordem: 1, condicoes: [posto, menor] })];
    expect(automacaoDoDocumento(regras, l, "DESPESA", "")?.id).toBe("a");
    expect(automacaoDoDocumento(regras, { ...l, valor: null }, "DESPESA", "")?.id).toBe("b");
    expect(automacaoDoDocumento(regras, l, "RECEITA", "")).toBeNull();
    expect(automacaoDoDocumento([regra("c", { condicoes: [{ campo: "CONTRAPARTE", operador: "CONTEM", valor: "33.444.555/0001-62" }] })], l, "DESPESA", "")?.id).toBe("c");
    expect(automacaoDoDocumento([regra("d", { ativo: false, condicoes: [posto] }), regra("e", { condicoes: [] })], l, "DESPESA", "")).toBeNull();
  });
  it("gravar sozinha: só o inteiro, sem dúvida, aviso ou parecido", () => {
    const ok = { bloqueio: null, duplicadas: 0, avisos: 0, duvidosos: 0 };
    expect(motivoNaoGravarSozinha(ok)).toBeNull();
    for (const o of [{ bloqueio: "Falta o valor." }, { duplicadas: 1 }, { avisos: 1 }, { duvidosos: 1 }]) expect(motivoNaoGravarSozinha({ ...ok, ...o })).toBeTruthy();
  });
  it("o endereço só aceita as abas e os filtros que existem", () => {
    expect([telaDeAjuste("automacoes"), telaDeAjuste("x"), filtroTipo("BOLETO"), filtroTipo("x")]).toEqual(["automacoes", null, "BOLETO", null]);
  });
});
