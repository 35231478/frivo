/**
 * O Itaú simulado: responde no lugar do banco, no mesmo processo, às mesmas chamadas que o cliente da API faz
 * (lib/bancos/itau-api.ts): token, pedido do certificado com o token temporário, emissão (com e sem Pix), consulta,
 * baixa, vencimento e o registro do aviso de pagamento. Serve para desenvolver, demonstrar e tirar os prints sem
 * credencial nem dinheiro. Liga só com ITAU_SIMULADO=1 e NUNCA na produção da Vercel (VERCEL_ENV=production): lá
 * o Itaú de verdade é o único caminho. O Inter não passa por aqui.
 *
 * Os boletos ficam em memória (globalThis, um por processo): reiniciar o servidor esquece os boletos simulados.
 */
import { randomBytes } from "node:crypto";
import forge from "node-forge";
import {
  CAMINHO_BOLECODE, HOSTS_ITAU, carteiraItau, codigosDaRespostaItau, dacNossoNumeroItau, linhaDoCodigoBarras, modulo10, nossoNumeroItau, valorItau,
} from "@/lib/bancos/itau-regras";

export function itauSimulado(): boolean {
  return process.env.ITAU_SIMULADO === "1" && process.env.VERCEL_ENV !== "production";
}

export const TEXTO_ITAU_SIMULADO = "Banco simulado: nenhuma chamada vai ao Itaú e nenhum boleto vale de verdade.";
/** O Client Secret que o simulado dá no certificado começa assim; outro qualquer é recusado, como no banco */
const PREFIXO_SECRET = "sim-";

interface BoletoSim {
  id: string; idBeneficiario: string; carteira: string; nossoNumero: string;
  valor: number; vencimento: string; situacao: "Em Aberto" | "Paga" | "Baixada";
  linha: string; barras: string; pix: string | null;
  pagamento: { valor: number; data: string } | null;
  /** Aceito com 202: em quantas consultas ainda não aparece (Infinity = até concluirRegistrosSimulados) */
  emRegistro: number;
}
interface AvisoSim { id: string; tipo: string; urlAviso: string; urlOauth: string; clientId: string; segredo: string }
interface Estado { boletos: Map<string, BoletoSim>; avisos: Map<string, AvisoSim[]>; avisoEmObjeto: boolean; ca: { cert: forge.pki.Certificate; key: forge.pki.rsa.PrivateKey } | null; falha: FalhaSim | null }
/**
 * O próximo pedido de boleto: "registra e cala" (o banco fez e a resposta se perdeu), "cala" ou "erro 500" (não fez),
 * "em andamento" (202, aparece na segunda consulta) ou "em andamento demorado" (202, só aparece depois)
 */
export type FalhaSim = "registra e cala" | "cala" | "erro 500" | "em andamento" | "em andamento demorado";

const g = globalThis as unknown as { __itauSimulado?: Estado };
const estado = (): Estado => (g.__itauSimulado ??= { boletos: new Map(), avisos: new Map(), avisoEmObjeto: false, ca: null, falha: null });

/** Só para os testes: começa do zero */
export const zerarItauSimulado = () => { g.__itauSimulado = undefined; };
/** Só para os testes: o próximo pedido de boleto falha deste jeito (uma vez) */
export const falharProximaEmissaoSimulada = (falha: FalhaSim) => { estado().falha = falha; };

/** Só para os testes: o cadastro do aviso passa a aceitar só `data` como objeto (como na coleção), e não como lista */
export const avisoSoEmObjetoSimulado = (sim: boolean) => { estado().avisoEmObjeto = sim; };
/** Só para os testes: os avisos cadastrados para o beneficiário */
export const avisosSimulados = (idBeneficiario: string) => estado().avisos.get(idBeneficiario) ?? [];

/** Só para os testes: os boletos aceitos com 202 passam a aparecer */
export const concluirRegistrosSimulados = () => { for (const b of estado().boletos.values()) b.emRegistro = 0; };

