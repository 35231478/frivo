/**
 * Varredura do app, velocidade (docs/varredura/app.md, seção Velocidade):
 *  - g1-06: pedidos iguais em curso viram um só (lista e retrato);
 *  - g1-07: a volta ao app não rebaixa a OS guardada há pouco; o catálogo vale por um dia;
 *  - g1-08 e g2-73: as leituras independentes do servidor saem juntas;
 *  - g1-09, g2-71: as vistas e as câmeras carregam só quando abrem (next/dynamic);
 *  - g2-67, g3-45: miniaturas pela versão pequena da foto, com lazy;
 *  - g3-27: "Ler etiqueta" não processa a foto que só é lida.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { CATALOGO_RECENTE_MS, MotorSync, RETRATO_RECENTE_MS } from "@/lib/tecnico/offline/motor";

const ler = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const json = (d: unknown) => new Response(JSON.stringify(d), { status: 200, headers: { "content-type": "application/json" } });

function retrato(id: string) {
  return {
    cartao: { atividadeId: id, osId: "os1", osNumero: "OS-1" },
    execucao: { atividade: { id, titulo: gravado ? "Preventiva (com o que subiu)" : "Preventiva", status: "AGENDADA", tipoOs: null }, os: { id: "os1", numero: "OS-1" }, bloqueada: false, equipamentos: [], adicionais: [], conclusao: {} },
    equipamentosUnidade: [], checklistsPorTipo: {}, geradoEm: new Date().toISOString(),
    ...(marca && { marca }),
  };
}
/** A marca do que o servidor já gravou na OS (null = retrato sem marca) */
let marca: string | null = null;

let banco: BancoTecnico;
let motor: MotorSync;
let pedidos: string[];
let relogio: number;
/** O servidor já gravou o que o aparelho enviou (o retrato pedido depois disso vem com ele) */
let gravado: boolean;

beforeEach(async () => {
  (globalThis as any).indexedDB = new IDBFactory();
  banco = await BancoTecnico.abrir("uV");
  pedidos = [];
  relogio = 1_000_000;
  gravado = false;
  marca = null;
  const fetch = (async (url: string, init?: RequestInit) => {
    pedidos.push(url);
    // A resposta demora um pouco (para haver pedidos "em curso" ao mesmo tempo)
    await new Promise((r) => setTimeout(r, 10));
    if (url === "/api/tecnico/sync") {
      gravado = true;
      const { operacoes } = JSON.parse(String(init!.body)) as { operacoes: { id: string }[] };
      return json({ resultados: operacoes.map((o) => ({ id: o.id, ok: true, status: 201, dados: {} })) });
    }
    if (url.endsWith("?marca=1")) return json({ marca });
    if (url.startsWith("/api/tecnico/atividades/")) return json(retrato(decodeURIComponent(url.split("/").pop()!)));
    if (url === "/api/tecnico/meu-dia") return json({ atividades: [], anteriores: [] });
    if (url === "/api/tecnico/catalogo") return json({ produtos: [{ id: "p1" }] });
    return new Response("{}", { status: 404 });
  }) as unknown as typeof globalThis.fetch;
  motor = new MotorSync(banco, { fetch, online: () => true, agora: () => relogio });
});

describe("g1-06: pedidos iguais em curso viram um só", () => {
  it("o guia, o Meu dia e o porteiro pedindo o dia ao mesmo tempo: uma ida; depois de terminar, a próxima vai de novo", async () => {
    const [a, b, c] = await Promise.all([
      motor.baixarLista("meuDia", "/api/tecnico/meu-dia"),
      motor.baixarLista("meuDia", "/api/tecnico/meu-dia"),
      motor.baixarLista("meuDia", "/api/tecnico/meu-dia"),
    ]);
    expect(pedidos.filter((u) => u === "/api/tecnico/meu-dia")).toHaveLength(1);
    expect([a.doAparelho, b.dados, c.dados]).toEqual([false, a.dados, a.dados]);
    await motor.baixarLista("meuDia", "/api/tecnico/meu-dia");
    expect(pedidos.filter((u) => u === "/api/tecnico/meu-dia")).toHaveLength(2);
  });

  it("o retrato da OS pedido pela preparação e pela tela ao mesmo tempo: uma ida", async () => {
    await Promise.all([motor.baixarRetrato("a1"), motor.prepararSemSinal(["a1"]), motor.baixarRetrato("a1")]);
    expect(pedidos.filter((u) => u === "/api/tecnico/atividades/a1")).toHaveLength(1);
    expect((await banco.retrato("a1"))?.retrato.execucao.atividade.id).toBe("a1");
  });

  it("depois de um envio, a leitura da OS que saiu ANTES (a OS aberta logo depois do 'Cheguei') não vale: o retrato é pedido de novo", async () => {
    const lendo = motor.baixarRetrato("a1");
    await motor.registrar([{ tipo: "avisoCliente", atividadeId: "a1", dados: { evento: "CHEGOU" } } as never]);
    await motor.sincronizar();
    expect((await lendo)?.execucao.atividade.titulo).toBe("Preventiva"); // a leitura de antes trouxe o retrato velho
    expect(pedidos.filter((u) => u === "/api/tecnico/atividades/a1")).toHaveLength(2);
    expect((await banco.retrato("a1"))?.retrato.execucao.atividade.titulo).toBe("Preventiva (com o que subiu)");
    expect((await banco.fila()).filter((o) => o.estado !== "enviada")).toEqual([]);
  });
});

