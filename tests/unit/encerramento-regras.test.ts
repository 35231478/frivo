/** LGPD, encerramento da conta: as regras puras, o bloqueio do middleware, o destino das tabelas e a exclusão que não existe */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { Prisma } from "@prisma/client";
import { avisosDevidos, diasRestantes, lerPrazo, linhasDePendencia, nomeConfere, ultimoDiaParaReativar } from "@/lib/encerramento/regras";
import { decisaoAssinatura } from "@/lib/assinatura/bloqueio";
import { decisaoContaEncerrando } from "@/lib/encerramento/bloqueio";
import { CLASSIFICADAS, destinoDe, tabelasDoEncerramento } from "@/lib/encerramento/classificacao";
import { tabelasDaCompleta } from "@/lib/exportacao/completa";
import { textoDoEmail } from "@/lib/encerramento/email";

const PEDIDO = new Date("2026-12-23T02:30:00Z"); // 22/12, 23h30 em Brasília
const ate = ultimoDiaParaReativar(90, PEDIDO);
const dia = (d: string) => new Date(`${d}T15:00:00Z`);

describe("prazo e avisos", () => {
  it("conta do dia do pedido em Brasília, e o último dia ainda vale", () => {
    expect(ate.toISOString().slice(0, 10)).toBe("2027-03-22");
    expect(diasRestantes(ate, dia("2027-03-22"))).toBe(0);
    expect(diasRestantes(ate, new Date("2027-03-23T02:59:00Z"))).toBe(0);
    expect(diasRestantes(ate, new Date("2027-03-23T03:00:00Z"))).toBe(-1);
  });

  it("30, 7 e 1 dia antes; atrasados viram um só; nada depois do prazo nem maior que o prazo", () => {
    const e = { reativarAte: ate, prazoDias: 90, avisos: [] as number[] };
    expect(avisosDevidos(e, dia("2027-02-19"))).toEqual([]);
    expect(avisosDevidos(e, dia("2027-02-20"))).toEqual([30]);
    expect(avisosDevidos({ ...e, avisos: [30] }, dia("2027-02-21"))).toEqual([]);
    expect(avisosDevidos({ ...e, avisos: [30] }, dia("2027-03-15"))).toEqual([7]);
    expect(avisosDevidos({ ...e, avisos: [30, 7] }, dia("2027-03-21"))).toEqual([1]);
    expect(avisosDevidos(e, dia("2027-03-20"))).toEqual([30, 7]);
    expect(avisosDevidos(e, dia("2027-03-23"))).toEqual([]);
    expect(avisosDevidos({ ...e, prazoDias: 30 }, dia("2027-02-20"))).toEqual([]);
  });

  it("o prazo do painel vai de 30 a 365, inteiro", () => {
    expect([lerPrazo("90"), lerPrazo(30), lerPrazo(365)]).toEqual([90, 30, 365]);
    for (const v of ["", "29", 366, 45.5, "1e2", null, {}, "-60"]) expect(lerPrazo(v), String(v)).toBeNull();
  });
});

it("o nome digitado: sem ligar para maiúscula, acento e espaço, mas inteiro", () => {
  expect(nomeConfere("  polar  climatizacao ", "Polar Climatização")).toBe(true);
  for (const v of ["Polar", "", "   ", null, 3]) expect(nomeConfere(v, "Polar Climatização")).toBe(false);
  expect(nomeConfere("", "")).toBe(false);
});

it("pendências: só o que existe aparece", () => {
  const nada = { boletos: { quantidade: 0, valor: 0 }, notas: 0, assinatura: false, portal: { arquivos: 0, contatos: 0 } };
  const moeda = (v: number) => `R$ ${v}`;
  expect(linhasDePendencia(nada, moeda)).toEqual([]);
  const l = linhasDePendencia({ boletos: { quantidade: 1, valor: 50 }, notas: 2, assinatura: true, portal: { arquivos: 3, contatos: 1 } }, moeda);
  expect(l.map((x) => x.id)).toEqual(["assinatura", "boletos", "notas", "portal"]);
  expect(linhasDePendencia({ ...nada, portal: { arquivos: 0, contatos: 3 } }, moeda)[0].rotulo).toBe("Portal do cliente: 3 contatos com acesso");
  expect(l[1].rotulo).toBe("1 boleto emitido, R$ 50");
});

