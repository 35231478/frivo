/**
 * P-22 (g3-06), o checklist de fábrica da Condensadora: o SQL de produção
 * (prisma/sql/2027-05-06_app_checklist_condensadora.sql) rodado de verdade num PostgreSQL descartável, com empresas
 * em situações diferentes:
 *  - e1 (como a Termofrio): os tipos de fábrica, sem nenhum tipo de condensadora: ganha o tipo "Condensadora" e os 13
 *    itens;
 *  - e2: dois tipos personalizados "Condensadora" (sem chave), sem itens, um com equipamento: os dois ganham os itens;
 *    nenhum tipo novo;
 *  - e3: o tipo CONDENSADORA com checklist próprio: nada muda;
 *  - e4: um personalizado " condensadora." inativo, com um item inativo: nada muda (já tem item); nenhum tipo novo;
 *  - e5: o tipo CONDENSADORA vazio e um personalizado "Condensadora" com itens: só o vazio ganha os itens;
 *  - e6: só um "Condensadora Daikin" (outro nome): ganha o tipo de fábrica; o dela não muda.
 * Idempotente: roda duas vezes; o que o escritório mudou entre as rodadas (texto, item desligado, item apagado) não é
 * desfeito; a empresa criada entre as rodadas ganha o tipo na segunda. Nenhuma linha que já existia muda. O resultado é
 * o que o Prisma espera (migrate diff vazio).
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/sql-app-checklist-condensadora --maxWorkers=1
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { TIPO_PADRAO_CONDENSADORA } from "@/lib/checklist/padrao";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-05-06_app_checklist_condensadora.sql");
const SCHEMA = `teste_sql_condensadora_${process.pid}`;
/** Colunas que SQLs posteriores a este acrescentarem (o migrate diff as ignora). Hoje: nenhuma (este SQL não cria coluna). */
const DEPOIS = null as RegExp | null;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);

/** Retrato das linhas que já existiam antes da primeira rodada (todas as colunas), para comparar depois. */
const RETRATO_TIPOS = `SELECT string_agg(t::text, E'\\n' ORDER BY id) FROM tipos_equipamento_custom t WHERE id IN (SELECT id FROM _antes_tipos)`;
const RETRATO_ITENS = `SELECT string_agg(i::text, E'\\n' ORDER BY id) FROM checklist_tipo_itens i WHERE id IN (SELECT id FROM _antes_itens)`;
const RETRATO_EQUIP = `SELECT string_agg(e::text, E'\\n' ORDER BY id) FROM equipamentos e`;
const itensDo = (tipoId: string) => sql(`SELECT string_agg(ordem || '|' || texto || '|' || tipo_resposta || '|' || coalesce(unidade, '-') || '|' || pedir_foto || '|' || pedir_observacao || '|' || ativo || '|' || coalesce(modelo_id, '-') || '|' || coalesce(grandeza, '-'), E'\\n' ORDER BY ordem) FROM checklist_tipo_itens WHERE tipo_equipamento_id = '${tipoId}'`);
const DE_FABRICA = TIPO_PADRAO_CONDENSADORA.itens
  .map((i, k) => `${k + 1}|${i.texto}|${i.tipoResposta ?? "OK_ATENCAO_NA"}|${i.unidade ?? "-"}|${!!i.pedirFoto}|${!!i.pedirObservacao}|true|-|-`)
  .join("\n");

