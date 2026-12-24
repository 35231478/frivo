/**
 * Extrato › Ações da linha, paridade com o Conta Azul (docs/financeiro/paridade-demais-telas.md, Parte 1):
 *  - a ordem do CA (Editar, Desfazer conciliação, Ver comprovante, Ver detalhes, Clonar, Excluir) e quando cada uma
 *    aparece; o endereço de cada uma, no fluxo que já existe;
 *  - a regra do lançamento conciliado: só a descrição (e os anexos, pela rota deles);
 *  - o comprovante gravado como arquivo embutido abre no navegador, sem tipo perigoso.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { acoesDaLinha, enderecosDaLinha, motivoNaoExclui } from "@/lib/financeiro/extrato-acoes";
import { MSG_CONCILIADO, motivoEdicaoConciliada, soCamposLivres } from "@/lib/financeiro/lancamento-conciliado";
import { arquivoDeDataUrl } from "@/lib/financeiro/comprovante";

const RAIZ = path.resolve(__dirname, "../..");
const ler = (f: string) => readFileSync(path.join(RAIZ, f), "utf8");
const tudo = { receber: true, pagar: true };

describe("as ações da linha, na ordem do Conta Azul", () => {
  it("conciliada com comprovante: as seis", () => {
    expect(acoesDaLinha("p-pg1", tudo, { conciliada: true, comprovante: true }))
      .toEqual(["editar", "desfazer", "comprovante", "detalhes", "clonar", "excluir"]);
  });
  it("Desfazer só na conciliada; Ver comprovante só no pagamento que tem comprovante", () => {
    expect(acoesDaLinha("r-rc1", tudo, { conciliada: true, comprovante: true })).toEqual(["editar", "desfazer", "detalhes", "clonar", "excluir"]);
    expect(acoesDaLinha("ap-1", tudo, { comprovante: true })).toEqual(["editar", "detalhes", "clonar", "excluir"]);
    expect(acoesDaLinha("p-pg1", tudo, {})).toEqual(["editar", "detalhes", "clonar", "excluir"]);
  });
  it("sem a permissão da lista, nada; transferência e saldo inicial têm o menu deles", () => {
    expect(acoesDaLinha("p-pg1", { receber: true, pagar: false }, { conciliada: true })).toEqual([]);
    expect(acoesDaLinha("ts-t1", tudo, { conciliada: true })).toEqual([]);
    expect(acoesDaLinha("si-c1", tudo)).toEqual([]);
  });
  it("Excluir: só o que está em aberto; o pago, o recebido e o conciliado dizem o que fazer antes", () => {
    expect([motivoNaoExclui("ap-1"), motivoNaoExclui("ar-1")]).toEqual([null, null]);
    expect(motivoNaoExclui("p-1")).toBe("Despesa paga: estorne o pagamento antes.");
    expect(motivoNaoExclui("r-1")).toBe("Receita recebida: estorne o recebimento antes.");
    expect(motivoNaoExclui("p-1", true)).toBe("Conciliado com o extrato do banco: use Desfazer conciliação.");
  });
  it("cada ação leva ao fluxo que já existe", () => {
    expect(enderecosDaLinha({ lista: "pagar", id: "cp1" }, "p-pg1")).toEqual({
      detalhes: "/financeiro/contas-pagar/cp1", editar: "/financeiro/contas-pagar/cp1/editar",
      clonar: "/financeiro/contas-pagar/nova?clonar=cp1", comprovante: "/api/financeiro/extrato/comprovante?pagamento=pg1",
    });
    expect(enderecosDaLinha({ lista: "receber", id: "cr1" }, "ar-cr1")).toEqual({
      detalhes: "/financeiro/contas-receber?conta=cr1", editar: "/financeiro/contas-receber?conta=cr1",
      clonar: "/financeiro/contas-receber/nova?clonar=cr1", comprovante: null,
    });
  });
  it("a tela liga cada item (e o Editar da conciliada abre a tela cheia com o aviso)", () => {
    const v = ler("components/financeiro/extrato-view.tsx");
    for (const t of ["Editar lançamento", "Desfazer conciliação", "Ver comprovante", "Ver detalhes do lançamento", "Clonar lançamento", "Excluir lançamento"]) expect(v).toContain(t);
    expect(v).toMatch(/l\.conciliada\s*\?\s*setConciliado\(/);
    const j = ler("components/financeiro/editar-lancamento-conciliado.tsx");
    expect(j).toContain("Desfazer a conciliação");
    expect(j).toContain("soDescricao: true");
    expect(ler("components/financeiro/detalhe/blocos-informar.tsx")).toContain("antes: { descricao: d.descricao }");
  });
});

describe("lançamento conciliado: só a descrição e os anexos", () => {
  it("só a descrição passa", () => {
    expect(soCamposLivres({ descricao: "Aluguel de dezembro" })).toBe(true);
    expect(soCamposLivres({ descricao: "x", valorTotal: 10 })).toBe(false);
    expect(soCamposLivres({ descricao: "x", valorTotal: undefined })).toBe(true);
    expect(soCamposLivres({})).toBe(false);
  });
  it("conciliado recusa o resto com a mensagem; sem conciliação, nada muda", () => {
    expect(motivoEdicaoConciliada(true, { valorTotal: 10 })).toBe(MSG_CONCILIADO);
    expect(motivoEdicaoConciliada(true, { descricao: "x" })).toBeNull();
    expect(motivoEdicaoConciliada(false, { valorTotal: 10 })).toBeNull();
  });
  it("as rotas de editar receita e despesa conferem a regra no servidor", () => {
    expect(ler("app/api/contas-pagar/[id]/route.ts")).toMatch(/motivoEdicaoConciliada\(conciliada, d\)/);
    expect(ler("app/api/contas-receber/[id]/route.ts")).toMatch(/motivoEdicaoConciliada\(await contaConciliada\(empresaId, "receber", id\), d\)/);
  });
});

describe("o comprovante embutido", () => {
  it("PDF e imagem abrem com o tipo deles; o resto vai como arquivo genérico", () => {
    const pdf = arquivoDeDataUrl(`data:application/pdf;base64,${Buffer.from("%PDF-1.4").toString("base64")}`);
    expect(pdf?.tipo).toBe("application/pdf");
    expect(pdf?.bytes.toString()).toBe("%PDF-1.4");
    expect(arquivoDeDataUrl(`data:text/html;base64,${Buffer.from("<script>").toString("base64")}`)?.tipo).toBe("application/octet-stream");
  });
  it("o que não é arquivo embutido, ou vazio, não abre", () => {
    expect(arquivoDeDataUrl("https://exemplo/arquivo.pdf")).toBeNull();
    expect(arquivoDeDataUrl("data:application/pdf;base64,")).toBeNull();
  });
});
