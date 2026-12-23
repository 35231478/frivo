/**
 * Catraca da guarda da conciliação bancária (lib/financeiro/conciliacao-guarda.ts): todo arquivo que grava estorno,
 * cancelamento, exclusão, perda ou renegociação numa conta, baixa ou transferência (ou apaga uma delas) passa pela
 * guarda — ou está nesta lista com o motivo de não precisar (só mexe no que não tem dinheiro, ou chama um caminho que
 * já passa pela guarda). Arquivo novo que grava isso sem a guarda faz este teste falhar: decida e anote aqui.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const RAIZ = path.resolve(__dirname, "../..");
const MODELOS = "(contaReceber|contaPagar|contaReceberRecebimento|pagamentoContaPagar|transferenciaConta)";
const GRAVA = [
  // update com status que encerra, estorno, exclusão lógica ou perda
  new RegExp(`\\b${MODELOS}\\.update(Many)?\\(\\s*\\{[\\s\\S]{0,500}?data:\\s*\\{[^}]*?\\b(status:\\s*"(CANCELADO|PERDA|RENEGOCIADO)"|estornadoEm:\\s*(?!null\\b)[\\w.(]|excluidaEm:\\s*(?!null\\b)[\\w.(]|perdaEm:\\s*(?!null\\b)[\\w.(])`),
  // exclusão física
  new RegExp(`\\b(${MODELOS.slice(1, -1)}|extratoItem)\\.delete(Many)?\\(`),
];

/** Os que gravam sem a guarda, e por quê */
const SEM_GUARDA: Record<string, string> = {
  "lib/compras/recebimento-server.ts": "desfazer a compra recusa antes a conta com pagamento (valorPago > 0); a devolução só cancela a parcela zerada sem pagamento",
  "lib/desempenho/fechamento-server.ts": "reabrir o fechamento cancela só as contas sem pagamento (valorPago: 0)",
  "lib/execucao/desfazer-despesa-server.ts": "estorna pelo estornarPagamentoPagar (com a guarda) antes de cancelar; o ErroConta volta para a tela",
  "lib/financeiro-server.ts": "cancela só previsões (PREVISTO, sem medição) e as contas da medição que o chamador já conferiu sem dinheiro",
  "lib/financeiro/conta-pagar-recorrencia-server.ts": "cancela só ocorrências em aberto sem pagamento (PENDENTE/VENCIDO, valorPago: 0); apaga só a conta que acabou de nascer",
  "lib/financeiro/parcelas-server.ts": "cancelarParcelas: quem chama já recusou parcela com dinheiro ou boleto",
  "lib/financeiro/recorrencia-receber-server.ts": "cancela só as próximas em aberto (valorRecebido: 0)",
  "lib/importacao/despesas-server.ts": "estorna pelo estornarPagamentoPagar (com a guarda) antes de cancelar",
  "lib/inativacao-server.ts": "cancela só previsões do orçamento (PREVISTO, sem medição nem boleto)",
  "lib/nfse/cancelamento-server.ts": "o cancelamento da nota só cancela a conta em aberto, sem recebimento e sem boleto (valorRecebido: 0 no próprio UPDATE)",
  "lib/projetos/conta-prevista-server.ts": "o plano da obra recusa antes a linha com recebimento, boleto ou nota (motivoContaTravada)",
  "lib/reembolso/servidor.ts": "a conta do reembolso só é refeita em aberto, sem pagamento",
};

function arquivos(dir: string): string[] {
  return fs.readdirSync(path.join(RAIZ, dir), { withFileTypes: true }).flatMap((f) => {
    const rel = `${dir}/${f.name}`;
    return f.isDirectory() ? arquivos(rel) : /\.tsx?$/.test(f.name) ? [rel] : [];
  });
}

describe("guarda da conciliação: cobertura", () => {
  const gravam = [...arquivos("lib"), ...arquivos("app/api")]
    .filter((f) => !f.endsWith("conciliacao-guarda.ts"))
    .map((f) => ({ f, s: fs.readFileSync(path.join(RAIZ, f), "utf8") }))
    .filter(({ s }) => GRAVA.some((r) => r.test(s)));

  it("acha os caminhos que estornam, cancelam ou excluem (o detector não quebrou)", () => {
    const nomes = gravam.map((g) => g.f);
    for (const f of ["lib/financeiro/perda-estorno-server.ts", "lib/financeiro/pagamento-pagar-server.ts", "lib/financeiro/transferencias-server.ts", "app/api/contas-pagar/[id]/route.ts"])
      expect(nomes).toContain(f);
  });

  it("cada um passa pela guarda ou diz por que não precisa", () => {
    const soltos = gravam.filter(({ f, s }) => !s.includes("@/lib/financeiro/conciliacao-guarda") && !SEM_GUARDA[f]).map((g) => g.f);
    expect(soltos).toEqual([]);
  });

  it("a lista de exceções não guarda arquivo que já não grava (ou que já usa a guarda)", () => {
    const porNome = new Map(gravam.map((g) => [g.f, g.s]));
    const velhos = Object.keys(SEM_GUARDA).filter((f) => !porNome.has(f) || porNome.get(f)!.includes("@/lib/financeiro/conciliacao-guarda"));
    expect(velhos).toEqual([]);
  });

  it("as rotas de estorno levam o pedido de desfazer só para quem tem o fluxo de caixa e Conciliar extrato (PR5)", () => {
    const receber = fs.readFileSync(path.join(RAIZ, "app/api/contas-receber/[id]/recebimentos/estornar/route.ts"), "utf8");
    expect(receber).toMatch(/desfazerConciliacao: corpo\.data\.desfazerConciliacao && podeDesfazer/);
    expect(receber).toMatch(/podeDesfazer = podeConciliar\(guard\.session\.user!\.permissoes, guard\.session\.user!\.role\)/);
    const pagar = fs.readFileSync(path.join(RAIZ, "app/api/contas-pagar/[id]/pagamentos/estornar/route.ts"), "utf8");
    expect(pagar).toMatch(/exigirPermissao\("financeiro", "fluxoCaixa"\)/);
    expect(pagar).toMatch(/podeDesfazer = podeConciliar\(/);
    expect(pagar).toMatch(/desfazerConciliacao: corpo\.data\.desfazerConciliacao && podeDesfazer/);
  });

  it("linha do extrato do banco não se apaga (só arquiva e restaura)", () => {
    const apagam = [...arquivos("lib"), ...arquivos("app/api")]
      .filter((f) => /\bextratoItem\.delete(Many)?\(/.test(fs.readFileSync(path.join(RAIZ, f), "utf8")));
    expect(apagam).toEqual([]);
  });
});