describe("g1-07: a volta ao app não rebaixa o que é recente", () => {
  it("prepararSemSinal com recenteMs pula a OS guardada há pouco e baixa a que não está no aparelho; sem recenteMs, baixa todas", async () => {
    await motor.prepararSemSinal(["a1"]);
    expect(pedidos).toEqual(["/api/tecnico/atividades/a1"]);
    await motor.prepararSemSinal(["a1", "a2"], { recenteMs: RETRATO_RECENTE_MS });
    expect(pedidos).toEqual(["/api/tecnico/atividades/a1", "/api/tecnico/atividades/a2"]);
    await motor.prepararSemSinal(["a1", "a2"]);
    expect(pedidos.filter((u) => u.endsWith("/a1"))).toHaveLength(2);
    expect(pedidos.filter((u) => u.endsWith("/a2"))).toHaveLength(2);
  });

  it("a OS guardada há mais que o limite é baixada de novo", async () => {
    await motor.prepararSemSinal(["a1"]);
    await new Promise((r) => setTimeout(r, 15));
    await motor.prepararSemSinal(["a1"], { recenteMs: 5 });
    expect(pedidos.filter((u) => u.endsWith("/a1"))).toHaveLength(2);
  });

  it("24/12: a OS em andamento, mesmo recente, confere a marca: só baixa inteira quando o colega avançou", async () => {
    const { emAndamentoDoDia } = await import("@/components/tecnico/meu-dia");
    const cartao = (atividadeId: string, status: string) => ({ atividadeId, status }) as never;
    const dia = { atividades: [cartao("a1", "EM_ANDAMENTO"), cartao("a2", "AGENDADA")], anteriores: [cartao("a0", "EM_ANDAMENTO")] };
    expect(emAndamentoDoDia(dia)).toEqual(["a1", "a0"]);
    marca = "m1";
    await motor.prepararSemSinal(["a1", "a2"]);
    pedidos.length = 0;
    const conferir = () => motor.conferirRetrato("a1");
    await conferir();
    expect(pedidos).toEqual(["/api/tecnico/atividades/a1?marca=1"]); // nada mudou: poucos bytes
    marca = "m2";
    await conferir();
    expect(pedidos.slice(1)).toEqual(["/api/tecnico/atividades/a1?marca=1", "/api/tecnico/atividades/a1"]);
    expect((await banco.retrato("a1"))?.retrato.marca).toBe("m2");
  });

  it("o catálogo baixado hoje vale (sem ida ao servidor); com mais de um dia, baixa de novo", async () => {
    const primeiro = await motor.listaRecente("catalogo", "/api/tecnico/catalogo", CATALOGO_RECENTE_MS);
    expect(primeiro.doAparelho).toBe(false);
    relogio += CATALOGO_RECENTE_MS - 1;
    const guardado = await motor.listaRecente<{ produtos: unknown[] }>("catalogo", "/api/tecnico/catalogo", CATALOGO_RECENTE_MS);
    expect(guardado).toMatchObject({ doAparelho: true, dados: { produtos: [{ id: "p1" }] } });
    expect(pedidos.filter((u) => u === "/api/tecnico/catalogo")).toHaveLength(1);
    relogio += 2;
    expect((await motor.listaRecente("catalogo", "/api/tecnico/catalogo", CATALOGO_RECENTE_MS)).doAparelho).toBe(false);
    expect(pedidos.filter((u) => u === "/api/tecnico/catalogo")).toHaveLength(2);
  });

  it("o Meu dia usa os dois limites; abrir a OS continua buscando a cópia nova (contexto)", () => {
    const dia = ler("components/tecnico/meu-dia.tsx");
    expect(dia).toContain("{ recenteMs: RETRATO_RECENTE_MS }");
    expect(dia).toContain("for (const id of emAndamentoDoDia(x.dados)) void motor.conferirRetrato(id);");
    expect(dia).toContain('motor.listaRecente("catalogo", "/api/tecnico/catalogo", CATALOGO_RECENTE_MS)');
    expect(ler("components/tecnico/contexto.tsx")).toMatch(/motor\.baixarRetrato\(atividadeId\)/);
    expect(RETRATO_RECENTE_MS).toBe(10 * 60_000);
  });
});