describe.skipIf(!URL)("SQL de produção do checklist da Condensadora (PostgreSQL real)", () => {
  let antes: { tipos: string; itens: string; equip: string };
  let primeira: { tipos: string; itens: string };

  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    const empresa = (id: string, n: number) => `INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('${id}', 'Empresa ${id} (fictícia)', '45.723.174/000${n}-00', '${id}@ficticio.test', now());`;
    const item = (id: string, emp: string, tipo: string, texto: string, ordem: number, ativo = true) =>
      `INSERT INTO checklist_tipo_itens (id, empresa_id, tipo_equipamento_id, texto, ordem, ativo, atualizado_em) VALUES ('${id}', '${emp}', '${tipo}', '${texto}', ${ordem}, ${ativo}, now());`;
    sql(`
      ${[1, 2, 3, 4, 5, 6].map((n) => empresa(`e${n}`, n)).join("\n")}
      INSERT INTO tipos_equipamento_custom (id, empresa_id, nome, chave_enum) VALUES
        ('e1-split', 'e1', 'Split Hi-Wall (parede)', 'AR_CONDICIONADO_SPLIT'),
        ('e1-chiller', 'e1', 'Chiller', 'CHILLER'),
        ('e2-cond-a', 'e2', 'Condensadora', NULL),
        ('e2-cond-b', 'e2', 'CONDENSADORA', NULL),
        ('e3-cond', 'e3', 'Condensadoras do cliente', 'CONDENSADORA'),
        ('e5-cond', 'e5', 'Condensadora', 'CONDENSADORA'),
        ('e5-pers', 'e5', 'Condensadora', NULL),
        ('e6-daikin', 'e6', 'Condensadora Daikin', NULL);
      INSERT INTO tipos_equipamento_custom (id, empresa_id, nome, chave_enum, ativo) VALUES ('e4-cond', 'e4', ' condensadora.', NULL, false);
      ${item("i-e1-split", "e1", "e1-split", "Limpeza dos filtros de ar", 1)}
      ${item("i-e3-1", "e3", "e3-cond", "Lavar a serpentina", 1)}
      ${item("i-e3-2", "e3", "e3-cond", "Ver o capacitor", 2)}
      ${item("i-e4-1", "e4", "e4-cond", "Item desligado", 1, false)}
      ${item("i-e5-pers", "e5", "e5-pers", "Item do personalizado", 1)}
      INSERT INTO clientes (id, empresa_id, nome, cpf_cnpj, atualizado_em) VALUES ('c2', 'e2', 'Cliente (fictício)', '1', now());
      INSERT INTO unidades (id, empresa_id, cliente_id, nome, atualizado_em) VALUES ('un2', 'e2', 'c2', 'Matriz', now());
      INSERT INTO equipamentos (id, empresa_id, unidade_id, tipo, tipo_equipamento_id, marca, modelo, atualizado_em) VALUES ('eq2', 'e2', 'un2', 'CONDENSADORA', 'e2-cond-a', 'Springer', '38KCB', now());
      CREATE TABLE _antes_tipos AS SELECT id FROM tipos_equipamento_custom;
      CREATE TABLE _antes_itens AS SELECT id FROM checklist_tipo_itens;
    `);
    antes = { tipos: sql(RETRATO_TIPOS), itens: sql(RETRATO_ITENS), equip: sql(RETRATO_EQUIP) };
    rodar();
    primeira = { tipos: sql(`SELECT count(*) FROM tipos_equipamento_custom`), itens: sql(`SELECT count(*) FROM checklist_tipo_itens`) };
    // entre uma rodada e outra: a e1 ajustou o checklist novo (texto, um item desligado, um apagado) e nasceu a e7
    sql(`
      UPDATE checklist_tipo_itens SET texto = 'Limpeza da serpentina (com produto)' WHERE ordem = 1 AND tipo_equipamento_id = (SELECT id FROM tipos_equipamento_custom WHERE empresa_id = 'e1' AND chave_enum = 'CONDENSADORA');
      UPDATE checklist_tipo_itens SET ativo = false WHERE ordem = 2 AND tipo_equipamento_id = (SELECT id FROM tipos_equipamento_custom WHERE empresa_id = 'e1' AND chave_enum = 'CONDENSADORA');
      DELETE FROM checklist_tipo_itens WHERE ordem = 3 AND tipo_equipamento_id = (SELECT id FROM tipos_equipamento_custom WHERE empresa_id = 'e1' AND chave_enum = 'CONDENSADORA');
      ${empresa("e7", 7)}
    `);
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  const tipoDaFabrica = (emp: string) => sql(`SELECT id FROM tipos_equipamento_custom WHERE empresa_id = '${emp}' AND chave_enum = 'CONDENSADORA' AND id NOT IN (SELECT id FROM _antes_tipos)`);

  it("nenhuma linha que já existia mudou (tipos, itens e equipamentos, todas as colunas)", () => {
    expect(sql(RETRATO_TIPOS)).toBe(antes.tipos);
    expect(sql(RETRATO_ITENS)).toBe(antes.itens);
    expect(sql(RETRATO_EQUIP)).toBe(antes.equip);
  });

  it("a empresa sem condensadora (como a Termofrio) ganha o tipo de fábrica, ativo, com os 13 itens na ordem", () => {
    const id = tipoDaFabrica("e1");
    expect(id).not.toBe("");
    expect(sql(`SELECT nome || '|' || chave_enum || '|' || ativo || '|' || coalesce(icone, '-') || '|' || coalesce(descricao, '-') FROM tipos_equipamento_custom WHERE id = '${id}'`)).toBe("Condensadora|CONDENSADORA|true|-|-");
    expect(sql(`SELECT count(*) FROM tipos_equipamento_custom WHERE empresa_id = 'e1'`)).toBe("3");
    // a segunda rodada não desfez o ajuste do escritório (texto, desligado, apagado) nem repôs nada
    const ajustado = DE_FABRICA.split("\n")
      .filter((l) => !l.startsWith("3|"))
      .map((l) => (l.startsWith("1|") ? l.replace("Limpeza da serpentina condensadora", "Limpeza da serpentina (com produto)") : l.startsWith("2|") ? l.replace("|true|-|-", "|false|-|-") : l))
      .join("\n");
    expect(itensDo(id)).toBe(ajustado);
    expect(sql(`SELECT count(DISTINCT empresa_id) FROM checklist_tipo_itens WHERE tipo_equipamento_id = '${id}'`)).toBe("1");
  });

  it("os personalizados \"Condensadora\" sem itens ganham os itens; nenhum tipo novo na empresa", () => {
    expect(itensDo("e2-cond-a")).toBe(DE_FABRICA);
    expect(itensDo("e2-cond-b")).toBe(DE_FABRICA);
    expect(sql(`SELECT count(*) FROM tipos_equipamento_custom WHERE empresa_id = 'e2'`)).toBe("2");
    expect(sql(`SELECT DISTINCT empresa_id FROM checklist_tipo_itens WHERE tipo_equipamento_id IN ('e2-cond-a', 'e2-cond-b')`)).toBe("e2");
  });

  it("o tipo que já tem checklist (mesmo inativo, mesmo só com item desligado) não é tocado; nenhum tipo novo", () => {
    expect(itensDo("e3-cond")).toBe("1|Lavar a serpentina|OK_ATENCAO_NA|-|false|false|true|-|-\n2|Ver o capacitor|OK_ATENCAO_NA|-|false|false|true|-|-");
    expect(itensDo("e4-cond")).toBe("1|Item desligado|OK_ATENCAO_NA|-|false|false|false|-|-");
    expect(sql(`SELECT count(*) FROM tipos_equipamento_custom WHERE empresa_id IN ('e3', 'e4')`)).toBe("2");
  });

  it("com o tipo de fábrica vazio e um personalizado com itens: só o vazio ganha os itens", () => {
    expect(itensDo("e5-cond")).toBe(DE_FABRICA);
    expect(itensDo("e5-pers")).toBe("1|Item do personalizado|OK_ATENCAO_NA|-|false|false|true|-|-");
    expect(sql(`SELECT count(*) FROM tipos_equipamento_custom WHERE empresa_id = 'e5'`)).toBe("2");
  });

  it("outro nome (\"Condensadora Daikin\") não conta: a empresa ganha o tipo de fábrica e o dela fica sem itens", () => {
    expect(itensDo("e6-daikin")).toBe("");
    expect(itensDo(tipoDaFabrica("e6"))).toBe(DE_FABRICA);
  });

  it("idempotente: a segunda rodada só cuidou da empresa nova; nada repetido", () => {
    expect(itensDo(tipoDaFabrica("e7"))).toBe(DE_FABRICA);
    // da primeira para a segunda: +1 tipo e +13 itens (a e7), -1 item (o apagado pelo escritório da e1)
    expect(Number(sql(`SELECT count(*) FROM tipos_equipamento_custom`))).toBe(Number(primeira.tipos) + 1);
    expect(Number(sql(`SELECT count(*) FROM checklist_tipo_itens`))).toBe(Number(primeira.itens) + 13 - 1);
    expect(sql(`SELECT count(*) FROM (SELECT empresa_id FROM tipos_equipamento_custom WHERE chave_enum = 'CONDENSADORA' GROUP BY empresa_id HAVING count(*) > 1) x`)).toBe("0");
    rodar();
    expect(Number(sql(`SELECT count(*) FROM checklist_tipo_itens`))).toBe(Number(primeira.itens) + 13 - 1);
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    sql(`DROP TABLE _antes_tipos; DROP TABLE _antes_itens;`);
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    const linhas = diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--") && !(DEPOIS && DEPOIS.test(l)));
    expect(linhas).toEqual([]);
  });
});
