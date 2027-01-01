/**
 * MÊS FECHADO — cobertura: todo arquivo que grava conta a pagar, a receber, baixa ou rateio passa pela trava
 * (comMesAberto / exigirMesAberto) ou está aqui, isento, com o motivo. Um ponto novo sem a trava reprova.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const RAIZ = path.resolve(__dirname, "../..");
const GRAVA = /\bconta(?:Receber|Pagar)\.(?:create|createMany|update|updateMany|delete|deleteMany|upsert)\(|\b(?:contaReceberRecebimento|pagamentoContaPagar|contaReceberRateio|contaPagarRateio)(?:Centro)?\.(?:create|createMany|update|updateMany|delete|deleteMany|upsert)\(/;
const TRAVA = /\b(?:comMesAberto|exigirMesAberto)\(/;

const ISENTOS: Record<string, string> = {
  "app/(dashboard)/financeiro/contas-pagar/page.tsx": "só marca a vencida (status), que não conta na competência",
  "app/api/contas-receber/[id]/boleto/route.ts": "só a situação do boleto; a competência é fixada antes de o vencimento mudar (fixarCompetenciaFechada)",
  "app/api/contas-receber/[id]/notificar/route.ts": "só a data do aviso ao cliente",
  "lib/compras/conciliacao-server.ts": "só a compra a que a conta da nota pertence; competência, valor e vencimento não mudam",
  "lib/importacoes/vincular-server.ts": "só o código de barras do boleto e a forma de pagamento; o valor passa por executarLotePagar, que tem a trava",
  "lib/financeiro/comprovantes-server.ts": "só a página do comprovante; a baixa passa por registrarPagamentoPagar, que tem a trava",
  "lib/importacao/receitas-server.ts": "a receita nasce, é estornada e excluída pelas funções que têm a trava; aqui, só a ligação com o contrato",
  "lib/faturamento/boleto-sem-nota-server.ts": "só libera a cobrança (Previsto para A receber) e a devolve, como a nota autorizada faz; competência, valor e vencimento não mudam",
  "lib/financeiro/aprovacao-pagamento-server.ts": "só a aprovação do pagamento; competência, valor e vencimento da conta não mudam",
  "lib/financeiro/boleto-conferir-server.ts": "só os códigos e a situação do boleto; o que o banco recebeu sempre entra",
  "lib/financeiro/boleto-pedido-server.ts": "só o pedido ao banco, os códigos e a situação do boleto; competência, valor e vencimento da conta não mudam",
  "lib/financeiro/boleto-server.ts": "emissão do boleto: códigos e vencimento; a rota fixa a competência antes",
  "lib/financeiro/cobrar-por-email-server.ts": "só a data da cobrança por e-mail",
  "lib/financeiro/encerrar-conta-server.ts": "troca só a conta bancária das contas em aberto; competência, valor e categoria não mudam",
  "lib/financeiro/extrato-lote-server.ts": "troca só a conta bancária; as baixas passam por registrarRecebimento e registrarPagamentoPagar, que têm a trava",
  "lib/financeiro/inadimplentes-server.ts": "só a data do aviso ao cliente",
  "lib/financeiro/rateio-pagar-server.ts": "grava as linhas dentro da gravação da conta, que já está na trava",
  "lib/financeiro/rateio-receber-server.ts": "grava as linhas dentro da gravação da conta, que já está na trava",
};

const arquivos = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "app", "lib"], { cwd: RAIZ, encoding: "utf8", maxBuffer: 1 << 26 })
  .split("\n").filter((f) => /\.tsx?$/.test(f) && fs.existsSync(path.join(RAIZ, f)));
const fonte = (f: string) => fs.readFileSync(path.join(RAIZ, f), "utf8");
const gravam = arquivos.filter((f) => GRAVA.test(fonte(f)));

describe("mês fechado: todo ponto que grava conta passa pela trava", () => {
  it("acha os pontos conhecidos (o padrão da busca funciona)", () => {
    for (const f of ["lib/financeiro/parcelas-server.ts", "lib/financeiro/lote-server.ts", "lib/financeiro-server.ts", "app/api/contas-pagar/route.ts"]) expect(gravam).toContain(f);
    expect(gravam.length).toBeGreaterThan(35);
  });

  it("quem grava usa a trava ou está isento, com o motivo", () => {
    expect(gravam.filter((f) => !TRAVA.test(fonte(f)) && !ISENTOS[f])).toEqual([]);
  });

  it("a lista de isentos não guarda arquivo que já não grava ou que ganhou a trava", () => {
    expect(Object.keys(ISENTOS).filter((f) => !gravam.includes(f) || TRAVA.test(fonte(f)))).toEqual([]);
  });

  it("ninguém grava conta por SQL direto", () => {
    expect(arquivos.filter((f) => /(?:UPDATE|INSERT INTO|DELETE FROM)\s+"?contas_(?:pagar|receber)/i.test(fonte(f)))).toEqual([]);
  });
});
