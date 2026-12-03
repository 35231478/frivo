/**
 * BAIXAR UMA IMAGEM DE UM LINK PÚBLICO (servidor), com proteção contra SSRF — usado pela importação "Fotos dos
 * equipamentos" (o link vem de uma planilha; quem a escreveu pode ser qualquer pessoa).
 *
 * Regras (todas conferidas aqui, nenhuma confiada à planilha):
 *  - só `https:`, sem usuário/senha no link, só a porta 443;
 *  - o nome do servidor é resolvido AQUI, e TODOS os endereços precisam ser públicos: rede interna, loopback,
 *    link-local (inclui o 169.254.169.254 das nuvens), CGNAT, multicast, reservados, IPv6 local/único e IPv4 dentro
 *    de IPv6 são recusados. A conexão vai para o endereço que foi conferido (o `lookup` da conexão devolve só ele):
 *    um DNS que muda de resposta entre a conferência e a conexão (rebinding) não leva a lugar nenhum interno;
 *  - redirecionamento: até 3, e cada destino passa pelas MESMAS regras (um link público que manda para um interno
 *    para no meio);
 *  - prazo total (10 s) e tamanho máximo (5 MB): pelo Content-Length e contando os bytes que chegam (corta no meio);
 *  - o tipo é conferido pelos BYTES (o Content-Type do servidor não vale nada): JPEG, PNG, WebP ou GIF.
 */
import https from "node:https";
import { lookup } from "node:dns/promises";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { identificarTipo } from "@/lib/anexos";

export const MAX_BYTES_IMAGEM = 5 * 1024 * 1024;
export const PRAZO_DOWNLOAD_MS = 10_000;
export const MAX_REDIRECIONAMENTOS = 3;
/** O que a importação aceita (o servidor reduz todos esses; HEIC não abre aqui) */
export const TIPOS_BAIXAVEIS = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;

/* ───────── Endereços que nunca podem ser alvo ───────── */
const BLOQUEADOS = new BlockList();
for (const [rede, prefixo] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) BLOQUEADOS.addSubnet(rede, prefixo, "ipv4");
for (const [rede, prefixo] of [
  // (o IPv4 dentro de IPv6, ::ffff:0:0/96, é tratado em enderecoBloqueado: a BlockList do Node aplica essa faixa
  // também aos IPv4 comuns, e recusaria todos)
  ["::", 128], ["::1", 128], ["64:ff9b::", 96], ["64:ff9b:1::", 48], ["100::", 64], ["2001::", 32],
  ["2001:db8::", 32], ["2002::", 16], ["fc00::", 7], ["fe80::", 10], ["fec0::", 10], ["ff00::", 8],
] as const) BLOQUEADOS.addSubnet(rede, prefixo, "ipv6");

/** O endereço é interno/reservado (não pode ser alvo)? Endereço que nem é IP também conta como "não pode". */
export function enderecoBloqueado(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) return BLOQUEADOS.check(ip, "ipv4");
  if (v === 6) {
    // IPv4 dentro de IPv6 (::ffff:10.0.0.1, ::10.0.0.1): vale a regra do IPv4 — e já cai nas faixas acima
    const v4 = /^(?:::ffff:|::)(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1];
    if (v4) return true;
    return BLOQUEADOS.check(ip, "ipv6");
  }
  return true;
}

export type ResultadoUrl = { ok: true; url: URL } | { ok: false; erro: string };

/** O link pode ser baixado? (só a forma; o endereço é conferido na hora de conectar) */
export function conferirLink(texto: string | URL): ResultadoUrl {
  let url: URL;
  try { url = new URL(String(texto).trim()); } catch { return { ok: false, erro: "não é um link válido" }; }
  if (url.protocol !== "https:") return { ok: false, erro: "o link precisa começar com https://" };
  if (url.username || url.password) return { ok: false, erro: "link com usuário ou senha não é aceito" };
  if (url.port && url.port !== "443") return { ok: false, erro: "link com porta diferente da padrão não é aceito" };
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal"))
    return { ok: false, erro: "o link aponta para um endereço interno" };
  if (isIP(host) && enderecoBloqueado(host)) return { ok: false, erro: "o link aponta para um endereço interno" };
  return { ok: true, url };
}

export type Endereco = { address: string; family: number };
export interface OpcoesBaixar {
  prazoMs?: number;
  maxBytes?: number;
  /** Resolver o nome (testes trocam; o normal é o DNS do sistema) */
  resolver?: (host: string) => Promise<Endereco[]>;
  /** Testes: libera um endereço (ex.: o servidor local do teste). O normal recusa todo interno */
  enderecoPermitido?: (ip: string) => boolean;
  /** Testes: o agente HTTPS (certificado do servidor de teste) */
  agente?: https.Agent;
  /** Testes: a porta em que o servidor local do teste escuta (o link continua sem porta; o normal é 443) */
  porta?: number;
}

export type ResultadoBaixar = { ok: true; bytes: Uint8Array; tipo: string; url: string } | { ok: false; erro: string };

const resolverPadrao = async (host: string): Promise<Endereco[]> => (isIP(host) ? [{ address: host, family: isIP(host) }] : lookup(host, { all: true, verbatim: true }));

class ErroBaixar extends Error {}

