/**
 * As duas chamadas ao Inter do pedido confirmado (docs/financeiro/boleto-inter-correcao.md): pedir a cobrança sabendo
 * o que cada falha quer dizer, e procurar a cobrança pelo nosso número. Só é usado com a chave da empresa ligada.
 *
 * Arquivo próprio de propósito: o cliente que emite em produção (lib/inter-api.ts) fica byte a byte como está
 * (tests/unit/inter-intocado-itau). Daqui saem o mesmo endereço, o mesmo certificado e o mesmo corpo de pedido; muda
 * só a leitura da falha. A documentação do Inter: https://developers.inter.co/references/cobranca-bolepix
 */
import https from "https";
import { carregarConfigInter, LIMITE_RESPOSTA_MS, type ConfigInter } from "@/lib/inter-api";
import type { DadosEmissao } from "@/lib/bancos/tipos";
import { FalhaDoBanco, lerBusca, tipoDaResposta, type CobrancaAchada, type TipoFalha } from "@/lib/financeiro/boleto-pedido";
import { chaveDoTokenInter, corpoCobrancaInter, problemaDaContaCorrente, textoErroAutenticacao, textoErroDeRede, textoErroInter } from "@/lib/financeiro/inter-cobranca";

const HOSTS = { PRODUCAO: "cdpj.partners.bancointer.com.br", SANDBOX: "cdpj-sandbox.partners.uatinter.co" } as const;
interface Resposta { status: number; json: any }
interface Pedido { metodo: "GET" | "POST"; caminho: string; token?: string; corpo?: unknown; form?: Record<string, string> }

/** A conexão nem abriu: nada chegou ao banco */
const NAO_CHEGOU = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN"]);
const MSG_SEM_RESPOSTA = `O banco não respondeu em ${LIMITE_RESPOSTA_MS / 1000} s.`;

function chamar(cfg: ConfigInter, p: Pedido): Promise<Resposta> {
  const carga = p.form ? new URLSearchParams(p.form).toString() : p.corpo ? JSON.stringify(p.corpo) : undefined;
  const headers: Record<string, string | number> = {
    ...(p.token ? { Authorization: `Bearer ${p.token}` } : {}),
    ...(p.form ? { "Content-Type": "application/x-www-form-urlencoded" } : p.corpo ? { "Content-Type": "application/json" } : {}),
    ...(cfg.contaCorrente ? { "x-conta-corrente": cfg.contaCorrente } : {}),
    ...(carga ? { "Content-Length": Buffer.byteLength(carga) } : {}),
  };
  return new Promise((resolve, reject) => {
    const req = https.request(
      { hostname: HOSTS[cfg.ambiente], path: p.caminho, method: p.metodo, cert: cfg.certificado, key: cfg.chavePrivada, headers },
      (res) => {
        let texto = "";
        res.on("data", (c) => (texto += c));
        // A resposta cortada no meio não diz se o banco criou
        res.on("aborted", () => reject(new FalhaDoBanco(MSG_SEM_RESPOSTA, "SEM_CERTEZA")));
        res.on("end", () => {
          let json: any = null;
          try { json = texto ? JSON.parse(texto) : null; } catch { json = texto; }
          resolve({ status: res.statusCode ?? 0, json });
        });
      },
    );
    req.on("error", (err: Error & { code?: string }) => {
      if (err instanceof FalhaDoBanco) { reject(err); return; }
      const claro = textoErroDeRede(err.message);
      console.error("[inter] conexão", err.message);
      const certificado = /certificado/.test(claro ?? "");
      const tipo: TipoFalha = certificado ? "CONEXAO" : NAO_CHEGOU.has(err.code ?? "") ? "PASSAGEIRA" : "SEM_CERTEZA";
      reject(new FalhaDoBanco(claro ?? MSG_SEM_RESPOSTA, tipo));
    });
    req.setTimeout(LIMITE_RESPOSTA_MS, () => req.destroy(new FalhaDoBanco(MSG_SEM_RESPOSTA, "SEM_CERTEZA")));
    if (carga) req.write(carga);
    req.end();
  });
}

