/**
 * Frivo IA, "Fechar a OS falando": os campos do cartão, com os nomes e na ordem da ficha da OS e da Nova receita
 * (components/ia/formulario-fechar-os e cobranca-fechar-os), e as respostas do formulário por extenso.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { FormularioFecharOs } from "@/components/ia/formulario-fechar-os";
import { textoDaResposta } from "@/components/ia/formularios-fechar-os";
import type { FormularioFechar, PassoFechar } from "@/lib/ia/fechar-os";
import type { PerguntaDoFormulario } from "@/lib/os/ficha/formularios-field";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/frivo-ia", useSearchParams: () => new URLSearchParams() }));

const passo = (p: PassoFechar, marcado = true) => ({ passo: p, situacao: "pronto" as const, marcado, linhas: [], falta: [], precisa: p === "faturar" ? ["concluir" as const] : [] });
const base = (x: Partial<FormularioFechar> = {}): FormularioFechar => ({
  os: { numero: "OS-1284", cliente: "Restaurante Sabor da Terra", id: "os1", local: "Loja Centro", prazo: "2027-01-05", tipo: "Corretiva", descricao: "Split sem gelar" },
  passos: [passo("concluir"), passo("faturar")], materiais: [], valorBase: 350, vencimento: "2027-01-31", parcelas: 1,
  cobranca: { dataCompetencia: "2026-12-31", categoriaId: "k1", formaPagamento: "PIX", contaBancariaId: "b1" }, contatos: [], ...x,
});
const html = (f: FormularioFechar) => renderToStaticMarkup(createElement(FormularioFecharOs, { valor: f, onChange: () => {}, travado: false })).replace(/\u00a0/g, " ");
const texto = (h: string) => h.replace(/<option[\s\S]*?<\/option>/g, "").replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
/** Os rótulos na ordem em que aparecem */
const naOrdem = (h: string, rotulos: string[]) => { const t = texto(h); return rotulos.map((r) => t.indexOf(`|${r}`)); };
const crescente = (l: number[]) => l.every((v, i) => v >= 0 && (!i || v > l[i - 1]));

describe("Os campos do cartão", () => {
  it("dados da OS na ordem da ficha; o que a OS não tem não aparece", () => {
    const h = html(base()), ordem = naOrdem(h, ["Cliente", "Local", "Prazo", "Tipo de OS", "Descrição"]);
    expect(crescente(ordem), texto(h)).toBe(true);
    expect(texto(h)).toContain("|Prazo|05/01/2027|");
    expect(texto(html(base({ os: { numero: "OS-1", cliente: "Sabor" } })))).not.toMatch(/Local|Prazo|Tipo de OS|Descrição/);
  });
  it("cobrança na ordem da Nova receita", () => {
    const h = html(base());
    expect(crescente(naOrdem(h, ["Data de competência", "Valor", "Categoria", "Parcelamento", "Vencimento", "Forma de pagamento", "Conta de recebimento"])), texto(h)).toBe(true);
    expect(texto(h)).toContain("R$ 350,00");
    expect(h).toMatch(/<option value="1" selected="">À vista<\/option><option value="2">2x<\/option>/);
    expect(h).not.toContain("data-plano-fechar");
  });
  it("parcelado: 1º vencimento, o valor das parcelas e a última data", () => {
    const h = html(base({ parcelas: 3 }));
    expect(texto(h)).toContain("|1º vencimento");
    expect(texto(h)).toContain("1ª parcela de R$ 116,68, demais de R$ 116,66. Última em 31/03/2027.");
    expect(texto(html(base({ parcelas: 2 })))).toContain("2 parcelas de R$ 175,00. Última em 28/02/2027.");
  });
  it("sem Contas a receber no perfil, só valor, parcelamento e vencimento; passo desmarcado, só o total", () => {
    const h = texto(html(base({ cobranca: null })));
    expect(h).toMatch(/Parcelamento/);
    expect(h).not.toMatch(/Categoria|competência|Forma de pagamento|Conta de recebimento/);
    const f = base(), fora = html({ ...f, passos: [f.passos[0], { ...f.passos[1], marcado: false }] });
    expect(fora).not.toContain("data-cobranca-fechar");
    expect(fora.match(/data-valor-fatura/g)).toHaveLength(1);
  });
});

describe("A resposta do formulário", () => {
  const p = (x: Partial<PerguntaDoFormulario>): PerguntaDoFormulario => ({ id: "p", texto: "x", resposta: null, opcoes: null, observacao: null, fotos: [], alerta: false, arquivo: null, ...x });
  it.each([
    [{ resposta: "Concluído" }, "Concluído"], [{ resposta: "OK", observacao: "Filtro trocado", fotos: ["1", "2"] }, "OK · Filtro trocado · 2 fotos"], [{ arquivo: "a" }, "Arquivo anexado"], [{ fotos: ["1"] }, "1 foto"], [{}, "Sem resposta"],
  ])("%o", (x, certo) => expect(textoDaResposta(p(x))).toBe(certo));
});
