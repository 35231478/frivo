/**
 * Frivo IA, Fase 5: o SELO da proposta (lib/ia/acoes-token) e a proposta que a tela aceita (lib/ia/proposta).
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { assinarProposta, lerProposta, MSG_PROPOSTA_INVALIDA, MSG_PROPOSTA_VENCIDA, VALIDADE_PROPOSTA_MS } from "@/lib/ia/acoes-token";
import { propostasDosResultados, semSelo } from "@/lib/ia/proposta";

const antes = process.env.AUTH_SECRET;
beforeEach(() => { process.env.AUTH_SECRET = "segredo-de-teste"; });
afterEach(() => { if (antes === undefined) delete process.env.AUTH_SECRET; else process.env.AUTH_SECRET = antes; });

const base = { tipo: "criar_os" as const, dados: { clienteId: "c1" }, empresaId: "e1", usuarioId: "u1" };

describe("selo da proposta", () => {
  it("assina e lê de volta, com validade e referência única", () => {
    const t1 = assinarProposta(base, 1_000)!;
    const t2 = assinarProposta(base, 1_000)!;
    const l = lerProposta(t1, 2_000);
    expect(l.ok && l.conteudo).toMatchObject({ ...base, expira: 1_000 + VALIDADE_PROPOSTA_MS });
    const r1 = lerProposta(t1, 2_000), r2 = lerProposta(t2, 2_000);
    expect(r1.ok && r2.ok && r1.conteudo.ref !== r2.conteudo.ref).toBe(true);
  });

  it("recusa selo trocado, corpo mexido, outro segredo e lixo", () => {
    const t = assinarProposta(base)!;
    const [corpo, sel] = t.split(".");
    const mexido = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(corpo, "base64url").toString()), empresaId: "e2" })).toString("base64url");
    expect(lerProposta(`${mexido}.${sel}`)).toEqual({ ok: false, erro: MSG_PROPOSTA_INVALIDA });
    expect(lerProposta(`${corpo}.${sel[0] === "x" ? "y" : "x"}${sel.slice(1)}`).ok).toBe(false);
    expect(lerProposta(`${t}.extra`).ok).toBe(false);
    expect(lerProposta(123).ok).toBe(false);
    process.env.AUTH_SECRET = "outro";
    expect(lerProposta(t).ok).toBe(false);
  });

  it("vencida: avisa que venceu", () => {
    const t = assinarProposta(base, 0)!;
    expect(lerProposta(t, VALIDADE_PROPOSTA_MS + 1)).toEqual({ ok: false, erro: MSG_PROPOSTA_VENCIDA, vencida: true });
  });

  it("sem segredo no servidor: não há proposta", () => {
    delete process.env.AUTH_SECRET;
    const nextauth = process.env.NEXTAUTH_SECRET;
    delete process.env.NEXTAUTH_SECRET;
    try {
      expect(assinarProposta(base)).toBeNull();
    } finally { if (nextauth !== undefined) process.env.NEXTAUTH_SECRET = nextauth; }
  });
});

describe("proposta na resposta", () => {
  const p = { tipo: "criar_os", titulo: "Nova OS", linhas: ["Cliente: X"], avisos: [], token: "a.b" };
  it("sai dos resultados das ferramentas, a última de cada tipo; torta fica de fora", () => {
    const outra = { ...p, linhas: ["Cliente: Y"] };
    expect(propostasDosResultados([{ proposta: p }, { proposta: outra }, { proposta: { ...p, token: "" } }, { escolher: "cliente" }, null]))
      .toEqual([outra]);
    expect(propostasDosResultados([{ proposta: { ...p, tipo: "apagar" } }])).toEqual([]);
  });
  it("o modelo recebe a proposta sem o selo", () => {
    expect(semSelo({ proposta: p })).toEqual({ proposta: { tipo: "criar_os", titulo: "Nova OS", linhas: ["Cliente: X"], avisos: [], situacao: "aguardando confirmação na tela" } });
    expect(semSelo({ outra: 1 })).toEqual({ outra: 1 });
  });
});