const tokens = new Map<string, { token: string; expira: number }>();
/** Até ter o token, nada foi pedido: a falha daqui nunca deixa o boleto em dúvida */
async function obterToken(empresaId: string, cfg: ConfigInter): Promise<string> {
  const chave = chaveDoTokenInter(empresaId, cfg);
  const guardado = tokens.get(chave);
  if (guardado && guardado.expira > Date.now() + 30_000) return guardado.token;
  let r: Resposta;
  try {
    r = await chamar(cfg, {
      metodo: "POST", caminho: "/oauth/v2/token",
      form: { grant_type: "client_credentials", client_id: cfg.clientId, client_secret: cfg.clientSecret, scope: "boleto-cobranca.read boleto-cobranca.write webhook.read webhook.write" },
    });
  } catch (e) {
    if (e instanceof FalhaDoBanco && e.tipo === "SEM_CERTEZA") throw new FalhaDoBanco(e.message, "PASSAGEIRA");
    throw e;
  }
  if (r.status !== 200 || !r.json?.access_token) {
    throw new FalhaDoBanco(textoErroAutenticacao(r.status, r.json), r.status === 429 || r.status >= 500 ? "PASSAGEIRA" : "CONEXAO", r.status);
  }
  tokens.set(chave, { token: r.json.access_token, expira: Date.now() + Number(r.json.expires_in ?? 3600) * 1000 });
  return r.json.access_token;
}

async function conectar(empresaId: string) {
  const { ativo, config } = await carregarConfigInter(empresaId);
  if (!ativo || !config) throw new FalhaDoBanco("Integração com o Banco Inter não está configurada ou ativa.", "CONEXAO");
  const conta = problemaDaContaCorrente(config.contaCorrente);
  if (conta) throw new FalhaDoBanco(conta, "CONEXAO");
  return { config, token: await obterToken(empresaId, config), esquecer: () => tokens.delete(chaveDoTokenInter(empresaId, config)) };
}

/** Pede a cobrança ao banco e devolve o código dela. Falha: FalhaDoBanco, com o que ela quer dizer */
export async function pedirCobrancaInter(empresaId: string, d: DadosEmissao): Promise<string> {
  const { config, token, esquecer } = await conectar(empresaId);
  const r = await chamar(config, { metodo: "POST", caminho: "/cobranca/v3/cobrancas", token, corpo: corpoCobrancaInter(d) });
  const codigo = r.json?.codigoSolicitacao;
  if ((r.status === 200 || r.status === 201) && codigo) return String(codigo);
  if (r.status === 401) esquecer();
  console.error("[inter] pedir boleto", r.status, JSON.stringify(r.json)?.slice(0, 2000));
  const tipo = tipoDaResposta(r.status);
  const recusou = tipo === "RECUSA" || tipo === "CONEXAO";
  throw new FalhaDoBanco(recusou ? `O banco recusou o boleto (${r.status}): ${textoErroInter(r.json)}` : `O banco respondeu com erro (${r.status}): ${textoErroInter(r.json)}`, tipo, r.status);
}

const PAGINAS_NO_MAXIMO = 5;
/**
 * As cobranças com o nosso número emitidas no período (AAAA-MM-DD, inclusive). Só o número vai no filtro: valor e
 * documento são conferidos aqui, para um filtro mal lido pelo banco não virar "nada encontrado". Resposta que não dá
 * para confiar é falha, nunca lista vazia. `aoReceber`: a resposta crua, só para o teste da emissão conferir os campos.
 */
export async function procurarCobrancasInter(empresaId: string, o: { seuNumero: string; de: string; ate: string; aoReceber?: (json: unknown) => void }): Promise<CobrancaAchada[]> {
  const { config, token, esquecer } = await conectar(empresaId);
  const achadas: CobrancaAchada[] = [];
  for (let pagina = 0, paginas = 1; pagina < paginas; pagina++) {
    const q = new URLSearchParams({
      dataInicial: o.de, dataFinal: o.ate, filtrarDataPor: "EMISSAO", seuNumero: o.seuNumero,
      "paginacao.itensPorPagina": "100", "paginacao.paginaAtual": String(pagina),
    });
    const r = await chamar(config, { metodo: "GET", caminho: `/cobranca/v3/cobrancas?${q}`, token });
    if (r.status === 401) esquecer();
    if (r.status !== 200) throw new FalhaDoBanco(`A busca no banco falhou (${r.status}): ${textoErroInter(r.json)}`, r.status === 401 || r.status === 403 ? "CONEXAO" : "PASSAGEIRA", r.status);
    o.aoReceber?.(r.json);
    const lida = lerBusca(r.json);
    if (!lida || lida.paginas > PAGINAS_NO_MAXIMO) throw new FalhaDoBanco("A busca no banco voltou incompleta.", "PASSAGEIRA", r.status);
    achadas.push(...lida.cobrancas);
    paginas = lida.paginas;
  }
  return achadas;
}
