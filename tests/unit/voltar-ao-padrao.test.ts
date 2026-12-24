/** "Voltar ao padrão" (22/12): os valores de fábrica das telas são os mesmos com que a empresa nasce no banco */
import { readFileSync } from "node:fs";
import path from "node:path";
import { Prisma } from "@prisma/client";
import { describe, expect, it } from "vitest";
import * as P from "@/lib/config/padroes";

const raiz = path.join(__dirname, "../..");
const doBanco = (modelo: string) => Object.fromEntries(
  Prisma.dmmf.datamodel.models.find((m) => m.name === modelo)!.fields.filter((f) => f.hasDefaultValue).map((f) => [f.name, f.default]),
);
/** As telas de preferência: cada uma tem o botão, com o mesmo nome */
const TELAS = [
  "forms/configuracoes-client", "config/horario-comercial-client", "config/fila-agenda-client", "config/impressao-os-client", "config/envio-relatorio-client", "config/ocorrencias-client", "config/retornos-config-client",
  "config/tela-inicial-client", "config/portal-config-client", "config/qr-config-client", "config/cobrancas-config", "config/regua-cobranca-config", "config/faturar-mes-config-client", "config/aprovar-pagamento-config",
  "config/despesas-reembolso-client", "config/email-config-client", "config/orcamento-padroes-client", "config/whatsapp-preferencias", "equipes/app-colaborador-client",
  "config/comissoes-client", "config/admissao-config-client", "folha/configurar-lancamento-folha",
];

describe("voltar ao padrão", () => {
  it("cada valor é o @default do banco", () => {
    const { PADRAO_AVISOS_EMAIL, PADRAO_ADMISSAO, ...empresa } = P;
    const cfg = doBanco("Configuracao"), email = doBanco("EmailConfig"), admissao = doBanco("AdmissaoConfig");
    for (const [k, v] of Object.entries(Object.assign({}, ...Object.values(empresa)) as Record<string, unknown>)) expect([k, cfg[k]]).toEqual([k, v]);
    for (const [k, v] of Object.entries(PADRAO_AVISOS_EMAIL)) expect([k, email[k]]).toEqual([k, v]);
    for (const [k, v] of Object.entries(PADRAO_ADMISSAO)) expect([k, admissao[k]]).toEqual([k, v]);
  });
  it("toda tela de preferência tem o mesmo botão, e nenhuma usa outro nome para ele", () => {
    for (const t of TELAS) {
      const src = readFileSync(path.join(raiz, "components", `${t}.tsx`), "utf8");
      expect(src, t).toContain("<VoltarAoPadrao");
      expect(src, t).not.toMatch(/>Restaurar/);
    }
  });
});
