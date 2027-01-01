/**
 * Pedir a compra da peça que falta, no PostgreSQL real:
 *  1. o banco de frases: cada uma passa pelo chat com o modelo simulado. O cartão é conferido contra a OS, as peças, as
 *     quantidades, o fornecedor e o prazo; nenhuma tabela muda;
 *  2. o Confirmar: um pedido só, igual ao cartão, com a permissão de quem pede.
 * O documento docs/frivo-ia/compra-frases.md sai daqui.
 *   PLACAR=1 PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/frivo-ia-compra-frases-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { acaoSemPedido, falaPede } from "@/lib/ia/falhas";
import type { PropostaIA } from "@/lib/ia/proposta";
import { permissoesTotais } from "@/lib/permissoes";
import { bancoDeFrases, cru, linhaDe, medirLevas, perguntaDe, RAIZ, type FraseDoDia, conferirDocumento } from "./helpers/prova-ia/banco-de-frases";
import { LEVAS, PARECIDAS } from "./helpers/prova-ia/frases-compra";

const META = 0.98;
const FERRAMENTA = "preparar_compra";
vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/eventos", async (orig) => ({ ...(await orig<typeof import("@/lib/push/eventos")>()), agendarPush: () => {} }));

const limpo = (l: string[]) => l.map((x) => x.replace(/\s/g, " "));
/** O cadastro completa o nome com a tensão ("Capacitor 35 µF 440 V") */
const nome = (s: string) => cru(s).replace(/[^a-z0-9]/g, "").replace(/440v$/, "");
const br = (d?: string) => d?.split("-").reverse().join("/") ?? "não informado";

const itensDe = (p: PropostaIA) => limpo(p.linhas).flatMap((l) => { const m = /^Item(?: \d+)?: (.+), ([\d.]+(?:,\d+)?) [^ ,]+(?:, R\$.*)?$/.exec(l); return m ? [{ nome: m[1], quantidade: Number(m[2].replace(/\./g, "").replace(",", ".")) }] : []; });
function confere(p: PropostaIA, c: Record<string, any>): boolean {
  const chave = (l: { nome: string; quantidade: number }[]) => l.map((x) => `${nome(x.nome)}=${x.quantidade}`).sort().join("|");
  return (c.os ? !!linhaDe(p, "OS")?.startsWith(`${c.os},`) : !!linhaDe(p, "Motivo"))
    && chave(itensDe(p)) === chave(c.itens.map((x: any) => ({ nome: x.produto ?? x.descricao, quantidade: x.quantidade })))
    && linhaDe(p, "Fornecedor") === (c.fornecedor ?? "a definir") && linhaDe(p, "Prazo necessário") === br(c.prazo);
}
const resumo = (p: PropostaIA) => [linhaDe(p, "OS")?.split(", ").slice(0, 2).join(", ") ?? "Sem OS", ...itensDe(p).map((x) => `${x.quantidade.toLocaleString("pt-BR")} × ${x.nome}`), ...(linhaDe(p, "Fornecedor") === "a definir" ? [] : [linhaDe(p, "Fornecedor")])].join(" · ");

