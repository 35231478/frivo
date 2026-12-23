/** LGPD, exportação completa: o que entra e o que fica de fora, direto do schema (lib/exportacao/completa). */
import { describe, expect, it } from "vitest";
import { Prisma } from "@prisma/client";
import { colunaSecreta, leiaMeCompleta, tabelasDaCompleta, TABELAS_DE_FOTO, TABELAS_FORA } from "@/lib/exportacao/completa";
import { venceEm, VALIDADE_COMPLETA_HORAS } from "@/lib/exportacao/segundo-plano-regras";
import { zipEmStream } from "@/lib/zip-stream";

const MODELOS = Prisma.dmmf.datamodel.models;

describe("as tabelas", () => {
  it("toda tabela do sistema entra, presa à empresa, ou está na lista do que fica de fora", () => {
    const tabelas = tabelasDaCompleta(); // sem caminho até a empresa: lança
    expect(tabelas.map((t) => t.modelo).sort()).toEqual(MODELOS.map((m) => m.name).filter((n) => !(n in TABELAS_FORA)).sort());
    for (const t of tabelas) {
      expect(t.condicao.match(/\$1/g), t.modelo).toHaveLength(1);
      expect(t.chave.length, t.modelo).toBeGreaterThan(0);
    }
    expect(tabelas.find((t) => t.modelo === "OsMaterial")!.condicao).toBe(`"ordem_servico_id" IN (SELECT "id" FROM "ordens_servico" WHERE "empresa_id" = $1)`);
  });

  it("os nomes das listas existem no schema", () => {
    const nomes = new Set(MODELOS.map((m) => m.name));
    for (const n of [...Object.keys(TABELAS_FORA), ...TABELAS_DE_FOTO]) expect(nomes.has(n), n).toBe(true);
  });

  it("salário, conta bancária e documentos do colaborador entram", () => {
    const de = (m: string) => tabelasDaCompleta().find((t) => t.modelo === m)!.colunas.map((c) => c.nome);
    const tecnico = de("Tecnico");
    for (const c of ["cpf", "rg", "pis"]) expect(tecnico, c).toContain(c);
    expect(tecnico.some((c) => /salario/.test(c))).toBe(true);
    expect(de("ColaboradorDocumento").length).toBeGreaterThan(3);
  });
});

describe("segredos", () => {
  it("nenhuma coluna com senha, token, chave ou certificado sai", () => {
    for (const c of ["Usuario.senha", "Usuario.totpSegredo", "Usuario.totpRecuperacao", "ContatoCliente.senha", "ContatoCliente.senhaProvisoria", "Orcamento.tokenPublico",
      "RelatorioLink.codigo", "WhatsappConta.tokenCifrado", "WhatsappConta.chaveWebhook", "IntegracaoBancaria.chavePrivada", "IntegracaoBancaria.certificado",
      "IntegracaoInter.clientSecret", "EmailConfig.apiKey", "EmpresaFiscal.prefeituraCripto", "ConviteAcesso.tokenHash", "DesempenhoConfig.tvToken"]) {
      const [m, campo] = c.split(".");
      const existe = MODELOS.find((x) => x.name === m)!.fields.find((f) => f.name === campo);
      expect(existe, `${c} não existe mais no schema`).toBeTruthy();
      expect(colunaSecreta(m, campo), c).toBe(true);
      const nome = existe!.dbName ?? existe!.name;
      expect(tabelasDaCompleta().find((t) => t.modelo === m)!.colunas.some((x) => x.nome === nome), c).toBe(false);
    }
  });

  it("a chave da nota, o número do certificado e a chave Pix continuam na planilha", () => {
    expect(colunaSecreta("NotaFiscalProduto", "chave")).toBe(false);
    expect(colunaSecreta("Tecnico", "chavePix")).toBe(false);
    expect(colunaSecreta("EmpresaFiscal", "certificadoValidoAte")).toBe(false);
  });
});

it("o link vale 24 horas", () => {
  expect(venceEm(new Date("2026-12-23T10:00:00Z"), VALIDADE_COMPLETA_HORAS).toISOString()).toBe("2026-12-24T10:00:00.000Z");
  expect(venceEm(new Date("2026-12-23T10:00:00Z")).toISOString()).toBe("2026-12-30T10:00:00.000Z");
});

it("o LEIA-ME avisa do dado pessoal e diz o que ficou de fora", () => {
  const t = leiaMeCompleta({ empresa: "Clima Fictícia", geradoEm: new Date("2026-12-23T13:00:00Z"), geradoPor: "Ana", comFotos: false });
  expect(t).toContain("LGPD");
  expect(t).toContain("Senhas, chaves de integração");
  expect(t).toContain("Fotos de OS e de equipamentos: fora");
  expect(t).not.toMatch(/você|!/i);
});

it("o ZIP aceita a lista que nasce aos poucos", async () => {
  async function* arquivos() { for (const n of ["a.txt", "b.txt"]) yield { nome: n, partes: async function* () { yield new TextEncoder().encode(n); } }; }
  const partes: Uint8Array[] = [];
  let nomes: string[] = [];
  for await (const p of zipEmStream(arquivos(), { aoTerminar: (r) => { nomes = r.arquivos.map((a) => a.nome); } })) partes.push(p);
  const fim = Buffer.concat(partes).subarray(-22);
  expect(nomes).toEqual(["a.txt", "b.txt"]);
  expect([fim.readUInt16LE(8), fim.readUInt16LE(10)]).toEqual([2, 2]);
});