describe("bloqueio no middleware", () => {
  const user = { role: "ADMIN", contaEncerrando: true };
  it("nada grava, menos a própria conta, a exportação e o encerramento", () => {
    for (const m of ["POST", "PUT", "PATCH", "DELETE"]) expect(decisaoContaEncerrando("/api/clientes/c1", m, user)).toEqual({ tipo: "grava", api: true });
    expect(decisaoContaEncerrando("/configuracoes", "POST", user)).toEqual({ tipo: "grava", api: false });
    expect(decisaoContaEncerrando("/api/configuracoes/exportar-dados-x", "POST", user)).toMatchObject({ tipo: "grava" });
    for (const r of ["/api/configuracoes/encerrar-conta/reativar", "/api/configuracoes/exportar-dados", "/api/perfil/senha"]) expect(decisaoContaEncerrando(r, "POST", user), r).toBeNull();
  });
  it("consulta abre, inclusive Configurações; formulário de gravação não", () => {
    for (const r of ["/clientes", "/configuracoes", "/financeiro/fiscal", "/api/clientes"]) expect(decisaoContaEncerrando(r, "GET", user), r).toBeNull();
    expect(decisaoContaEncerrando("/clientes/novo", "GET", user)).toEqual({ tipo: "formulario" });
  });
  it("empresa em atraso com o Frivo também gera o backup, encerra e reativa", () => {
    const atraso = { role: "ADMIN", assinaturaBloqueada: true };
    for (const r of ["/api/configuracoes/encerrar-conta", "/api/configuracoes/encerrar-conta/reativar", "/api/configuracoes/exportar-dados"]) expect(decisaoAssinatura(r, "POST", atraso), r).toBeNull();
    expect(decisaoAssinatura("/api/configuracoes/perfis", "POST", atraso)).toMatchObject({ tipo: "grava" });
  });
  it("sem a marca, não decide nada", () => {
    for (const u of [null, {}, { contaEncerrando: false }, { contaEncerrando: "sim" }]) expect(decisaoContaEncerrando("/api/clientes", "POST", u)).toBeNull();
  });
});

describe("destino das tabelas", () => {
  it("as listas só têm tabela que existe, sem repetição", () => {
    const nomes = new Set(Prisma.dmmf.datamodel.models.map((m) => m.name));
    expect(CLASSIFICADAS.filter((m) => !nomes.has(m))).toEqual([]);
    expect(CLASSIFICADAS.filter((m, i) => CLASSIFICADAS.indexOf(m) !== i)).toEqual([]);
  });
  it("toda tabela da empresa aparece na lista; a sem classe fica guardada até alguém decidir", () => {
    const l = new Set(tabelasDoEncerramento().map((t) => t.modelo));
    expect(tabelasDaCompleta().map((t) => t.modelo).filter((m) => !l.has(m))).toEqual([]);
    expect(destinoDe("TabelaQueAindaNaoExiste").destino).toBe("DECIDIR");
  });
  it("nota e registro fiscal ficam, com o prazo escrito", () => {
    for (const m of ["NotaFiscal", "NotaFiscalProduto", "NotaRecebida", "NotaCompra", "EmpresaFiscal"]) expect(destinoDe(m)).toMatchObject({ destino: "GUARDA", motivo: expect.stringContaining("5 anos") });
    for (const m of ["ColaboradorFolha", "ContaReceber", "Contrato", "Pmoc", "Usuario"]) expect(destinoDe(m).destino, m).toBe("DECIDIR");
    for (const m of ["ContatoCliente", "WhatsappMensagem", "ConviteAcesso"]) expect(destinoDe(m).destino, m).toBe("APAGA");
  });
});

it("a exclusão não existe: nenhum comando de apagar no encerramento", () => {
  const raiz = path.resolve(__dirname, "../..");
  const arquivos = [...fs.readdirSync(path.join(raiz, "lib/encerramento")).map((f) => `lib/encerramento/${f}`), "app/api/cron/encerramentos/route.ts",
    "app/api/configuracoes/encerrar-conta/route.ts", "app/api/configuracoes/encerrar-conta/reativar/route.ts", "app/api/admin/encerramentos/route.ts"];
  expect(arquivos.length).toBeGreaterThan(9);
  for (const a of arquivos) expect(fs.readFileSync(path.join(raiz, a), "utf8"), a).not.toMatch(/\.delete(Many)?\(|DELETE\s+FROM|TRUNCATE|DROP\s|\$executeRaw|apagarArquivo|\.apagar\(/i);
});

it("os e-mails escapam o nome e dizem a data", () => {
  for (const m of [{ tipo: "pedido", por: "Ana <b>", reativarAte: ate }, { tipo: "aviso", faltam: 1, reativarAte: ate }, { tipo: "reativada", por: "Ana" }] as const) {
    const t = textoDoEmail(m, "Clima & <Cia>");
    expect(t.corpo).toContain("Clima &amp; &lt;Cia&gt;");
    expect(t.corpo).not.toContain("<b>");
    if (m.tipo !== "reativada") expect(t.corpo).toContain("22/03/2027");
  }
  expect(textoDoEmail({ tipo: "aviso", faltam: 1, reativarAte: ate }, "X").assunto).toContain("termina amanhã");
});
