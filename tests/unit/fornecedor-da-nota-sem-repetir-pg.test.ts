import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
const URL_PG = process.env.PG_TESTE_URL, SCHEMA = `teste_fornsem_${process.pid}`, RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 90_000 });
vi.mock("next/server", async (o) => ({ ...(await o<typeof import("next/server")>()), after: () => {} }));
describe.skipIf(!URL_PG)("A nota não repete o fornecedor cadastrado sem CNPJ (PostgreSQL real)", () => {
  let prisma: any, N: typeof import("@/lib/compras/notas"), dv: (s: string) => unknown;
  let seq = 6000;
  const nf = async (itens: { cod: string; desc: string; un: string; q: number; v: number }[], frete = 0) => {
    const n = ++seq, base = `352701334445550001625500100${String(n).padStart(7, "0")}1${String(n).padStart(8, "0")}`, chave = base + dv(base);
    const prod = itens.reduce((s, i) => s + i.q * i.v, 0), tot = (prod + frete).toFixed(2);
    return { n, chave, xml: `<?xml version="1.0" encoding="UTF-8"?><nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><NFe xmlns="http://www.portalfiscal.inf.br/nfe"><infNFe Id="NFe${chave}" versao="4.00"><ide><cUF>35</cUF><cNF>1</cNF><natOp>VENDA</natOp><mod>55</mod><serie>1</serie><nNF>${n}</nNF><dhEmi>${new Date().toISOString().slice(0, 19)}-03:00</dhEmi><tpNF>1</tpNF><tpAmb>1</tpAmb><finNFe>1</finNFe></ide><emit><CNPJ>33444555000162</CNPJ><xNome>REFRIGAS LTDA</xNome><IE>110042490999</IE><CRT>3</CRT></emit><dest><CNPJ>12345678000190</CNPJ><xNome>CLIMA</xNome></dest>${itens.map((i, k) => `<det nItem="${k + 1}"><prod><cProd>${i.cod}</cProd><cEAN>SEM GTIN</cEAN><xProd>${i.desc}</xProd><NCM>74111010</NCM><CFOP>5102</CFOP><uCom>${i.un}</uCom><qCom>${i.q}</qCom><vUnCom>${i.v}</vUnCom><vProd>${(i.q * i.v).toFixed(2)}</vProd><cEANTrib>SEM GTIN</cEANTrib><uTrib>${i.un}</uTrib><qTrib>${i.q}</qTrib><vUnTrib>${i.v}</vUnTrib>${frete ? `<vFrete>${(frete * i.q * i.v / prod).toFixed(2)}</vFrete>` : ""}<indTot>1</indTot></prod><imposto><ICMS><ICMS00><orig>0</orig><CST>00</CST></ICMS00></ICMS></imposto></det>`).join("")}<total><ICMSTot><vProd>${prod.toFixed(2)}</vProd><vFrete>${frete.toFixed(2)}</vFrete><vDesc>0.00</vDesc><vOutro>0.00</vOutro><vNF>${tot}</vNF></ICMSTot></total><transp><modFrete>0</modFrete></transp><cobr><dup><nDup>001</nDup><dVenc>2027-02-05</dVenc><vDup>${tot}</vDup></dup></cobr><pag><detPag><tPag>15</tPag><vPag>${tot}</vPag></detPag></pag></infNFe></NFe><protNFe versao="4.00"><infProt><chNFe>${chave}</chNFe><nProt>1</nProt><cStat>100</cStat></infProt></protNFe></nfeProc>` };
  };
  beforeAll(async () => {
    const url = `${URL_PG}?schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url; process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef"; (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma")); N = await import("@/lib/compras/notas"); dv = (await import("@/lib/compras/nfe")).dvChave;
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima", cnpj: "12345678000190", email: "a@x.com" } });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Ana", email: "a@x.test", senha: "x", role: "ADMIN" }, { id: "uT", empresaId: "e1", nome: "João", email: "j@x.test", senha: "x", role: "TECNICO" }] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hotel", cpfCnpj: "11222333000181" } });
  }, 180_000);
  afterAll(async () => { await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await prisma?.$disconnect(); });
  const importar = async () => (await N.importarNota({ empresaId: "e1", usuarioId: "uA", xml: (await nf([{ cod: "C", desc: "CAP", un: "UN", q: 2, v: 35 }])).xml })).nota.id;
  const daNota = async (id: string) => (await prisma.notaCompra.findUnique({ where: { id }, select: { fornecedorId: true } })).fornecedorId;
  const limpar = async () => { await prisma.notaCompra.deleteMany({}); await prisma.fornecedor.deleteMany({ where: { empresaId: "e1" } }); };

  it("o fornecedor cadastrado só com o nome ganha o CNPJ da nota, sem repetir o cadastro", async () => {
    await limpar(); await prisma.fornecedor.create({ data: { id: "so-nome", empresaId: "e1", nome: "Refrigás  Ltda" } });
    expect(await daNota(await importar())).toBe("so-nome");
    expect(await prisma.fornecedor.findMany({ where: { empresaId: "e1" }, select: { id: true, nome: true, documento: true } })).toEqual([{ id: "so-nome", nome: "Refrigás  Ltda", documento: "33444555000162" }]);
    expect(await daNota(await importar())).toBe("so-nome"); // a próxima nota já acha pelo CNPJ
  });
  it("não adivinha: dois com o mesmo nome, com outro CNPJ, inativo, de cliente ou de outra empresa não recebem", async () => {
    await limpar(); await prisma.empresa.create({ data: { id: "e2", nome: "Outra", cnpj: "99888777000166", email: "b@x.com" } });
    await prisma.cliente.create({ data: { id: "c9", empresaId: "e1", nome: "REFRIGAS LTDA" } });
    await prisma.fornecedor.createMany({ data: [
      { id: "outra-empresa", empresaId: "e2", nome: "REFRIGAS LTDA" }, { id: "outro-cnpj", empresaId: "e1", nome: "REFRIGAS LTDA", documento: "11222333000181" },
      { id: "inativo", empresaId: "e1", nome: "REFRIGAS LTDA", ativo: false }, { id: "do-cliente", empresaId: "e1", nome: "REFRIGAS LTDA", clienteId: "c9" },
    ] });
    const novo = await daNota(await importar()); expect(["outra-empresa", "outro-cnpj", "inativo", "do-cliente"]).not.toContain(novo);
    await limpar(); await prisma.fornecedor.createMany({ data: [{ id: "a", empresaId: "e1", nome: "REFRIGAS LTDA" }, { id: "b", empresaId: "e1", nome: "Refrigas Ltda" }] });
    expect(["a", "b"]).not.toContain(await daNota(await importar()));
    expect(await prisma.fornecedor.count({ where: { empresaId: "e1", documento: null } })).toBe(2);
  });
});
