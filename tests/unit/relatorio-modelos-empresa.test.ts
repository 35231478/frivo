/** Modelos de relatório da empresa: a ordem da escolha, o que cada item liga e desliga, e o SQL de produção (só aditivo) */
import { afterAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { CONFIG_RELATORIO_PADRAO, mostraSecao } from "@/lib/relatorio-os/config";
import type { BlocoEquipamento } from "@/lib/relatorio-os/dados";
import { blocoConformeModelo, configComModelo, MODELO_NOVO, modeloDaOs, modeloEmpresaSchema, textoDosItens, textoDoUso, tipoConformeModelo } from "@/lib/relatorio-os/modelo-empresa";
import { situacaoDoBloco } from "@/lib/relatorio-os/resumo-equipamentos";

const item = (texto: string, status: string | null, medicao: unknown = null) => ({ texto, status, observacao: null, medicao, audio: null });
const bloco = (o: Record<string, unknown> = {}) => ({
  id: "q1", situacao: null, observacoes: [], fotos: [], resumoChecklist: { ok: 1, atencao: 1, naoSeAplica: 0, medicoes: 1 },
  checklistTipo: [{ titulo: "Preventiva", itens: [item("Filtro", "OK"), item("Dreno", "ATENCAO"), item("Corrente", null, { valor: 5, unidade: "A", faixa: null, fora: false })] }],
  checklist: [{ formulario: "Entrega", itens: [{ label: "Sala limpa", valor: "Sim" }] }], ...o,
}) as unknown as BlocoEquipamento;

describe("a ordem e os itens do modelo", () => {
  it("o app: o modelo só acrescenta ao tipo de OS", () => {
    const tipo = { materiaisAoConcluir: "OPCIONAL", abaMateriais: true, fotosAntesMinimo: 0, fotosDepoisMinimo: 0 };
    expect(tipoConformeModelo(tipo, null)).toBe(tipo);
    expect(tipoConformeModelo(tipo, MODELO_NOVO)).toEqual({ ...tipo, materiaisAoConcluir: "OBRIGATORIO", fotosDepoisMinimo: 1 });
    const nada = { fotos: false, checklist: false, leituras: false, materiais: false, assinatura: false };
    expect(tipoConformeModelo({ ...tipo, materiaisAoConcluir: "OBRIGATORIO", fotosAntesMinimo: 1 }, nada)).toMatchObject({ materiaisAoConcluir: "OBRIGATORIO", fotosAntesMinimo: 1 });
    expect(tipoConformeModelo({ ...tipo, materiaisAoConcluir: "NAO_USA" }, MODELO_NOVO).materiaisAoConcluir).toBe("NAO_USA");
    expect(tipoConformeModelo({ ...tipo, abaMateriais: false }, MODELO_NOVO).materiaisAoConcluir).toBe("OPCIONAL");
  });
  it("cliente, tipo de OS, padrão da empresa", () => {
    expect(modeloDaOs("cliente", "tipo")).toBe("cliente");
    expect(modeloDaOs(null, "tipo")).toBe("tipo");
    expect(modeloDaOs(undefined, null)).toBeNull();
  });

  it("sem modelo, a configuração e o bloco são os mesmos objetos: o PDF de quem não usa modelo não muda", () => {
    expect(configComModelo(CONFIG_RELATORIO_PADRAO, null)).toBe(CONFIG_RELATORIO_PADRAO);
    const b = bloco();
    expect(blocoConformeModelo(b, null)).toBe(b);
    expect(blocoConformeModelo(b, MODELO_NOVO)).toBe(b);
  });

  it("os itens valem no lugar da configuração, ligando e desligando; o resto segue a empresa", () => {
    const desliga = { ativo: false, cliente: false };
    const cfg = { ...CONFIG_RELATORIO_PADRAO, fotos: desliga, equipamentos: desliga, checklistGeral: desliga, assinaturas: desliga, tempos: desliga };
    const tudo = configComModelo(cfg, MODELO_NOVO);
    expect((["fotos", "equipamentos", "checklistGeral", "assinaturas"] as const).every((s) => mostraSecao(tudo, s))).toBe(true);
    expect(mostraSecao(tudo, "tempos")).toBe(false);
    const nada = configComModelo(CONFIG_RELATORIO_PADRAO, { ...MODELO_NOVO, fotos: false, checklist: false, assinatura: false });
    expect((["fotos", "checklistGeral", "assinaturas"] as const).some((s) => mostraSecao(nada, s))).toBe(false);
    expect(mostraSecao(nada, "equipamentos")).toBe(true); // as leituras continuam no bloco do equipamento
  });

  it("sem checklist: ficam as leituras; o equipamento em atenção continua em atenção", () => {
    const r = blocoConformeModelo(bloco(), { ...MODELO_NOVO, checklist: false });
    expect(r.checklistTipo.flatMap((g) => g.itens.map((i) => i.texto))).toEqual(["Corrente"]);
    expect(r.checklist).toEqual([]);
    expect(r.resumoChecklist).toMatchObject({ ok: 0, atencao: 0, naoSeAplica: 0, medicoes: 1 });
    expect(r.situacao).toBe(situacaoDoBloco(bloco()));
    expect(r.situacao).toBe("COM_RESTRICAO");
    // com a seção da situação desligada, nenhuma situação aparece
    expect(blocoConformeModelo(bloco(), { ...MODELO_NOVO, checklist: false }, false).situacao).toBeNull();
  });

  it("sem leituras: ficam as respostas e o formulário", () => {
    const r = blocoConformeModelo(bloco(), { ...MODELO_NOVO, leituras: false });
    expect(r.checklistTipo.flatMap((g) => g.itens.map((i) => i.texto))).toEqual(["Filtro", "Dreno"]);
    expect(r.checklist).toHaveLength(1);
    expect(r.resumoChecklist).toMatchObject({ ok: 1, atencao: 1, medicoes: 0 });
  });

  it("o cadastro: nome obrigatório e pelo menos um item; os textos da lista", () => {
    expect(modeloEmpresaSchema.safeParse({ ...MODELO_NOVO, nome: "  " }).success).toBe(false);
    expect(modeloEmpresaSchema.safeParse({ nome: "Vazio", fotos: false, checklist: false, leituras: false, materiais: false, assinatura: false }).success).toBe(false);
    expect(modeloEmpresaSchema.parse({ ...MODELO_NOVO, nome: " Só fotos " }).nome).toBe("Só fotos");
    expect(textoDosItens({ ...MODELO_NOVO, checklist: false, materiais: false })).toBe("Fotos, Leituras do equipamento, Assinatura");
    expect([textoDoUso({ clientes: 0, tiposOs: 0 }), textoDoUso({ clientes: 1, tiposOs: 0 }), textoDoUso({ clientes: 3, tiposOs: 1 })]).toEqual([null, "1 cliente", "3 clientes e 1 tipo de OS"]);
  });
});

const URL = process.env.PG_TESTE_URL;
const ARQUIVO = path.resolve(__dirname, "../../prisma/sql/2027-07-26_relatorio_modelos.sql");
const SCHEMA = `teste_sql_relmod_${process.pid}`;
vi.setConfig({ testTimeout: 60_000 });
const psql = (args: string[]) => execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
  env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
}).trim();

