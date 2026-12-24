/**
 * ARQUIVOS FORA DO BANCO — o núcleo (lib/arquivos), sem banco:
 *  - a chave: empresa no caminho, nome não adivinhável, extensão pelo tipo; `chaveDaEmpresa` recusa outra empresa e
 *    truques de caminho;
 *  - guardar: desligado (sem token) → "desligado"; ligado → grava, confere tamanho e sha256 lendo de volta; falha em
 *    qualquer passo (gravar, ler, arquivo corrompido) → "falhou" e o que foi enviado é apagado (sem órfão);
 *  - camposDoArquivo: com chave → conteúdo vazio; sem → conteúdo no banco e pendente;
 *  - endereço assinado: só para chave da empresa, válido por poucos minutos (e o "CDN" recusa depois de expirar);
 *  - respostaDoArquivo: repassa com os mesmos cabeçalhos de segurança; grande → endereço assinado; outra empresa → 404.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

// PMOC PR C: o arquivo do laudo da qualidade do ar também conta como referência
vi.mock("@/lib/prisma", () => ({ prisma: { contratoEmpenho: { count: vi.fn(async () => 0) }, contratoAditivo: { count: vi.fn(async () => 0) }, manualEquipamento: { count: vi.fn(async () => 0) }, osAnexo: { count: vi.fn(async () => 0) }, osComentarioFoto: { count: vi.fn(async () => 0) }, laudoQualidadeAr: { count: vi.fn(async () => 0) }, laudoQualidadeArHistorico: { count: vi.fn(async () => 0) }, projetoDocumento: { count: vi.fn(async () => 0) }, equipamento: { count: vi.fn(async () => 0) }, anotacaoImagem: { count: vi.fn(async () => 0) }, whatsappMensagem: { count: vi.fn(async () => 0) }, fotoAtendimento: { count: vi.fn(async () => 0) }, relatorioPdf: { count: vi.fn(async () => 0) }, relatorioOsPdf: { count: vi.fn(async () => 0) }, tecnicoAssinatura: { count: vi.fn(async () => 0) }, tecnico: { count: vi.fn(async () => 0) }, documentoEmpresa: { count: vi.fn(async () => 0) }, licitacao: { count: vi.fn(async () => 0) }, orcamentoIaDocumento: { count: vi.fn(async () => 0) }, documentoImportado: { count: vi.fn(async () => 0) }, anexoExcluido: { count: vi.fn(async () => 0) }, produtoFoto: { count: vi.fn(async () => 0) } } })); /* Frivo IA, Fase 3: o documento do "Elaborar com a IA" também */ /* Licitações, fase 1: o documento da empresa e o PDF do edital também */ /* R1 Executado por: a assinatura do colaborador (atual e histórico) também */ // Projetos O-1: o documento da obra também referencia; Anotações 02/12: a imagem anexada à anotação interna também; Atendimento WhatsApp: a mídia da conversa também; R1: a foto do atendimento e o PDF do relatório da atividade também

import { chaveDaEmpresa, dataUrlDe, extensaoDoTipo, novaChave, sha256Hex } from "@/lib/arquivos/chave";
import { armazenamento, armazenamentoLigado, definirArmazenamento } from "@/lib/arquivos/armazenamento";
import { armazenamentoEmMemoria } from "@/lib/arquivos/memoria";
import {
  apagarNuncaReferenciado, camposDoArquivo, comConteudo, conteudoComoDataUrl, criarComArquivo, enderecoAssinado, guardar,
  lerBytes, LIMITE_REPASSAR_BYTES, respostaDoArquivo, VALIDADE_ENDERECO_MS,
} from "@/lib/arquivos/servidor";
import { prisma } from "@/lib/prisma";

afterEach(() => { definirArmazenamento(undefined); vi.unstubAllEnvs(); });

const bytes = (n = 300, b = 7) => new Uint8Array(Array.from({ length: n }, (_, i) => (i * b) % 251));
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);

