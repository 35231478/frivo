/** IMPORTAÇÕES (auditoria de 23/12): as regras puras dos lançamentos de um arquivo e a conferência da leitura em lista */
import { describe, expect, it } from "vitest";
import { leituraVazia } from "@/lib/financeiro/documento-despesa";
import { automacaoDoDocumento, contraparteDaLeitura, filtroTipo, leituraReceitaDe, lerArquivoDaFila, motivoNaoGravarSozinha, telaDeAjuste, tipoSugerido } from "@/lib/importacoes/lancamentos";
import { PROMPT_VARIOS, SCHEMA_VARIOS, lerDocumentosComIa, sanearVarios } from "@/lib/financeiro/documentos-varios-ia";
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

describe("receita, despesa e as regras", () => {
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
