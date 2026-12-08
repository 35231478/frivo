/**
 * P-16 — o SQL que junta "Split" e "Split Hi-Wall" no tipo de fábrica "Split Hi-Wall (parede)" (dado existente,
 * arquivo separado, NÃO roda sozinho), rodado de verdade num PostgreSQL descartável com o schema de hoje:
 *  - e1 (a regra 1): "Split" com 3 equipamentos, checklist próprio, modelo por tipo de OS, formulário, item de PMOC,
 *    modelo aprendido e uma atividade em andamento com resposta; "Split Hi-Wall" personalizado com 1 equipamento; o
 *    destino de fábrica SEM equipamento, com o checklist de fábrica. Depois: os 4 equipamentos no destino, o checklist
 *    do "Split" (os mesmos itens, com as respostas) no destino e o de fábrica inativo; nada apagado;
 *  - e2 (a regra 2): o destino já tem equipamento: o checklist dele fica e o do "Split" fica no tipo antigo;
 *  - e3: só "Ar-cond. Split" personalizado, sem o tipo de fábrica: o destino é criado;
 *  - e4: sem nenhum split: nunca aparece e nunca muda;
 *  - o aplicar é por empresa (-v empresa_id), sem ele nada é gravado, e rodar de novo não muda nada;
 *  - o conferir mostra o número antes e a empresa some depois.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/sql-split-hi-wall --maxWorkers=1
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const CONFERIR = path.join(RAIZ, "prisma/sql/2027-05-07_split_hi_wall_conferir.sql");
const APLICAR = path.join(RAIZ, "prisma/sql/2027-05-07_split_hi_wall_aplicar.sql");
const SCHEMA = `teste_p16_split_hi_wall_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
const AMBIENTE = () => ({ ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` });

function psql(args: string[], input?: string) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", "-F", "|", ...args], {
    env: AMBIENTE(), encoding: "utf8", stdio: ["pipe", "pipe", "pipe"], input,
  }).trim();
}
const sql = (q: string) => psql(["-f", "-"], q);
/** O aplicar como o Edione roda (sem -q: o psql escreve "UPDATE n"); devolve a saída */
const aplicar = (empresa?: string) => execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", ...(empresa ? ["-v", `empresa_id=${empresa}`] : []), "-f", APLICAR], {
  env: AMBIENTE(), encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
});
function conferir() {
  const linhas = psql(["-f", CONFERIR]).split("\n").filter(Boolean);
  const tipos = linhas.filter((l) => l.split("|").length === 14);
  const numero = linhas.filter((l) => l.split("|").length === 7);
  return { tipos, numero };
}
/** Tudo de uma empresa, para comparar antes e depois (o que não pode mudar) */
const retrato = (empresa: string) => sql(`SELECT md5(string_agg(x, '|' ORDER BY x)) FROM (
    SELECT to_jsonb(t)::text AS x FROM "tipos_equipamento_custom" t WHERE "empresa_id" = '${empresa}'
    UNION ALL SELECT to_jsonb(q)::text FROM "equipamentos" q WHERE "empresa_id" = '${empresa}'
    UNION ALL SELECT to_jsonb(i)::text FROM "checklist_tipo_itens" i WHERE "empresa_id" = '${empresa}'
    UNION ALL SELECT to_jsonb(m)::text FROM "checklist_modelos" m WHERE "empresa_id" = '${empresa}'
    UNION ALL SELECT to_jsonb(f)::text FROM "form_type_mappings" f WHERE "empresa_id" = '${empresa}'
    UNION ALL SELECT to_jsonb(a)::text FROM "tipos_equipamento_modelo" a WHERE "empresa_id" = '${empresa}') r`);
const contagens = () => sql(`SELECT (SELECT count(*) FROM "tipos_equipamento_custom") || ',' || (SELECT count(*) FROM "equipamentos") || ',' ||
  (SELECT count(*) FROM "checklist_tipo_itens") || ',' || (SELECT count(*) FROM "checklist_modelos") || ',' || (SELECT count(*) FROM "checklist_respostas") || ',' ||
  (SELECT count(*) FROM "pmoc_cronogramas")`);

