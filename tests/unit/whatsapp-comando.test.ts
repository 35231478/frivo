/** COMANDO PELO WHATSAPP: as regras puras, a identidade do servidor (quem pode abrir uma) e o formato dos botões da Meta */
import { afterEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { lerAviso } from "@/lib/whatsapp/aviso";
import {
  ALFABETO_CODIGO, comandoAtivo, faltasDaOs, gravarComandoAtivo, idDoBotao, lerBotao, lerCodigo, MSG, paraOAtendimento, pedeComando, respostaDigitada, resumoDoCartao, textoDoCodigo,
} from "@/lib/whatsapp/comando/regras";
import { enviarBotoes } from "@/lib/whatsapp/meta";

const doCookie = vi.hoisted(() => vi.fn(async () => ({ user: { id: "do-cookie" } })));
vi.mock("next-auth", () => ({ default: () => ({ handlers: {}, signIn: vi.fn(), signOut: vi.fn(), auth: doCookie }), CredentialsSignin: class extends Error {} }));
vi.mock("next-auth/providers/credentials", () => ({ default: (x: unknown) => x }));
const RAIZ = path.resolve(__dirname, "../..");
afterEach(() => vi.unstubAllGlobals());

describe("a chave da empresa", () => {
  it("só `true` liga, e gravar não apaga o resto", () => {
    for (const c of [null, {}, [], "x", { comando: null }, { comando: { ativo: "true" } }, { comando: { ativo: 1 } }, { comando: true }]) expect(comandoAtivo(c)).toBe(false);
    expect(comandoAtivo(gravarComandoAtivo({ alarmes: 1 }, true))).toBe(true);
    expect(gravarComandoAtivo({ alarmes: 1 }, false)).toEqual({ alarmes: 1, comando: { ativo: false } });
  });
});

describe("a mensagem", () => {
  it("o código só vale na mensagem que a tela monta", () => {
    expect(lerCodigo(textoDoCodigo("ABCD2345"))).toBe("ABCD2345");
    expect(lerCodigo("  conectar frivo abcd 2345 ")).toBe("ABCD2345");
    for (const t of [null, "ABCD-2345", "Conectar Frivo ABCD-234", "Conectar Frivo ABCD-2340", "abre os Conectar Frivo ABCD-2345"]) expect(lerCodigo(t)).toBeNull();
    expect(ALFABETO_CODIGO).not.toMatch(/[01OIL]/);
  });
  it("Confirmar digitado é a palavra inteira", () => {
    for (const t of ["Confirmar", "confirma", "Confirmo.", "pode confirmar", "sim"]) expect(respostaDigitada(t)).toBe("confirmar");
    for (const t of ["cancelar", "Cancela", "não"]) expect(respostaDigitada(t)).toBe("cancelar");
    for (const t of ["confirmar com o cliente", "não gela", "sim, mas troca a data", "ok", null]) expect(respostaDigitada(t)).toBeNull();
  });
  it("o botão traz a resposta e o cartão; id torto não vale", () => {
    expect(lerBotao(idDoBotao("confirmar", "cmabc12345"))).toEqual({ resposta: "confirmar", comandoId: "cmabc12345" });
    for (const id of [null, "", "cmd:apagar:cmabc12345", "cmd:confirmar:", "cmd:confirmar:a b", "x:cmd:confirmar:cmabc12345"]) expect(lerBotao(id)).toBeNull();
  });
  it("Atendimento na frente manda para a caixa; só pedido daqui vai à IA", () => {
    expect(paraOAtendimento("Atendimento: falar com o financeiro")).toBe(true);
    expect(paraOAtendimento("abre um atendimento pra padaria")).toBe(false);
    expect(pedeComando(["abre uma os pra padaria"])).toBe(true);
    for (const t of ["bom dia", "fecha a OS-107", "lança a despesa de 50 reais", "emite a nota da OS-107", "cobra o cliente"]) expect(pedeComando([t])).toBe(false);
  });
  it("o id do botão vem do aviso da Meta; a mensagem comum não ganha o campo", () => {
    const aviso = (msg: object) => lerAviso({ object: "whatsapp_business_account", entry: [{ changes: [{ field: "messages", value: { metadata: { phone_number_id: "100000000000001" }, messages: [{ id: "wamid.1", from: "5511900000001", timestamp: "1797339600", ...msg }] } }] }] }).mensagens[0];
    expect(aviso({ type: "interactive", interactive: { type: "button_reply", button_reply: { id: "cmd:confirmar:cmabc12345", title: "Confirmar" } } })).toMatchObject({ tipo: "texto", texto: "Confirmar", botaoId: "cmd:confirmar:cmabc12345" });
    expect(aviso({ type: "text", text: { body: "cmd:confirmar:cmabc12345" } })).not.toHaveProperty("botaoId");
  });
});

describe("o cartão na conversa", () => {
  const linhas = ["Cliente: Padaria", "Tipo de OS: não informado"];
  it("com falta, diz o que falta e tira as linhas vazias; cabe no limite da Meta", () => {
    const faltas = faltasDaOs({ tipoOsId: "", descricao: "ok", tecnicos: [] });
    expect(faltas).toEqual(["tipo de OS", "o serviço", "quem executa"]);
    expect(resumoDoCartao({ titulo: "Nova OS", linhas, avisos: [] }, faltas)).toBe("*Nova OS*\nCliente: Padaria\n\nFalta informar: tipo de OS, o serviço, quem executa.");
    const longo = resumoDoCartao({ titulo: "Nova OS", linhas: Array(12).fill("x".repeat(200)), avisos: [] }, ["tipo de OS"]);
    expect(longo.length).toBeLessThanOrEqual(1024);
    expect(longo).toMatch(/Falta informar: tipo de OS\.$/);
  });
  it("as frases fixas são curtas e impessoais", () => {
    for (const t of Object.values(MSG)) { expect(t).not.toMatch(/!|você|por favor|com sucesso|Olá/i); for (const f of t.split(/(?<=\.)\s/)) expect(f.split(" ").length).toBeLessThanOrEqual(25); }
  });
  it("os botões saem no formato da Meta", async () => {
    const f = vi.fn(async (_u: string, _i: RequestInit) => new Response(JSON.stringify({ messages: [{ id: "wamid.X" }] })));
    vi.stubGlobal("fetch", f);
    await enviarBotoes({ phoneNumberId: "1", wabaId: "2", token: "t" }, "5511900000001", "a".repeat(2000), [{ id: "cmd:confirmar:x", titulo: "Confirmar" }], "wamid.IN");
    expect(JSON.parse(String(f.mock.calls[0][1].body))).toEqual({
      messaging_product: "whatsapp", recipient_type: "individual", to: "5511900000001", type: "interactive", context: { message_id: "wamid.IN" },
      interactive: { type: "button", body: { text: "a".repeat(1024) }, action: { buttons: [{ type: "reply", reply: { id: "cmd:confirmar:x", title: "Confirmar" } }] } },
    });
  });
});

describe("a identidade que o servidor abre", () => {
  it("fora dela, auth() é a do cookie, com os mesmos argumentos", async () => {
    const { auth } = await import("@/lib/auth");
    expect(await auth()).toEqual({ user: { id: "do-cookie" } });
    const req = {} as never;
    await (auth as unknown as (r: never) => unknown)(req);
    expect(doCookie).toHaveBeenLastCalledWith(req);
  });
  it("só o comando do WhatsApp abre uma, e a sessão não pode vir de fora", () => {
    const usos = execFileSync("git", ["grep", "-l", "--untracked", "comoUsuario(", "--", "app", "lib", "components"], { cwd: RAIZ, encoding: "utf8" }).trim().split("\n").filter((f) => f !== "lib/acesso/identidade-servidor.ts");
    expect(usos).toEqual(["lib/whatsapp/comando/processar-server.ts"]);
  });
});