describe("a chave do arquivo", () => {
  it("empresa no caminho, tipo, ano/mês e nome de 128 bits; extensão pelo tipo", () => {
    const c = novaChave("emp_1", "chat", "image/jpeg", new Date("2027-03-05T10:00:00Z"));
    expect(c).toMatch(/^emp_1\/chat\/2027\/03\/[0-9a-f]{32}\.jpg$/);
    expect(novaChave("emp_1", "chat", "image/jpeg")).not.toBe(novaChave("emp_1", "chat", "image/jpeg"));
    expect(novaChave("e", "os-anexo", "application/pdf", new Date("2027-12-31T23:00:00Z"), "a".repeat(32))).toBe(`e/os-anexo/2027/12/${"a".repeat(32)}.pdf`);
    expect(extensaoDoTipo("application/x-desconhecido")).toBe("bin");
  });
  it("empresa com caractere estranho não vira caminho", () => {
    expect(() => novaChave("../x", "chat", "image/jpeg")).toThrow();
    expect(() => novaChave("a/b", "chat", "image/jpeg")).toThrow();
  });
  it("chaveDaEmpresa: só a da própria empresa, e sem truques de caminho", () => {
    const c = novaChave("emp_1", "chat", "image/jpeg");
    expect(chaveDaEmpresa(c, "emp_1")).toBe(true);
    expect(chaveDaEmpresa(c, "emp_2")).toBe(false);
    expect(chaveDaEmpresa(c.replace("emp_1", "emp_10"), "emp_1")).toBe(false);
    expect(chaveDaEmpresa(`emp_1/chat/2027/03/../../emp_2/chat/2027/03/${"a".repeat(32)}.jpg`, "emp_1")).toBe(false);
    expect(chaveDaEmpresa(`emp_1/outro/2027/03/${"a".repeat(32)}.jpg`, "emp_1")).toBe(false);
    expect(chaveDaEmpresa(null, "emp_1")).toBe(false);
  });
  it("sha256 e data URL", () => {
    expect(sha256Hex(new TextEncoder().encode("abc"))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(dataUrlDe("image/png", new Uint8Array([1, 2]))).toBe("data:image/png;base64,AQI=");
  });
});

describe("ligado só com o token", () => {
  it("sem BLOB_READ_WRITE_TOKEN: desligado, e guardar diz \"desligado\"", async () => {
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "");
    expect(await armazenamento()).toBeNull();
    expect(await armazenamentoLigado()).toBe(false);
    expect(await guardar("emp_1", "chat", bytes(), "image/jpeg")).toEqual({ ok: false, motivo: "desligado" });
  });
  it("com o token: ligado (a implementação do Vercel Blob, sem ler o token em código nosso)", async () => {
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "vercel_blob_rw_teste_falso");
    expect(await armazenamentoLigado()).toBe(true);
  });
});

describe("guardar: envia, confere e só então devolve a chave", () => {
  it("ligado: grava com a empresa na chave e o sha256 confere", async () => {
    const m = armazenamentoEmMemoria(); definirArmazenamento(m);
    const b = bytes();
    const g = await guardar("emp_1", "chat", b, "image/jpeg", { cacheSegundos: 60 });
    expect(g.ok).toBe(true);
    if (!g.ok) return;
    expect(g.chave.startsWith("emp_1/chat/")).toBe(true);
    expect(g.sha256).toBe(sha256Hex(b));
    expect(g.tamanho).toBe(300);
    expect(m.arquivos.get(g.chave)?.cacheSegundos).toBe(60);
  });
  it.each(["gravar", "ler", "corromper"] as const)("falha em \"%s\": devolve \"falhou\" e não deixa arquivo órfão", async (f) => {
    const m = armazenamentoEmMemoria(); definirArmazenamento(m);
    m.falhar.add(f);
    const g = await guardar("emp_1", "os-anexo", bytes(), "application/pdf");
    expect(g).toEqual({ ok: false, motivo: "falhou" });
    expect(m.arquivos.size).toBe(0);
  });
  it("camposDoArquivo: com chave o conteúdo fica vazio; sem, vai para o banco marcado como pendente", () => {
    expect(camposDoArquivo({ ok: true, chave: "k", sha256: "s", tamanho: 1 }, "data:x")).toEqual({ conteudo: "", chaveArquivo: "k", sha256: "s", arquivoPendente: false });
    expect(camposDoArquivo({ ok: false, motivo: "falhou" }, "data:x")).toEqual({ conteudo: "data:x", chaveArquivo: null, sha256: null, arquivoPendente: true });
    expect(camposDoArquivo({ ok: false, motivo: "desligado" }, "data:x").arquivoPendente).toBe(true);
  });
});