describe.skipIf(!URL)("SQL P-16: um tipo só, Split Hi-Wall (parede) (PostgreSQL real)", () => {
  let antes: ReturnType<typeof conferir>;
  let depoisE1: ReturnType<typeof conferir>;
  let saidaE1 = "";
  let segunda = "";
  let semEmpresa = "";
  let contagemAntes = "";
  const retratos: Record<string, string> = {};

  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    sql(`SET session_replication_role = replica;
      INSERT INTO "empresas" ("id", "nome", "cnpj", "email", "atualizado_em") VALUES
        ('e1', 'A (fictícia)', '11.111.111/0001-11', 'e1@x.exemplo', now()), ('e2', 'B (fictícia)', '22.222.222/0001-22', 'e2@x.exemplo', now()),
        ('e3', 'C (fictícia)', '33.333.333/0001-33', 'e3@x.exemplo', now()), ('e4', 'D (fictícia)', '44.444.444/0001-44', 'e4@x.exemplo', now());
      INSERT INTO "configuracoes" ("id", "empresa_id", "app_tipo_equipamento_regras") VALUES
        ('cfg1', 'e1', '{"faixasCapacidade":[{"tipo":"custom:s1","minBtu":7000,"maxBtu":36000}]}');
      INSERT INTO "tipos_equipamento_custom" ("id", "empresa_id", "nome", "chave_enum", "ativo", "criado_em") VALUES
        ('s1', 'e1', 'Split', NULL, true, now() - interval '3 days'),
        ('s1b', 'e1', 'Split Hi-Wall', NULL, true, now() - interval '2 days'),
        ('s1x', 'e1', 'Split parede', NULL, true, now()),
        ('s1y', 'e1', 'Split', NULL, false, now()),
        ('h1', 'e1', 'Split Hi-Wall (parede)', 'AR_CONDICIONADO_SPLIT', true, now() - interval '1 day'),
        ('c1', 'e1', 'Cassete', 'CASSETE', true, now()),
        ('s2', 'e2', ' split ', NULL, true, now()), ('h2', 'e2', 'Hi-Wall da casa', 'AR_CONDICIONADO_SPLIT', true, now()),
        ('s3', 'e3', 'Ar-cond. Split', NULL, true, now()),
        ('k4', 'e4', 'Cassete', 'CASSETE', true, now());
      INSERT INTO "equipamentos" ("id", "empresa_id", "unidade_id", "tipo", "tipo_equipamento_id", "marca", "modelo", "atualizado_em") VALUES
        ('q1', 'e1', 'u1', 'AR_CONDICIONADO_SPLIT', 's1', 'LG', 'S4', now()), ('q2', 'e1', 'u1', 'OUTRO', 's1', 'LG', 'S4', now()),
        ('q3', 'e1', 'u1', 'OUTRO', 's1', 'Elgin', 'X', now()), ('q4', 'e1', 'u1', 'OUTRO', 's1b', 'Elgin', 'Y', now()),
        ('q5', 'e1', 'u1', 'CASSETE', 'c1', 'Daikin', 'C', now()),
        ('q6', 'e2', 'u2', 'OUTRO', 's2', 'LG', 'Z', now()), ('q7', 'e2', 'u2', 'AR_CONDICIONADO_SPLIT', 'h2', 'LG', 'W', now()),
        ('q8', 'e3', 'u3', 'OUTRO', 's3', 'LG', 'V', now()), ('q9', 'e4', 'u4', 'CASSETE', 'k4', 'LG', 'U', now());
      INSERT INTO "checklist_modelos" ("id", "empresa_id", "tipo_equipamento_id", "nome", "tipos_os_ids", "ativo", "atualizado_em") VALUES
        ('m1', 'e1', 's1', 'Corretiva (curto)', '{to1}', true, now()), ('mh1', 'e1', 'h1', 'Corretiva de fábrica', '{to1}', true, now());
      INSERT INTO "checklist_tipo_itens" ("id", "empresa_id", "tipo_equipamento_id", "texto", "ordem", "ativo", "modelo_id", "atualizado_em") VALUES
        ('i1', 'e1', 's1', 'Filtros', 1, true, NULL, now()), ('i2', 'e1', 's1', 'Dreno', 2, true, NULL, now()),
        ('i3', 'e1', 's1', 'Gás', 3, true, NULL, now()), ('i4', 'e1', 's1', 'Teste', 4, true, NULL, now()),
        ('i5', 'e1', 's1', 'Item antigo', 5, false, NULL, now()), ('im1', 'e1', 's1', 'Ruído', 1, true, 'm1', now()),
        ('f1', 'e1', 'h1', 'Limpeza dos filtros de ar', 1, true, NULL, now()), ('f2', 'e1', 'h1', 'Pressão de sucção', 2, true, NULL, now()),
        ('fm1', 'e1', 'h1', 'Fábrica corretiva', 1, true, 'mh1', now()),
        ('j1', 'e2', 's2', 'Do split', 1, true, NULL, now()), ('g1', 'e2', 'h2', 'Do hi-wall', 1, true, NULL, now()),
        ('k1', 'e3', 's3', 'Do ar-cond', 1, true, NULL, now());
      INSERT INTO "tipos_os" ("id", "empresa_id", "nome") VALUES ('to1', 'e1', 'Preventiva'), ('to2', 'e1', 'Corretiva');
      INSERT INTO "formulario_templates" ("id", "empresa_id", "nome") VALUES ('form1', 'e1', 'Relatório split'), ('form2', 'e1', 'Relatório hi-wall');
      INSERT INTO "form_type_mappings" ("id", "empresa_id", "tipo_equipamento_id", "tipo_os_id", "formulario_template_id", "obrigatorio_concluir", "atualizado_em") VALUES
        ('fm-s1', 'e1', 's1', 'to1', 'form1', true, now()), ('fm-s1b', 'e1', 's1b', 'to2', 'form2', false, now());
      INSERT INTO "pmoc_cronogramas" ("id", "pmoc_id", "tipo_equipamento_id", "tipo_os_id", "data_inicio", "dia_execucao", "atualizado_em") VALUES
        ('pc1', 'pmoc1', 's1', 'to1', '2027-01-01', 10, now()), ('pc2', 'pmoc2', 's1', 'to1', '2027-01-01', 10, now()),
        ('pc2h', 'pmoc2', 'h1', 'to1', '2027-01-01', 15, now());
      INSERT INTO "tipos_equipamento_modelo" ("id", "empresa_id", "marca_chave", "modelo_chave", "tipo", "atualizado_em") VALUES
        ('tm1', 'e1', 'lg', 's4', 'custom:s1', now()), ('tm2', 'e1', 'daikin', 'c', 'CASSETE', now());
      INSERT INTO "atividades_os" ("id", "empresa_id", "ordem_servico_id", "titulo", "status", "atualizado_em") VALUES
        ('a1', 'e1', 'os1', 'Preventiva', 'EM_ANDAMENTO', now());
      INSERT INTO "atividade_equipamentos" ("id", "atividade_id", "equipamento_id") VALUES ('ae1', 'a1', 'q1'), ('ae2', 'a1', 'q4');
      INSERT INTO "atividade_checklist_modelos" ("id", "empresa_id", "atividade_id", "tipo_equipamento_id", "modelo_id") VALUES
        ('acm1', 'e1', 'a1', 's1', NULL), ('acm2', 'e1', 'a1', 's1b', NULL);
      INSERT INTO "checklist_respostas" ("id", "empresa_id", "atividade_id", "equipamento_id", "item_id", "status", "texto_item", "atualizado_em") VALUES
        ('r1', 'e1', 'a1', 'q1', 'i1', 'OK', 'Filtros', now());`);

    contagemAntes = contagens();
    for (const e of ["e1", "e2", "e3", "e4"]) retratos[e] = retrato(e);
    antes = conferir();
    try { aplicar(); } catch (e) { semEmpresa = String((e as { stderr?: string }).stderr ?? e); }
    saidaE1 = aplicar("e1");
    depoisE1 = conferir();
    retratos.e1depois = retrato("e1");
    segunda = aplicar("e1");
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("conferência ANTES: por empresa, cada tipo envolvido com equipamentos, checklist, formulários, PMOC, aprendidos e OS em andamento", () => {
    expect(antes.tipos).toEqual([
      "A (fictícia)|Split|origem|t|3|3|5|1|1|2|1|1|t|s1",
      "A (fictícia)|Split Hi-Wall|origem|t|1|1|0|0|1|0|0|1|f|s1b",
      "A (fictícia)|Split parede|origem|t|0|0|0|0|0|0|0|0|f|s1x",
      "A (fictícia)|Split Hi-Wall (parede)|destino|t|0|0|3|1|0|1|0|0|f|h1",
      "B (fictícia)| split |origem|t|1|1|1|0|0|0|0|0|f|s2",
      "B (fictícia)|Hi-Wall da casa|destino|t|1|1|1|0|0|0|0|0|f|h2",
      "C (fictícia)|Ar-cond. Split|origem|t|1|1|1|0|0|0|0|0|f|s3",
    ]);
  });

  it("conferência ANTES: o número por empresa (equipamentos a mover) e o checklist que fica; o total", () => {
    expect(antes.numero).toEqual([
      'e1|A (fictícia)|4|Split, Split Hi-Wall, Split parede|Split Hi-Wall (parede)|0|fica o de "Split" (itens: 5); o do destino (itens: 3) fica inativo',
      "e2|B (fictícia)|1| split |Hi-Wall da casa|1|fica o do destino (itens: 1)",
      'e3|C (fictícia)|1|Ar-cond. Split|Split Hi-Wall (parede), a criar|0|fica o de "Ar-cond. Split" (itens: 1); o do destino (itens: 0) fica inativo',
      "|(total)|6||||",
    ]);
  });

  it("sem -v empresa_id o psql para antes de gravar: nada muda", () => {
    expect(semEmpresa).toMatch(/syntax error|erro de sintaxe/i);
  });

  it("e1: os 4 equipamentos vão para o destino, com o tipo base de split; o Cassete fica", () => {
    expect(saidaE1).toMatch(/equipamentos movidos:\s*\nUPDATE 4/);
    expect(sql(`SELECT string_agg("id" || ':' || "tipo_equipamento_id" || ':' || "tipo", ',' ORDER BY "id") FROM "equipamentos" WHERE "empresa_id" = 'e1'`))
      .toBe("q1:h1:AR_CONDICIONADO_SPLIT,q2:h1:AR_CONDICIONADO_SPLIT,q3:h1:AR_CONDICIONADO_SPLIT,q4:h1:AR_CONDICIONADO_SPLIT,q5:c1:CASSETE");
  });

  it("e1: o checklist do Split (os mesmos itens e modelo) passa para o destino; o de fábrica fica inativo; a resposta continua ligada", () => {
    expect(sql(`SELECT string_agg("id" || ':' || "tipo_equipamento_id" || ':' || "ativo", ',' ORDER BY "id") FROM "checklist_tipo_itens" WHERE "empresa_id" = 'e1'`))
      .toBe("f1:h1:false,f2:h1:false,fm1:h1:false,i1:h1:true,i2:h1:true,i3:h1:true,i4:h1:true,i5:h1:false,im1:h1:true");
    expect(sql(`SELECT string_agg("id" || ':' || "tipo_equipamento_id" || ':' || "ativo", ',' ORDER BY "id") FROM "checklist_modelos"`)).toBe("m1:h1:true,mh1:h1:false");
    expect(sql(`SELECT "item_id" || ':' || "texto_item" FROM "checklist_respostas" WHERE "id" = 'r1'`)).toBe("i1:Filtros");
    expect(sql(`SELECT string_agg("tipo_equipamento_id" || ':' || coalesce("modelo_id", '-'), ',' ORDER BY "tipo_equipamento_id") FROM "atividade_checklist_modelos" WHERE "atividade_id" = 'a1'`))
      .toBe("h1:-,s1:-,s1b:-");
  });

  it("e1: formulários copiados para o destino (os da origem ficam), PMOC passa a valer para o destino, aprendido aponta para o destino", () => {
    expect(sql(`SELECT string_agg("tipo_equipamento_id" || ':' || "tipo_os_id" || ':' || "formulario_template_id" || ':' || "obrigatorio_concluir", ',' ORDER BY "tipo_equipamento_id", "tipo_os_id") FROM "form_type_mappings"`))
      .toBe("h1:to1:form1:true,h1:to2:form2:false,s1:to1:form1:true,s1b:to2:form2:false");
    // pc2: o PMOC 2 já tinha um item do destino para o mesmo tipo de OS: o da origem fica (sem equipamento, para de gerar)
    expect(sql(`SELECT string_agg("id" || ':' || "tipo_equipamento_id", ',' ORDER BY "id") FROM "pmoc_cronogramas"`)).toBe("pc1:h1,pc2:s1,pc2h:h1");
    expect(sql(`SELECT string_agg("id" || ':' || "tipo", ',' ORDER BY "id") FROM "tipos_equipamento_modelo"`)).toBe("tm1:AR_CONDICIONADO_SPLIT,tm2:CASSETE");
    // a faixa de capacidade das Configurações do app não é mexida (o conferir avisa)
    expect(sql(`SELECT "app_tipo_equipamento_regras"::text LIKE '%custom:s1%' FROM "configuracoes" WHERE "id" = 'cfg1'`)).toBe("t");
  });

  it("e1: as origens ficam inativas, com o nome; o destino ativo; nada apagado", () => {
    expect(sql(`SELECT string_agg("id" || ':' || "nome" || ':' || "ativo", ',' ORDER BY "id") FROM "tipos_equipamento_custom" WHERE "empresa_id" = 'e1'`))
      .toBe("c1:Cassete:true,h1:Split Hi-Wall (parede):true,s1:Split:false,s1b:Split Hi-Wall:false,s1x:Split parede:false,s1y:Split:false");
    const [tipos, equip, itens, modelos, respostas, pmoc] = contagemAntes.split(",").map(Number);
    expect(contagens()).toBe([tipos, equip, itens, modelos, respostas, pmoc].join(","));
  });

  it("só a empresa indicada muda; rodar de novo não muda nada; o conferir DEPOIS não mostra mais a empresa", () => {
    expect(retrato("e2")).toBe(retratos.e2);
    expect(retrato("e3")).toBe(retratos.e3);
    expect(retrato("e4")).toBe(retratos.e4);
    expect(retrato("e1")).toBe(retratos.e1depois);
    expect(segunda).not.toMatch(/UPDATE [1-9]|INSERT 0 [1-9]/);
    expect(depoisE1.tipos.filter((l) => l.startsWith("A "))).toEqual([]);
    expect(depoisE1.numero.at(-1)).toBe("|(total)|2||||");
  });

  it("e2 (destino já em uso): o checklist do destino fica e o do split fica no tipo antigo; o equipamento muda", () => {
    aplicar("e2");
    expect(sql(`SELECT string_agg("id" || ':' || "tipo_equipamento_id" || ':' || "ativo", ',' ORDER BY "id") FROM "checklist_tipo_itens" WHERE "empresa_id" = 'e2'`))
      .toBe("g1:h2:true,j1:s2:true");
    expect(sql(`SELECT string_agg("id" || ':' || "tipo_equipamento_id", ',' ORDER BY "id") FROM "equipamentos" WHERE "empresa_id" = 'e2'`)).toBe("q6:h2,q7:h2");
    expect(sql(`SELECT string_agg("id" || ':' || "nome" || ':' || "ativo", ',' ORDER BY "id") FROM "tipos_equipamento_custom" WHERE "empresa_id" = 'e2'`))
      .toBe("h2:Hi-Wall da casa:true,s2: split :false");
  });

  it("e3 (sem o tipo de fábrica): o destino é criado com o nome de fábrica e recebe o equipamento e o checklist", () => {
    aplicar("e3");
    const destino = sql(`SELECT "id" FROM "tipos_equipamento_custom" WHERE "empresa_id" = 'e3' AND "chave_enum" = 'AR_CONDICIONADO_SPLIT'`);
    expect(destino).not.toBe("");
    expect(sql(`SELECT "nome" || ':' || "ativo" FROM "tipos_equipamento_custom" WHERE "id" = '${destino}'`)).toBe("Split Hi-Wall (parede):true");
    expect(sql(`SELECT "tipo_equipamento_id" FROM "equipamentos" WHERE "id" = 'q8'`)).toBe(destino);
    expect(sql(`SELECT "tipo_equipamento_id" FROM "checklist_tipo_itens" WHERE "id" = 'k1'`)).toBe(destino);
    expect(conferir().numero).toEqual(["|(total)|0||||"]);
    expect(retrato("e4")).toBe(retratos.e4);
  });
});