/** O que o Itaú recusa nos textos, e o tamanho de cada campo */
const RECUSADOS = /[[\]:<>&;"'“”‘’()#*/\\\u0308ÄËÏÖÜäëïöü]/;
const TAMANHOS: Record<string, number> = { nome_pessoa: 50, nome_logradouro: 45, nome_bairro: 15, nome_cidade: 20 };

const so = (v: unknown) => String(v ?? "").replace(/\D/g, "");
const hojeISO = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
const erro = (status: number, mensagem: string, campos: { campo: string; mensagem: string }[] = []) => ({ status, json: { codigo: String(status), mensagem, ...(campos.length ? { campos } : {}) } });

/** O fator de vencimento (FEBRABAN, com o recomeço de 22/02/2025 em 1000) */
function fatorVencimento(iso: string): string {
  const dias = Math.round((Date.parse(`${iso}T12:00:00Z`) - Date.parse("1997-10-07T12:00:00Z")) / 86_400_000);
  const f = dias > 9999 ? ((dias - 10000) % 9000) + 1000 : dias;
  return String(f).padStart(4, "0");
}

function modulo11Barras(num: string): number {
  let soma = 0, peso = 2;
  for (let i = num.length - 1; i >= 0; i--) { soma += Number(num[i]) * peso; peso = peso === 9 ? 2 : peso + 1; }
  const r = 11 - (soma % 11);
  return r === 0 || r === 10 || r === 11 ? 1 : r;
}

/** O código de barras do Itaú (carteira 109): banco, moeda, DV, fator, valor e o campo livre do beneficiário */
export function codigoBarrasSimulado(idBeneficiario: string, carteira: string, nossoNumero: string, valor: number, vencimento: string): string {
  const ag = idBeneficiario.slice(0, 4), conta = idBeneficiario.slice(6, 11);
  const cart = carteiraItau(carteira), nn = nossoNumeroItau(nossoNumero);
  const livre = `${cart}${nn}${dacNossoNumeroItau(idBeneficiario, cart, nn)}${ag}${conta}${modulo10(ag + conta)}000`;
  const semDv = `3419${fatorVencimento(vencimento)}${String(Math.round(valor * 100)).padStart(10, "0")}${livre}`;
  return `${semDv.slice(0, 4)}${modulo11Barras(semDv)}${semDv.slice(4)}`;
}

function crc16(s: string): string {
  let crc = 0xffff;
  for (const ch of Buffer.from(s, "utf8")) {
    crc ^= ch << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}
const campo = (id: string, v: string) => `${id}${String(v.length).padStart(2, "0")}${v}`;

/** Um Pix copia e cola no formato do BR Code (com CRC certo), apontando para um endereço simulado */
export function pixSimulado(txid: string, valor: number): string {
  const conta = campo("00", "br.gov.bcb.pix") + campo("25", `pix.simulado.frivo/cobv/${txid}`);
  const corpo = campo("00", "01") + campo("01", "12") + campo("26", conta) + campo("52", "0000") + campo("53", "986")
    + campo("54", valor.toFixed(2)) + campo("58", "BR") + campo("59", "BENEFICIARIO SIMULADO") + campo("60", "SAO PAULO")
    + campo("62", campo("05", "***")) + "6304";
  return corpo + crc16(corpo);
}

function caSimulada() {
  const e = estado();
  if (e.ca) return e.ca;
  const chaves = forge.pki.rsa.generateKeyPair({ bits: 1024 });
  const cert = forge.pki.createCertificate();
  cert.publicKey = chaves.publicKey;
  cert.serialNumber = "01";
  cert.validity.notBefore = new Date();
  cert.validity.notAfter = new Date(Date.now() + 5 * 365 * 86_400_000);
  const nome = [{ name: "commonName", value: "Itau Simulado (Frivo)" }];
  cert.setSubject(nome); cert.setIssuer(nome);
  cert.sign(chaves.privateKey, forge.md.sha256.create());
  e.ca = { cert, key: chaves.privateKey };
  return e.ca;
}

/** O pedido do certificado (CSR): o simulado assina por 1 ano e devolve o Client Secret na primeira linha */
function solicitarCertificado(csrPem: string, token: string | undefined) {
  if (!token || token.length < 8) return { status: 401, json: { mensagem: "Token temporário inválido ou expirado." } };
  let csr: forge.pki.CertificateSigningRequest;
  try { csr = forge.pki.certificationRequestFromPem(csrPem); } catch { return erro(400, "O pedido do certificado (CSR) não é válido."); }
  const ca = caSimulada();
  const cert = forge.pki.createCertificate();
  cert.publicKey = csr.publicKey as forge.pki.PublicKey;
  cert.serialNumber = randomBytes(8).toString("hex");
  cert.validity.notBefore = new Date();
  cert.validity.notAfter = new Date(Date.now() + 365 * 86_400_000);
  cert.setSubject(csr.subject.attributes);
  cert.setIssuer(ca.cert.subject.attributes);
  cert.sign(ca.key, forge.md.sha256.create());
  return { status: 200, json: `Secret: ${PREFIXO_SECRET}${randomBytes(12).toString("hex")}\n${forge.pki.certificateToPem(cert)}` };
}

function corpoDoBoleto(b: BoletoSim, comPix: boolean) {
  return {
    data: {
      beneficiario: { id_beneficiario: b.idBeneficiario },
      dado_boleto: {
        codigo_carteira: b.carteira,
        dados_individuais_boleto: [{
          numero_nosso_numero: b.nossoNumero, data_vencimento: b.vencimento, valor_titulo: valorItau(b.valor),
          numero_linha_digitavel: b.linha, codigo_barras: b.barras, situacao_geral_boleto: b.situacao,
        }],
        ...(b.pagamento ? { pagamentos_cobranca: [{ valor_pago_total_cobranca: b.pagamento.valor.toFixed(2), data_inclusao_pagamento: b.pagamento.data }] } : {}),
      },
      ...(comPix && b.pix ? { dados_qrcode: { emv: b.pix, txid: b.id.slice(-26) } } : {}),
    },
  };
}

function emitir(body: any, comPix: boolean) {
  const d = body?.data ?? {};
  const dado = d.dado_boleto ?? {};
  const ind = (dado.dados_individuais_boleto ?? [])[0] ?? {};
  const idBeneficiario = so(d.beneficiario?.id_beneficiario);
  const carteira = carteiraItau(dado.codigo_carteira);
  const nossoNumero = nossoNumeroItau(ind.numero_nosso_numero);
  const valor = Number(so(ind.valor_titulo)) / 100;
  const vencimento = String(ind.data_vencimento ?? "");
  const pessoa = dado.pagador?.pessoa ?? {};
  const end = dado.pagador?.endereco ?? {};
  const campos: { campo: string; mensagem: string }[] = [];
  if (idBeneficiario.length !== 12) campos.push({ campo: "id_beneficiario", mensagem: "Beneficiário não encontrado para a agência e conta informadas." });
  if (carteira !== "109") campos.push({ campo: "codigo_carteira", mensagem: "Carteira não habilitada para o beneficiário." });
  if (!(valor > 0)) campos.push({ campo: "valor_titulo", mensagem: "Valor do título deve ser maior que zero." });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(vencimento) || vencimento < hojeISO()) campos.push({ campo: "data_vencimento", mensagem: "Data de vencimento não pode ser anterior à data atual." });
  if (!String(pessoa.nome_pessoa ?? "").trim()) campos.push({ campo: "nome_pessoa", mensagem: "Nome do pagador obrigatório." });
  if (so(end.numero_CEP).length !== 8) campos.push({ campo: "numero_CEP", mensagem: "CEP do pagador inválido." });
  for (const [nome, max] of Object.entries(TAMANHOS)) {
    const v = String((nome === "nome_pessoa" ? pessoa : end)[nome] ?? "");
    if (RECUSADOS.test(v)) campos.push({ campo: nome, mensagem: "Caractere especial não permitido." });
    if (v.length > max) campos.push({ campo: nome, mensagem: `Tamanho máximo de ${max} caracteres.` });
  }
  if (dado.descricao_instrumento_cobranca !== (comPix ? "boleto_pix" : "boleto")) campos.push({ campo: "descricao_instrumento_cobranca", mensagem: "Instrumento de cobrança inválido." });
  if (comPix && !String(d.dados_qrcode?.chave ?? "").trim()) campos.push({ campo: "chave", mensagem: "Chave Pix obrigatória para o boleto com Pix." });
  if (campos.length) return erro(400, "Requisição inválida", campos);
  const id = `${idBeneficiario}${carteira}${nossoNumero}`;
  const e = estado();
  if (d.etapa_processo_boleto === "efetivacao" && e.boletos.has(id)) return erro(422, "Nosso número já utilizado para este beneficiário.", [{ campo: "numero_nosso_numero", mensagem: "Duplicado." }]);
  const barras = codigoBarrasSimulado(idBeneficiario, carteira, nossoNumero, valor, vencimento);
  const b: BoletoSim = {
    id, idBeneficiario, carteira, nossoNumero, valor, vencimento, situacao: "Em Aberto",
    barras, linha: linhaDoCodigoBarras(barras)!, pix: comPix ? pixSimulado(id.slice(-26).padStart(26, "0"), valor) : null, pagamento: null, emRegistro: 0,
  };
  // Validação: confere e não registra (como o banco)
  if (d.etapa_processo_boleto === "efetivacao") e.boletos.set(id, b);
  return { status: 200, json: corpoDoBoleto(b, comPix) };
}

function consultar(q: URLSearchParams) {
  const id = `${so(q.get("id_beneficiario"))}${carteiraItau(q.get("codigo_carteira"))}${nossoNumeroItau(q.get("nosso_numero") ?? "")}`;
  const b = estado().boletos.get(id);
  if (!b || b.emRegistro-- > 0) return erro(404, "Boleto não encontrado.");
  return { status: 200, json: { data: [corpoDoBoleto(b, true).data] } };
}

function instrucao(id: string, acao: string, body: any) {
  const b = estado().boletos.get(id);
  if (!b || b.emRegistro > 0) return erro(404, "Boleto não encontrado.");
  if (b.situacao === "Paga") return erro(422, "Boleto já liquidado: a instrução não pode ser aplicada.");
  if (b.situacao === "Baixada") return erro(422, "Boleto já baixado.");
  if (acao === "baixa") { b.situacao = "Baixada"; return { status: 204, json: null }; }
  if (acao === "data_vencimento") {
    const nova = String(body?.data_vencimento ?? "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nova) || nova < hojeISO()) return erro(400, "Requisição inválida", [{ campo: "data_vencimento", mensagem: "Data de vencimento não pode ser anterior à data atual." }]);
    b.vencimento = nova;
    b.barras = codigoBarrasSimulado(b.idBeneficiario, b.carteira, b.nossoNumero, b.valor, nova);
    b.linha = linhaDoCodigoBarras(b.barras)!;
    return { status: 204, json: null };
  }
  return erro(404, "Instrução não encontrada.");
}

/** Responde à chamada no lugar do Itaú (mesmo formato de resposta do cliente da API) */
function cadastrarAviso(body: unknown) {
  const data = (body as any)?.data;
  const d = Array.isArray(data) ? data[0] : data;
  if (Array.isArray(data) === estado().avisoEmObjeto || !d) return erro(400, "Requisição inválida", [{ campo: "data", mensagem: "Formato inválido." }]);
  const tipos: string[] = d.tipos_notificacoes ?? [];
  if (!d.webhook_url || !d.webhook_oauth_url || !d.webhook_client_id || !d.webhook_client_secret || !tipos.length) return erro(422, "Dados do aviso incompletos.");
  const chave = so(d.id_beneficiario);
  estado().avisos.set(chave, [...(estado().avisos.get(chave) ?? []), ...tipos.map((tipo) => (
    { id: randomBytes(8).toString("hex"), tipo, urlAviso: d.webhook_url, urlOauth: d.webhook_oauth_url, clientId: d.webhook_client_id, segredo: d.webhook_client_secret }))]);
  return { status: 201, json: { data: [{ id_beneficiario: d.id_beneficiario }] } };
}

function listarAvisos(q: URLSearchParams) {
  const tipo = q.get("tipo_notificacao");
  const lista = (estado().avisos.get(so(q.get("id_beneficiario"))) ?? []).filter((a) => !tipo || a.tipo === tipo);
  return { status: 200, json: { data: lista.map((a) => ({ id_notificacao_boletos: a.id, webhook_url: a.urlAviso, tipo_notificacao: a.tipo })) } };
}

export async function respostaItauSimulada(
  host: string, caminho: string,
  o: { method?: string; token?: string; body?: unknown; form?: Record<string, string>; texto?: string },
): Promise<{ status: number; json: any }> {
  const [rota, busca = ""] = caminho.split("?");
  const metodo = (o.method ?? "GET").toUpperCase();
  if (host === HOSTS_ITAU.token && rota === "/api/oauth/token") {
    if (!o.form?.client_id || !String(o.form.client_secret ?? "").startsWith(PREFIXO_SECRET)) return { status: 401, json: { error: "invalid_client" } };
    return { status: 200, json: { access_token: `sim.${randomBytes(16).toString("hex")}`, token_type: "Bearer", expires_in: 300 } };
  }
  if (host === HOSTS_ITAU.token && /^\/seguranca\/v1\/certificado\/(solicitacao|renovacao)$/.test(rota) && metodo === "POST") return solicitarCertificado(o.texto ?? "", o.token);
  if (!o.token?.startsWith("sim.")) return { status: 401, json: { mensagem: "Token de acesso inválido." } };
  const comPix = host === HOSTS_ITAU.pix && rota === CAMINHO_BOLECODE;
  if (metodo === "POST" && (comPix || host === HOSTS_ITAU.emissao && rota === "/cash_management/v2/boletos")) {
    const falha = estado().falha;
    estado().falha = null;
    if (falha === "erro 500") return erro(500, "Erro interno.");
    if (falha !== "cala") {
      const r = emitir(o.body, comPix);
      if (!falha || r.status !== 200) return r;
      if (falha !== "registra e cala") {
        const { nossoNumero } = codigosDaRespostaItau(r.json);
        for (const b of estado().boletos.values()) if (b.nossoNumero === nossoNumero) b.emRegistro = falha === "em andamento" ? 1 : Infinity;
        return { status: 202, json: { codigo: "202", mensagem: "Operação em andamento." } };
      }
    }
    throw new Error("O Itaú não respondeu em 20 s.");
  }
  if (host === HOSTS_ITAU.consulta && rota === "/boletoscash/v2/boletos") return consultar(new URLSearchParams(busca));
  const m = /^\/cash_management\/v2\/boletos\/(\d{23})\/(baixa|data_vencimento)$/.exec(rota);
  if (host === HOSTS_ITAU.emissao && m && metodo === "PATCH") return instrucao(m[1], m[2], o.body);
  if (host === HOSTS_ITAU.aviso && rota === "/boletos/v3/notificacoes_boletos") return metodo === "POST" ? cadastrarAviso(o.body) : listarAvisos(new URLSearchParams(busca));
  return erro(404, `Caminho não simulado: ${metodo} ${host}${rota}`);
}


/**
 * O pagamento do boleto no banco simulado e o aviso ao Frivo, como o Itaú faz: pega o token no OAuth2 do aviso com a
 * credencial registrada e manda um aviso por tipo cadastrado (a baixa operacional antes da efetiva). Sem aviso
 * registrado, ou pago pelo QR Pix (o aviso do Pix é outro serviço), só marca pago: a conferência diária acha.
 */
export async function pagarBoletoSimulado(id: string, o: { valor?: number; data?: string; pix?: boolean } = {}): Promise<{ ok: boolean; avisado: boolean; erro?: string }> {
  const e = estado();
  const b = e.boletos.get(id);
  if (!b) return { ok: false, avisado: false, erro: "Boleto não encontrado no banco simulado (o servidor reiniciou?)." };
  if (b.situacao !== "Em Aberto") return { ok: false, avisado: false, erro: `O boleto está ${b.situacao.toLowerCase()} no banco simulado.` };
  b.situacao = "Paga";
  b.pagamento = { valor: o.valor ?? b.valor, data: o.data ?? hojeISO() };
  const avisos = o.pix ? [] : [...(e.avisos.get(b.idBeneficiario) ?? [])].sort((x, y) => y.tipo.localeCompare(x.tipo));
  if (!avisos.length) return { ok: true, avisado: false };
  try {
    for (const aviso of avisos) {
      const basic = Buffer.from(`${aviso.clientId}:${aviso.segredo}`).toString("base64");
      const t = await fetch(aviso.urlOauth, { method: "POST", headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/x-www-form-urlencoded" }, body: "grant_type=client_credentials" });
      const tok = (await t.json().catch(() => null))?.access_token;
      if (!t.ok || !tok) return { ok: true, avisado: false, erro: `O OAuth2 do aviso respondeu ${t.status}.` };
      const r = await fetch(aviso.urlAviso, {
        method: "POST", headers: { Authorization: `Bearer ${tok}`, "Content-Type": "application/json" },
        body: JSON.stringify({ boletos: [{
          idBeneficiario: b.idBeneficiario, codigoCarteira: b.carteira, numeroNossoNumero: b.nossoNumero, valorPagoTotalCobranca: b.pagamento.valor.toFixed(2), valorCreditado: null,
          dataInclusaoPagamento: b.pagamento.data, dataCredito: b.pagamento.data, chavePix: null, txid: null, endToEndId: null,
        }] }),
      });
      if (!r.ok) return { ok: true, avisado: false, erro: `O aviso respondeu ${r.status}.` };
    }
    return { ok: true, avisado: true };
  } catch (err) {
    return { ok: true, avisado: false, erro: (err as Error)?.message ?? "falha no aviso" };
  }
}
