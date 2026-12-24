/**
 * O Itaú entra sem mudar o Inter (em uso real): os arquivos da emissão, da conferência, do aviso e da gaveta do Inter
 * são os mesmos, byte a byte, de antes da frente do Itaú. O comportamento do Inter é provado pela regressão
 * (tests/unit/boletos-regressao-inter-pg.test.ts: emitir, PDF, link público, cancelar, baixa por aviso e pela
 * sincronização, lote); este teste trava os arquivos. Se um deles mudar DE PROPÓSITO numa frente do Inter, atualize o
 * hash aqui no mesmo PR e rode a regressão do Inter.
 */
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

const RAIZ = path.resolve(__dirname, "../..");
const INTER: Record<string, string> = {
  "lib/inter-api.ts": "3228d91e782d4e1da1082730616cd821c7e39f340045923702a238f1de6dfde2",
  "lib/bancos/inter.ts": "0bf078acdf99b4c3a33a41201fe2b228c8bc403342cfd0d9daa8784da07e8ea0",
  "lib/financeiro/inter-cobranca.ts": "9038c08dddbfb4f31ab3746a49cc91878e522cb6bf6b0067e707b3864ecce34d",
  "lib/financeiro/boleto-situacao.ts": "658034540864b8e4910f10c43204192584632423eb361df2c430015919c85d68",
  // Configurações do financeiro: ligar sem credencial, certificado ou chave é recusado e diz o que falta (como no Itaú)
  "app/api/integracoes/inter/route.ts": "cc1635d976a23fbbcf25f78d9be18761d47ecc3f6b3aa776d048303b91c63ebd",
  "app/api/webhooks/inter/route.ts": "8c4fed9e3930a858a133656e043ed3e5c1370d357e61d6010d613c247c6134ad",
  "app/api/inter/sincronizar/route.ts": "a66fa3229f8d459819fecbfd4173000e3558798ad28b12e6a97f0d591697b2c1",
  // Linguagem (6, #1354): só o texto da dica das credenciais ficou mais curto (o guia de linguagem); nada da lógica
  // Proteção da emissão: entraram duas linhas (o import e a seção do teste e das chaves); o resto da gaveta é o mesmo
  // Configurações do financeiro: o ambiente se chama Teste, como no Itaú (só o texto)
  "components/config/bancos/gaveta-inter.tsx": "a86933ecbf7857df76f48d1d3f931b659a4c8f91c54ea2c0f0a900d34b8f2189",
};

describe("Itaú sem mexer no Inter", () => {
  it("os arquivos do Inter são os mesmos, byte a byte", () => {
    const atual = Object.fromEntries(Object.keys(INTER).map((f) => [f, createHash("sha256").update(readFileSync(path.join(RAIZ, f))).digest("hex")]));
    expect(atual).toEqual(INTER);
  });

  it("o código do Itaú fica em arquivos próprios e não importa nada do cliente da API do Inter além do texto de erro de rede", () => {
    for (const f of ["lib/bancos/itau.ts", "lib/bancos/itau-api.ts", "lib/bancos/itau-regras.ts", "lib/bancos/itau-simulado.ts", "lib/bancos/itau-certificado.ts", "lib/bancos/itau-pdf.ts"]) {
      const src = readFileSync(path.join(RAIZ, f), "utf8");
      expect(src, f).not.toMatch(/from "@\/lib\/inter-api"|from "@\/lib\/bancos\/inter"/);
    }
  });

  it("o banco simulado só responde pelo Itaú: o cliente da API do Inter nunca passa por ele", () => {
    expect(readFileSync(path.join(RAIZ, "lib/inter-api.ts"), "utf8")).not.toMatch(/simulad/i);
  });
});