describe("falha no meio: nem arquivo órfão nem linha sem arquivo", () => {
  it("o banco falhou depois do envio: o arquivo (nunca referenciado) é apagado e o erro segue", async () => {
    const m = armazenamentoEmMemoria(); definirArmazenamento(m);
    const g = await guardar("emp_1", "chat", bytes(), "image/jpeg");
    if (!g.ok) throw new Error("esperava ok");
    await expect(criarComArquivo([g], async () => { throw new Error("banco caiu"); })).rejects.toThrow("banco caiu");
    expect(m.arquivos.has(g.chave)).toBe(false);
    expect(m.apagadas).toContain(g.chave);
  });
  it("deu certo: a linha é criada e o arquivo fica", async () => {
    const m = armazenamentoEmMemoria(); definirArmazenamento(m);
    const g = await guardar("emp_1", "chat", bytes(), "image/jpeg");
    if (!g.ok) throw new Error("esperava ok");
    expect(await criarComArquivo([g, null], async () => "linha")).toBe("linha");
    expect(m.arquivos.has(g.chave)).toBe(true);
  });
  it("apagarNuncaReferenciado: o que alguma linha referencia nunca se apaga", async () => {
    const m = armazenamentoEmMemoria(); definirArmazenamento(m);
    const g = await guardar("emp_1", "chat", bytes(), "image/jpeg");
    if (!g.ok) throw new Error("esperava ok");
    vi.mocked(prisma.osAnexo.count).mockResolvedValueOnce(1);
    expect(await apagarNuncaReferenciado(g.chave)).toBe(false);
    expect(m.arquivos.has(g.chave)).toBe(true);
    expect(await apagarNuncaReferenciado(g.chave)).toBe(true);
    expect(m.arquivos.has(g.chave)).toBe(false);
  });

  it("Anotações 02/12: a imagem anexada à anotação interna é um tipo nosso, e a linha dela também segura o arquivo", async () => {
    const m = armazenamentoEmMemoria(); definirArmazenamento(m);
    const g = await guardar("emp_1", "anotacao", bytes(), "image/jpeg");
    if (!g.ok) throw new Error("esperava ok");
    expect(g.chave).toMatch(/^emp_1\/anotacao\/\d{4}\/\d{2}\/[0-9a-f]{32}\.jpg$/);
    expect(chaveDaEmpresa(g.chave, "emp_1")).toBe(true);
    expect(chaveDaEmpresa(g.chave, "emp_2")).toBe(false);
    vi.mocked(prisma.anotacaoImagem.count).mockResolvedValueOnce(1);
    expect(await apagarNuncaReferenciado(g.chave)).toBe(false);
    expect(m.arquivos.has(g.chave)).toBe(true);
  });

  it("Frivo IA, Fase 3: o documento do \"Elaborar com a IA\" também segura o arquivo", async () => {
    const m = armazenamentoEmMemoria(); definirArmazenamento(m);
    const g = await guardar("emp_1", "orcamento-anexo", bytes(), "application/pdf");
    if (!g.ok) throw new Error("esperava ok");
    vi.mocked(prisma.orcamentoIaDocumento.count).mockResolvedValueOnce(1);
    expect(await apagarNuncaReferenciado(g.chave)).toBe(false);
    expect(m.arquivos.has(g.chave)).toBe(true);
  });

  it("Contrato público: o termo aditivo é um tipo nosso, e a linha dele também segura o arquivo", async () => {
    const m = armazenamentoEmMemoria(); definirArmazenamento(m);
    const g = await guardar("emp_1", "contrato-publico", bytes(), "application/pdf");
    if (!g.ok) throw new Error("esperava ok");
    expect(chaveDaEmpresa(g.chave, "emp_1")).toBe(true);
    vi.mocked(prisma.contratoAditivo.count).mockResolvedValueOnce(1);
    expect(await apagarNuncaReferenciado(g.chave)).toBe(false);
    expect(m.arquivos.has(g.chave)).toBe(true);
  });
  it("Importações: o documento da fila também segura o arquivo", async () => {
    const m = armazenamentoEmMemoria(); definirArmazenamento(m);
    const g = await guardar("emp_1", "conta-pagar-anexo", bytes(), "application/pdf");
    if (!g.ok) throw new Error("esperava ok");
    vi.mocked(prisma.documentoImportado.count).mockResolvedValueOnce(1);
    expect(await apagarNuncaReferenciado(g.chave)).toBe(false);
    expect(m.arquivos.has(g.chave)).toBe(true);
  });

  it("Contrato público: a nota de empenho é um tipo nosso, e a linha dela também segura o arquivo", async () => {
    const m = armazenamentoEmMemoria(); definirArmazenamento(m);
    const g = await guardar("emp_1", "contrato-publico", bytes(), "application/pdf");
    if (!g.ok) throw new Error("esperava ok");
    expect(chaveDaEmpresa(g.chave, "emp_1")).toBe(true);
    vi.mocked(prisma.contratoEmpenho.count).mockResolvedValueOnce(1);
    expect(await apagarNuncaReferenciado(g.chave)).toBe(false);
    expect(m.arquivos.has(g.chave)).toBe(true);
  });
  it("Produtos: a foto do produto também segura o arquivo", async () => {
    const m = armazenamentoEmMemoria(); definirArmazenamento(m);
    const g = await guardar("emp_1", "produto-foto", bytes(), "image/jpeg");
    if (!g.ok) throw new Error("esperava ok");
    vi.mocked(prisma.produtoFoto.count).mockResolvedValueOnce(1);
    expect(await apagarNuncaReferenciado(g.chave)).toBe(false);
    expect(m.arquivos.has(g.chave)).toBe(true);
  });

  it("Frivo IA, manuais: é um tipo nosso (abre pela rota), e a linha dele também segura o arquivo", async () => {
    const m = armazenamentoEmMemoria(); definirArmazenamento(m);
    const g = await guardar("emp_1", "manual-equipamento", bytes(), "application/pdf");
    if (!g.ok) throw new Error("esperava ok");
    expect(chaveDaEmpresa(g.chave, "emp_1")).toBe(true);
    expect(chaveDaEmpresa(g.chave, "emp_2")).toBe(false);
    vi.mocked(prisma.manualEquipamento.count).mockResolvedValueOnce(1);
    expect(await apagarNuncaReferenciado(g.chave)).toBe(false);
    expect(m.arquivos.has(g.chave)).toBe(true);
  });
});