/** Um pedido (sem seguir redirecionamento): devolve os bytes, ou o próximo link */
function pedir(url: URL, endereco: Endereco, op: Required<Pick<OpcoesBaixar, "maxBytes">> & OpcoesBaixar, prazoFinal: number):
  Promise<{ bytes: Uint8Array } | { proximo: string }> {
  return new Promise((resolve, reject) => {
    const restante = prazoFinal - Date.now();
    if (restante <= 0) return reject(new ErroBaixar("o link demorou demais para responder"));
    // A conexão só pode ir para o endereço conferido (nada de resolver de novo)
    const fixo: LookupFunction = (_h, o, cb) => {
      if ((o as { all?: boolean })?.all) (cb as unknown as (e: null, a: Endereco[]) => void)(null, [endereco]);
      else cb(null, endereco.address, endereco.family);
    };
    const req = https.request({
      protocol: "https:", hostname: url.hostname.replace(/^\[|\]$/g, ""), port: op.porta ?? 443, path: `${url.pathname}${url.search}`, method: "GET",
      servername: isIP(url.hostname) ? undefined : url.hostname, lookup: fixo, agent: op.agente ?? new https.Agent({ keepAlive: false }),
      headers: { Accept: "image/*", "User-Agent": "Frivo/1.0 (importacao de fotos)", "Accept-Encoding": "identity" },
    });
    const relogio = setTimeout(() => req.destroy(new ErroBaixar("o link demorou demais para responder")), restante);
    let acabou = false;
    const fim = (f: () => void) => { if (acabou) return; acabou = true; clearTimeout(relogio); f(); };
    req.on("error", (e) => fim(() => reject(e instanceof ErroBaixar ? e : new ErroBaixar("não foi possível acessar o link"))));
    req.on("response", (res) => {
      const st = res.statusCode ?? 0;
      if ([301, 302, 303, 307, 308].includes(st) && res.headers.location) {
        res.resume();
        return fim(() => resolve({ proximo: new URL(res.headers.location!, url).toString() }));
      }
      if (st !== 200) { res.resume(); return fim(() => reject(new ErroBaixar(`o link respondeu ${st}${st === 404 ? " (não encontrado)" : st === 403 ? " (sem acesso: o link é público?)" : ""}`))); }
      const declarado = Number(res.headers["content-length"] ?? 0);
      if (declarado > op.maxBytes) { res.destroy(); return fim(() => reject(new ErroBaixar(`imagem maior que ${Math.round(op.maxBytes / 1024 / 1024)} MB`))); }
      const partes: Buffer[] = [];
      let total = 0;
      res.on("data", (c: Buffer) => {
        total += c.length;
        if (total > op.maxBytes) {
          fim(() => reject(new ErroBaixar(`imagem maior que ${Math.round(op.maxBytes / 1024 / 1024)} MB`)));
          res.destroy(); req.destroy();
          return;
        }
        partes.push(c);
      });
      res.on("end", () => fim(() => resolve({ bytes: new Uint8Array(Buffer.concat(partes)) })));
      res.on("error", (e) => fim(() => reject(e instanceof ErroBaixar ? e : new ErroBaixar("a conexão caiu no meio do download"))));
    });
    req.end();
  });
}

/** Baixa a imagem do link, com todas as regras acima. Nunca lança: o erro vem em palavras para a planilha de erros */
export async function baixarImagem(link: string, opcoes: OpcoesBaixar = {}): Promise<ResultadoBaixar> {
  const op = { maxBytes: MAX_BYTES_IMAGEM, ...opcoes };
  const prazoFinal = Date.now() + (op.prazoMs ?? PRAZO_DOWNLOAD_MS);
  const resolver = op.resolver ?? resolverPadrao;
  const permitido = (ip: string) => op.enderecoPermitido?.(ip) || !enderecoBloqueado(ip);
  let atual = link;
  try {
    for (let salto = 0; salto <= MAX_REDIRECIONAMENTOS; salto++) {
      const c = conferirLink(atual);
      if (!c.ok) return { ok: false, erro: salto ? `redirecionou para um link recusado: ${c.erro}` : c.erro };
      const url = c.url;
      const host = url.hostname.replace(/^\[|\]$/g, "");
      let enderecos: Endereco[];
      try { enderecos = await resolver(host); } catch { return { ok: false, erro: "o endereço do link não existe" }; }
      if (!enderecos.length) return { ok: false, erro: "o endereço do link não existe" };
      if (enderecos.some((e) => !permitido(e.address))) return { ok: false, erro: salto ? "redirecionou para um endereço interno" : "o link aponta para um endereço interno" };
      const r = await pedir(url, enderecos[0], op, prazoFinal);
      if ("proximo" in r) { atual = r.proximo; continue; }
      const tipo = identificarTipo(r.bytes);
      if (tipo === "image/heic") return { ok: false, erro: "foto em HEIC (iPhone): converta para JPG" };
      if (!tipo || !(TIPOS_BAIXAVEIS as readonly string[]).includes(tipo)) return { ok: false, erro: "o link não é de uma imagem (JPG, PNG, WebP ou GIF)" };
      return { ok: true, bytes: r.bytes, tipo, url: atual };
    }
    return { ok: false, erro: "redirecionamentos demais" };
  } catch (e) {
    return { ok: false, erro: e instanceof ErroBaixar ? e.message : "não foi possível baixar a imagem" };
  }
}