describe("g1-08 e g2-73: leituras do servidor juntas", () => {
  it("a página do app lê os módulos, o porteiro, o desempenho e o primeiro acesso num Promise.all só", () => {
    const p = ler("app/tecnico/page.tsx");
    expect(p).toMatch(/\[porteiro, qrcodes, estoque, comMapa, noDesempenho, primeiroAcesso, comFinanceiro, comIa, documentos\] = await Promise\.all\(/);
    expect(p).not.toMatch(/const (qrcodes|estoque|comMapa) = await temModulo/);
  });
  it("o retrato da OS lê não concluída, autoria, cadastros em campo, desvínculo e unidade externa juntos", () => {
    const r = ler("app/api/tecnico/atividades/[atividadeId]/route.ts");
    expect(r).toMatch(/\[naoConcluida, autoria, meusCadastros, desvincular, fotosExterna, sugeridas, prazos\] = await Promise\.all\(/);
  });
});

describe("g1-09 e g2-71: o que só carrega quando abre", () => {
  it("a casca carrega a OS, o Chat, o Perfil e o Desempenho sob demanda; o contador do chat fica à parte", () => {
    const casca = ler("components/tecnico/app-tecnico.tsx");
    for (const [modulo, nome] of [["execucao", "VistaOs"], ["chat", "VistaChat"], ["perfil", "PerfilTecnico"], ["desempenho", "DesempenhoTecnico"]]) {
      expect(casca).toContain(`telaSobDemanda(() => import("@/components/tecnico/${modulo}").then((m) => m.${nome}))`);
      expect(casca).not.toMatch(new RegExp(`^import \\{[^}]*\\b${nome}\\b[^}]*\\} from`, "m"));
    }
    expect(casca).toMatch(/from "@\/components\/tecnico\/chat-nao-lidas"/);
  });
  it("a OS carrega a câmera rápida, a conferência e o leitor de etiqueta só ao abrir", () => {
    const os = ler("components/tecnico/execucao.tsx");
    for (const [modulo, nome] of [["camera-rapida", "CameraRapida"], ["conferencia-rapida", "ConferenciaRapida"], ["leitor-etiqueta", "LeitorEtiqueta"]]) {
      expect(os).toContain(`const ${nome} = dynamic(() => import("@/components/tecnico/${modulo}")`);
    }
    expect(os).toContain('import { useRapida } from "@/components/tecnico/use-rapida"');
    expect(os).not.toMatch(/import \{[^}]*\bLeitorEtiqueta\b/);
  });
  it("câmeras do Meu dia, do veículo e do primeiro acesso: só ao abrir", () => {
    expect(ler("components/tecnico/qr-equipamento.tsx")).toContain('const ScannerQR = dynamic(() => import("@/components/os/scanner-qr")');
    expect(ler("components/tecnico/fotos-veiculo-app.tsx")).toContain('const CameraSequencia = dynamic(() => import("@/components/tecnico/camera-sequencia")');
    const guia = ler("components/tecnico/primeiro-acesso-telas.tsx");
    expect(guia).not.toMatch(/^import .* from "@\/lib\/qr\/leitor";/m);
    expect(guia).toContain('await import("@/lib/qr/leitor")');
  });
});

describe("g2-67, g3-45 e g3-27: imagens", () => {
  it("miniaturas pela versão pequena (?tam=mini), com tamanho e lazy; a foto do aparelho continua a local", async () => {
    const { srcMiniatura, srcFoto } = await import("@/components/tecnico/fotos-equipamento");
    expect(srcMiniatura({ id: "f1" })).toBe("/api/fotos-atendimento/f1?tam=mini");
    expect(srcMiniatura({ id: null, local: "blob:x" })).toBe("blob:x");
    expect(srcFoto({ id: "f1" })).toBe("/api/fotos-atendimento/f1");
    expect(ler("components/tecnico/captura.tsx")).toMatch(/<img src=\{src\} alt=\{alt\} width=\{80\} height=\{80\} loading="lazy" decoding="async"/);
    expect(ler("components/tecnico/conferencia-rapida.tsx")).toMatch(/<img src=\{srcMiniatura\(f\)\}[^>]*loading="lazy"/);
  });
  it("'Ler etiqueta' da condensadora só lê a foto: sem onFoto, sem redução nem marca d'água", () => {
    expect(ler("components/tecnico/unidade-externa.tsx")).toMatch(/<BotaoFoto onde="etiqueta" rotulo="Ler etiqueta" aoEscolher=/);
    expect(ler("components/tecnico/captura.tsx")).toMatch(/aoEscolher\?\.\(f\);\s*if \(!onFoto\) return;/);
  });
});