describe("leitura: dos dois", () => {
  it("sem chave: o conteúdo do banco, como hoje; com chave: do armazenamento", async () => {
    const m = armazenamentoEmMemoria(); definirArmazenamento(m);
    const g = await guardar("emp_1", "chat", JPG, "image/jpeg");
    if (!g.ok) throw new Error("esperava ok");
    const doBanco = dataUrlDe("image/jpeg", JPG);
    expect(await lerBytes({ conteudo: doBanco })).toEqual(JPG);
    expect(await lerBytes({ conteudo: "", chaveArquivo: g.chave })).toEqual(JPG);
    expect(await conteudoComoDataUrl({ conteudo: "", chaveArquivo: g.chave, tipo: "image/jpeg" })).toBe(doBanco);
    expect(await conteudoComoDataUrl({ conteudo: doBanco })).toBe(doBanco);
    // indisponível: some da lista em vez de quebrar quem monta o PDF
    expect(await comConteudo([{ conteudo: "", chaveArquivo: g.chave, tipo: "image/jpeg" }, { conteudo: "", chaveArquivo: "emp_1/chat/2027/03/" + "b".repeat(32) + ".jpg", tipo: "image/jpeg" }, { conteudo: doBanco }]))
      .toEqual([{ conteudo: doBanco, chaveArquivo: g.chave, tipo: "image/jpeg" }, { conteudo: doBanco }]);
  });
});

