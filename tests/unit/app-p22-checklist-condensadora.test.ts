/**
 * P-22 (g3-06) — o checklist de fábrica da Condensadora (sem banco):
 *  - os itens: os mesmos textos e opções dos tipos de fábrica (itens-base) e três da unidade externa; as medições como
 *    número + unidade (psi, A), sem campo novo; nenhum pede foto ou observação;
 *  - os 8 tipos das etapas 1 e 2 não mudam (os SQLs deles continuam batendo); o "Usar checklist sugerido" do escritório
 *    continua como está (pedido à parte);
 *  - o SQL próprio (prisma/sql/2027-05-06_app_checklist_condensadora.sql) traz os mesmos itens, na mesma ordem, e só
 *    acrescenta (sem UPDATE, DELETE, DROP, ALTER).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ITENS_BASE, TIPOS_DE_FABRICA, TIPOS_PADRAO, TIPO_PADRAO_CONDENSADORA, checklistSugerido } from "@/lib/checklist/padrao";
import { grandezaDoItem } from "@/lib/checklist/faixas";

const ARQUIVO = path.resolve(__dirname, "../../prisma/sql/2027-05-06_app_checklist_condensadora.sql");

describe("o checklist de fábrica da Condensadora", () => {
  const itens = TIPO_PADRAO_CONDENSADORA.itens;

  it("a chave do enum e o nome do tipo; 13 itens, na ordem", () => {
    expect([TIPO_PADRAO_CONDENSADORA.chave, TIPO_PADRAO_CONDENSADORA.nome]).toEqual(["CONDENSADORA", "Condensadora"]);
    expect(itens.map((i) => (i.tipoResposta === "MEDICAO" ? `${i.texto} (${i.unidade})` : i.texto))).toEqual([
      "Limpeza da serpentina condensadora",
      "Motor do ventilador e hélice (estado, folga e fixação)",
      "Gabinete e dreno da unidade externa (estado, corrosão e escoamento)",
      "Fixação e estrutura (suportes, base e parafusos)",
      "Ruídos e vibrações anormais",
      "Conexões elétricas, contatora e capacitor: aperto e estado",
      "Carga de fluido refrigerante e verificação de vazamentos",
      "Pressão de sucção (psi)",
      "Pressão de descarga (psi)",
      "Corrente do compressor (A)",
      "Corrente dos ventiladores (A)",
      "Estado do isolamento térmico das tubulações",
      "Teste de funcionamento (liga/desliga, termostato e controle)",
    ]);
  });

  it("o formato dos outros tipos: só os campos de sempre; as medições iguais às dos itens-base (com a grandeza pelo texto)", () => {
    for (const i of itens) expect(Object.keys(i).every((k) => ["texto", "tipoResposta", "unidade", "pedirFoto", "pedirObservacao"].includes(k))).toBe(true);
    const medicoes = itens.filter((i) => i.tipoResposta === "MEDICAO");
    for (const m of medicoes) expect(ITENS_BASE).toContainEqual(m);
    expect(medicoes.map((m) => grandezaDoItem({ texto: m.texto, tipoResposta: "MEDICAO" }))).toEqual(
      ITENS_BASE.filter((b) => medicoes.some((m) => m.texto === b.texto)).map((b) => grandezaDoItem({ texto: b.texto, tipoResposta: "MEDICAO" })),
    );
    // a mesma obrigatoriedade dos outros tipos: nenhum item com foto ou observação a mais (o "Atenção" já pede as duas)
    expect(itens.filter((i) => i.pedirFoto || i.pedirObservacao)).toEqual([]);
    // os itens comuns têm o mesmo texto dos outros tipos de fábrica; o do fluido saiu com o texto que rodou em produção
    // (fluido refrigerante, o vocabulário do sistema), e o dos outros tipos ficou como já está gravado
    const textosBase = new Set(ITENS_BASE.map((i) => i.texto));
    expect(itens.filter((i) => !textosBase.has(i.texto)).map((i) => i.texto)).toEqual([
      "Motor do ventilador e hélice (estado, folga e fixação)",
      "Gabinete e dreno da unidade externa (estado, corrosão e escoamento)",
      "Conexões elétricas, contatora e capacitor: aperto e estado",
      "Carga de fluido refrigerante e verificação de vazamentos",
    ]);
    expect(textosBase.has("Carga de gás refrigerante e verificação de vazamentos")).toBe(true);
    // nada de evaporadora nem de filtro (é a unidade externa)
    expect(itens.some((i) => /evaporadora|filtros|insuflamento|retorno/i.test(i.texto))).toBe(false);
  });

  it("os 8 tipos das etapas 1 e 2 não mudam; a lista de fábrica é os 8 e a Condensadora; o sugerido do escritório fica como está", () => {
    expect(TIPOS_PADRAO.map((t) => t.chave)).toEqual(["AR_CONDICIONADO_SPLIT", "PISO_TETO", "CASSETE", "VRF", "CHILLER", "SELF_CONTAINED", "FANCOIL", "CAMARA_FRIA"]);
    expect(TIPOS_DE_FABRICA.map((t) => t.chave)).toEqual([...TIPOS_PADRAO.map((t) => t.chave), "CONDENSADORA"]);
    expect(checklistSugerido("CONDENSADORA")).toBe(ITENS_BASE);
  });
});

describe("o SQL da Condensadora (leitura do arquivo)", () => {
  const texto = readFileSync(ARQUIVO, "utf8");
  const corpo = texto.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");

  it("dentro de BEGIN/COMMIT; só INSERT (nada de UPDATE, DELETE, DROP, TRUNCATE, ALTER ou enum)", () => {
    expect(corpo).toMatch(/^\s*BEGIN;/m);
    expect(corpo).toMatch(/^\s*COMMIT;/m);
    // (o "ON COMMIT DROP" é da tabela temporária dos itens, que some no fim da transação, não comando)
    expect(corpo.match(/ON COMMIT DROP/g)).toHaveLength(1);
    expect(corpo).toMatch(/CREATE TEMP TABLE "_itens_condensadora" .* ON COMMIT DROP;/);
    expect(corpo.replace(/ON COMMIT DROP/g, "")).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|ALTER|CREATE TYPE|RENAME)\b/i);
    expect(corpo.match(/INSERT INTO "tipos_equipamento_custom"/g)).toHaveLength(1);
    expect(corpo.match(/INSERT INTO "checklist_tipo_itens"/g)).toHaveLength(1);
    // idempotente: cada INSERT só para quem não tem
    expect(corpo.match(/WHERE NOT EXISTS|AND NOT EXISTS/g)).toHaveLength(2);
  });

  it("os itens do SQL são os do código, item a item (texto, resposta, unidade, foto, observação, ordem)", () => {
    const linhas = [...corpo.matchAll(/^\s*\((\d+), '([^']+)', '(OK_ATENCAO_NA|MEDICAO)', (NULL|'[^']*'), (true|false), (true|false)\)[,;]$/gm)]
      .map((m) => ({ ordem: Number(m[1]), texto: m[2], tipoResposta: m[3], unidade: m[4] === "NULL" ? null : m[4].slice(1, -1), pedirFoto: m[5] === "true", pedirObservacao: m[6] === "true" }));
    expect(linhas).toEqual(TIPO_PADRAO_CONDENSADORA.itens.map((i, k) => ({
      ordem: k + 1, texto: i.texto, tipoResposta: i.tipoResposta ?? "OK_ATENCAO_NA", unidade: i.unidade ?? null, pedirFoto: !!i.pedirFoto, pedirObservacao: !!i.pedirObservacao,
    })));
  });
});