it("SQL: só cria e acrescenta, dentro de BEGIN/COMMIT", () => {
  const corpo = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  expect(corpo).toMatch(/^\s*BEGIN;[\s\S]*COMMIT;\s*$/);
  expect(corpo.match(/ADD COLUMN(?! IF NOT EXISTS)|CREATE TABLE(?! IF NOT EXISTS)|INDEX(?! IF NOT EXISTS)/g)).toBeNull();
  expect(corpo.replace(/ON (DELETE|UPDATE) (SET NULL|CASCADE)/g, "")).not.toMatch(/\b(UPDATE|DELETE|INSERT|DROP|TRUNCATE|ALTER COLUMN|RENAME)\b/i);
});

describe.skipIf(!URL)("SQL dos modelos de relatório (PostgreSQL real)", () => {
  afterAll(() => { psql(["-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`]); });
  it("três vezes: o relatório de antes fica como estava; excluir o modelo solta o cliente e o tipo de OS", () => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `CREATE SCHEMA ${SCHEMA};`]);
    psql(["-c", ["empresas", "usuarios", "clientes", "tipos_os", "relatorios_os"].map((t) => `CREATE TABLE "${t}" ("id" TEXT PRIMARY KEY); INSERT INTO "${t}" VALUES ('x1');`).join(" ")]);
    for (let i = 0; i < 3; i++) psql(["-f", ARQUIVO]);
    expect(psql(["-c", "SELECT count(*) FROM relatorios_os WHERE modelo_aplicado IS NULL AND rt_revisado_em IS NULL AND rt_revisado_por_id IS NULL"])).toBe("1");
    psql(["-c", "INSERT INTO relatorio_modelos (id, empresa_id, nome) VALUES ('m1', 'x1', 'Só fotos'); UPDATE clientes SET relatorio_modelo_id = 'm1'; UPDATE tipos_os SET relatorio_modelo_id = 'm1';"]);
    expect(() => psql(["-c", "INSERT INTO relatorio_modelos (id, empresa_id, nome) VALUES ('m2', 'x1', 'Só fotos')"])).toThrow();
    psql(["-c", "DELETE FROM relatorio_modelos"]);
    expect(psql(["-c", "SELECT (SELECT count(*) FROM clientes WHERE relatorio_modelo_id IS NULL) + (SELECT count(*) FROM tipos_os WHERE relatorio_modelo_id IS NULL)"])).toBe("2");
  });
});