describe("endereço assinado", () => {
  it("só para a chave da empresa; vale poucos minutos e o \"CDN\" recusa depois", async () => {
    const m = armazenamentoEmMemoria(); definirArmazenamento(m);
    const g = await guardar("emp_1", "os-anexo", bytes(), "application/pdf");
    if (!g.ok) throw new Error("esperava ok");
    const agora = Date.UTC(2027, 2, 5, 12);
    const url = await enderecoAssinado("emp_1", g.chave, agora);
    expect(url).toBeTruthy();
    expect(Number(new URL(url!).searchParams.get("validoAte"))).toBe(agora + VALIDADE_ENDERECO_MS);
    expect(VALIDADE_ENDERECO_MS).toBeLessThanOrEqual(5 * 60_000);
    expect(m.abrirEndereco(url!, agora + 60_000)).toEqual(bytes());
    expect(m.abrirEndereco(url!, agora + VALIDADE_ENDERECO_MS + 1)).toBeNull();
    expect(await enderecoAssinado("emp_2", g.chave, agora)).toBeNull();
  });
});

describe("respostaDoArquivo (a rota já conferiu a permissão)", () => {
  it("com chave: repassa os mesmos bytes, com os mesmos cabeçalhos de segurança de hoje", async () => {
    const m = armazenamentoEmMemoria(); definirArmazenamento(m);
    const g = await guardar("emp_1", "chat", JPG, "image/jpeg");
    if (!g.ok) throw new Error("esperava ok");
    const hoje = await respostaDoArquivo("emp_1", { nome: "foto.jpg", conteudo: dataUrlDe("image/jpeg", JPG) }, true);
    const fora = await respostaDoArquivo("emp_1", { nome: "foto.jpg", conteudo: "", chaveArquivo: g.chave, tipo: "image/jpeg", tamanho: JPG.length }, true);
    expect(fora.status).toBe(200);
    expect(new Uint8Array(await fora.arrayBuffer())).toEqual(JPG);
    for (const h of ["Content-Type", "Content-Disposition", "X-Content-Type-Options", "Content-Security-Policy", "Cache-Control"]) expect(fora.headers.get(h)).toBe(hoje.headers.get(h));
  });
  it("miniatura: cache longo", async () => {
    const m = armazenamentoEmMemoria(); definirArmazenamento(m);
    const g = await guardar("emp_1", "chat-miniatura", JPG, "image/jpeg");
    if (!g.ok) throw new Error("esperava ok");
    const r = await respostaDoArquivo("emp_1", { nome: "m.jpg", conteudo: "", chaveArquivo: g.chave, tipo: "image/jpeg" }, true, { cacheSegundos: 31536000 });
    expect(r.headers.get("Cache-Control")).toBe("private, max-age=31536000, immutable");
  });
  it("grande: manda ao endereço assinado de poucos minutos, sem cache", async () => {
    const m = armazenamentoEmMemoria(); definirArmazenamento(m);
    const g = await guardar("emp_1", "os-anexo", bytes(), "application/pdf");
    if (!g.ok) throw new Error("esperava ok");
    const r = await respostaDoArquivo("emp_1", { nome: "a.pdf", conteudo: "", chaveArquivo: g.chave, tipo: "application/pdf", tamanho: LIMITE_REPASSAR_BYTES + 1 }, false);
    expect(r.status).toBe(302);
    expect(r.headers.get("Cache-Control")).toBe("private, no-store");
    expect(m.abrirEndereco(r.headers.get("Location")!)).toEqual(bytes());
  });
  it("chave de outra empresa: 404 (nada sai); armazenamento fora do ar: 503 com aviso claro", async () => {
    const m = armazenamentoEmMemoria(); definirArmazenamento(m);
    const g = await guardar("emp_1", "chat", JPG, "image/jpeg");
    if (!g.ok) throw new Error("esperava ok");
    expect((await respostaDoArquivo("emp_2", { nome: "f.jpg", conteudo: "", chaveArquivo: g.chave }, true)).status).toBe(404);
    m.falhar.add("ler");
    const r = await respostaDoArquivo("emp_1", { nome: "f.jpg", conteudo: "", chaveArquivo: g.chave }, true);
    expect(r.status).toBe(503);
    expect((await r.json()).erro).toMatch(/indisponível/);
  });
});
