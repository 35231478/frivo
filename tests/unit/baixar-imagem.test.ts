/**
 * Baixar imagem de link público (lib/arquivos/baixar-imagem) — proteção contra SSRF, com um SERVIDOR HTTPS DE VERDADE
 * (local, certificado de teste) e o DNS trocado pelo do teste:
 *  - forma do link: só https, sem usuário/senha, sem porta, sem "localhost"/IP interno;
 *  - endereços: todo IP interno/reservado é recusado (IPv4, IPv6, IPv4 dentro de IPv6, metadados da nuvem), e basta UM
 *    endereço interno na resposta do DNS para recusar;
 *  - a conexão vai para o endereço conferido (o DNS não é consultado de novo);
 *  - redirecionamento: segue até 3, e cada destino passa pelas mesmas regras (para http, para IP interno: para);
 *  - tamanho: pelo Content-Length e cortando no meio quando o servidor mente; prazo total;
 *  - tipo pelos BYTES: HTML com Content-Type de imagem é recusado; HEIC pede conversão.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import https from "node:https";
import type { AddressInfo } from "node:net";
import { baixarImagem, conferirLink, enderecoBloqueado, type OpcoesBaixar } from "@/lib/arquivos/baixar-imagem";
import { HEIC, HTML, JPEG, PNG } from "./arquivos-exemplo";

describe("a forma do link", () => {
  it("só https, sem credencial, sem porta, sem host interno", () => {
    expect(conferirLink("https://fotos.exemplo.com.br/a.jpg").ok).toBe(true);
    expect(conferirLink("https://fotos.exemplo.com.br:443/a.jpg").ok).toBe(true);
    for (const [link, trecho] of [
      ["http://fotos.exemplo.com.br/a.jpg", "https"], ["ftp://x.com/a.jpg", "https"], ["file:///etc/passwd", "https"],
      ["https://user:senha@x.com/a.jpg", "usuário"], ["https://x.com:8443/a.jpg", "porta"],
      ["https://localhost/a.jpg", "interno"], ["https://app.local/a.jpg", "interno"], ["https://metadata.google.internal/", "interno"],
      ["https://127.0.0.1/a.jpg", "interno"], ["https://2130706433/a.jpg", "interno"], ["https://0x7f000001/", "interno"],
      ["https://169.254.169.254/latest/meta-data", "interno"], ["https://[::1]/a.jpg", "interno"], ["https://[::ffff:10.0.0.1]/", "interno"],
      ["não é link", "válido"], ["", "válido"],
    ] as const) {
      const r = conferirLink(link);
      expect(r.ok, link).toBe(false);
      if (!r.ok) expect(r.erro, link).toContain(trecho);
    }
  });
  it("endereços internos e reservados", () => {
    for (const ip of ["10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.0.10", "127.0.0.1", "0.0.0.0", "169.254.169.254", "100.64.0.1",
      "224.0.0.1", "255.255.255.255", "198.18.0.1", "::1", "::", "fe80::1", "fd00::1", "fc00::5", "::ffff:192.168.0.1", "::ffff:8.8.8.8", "64:ff9b::a00:1", "ff02::1", "lixo"])
      expect(enderecoBloqueado(ip), ip).toBe(true);
    for (const ip of ["8.8.8.8", "200.160.2.3", "172.32.0.1", "2804:14c::1", "2606:4700:4700::1111"]) expect(enderecoBloqueado(ip), ip).toBe(false);
  });
});

describe("baixar de um servidor HTTPS de verdade", () => {
  let servidor: https.Server;
  let op: OpcoesBaixar;
  const dnsConsultado: string[] = [];
  // O DNS do teste: os "sites" são o servidor local; "interno.test" responde um IP de rede interna
  const DNS: Record<string, { address: string; family: number }[]> = {
    "fotos.test": [{ address: "127.0.0.1", family: 4 }],
    "outro.test": [{ address: "127.0.0.1", family: 4 }],
    "interno.test": [{ address: "10.0.0.5", family: 4 }],
    "misto.test": [{ address: "127.0.0.1", family: 4 }, { address: "192.168.1.1", family: 4 }],
  };

  beforeAll(async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "frivo-cert-"));
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=fotos.test",
      "-addext", "subjectAltName=DNS:fotos.test,DNS:outro.test,DNS:misto.test", "-keyout", path.join(dir, "k.pem"), "-out", path.join(dir, "c.pem")], { stdio: "pipe" });
    const cert = readFileSync(path.join(dir, "c.pem"));
    servidor = https.createServer({ key: readFileSync(path.join(dir, "k.pem")), cert }, (req, res) => {
      const u = req.url ?? "";
      if (u === "/foto.jpg") { res.writeHead(200, { "Content-Type": "image/jpeg" }); return res.end(Buffer.from(JPEG)); }
      if (u === "/foto.png") { res.writeHead(200, { "Content-Type": "application/octet-stream" }); return res.end(Buffer.from(PNG)); }
      if (u === "/pagina") { res.writeHead(200, { "Content-Type": "image/jpeg" }); return res.end(Buffer.from(HTML)); }
      if (u === "/iphone") { res.writeHead(200, { "Content-Type": "image/heic" }); return res.end(Buffer.from(HEIC)); }
      if (u === "/grande-declarado") { res.writeHead(200, { "Content-Type": "image/jpeg", "Content-Length": String(6 * 1024 * 1024) }); return res.end(); }
      if (u === "/grande-mentiroso") {
        res.writeHead(200, { "Content-Type": "image/jpeg" }); // sem Content-Length: manda 6 MB aos pedaços
        let n = 0;
        const um = Buffer.alloc(256 * 1024, 0xff);
        const mandar = () => { while (n < 24) { n++; if (!res.write(um)) return res.once("drain", mandar); } res.end(); };
        return mandar();
      }
      if (u === "/lento") { res.writeHead(200, { "Content-Type": "image/jpeg" }); res.write(Buffer.from(JPEG.slice(0, 4))); return; } // nunca termina
      if (u === "/404") { res.writeHead(404); return res.end(); }
      if (u === "/vai-para-foto") { res.writeHead(302, { Location: "https://outro.test/foto.jpg" }); return res.end(); }
      if (u === "/vai-relativo") { res.writeHead(301, { Location: "/foto.png" }); return res.end(); }
      if (u === "/vai-para-http") { res.writeHead(302, { Location: "http://fotos.test/foto.jpg" }); return res.end(); }
      if (u === "/vai-para-interno") { res.writeHead(302, { Location: "https://interno.test/foto.jpg" }); return res.end(); }
      if (u === "/vai-para-metadados") { res.writeHead(307, { Location: "https://169.254.169.254/latest/meta-data/" }); return res.end(); }
      if (u.startsWith("/loop")) { res.writeHead(302, { Location: `/loop${u.length}` }); return res.end(); }
      res.writeHead(500); res.end();
    });
    await new Promise<void>((r) => servidor.listen(0, "127.0.0.1", r));
    op = {
      porta: (servidor.address() as AddressInfo).port,
      agente: new https.Agent({ ca: cert, keepAlive: false }),
      resolver: async (h) => { dnsConsultado.push(h); if (!DNS[h]) throw new Error("ENOTFOUND"); return DNS[h]; },
      // Só o servidor local DO TESTE é liberado; 10.x, 192.168.x e o resto continuam recusados
      enderecoPermitido: (ip) => ip === "127.0.0.1",
      prazoMs: 2000,
    };
  });
  afterAll(() => new Promise<void>((r) => servidor.close(() => r())));

  it("baixa e confere o tipo pelos bytes (o Content-Type não vale)", async () => {
    expect(await baixarImagem("https://fotos.test/foto.jpg", op)).toMatchObject({ ok: true, tipo: "image/jpeg", bytes: JPEG });
    expect(await baixarImagem("https://fotos.test/foto.png", op)).toMatchObject({ ok: true, tipo: "image/png" });
    expect(await baixarImagem("https://fotos.test/pagina", op)).toEqual({ ok: false, erro: expect.stringContaining("não é de uma imagem") });
    expect(await baixarImagem("https://fotos.test/iphone", op)).toEqual({ ok: false, erro: expect.stringContaining("HEIC") });
    expect(await baixarImagem("https://fotos.test/404", op)).toEqual({ ok: false, erro: expect.stringContaining("404") });
    expect(await baixarImagem("https://naoexiste.test/a.jpg", op)).toEqual({ ok: false, erro: "o endereço do link não existe" });
  });

  it("IP interno pelo DNS: recusado antes de conectar; basta um endereço interno na resposta", async () => {
    expect(await baixarImagem("https://interno.test/foto.jpg", op)).toEqual({ ok: false, erro: "o link aponta para um endereço interno" });
    expect(await baixarImagem("https://misto.test/foto.jpg", op)).toEqual({ ok: false, erro: "o link aponta para um endereço interno" });
    // Sem a liberação do teste, nem o servidor local passa
    expect(await baixarImagem("https://fotos.test/foto.jpg", { ...op, enderecoPermitido: undefined })).toEqual({ ok: false, erro: "o link aponta para um endereço interno" });
  });

  it("a conexão usa o endereço conferido: o DNS é consultado uma vez por link", async () => {
    dnsConsultado.length = 0;
    expect((await baixarImagem("https://fotos.test/foto.jpg", op)).ok).toBe(true);
    expect(dnsConsultado).toEqual(["fotos.test"]);
  });

  it("redirecionamento: segue (absoluto e relativo), mas cada destino passa pelas mesmas regras", async () => {
    expect(await baixarImagem("https://fotos.test/vai-para-foto", op)).toMatchObject({ ok: true, tipo: "image/jpeg", url: "https://outro.test/foto.jpg" });
    expect(await baixarImagem("https://fotos.test/vai-relativo", op)).toMatchObject({ ok: true, tipo: "image/png" });
    expect(await baixarImagem("https://fotos.test/vai-para-http", op)).toEqual({ ok: false, erro: expect.stringContaining("https") });
    expect(await baixarImagem("https://fotos.test/vai-para-interno", op)).toEqual({ ok: false, erro: "redirecionou para um endereço interno" });
    expect(await baixarImagem("https://fotos.test/vai-para-metadados", op)).toEqual({ ok: false, erro: expect.stringContaining("interno") });
    expect(await baixarImagem("https://fotos.test/loop", op)).toEqual({ ok: false, erro: "redirecionamentos demais" });
  });

  it("tamanho máximo: pelo Content-Length e cortando no meio quando o servidor não diz", async () => {
    expect(await baixarImagem("https://fotos.test/grande-declarado", op)).toEqual({ ok: false, erro: "imagem maior que 5 MB" });
    expect(await baixarImagem("https://fotos.test/grande-mentiroso", op)).toEqual({ ok: false, erro: "imagem maior que 5 MB" });
  });

  it("prazo: o link que não termina é cortado", async () => {
    const t = Date.now();
    expect(await baixarImagem("https://fotos.test/lento", { ...op, prazoMs: 300 })).toEqual({ ok: false, erro: "o link demorou demais para responder" });
    expect(Date.now() - t).toBeLessThan(2000);
  });
});