describe.skipIf(!process.env.PG_TESTE_URL)("Frivo IA: pedir a compra da peça que falta (PostgreSQL real)", () => {
  const b = bancoDeFrases({ schema: `teste_ia_compra_${process.pid}`, ferramenta: FERRAMENTA, sessao });
  beforeAll(() => b.subir());
  beforeEach(() => b.antesDeCada());
  afterAll(() => b.descer());

  async function medir(x: FraseDoDia) {
    const { proposta, resposta, barrada } = await b.falar(x);
    if (barrada) return { certa: false, texto: "Nada preparado: o pedido não foi reconhecido." };
    // Sem a peça, a quantidade ou a OS, pergunta; já pedido ou OS cancelada, explica
    if (!proposta) return { certa: "pergunta" in x.certo && !!(resposta.faltando || resposta.escolher || resposta.erro), texto: perguntaDe(resposta) };
    return { certa: !("pergunta" in x.certo) && confere(proposta, x.certo), texto: resumo(proposta) };
  }

  it("o acerto do cartão em cada frase: a meta é 98% e nenhuma tabela muda", async () => {
    const antes = await b.foto();
    const r = await medirLevas(LEVAS, medir);
    expect(await b.foto()).toEqual(antes);
    const falsos = PARECIDAS.filter((x) => falaPede(FERRAMENTA, x));
    if (process.env.PLACAR) console.log([`ACERTO ${r.certas} de ${r.total} (${r.porLeva.join(", ")})`, `ALARME ${falsos.length} de ${PARECIDAS.length}`, ...falsos, ...r.erradas].join("\n"));
    const arquivo = path.join(RAIZ, "docs/frivo-ia/compra-frases.md"), atual = readFileSync(arquivo, "utf8");
    // A abertura é escrita à mão; daqui para baixo, o teste escreve
    const doc = `${atual.split("## Resultado")[0]}## Resultado\n\n${[`Alarme falso: ${falsos.length} de ${PARECIDAS.length} frases parecidas.`, "", ...r.tabela].join("\n")}`;
    if (process.env.PLACAR) writeFileSync(arquivo, doc);
    expect(r.certas / r.total, r.erradas.join("\n")).toBeGreaterThanOrEqual(META);
    expect(falsos.length / PARECIDAS.length, falsos.join("\n")).toBeLessThanOrEqual(0.05);
    conferirDocumento(process.env.PLACAR ? doc : atual, doc);
  }, 180_000);

  const pedidos = () => b.prisma.pedidoCompraInterno.findMany({ where: { empresaId: "e1" }, orderBy: { criadoEm: "asc" }, include: { itens: true } });

  it("o que falta na OS: a conta é a da tela, o Confirmar grava um pedido só, e o mesmo pedido de novo avisa", async () => {
    const p = await b.cartao({ os: "302", faltantes: true, fornecedor: "casa do cobre", prazo: "2026-12-18" }, "pede o que falta da 302 na casa do cobre até dia 18");
    expect(limpo(p.linhas)).toEqual(["OS: OS-302, Padaria Pão Quente", "Item 1: Motor ventilador do evaporador, 1 un", "Item 2: Tubo de cobre 1/4, 5 m", "Prazo necessário: 18/12/2026", "Fornecedor: Casa do Cobre"]);
    expect(p.avisos).toEqual(["O fornecedor não é avisado agora: o envio é na tela do pedido."]);
    expect(await pedidos()).toHaveLength(0);
    const rs = await Promise.all([b.confirmar(p.token), b.confirmar(p.token)]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    const [pc, ...outros] = await pedidos();
    expect(outros).toEqual([]);
    expect(rs.find((r) => r.status === 200)!.json.feito).toMatchObject({ texto: `Pedido de compra ${pc.numero} solicitado, com 2 itens.`, href: `/compras/pedidos/${pc.id}` });
    expect([pc.status, pc.ordemServicoId, pc.fornecedorId, pc.prazoNecessario?.toISOString().slice(0, 10)]).toEqual(["SOLICITADO", "os302", "f-cobre", "2026-12-18"]);
    expect(pc.itens.map((x: any) => [x.produtoId, Number(x.quantidade), x.unidade]).sort()).toEqual([["p-motev", 1, "un"], ["p-tubo14", 5, "m"]]);
    const deNovo = await b.preparar({ os: "302", faltantes: true }, "pede o que falta da 302");
    expect(deNovo.erro).toBe(`O que falta na OS-302 já está pedido: Motor ventilador do evaporador (${pc.numero}), Tubo de cobre 1/4 (${pc.numero}).`);
  });

  it("outra pessoa pediu a peça depois do cartão: nada é gravado de novo", async () => {
    const p = await b.cartao({ os: "301", faltantes: true }, "pede o que falta da 301");
    const outro = await b.cartao({ os: "301", itens: [{ peca: "compressor" }] }, "pede o compressor da 301");
    expect((await b.confirmar(outro.token)).status).toBe(200);
    const antes = (await pedidos()).length, r = await b.confirmar(p.token);
    expect([r.status, r.json.erro]).toEqual([409, "O que falta de Compressor rotativo 12.000 mudou depois que o cartão foi preparado. Peça de novo no chat."]);
    expect(await pedidos()).toHaveLength(antes);
  });

  it("sem OS vira reposição de estoque; o valor dito é por unidade, e a peça fora do cadastro entra pela descrição, com aviso", async () => {
    const p = await b.cartao({ itens: [{ peca: "compressor 18000", quantidade: 2, valor: 1500 }] }, "compra 2 compressores 18000 a 1500 cada");
    expect(limpo(p.linhas).slice(0, 3)).toEqual(["Motivo: Reposição de estoque", "Item: Compressor rotativo 18.000, 2 un, R$ 1.500,00 cada un", "Valor estimado: R$ 3.000,00"]);
    const livre = await b.cartao({ itens: [{ peca: "abraçadeira inox", quantidade: 50 }], fornecedor: "loja do zé" }, "compra 50 abraçadeiras inox na loja do zé");
    expect(linhaDe(livre, "Fornecedor")).toBe("a definir");
    expect(livre.avisos).toEqual(["Fora do cadastro de produtos, entra só a descrição: abraçadeira inox.", "\"loja do zé\" não está nos fornecedores: o pedido vai com o fornecedor a definir.", "O fornecedor não é avisado agora: o envio é na tela do pedido."]);
  });

  it("na dúvida, pergunta: peça que serve a duas, quantidade sem falta na OS, unidade diferente e prazo que passou", async () => {
    expect(await b.preparar({ itens: [{ peca: "capacitor", quantidade: 2 }] }, "compra 2 capacitores")).toMatchObject({ opcoes: ["Capacitor 35 µF 440 V", "Capacitor 45 µF 440 V"] });
    expect(JSON.stringify(await b.preparar({ itens: [{ peca: "motor do evaporador" }] }, "compra motor do evaporador"))).toMatch(/a quantidade de Motor ventilador do evaporador/);
    expect(JSON.stringify(await b.preparar({ itens: [{ peca: "tubo 3/8", quantidade: 2, unidade: "rolo" }] }, "compra 2 rolos de tubo 3/8"))).toMatch(/em m, a unidade do cadastro/);
    expect(JSON.stringify(await b.preparar({ itens: [{ peca: "tubo 3/8", quantidade: 2 }], prazo: "2026-12-01" }, "compra 2 m de tubo 3/8 para dia 1"))).toMatch(/01\/12\/2026 já passou/);
  });

  it("mais itens do que cabem no cartão: nada é preparado pela metade", async () => {
    const oito = Array.from({ length: 8 }, (_, k) => ({ id: `mx${k}`, ordemServicoId: "os304", produtoId: null, descricao: `Peça avulsa ${k}`, unidade: "un", quantidade: 1 }));
    expect((await b.preparar({ itens: oito.map((x) => ({ peca: x.descricao, quantidade: 1 })) }, "compra 1 de cada peça avulsa")).erro).toBe("O cartão leva até 7 itens. Peça o resto em outro pedido.");
    await b.prisma.produto.createMany({ data: oito.map((x, k) => ({ id: `px${k}`, empresaId: "e1", codigo: 900 + k, nome: `Peça em falta ${k}`, unidade: "un", saldo: 0 })) });
    await b.prisma.osItemOrcamento.create({ data: { id: "ix", ordemServicoId: "os304", tipo: "SERVICO", descricao: "Troca geral", quantidade: 1, valorUnitario: 1, valorTotal: 1, ordem: 0 } });
    await b.prisma.osMaterial.createMany({ data: oito.map((x, k) => ({ ...x, osItemId: "ix", produtoId: `px${k}`, comportamento: "VENDA_A_PARTE", valorVendaUnit: 1 })) });
    expect((await b.preparar({ os: "304", faltantes: true }, "pede o que falta da 304")).erro).toBe("A OS-304 tem 8 itens em falta, e o cartão leva até 7. O pedido completo é em Solicitar compra, na tela da OS.");
    await b.prisma.osItemOrcamento.delete({ where: { id: "ix" } });
    await b.prisma.produto.deleteMany({ where: { id: { startsWith: "px" } } });
  });

  it("a permissão é a da tela: sem Compras, só com OS; sem nenhuma das duas, nem prepara nem confirma; outra empresa não aparece", async () => {
    const entrada = { itens: [{ peca: "compressor 18000", quantidade: 1 }] }, fala = "compra 1 compressor 18000";
    const p = await b.cartao(entrada, fala), permissoes: any = permissoesTotais();
    permissoes.compras = Object.fromEntries(Object.keys(permissoes.compras).map((k) => [k, false]));
    b.entrar({ role: "OPERADOR", permissoes });
    expect((await b.preparar(entrada, fala)).erro).toBe("O perfil só faz pedido de compra de uma OS. Informe a OS.");
    expect((await b.confirmar(p.token)).status).toBe(403);
    expect((await b.cartao({ ...entrada, os: "303" }, "compra 1 compressor 18000 para a 303")).linhas[0]).toMatch(/^OS: OS-303/);
    permissoes.ordens = { ...permissoes.ordens, editar: false };
    b.entrar({ role: "OPERADOR", permissoes });
    expect((await b.preparar({ ...entrada, os: "303" }, "compra 1 compressor 18000 para a 303")).proposta).toBeUndefined();
    b.entrar({ empresaId: "e2", id: "u-e2" });
    expect((await b.preparar({ os: "301", faltantes: true }, "pede o que falta da 301")).proposta).toBeUndefined();
  });
});

describe("o valor de cada item é o que a pessoa disse", () => {
  const entrada = (valor: number) => ({ itens: [{ peca: "compressor", quantidade: 1, valor }] });
  it("dito, passa; inventado, volta", () => {
    expect(acaoSemPedido(FERRAMENTA, entrada(1500), ["compra o compressor por mil e quinhentos"])).toBeNull();
    expect(acaoSemPedido(FERRAMENTA, entrada(900), ["compra o compressor"])).toMatch(/O valor de cada item/);
  });
});
