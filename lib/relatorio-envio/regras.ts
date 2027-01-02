/**
 * ENVIO DO RELATÓRIO AO CLIENTE (leva "Teste de campo 05/12", PR R2): as regras PURAS, as mesmas no servidor, na tela
 * e nos testes. O lado do servidor está em lib/relatorio-envio/server.ts.
 *
 *  - o LINK CURTO: /r/<código>, 12 letras e números sorteados (62^12, não adivinhável); leva ao relatório da atividade;
 *  - a PRÉVIA do link (Open Graph): o nome da empresa assinante no título e "<tipo de OS> · <localização> · <data>" na
 *    descrição; sem o token certo, nada;
 *  - o MODELO DA MENSAGEM da empresa, com os campos automáticos {{contato_nome}}, {{servico}}, ... A linha cujo campo
 *    ficou vazio some ("Local:" sem local não sai), e "Olá, ." vira "Olá.";
 *  - o MODO da empresa: CONFERIR (padrão: o escritório confere e envia na OS) ou AUTOMATICO (sai quando a OS conclui).
 */
import { z } from "zod";
import { substituirVariaveis } from "@/lib/email-templates";
import { formatarData } from "@/lib/utils";

/* ───────── modo da empresa ───────── */

export const MODOS_ENVIO = ["CONFERIR", "AUTOMATICO"] as const;
export type ModoEnvio = (typeof MODOS_ENVIO)[number];
export const MODO_PADRAO: ModoEnvio = "CONFERIR";
export const ROTULO_MODO: Record<ModoEnvio, string> = {
  CONFERIR: "Depois que o escritório confere",
  AUTOMATICO: "Automático ao concluir a OS",
};
export const DICA_MODO: Record<ModoEnvio, string> = {
  CONFERIR: "O escritório abre a OS, revisa o relatório e envia em \"Revisar e enviar\".",
  AUTOMATICO: "Quando a OS conclui, o relatório sai por e-mail aos contatos marcados. Sem contato marcado, vai para o e-mail do cadastro do cliente. O WhatsApp continua pelo escritório.",
};
export const modoDe = (v: unknown): ModoEnvio => (v === "AUTOMATICO" ? "AUTOMATICO" : "CONFERIR");

/**
 * CF-06 (decisão do Edione, 17/12): uma escolha só para o envio do relatório ao concluir a OS. A chave antiga "OS
 * concluída" (Configurações › E-mail) mandava outro e-mail junto, e o cliente recebia dois. Ela saiu da tela; ligada,
 * vale como "Automático" (é o que a empresa tinha escolhido) até alguém salvar o Envio do relatório, que a desliga.
 */
export const modoEfetivo = (modoGravado: unknown, osConcluidaLigada: boolean | null | undefined): ModoEnvio =>
  osConcluidaLigada === true ? "AUTOMATICO" : modoDe(modoGravado);

/* ───────── canais e situação do envio ───────── */

export const CANAIS_ENVIO = ["EMAIL", "WHATSAPP"] as const;
export type CanalEnvio = (typeof CANAIS_ENVIO)[number];
export const ROTULO_CANAL: Record<CanalEnvio, string> = { EMAIL: "E-mail", WHATSAPP: "WhatsApp" };
export type SituacaoEnvio = "ENVIANDO" | "ENVIADO" | "FALHOU";
export const ROTULO_SITUACAO: Record<SituacaoEnvio, string> = { ENVIANDO: "Enviando", ENVIADO: "Enviado", FALHOU: "Não enviado" };

/* ───────── link curto ───────── */

export const TAMANHO_CODIGO = 12;
export const ALFABETO_CODIGO = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const FORMATO_CODIGO = new RegExp(`^[A-Za-z0-9]{${TAMANHO_CODIGO}}$`);

/** Só um código no formato certo chega a ser procurado no banco (o resto já é 404) */
export const codigoNoFormato = (c: unknown): c is string => typeof c === "string" && FORMATO_CODIGO.test(c);

/**
 * Sorteia o código a partir de bytes aleatórios (o servidor passa os de node:crypto). Byte acima do maior múltiplo
 * de 62 é descartado: cada letra sai com a mesma chance.
 */
export function codigoDeBytes(bytes: Uint8Array): string | null {
  const limite = 256 - (256 % ALFABETO_CODIGO.length);
  let codigo = "";
  for (const b of bytes) {
    if (b >= limite) continue;
    codigo += ALFABETO_CODIGO[b % ALFABETO_CODIGO.length];
    if (codigo.length === TAMANHO_CODIGO) return codigo;
  }
  return null;
}

export const caminhoCurto = (codigo: string) => `/r/${codigo}`;

/* ───────── prévia do link (Open Graph) ───────── */

export const tituloPrevia = (empresa: string) => `Relatório de serviço · ${empresa}`;

export interface DadosPrevia { tipoOs: string | null; localizacao: string | null; data: Date | string | null }

/** "<tipo de OS> · <localização> · <data>", sem o que estiver vazio */
export function descricaoPrevia(d: DadosPrevia): string {
  return [d.tipoOs?.trim(), d.localizacao?.trim(), d.data ? formatarData(d.data) : null]
    .filter((p): p is string => !!p && p !== "—").join(" · ");
}

/** A data que o relatório mostra: a conclusão da atividade; sem ela, a agendada; sem nenhuma, a criação */
export const dataDoRelatorio = (a: { concluidaEm?: Date | string | null; dataAgendada?: Date | string | null; criadoEm?: Date | string | null }) =>
  a.concluidaEm ?? a.dataAgendada ?? a.criadoEm ?? null;

/* ───────── modelo da mensagem ───────── */

/** Os campos automáticos da mensagem, na ordem dos botões de inserir */
export const CAMPOS_MENSAGEM = [
  { campo: "contato_nome", rotulo: "Contato" },
  { campo: "servico", rotulo: "Serviço" },
  { campo: "quantidade_equipamentos", rotulo: "Equipamentos" },
  { campo: "localizacao", rotulo: "Local" },
  { campo: "numero_os", rotulo: "OS" },
  { campo: "link_relatorio", rotulo: "Link" },
  { campo: "empresa_nome", rotulo: "Empresa" },
] as const;
export type CampoMensagem = (typeof CAMPOS_MENSAGEM)[number]["campo"];
export type DadosMensagem = Record<CampoMensagem, string>;

/** De onde vem cada campo (a gaveta "Variáveis disponíveis") */
export const ORIGEM_CAMPO: Record<CampoMensagem, string> = {
  contato_nome: "Nome do contato que recebe, no cadastro do cliente",
  servico: "Serviço da OS",
  quantidade_equipamentos: "Quantidade de equipamentos atendidos na visita",
  localizacao: "Local da OS",
  numero_os: "Número da OS",
  link_relatorio: "Link do relatório, gerado no envio. Obrigatório na mensagem",
  empresa_nome: "Nome fantasia ou nome, em Configurações › Dados da empresa",
};

export const MENSAGEM_PADRAO = [
  "Olá, {{contato_nome}}.",
  "Segue o relatório do serviço de {{empresa_nome}}.",
  "OS {{numero_os}} · {{servico}}",
  "Local: {{localizacao}}",
  "Equipamentos atendidos: {{quantidade_equipamentos}}",
  "{{link_relatorio}}",
].join("\n");

export const MAX_MENSAGEM = 2000;
export const MSG_SEM_LINK = "A mensagem precisa do campo {{link_relatorio}}.";
const TEM_LINK = /\{\{\s*link_relatorio\s*\}\}/;

/** O que a empresa grava: o modo e a mensagem (vazia ou igual ao padrão = o padrão do sistema) */
export const configEnvioSchema = z.object({
  modo: z.enum(MODOS_ENVIO),
  mensagem: z.string().trim().max(MAX_MENSAGEM, `Mensagem com no máximo ${MAX_MENSAGEM} caracteres.`).nullable()
    .transform((m) => (m && m !== MENSAGEM_PADRAO ? m : null))
    .refine((m) => m === null || TEM_LINK.test(m), MSG_SEM_LINK),
}).strict();
export type ConfigEnvio = { modo: ModoEnvio; mensagem: string | null };

/** O modelo que vale: o da empresa ou, sem ele, o padrão */
export const modeloDaMensagem = (m: string | null | undefined) => (m && m.trim() ? m : MENSAGEM_PADRAO);

const CAMPO = /\{\{\s*([a-z_]+)\s*\}\}/gi;

/** Os acabamentos de uma linha: "Olá, ." vira "Olá.", o " · " solto nas pontas sai, "()" vazio sai */
const acabarLinha = (l: string) => l
  .replace(/\(\s*\)/g, "")
  .replace(/[ \t]+/g, " ")
  .replace(/\s*,\s*([.!?])/g, "$1")
  .replace(/\s*·\s*$/g, "")
  .replace(/^\s*·\s*/g, "")
  .trim();

/**
 * A mensagem pronta: o modelo com os campos preenchidos. Linha do modelo cujos campos ficaram TODOS vazios e que
 * sobrou só como rótulo ("Local:") ou vazia some; as demais recebem os acabamentos; sem linhas em branco repetidas.
 */
export function montarMensagem(modelo: string | null | undefined, dados: DadosMensagem): string {
  const vars = dados as unknown as Record<string, string>;
  const linhas = modeloDaMensagem(modelo).replace(/\r\n?/g, "\n").split("\n").flatMap((linha) => {
    const campos = [...linha.matchAll(CAMPO)].map((m) => m[1]);
    // "OS {{numero_os}}" com o número "OS-1226" sai "OS-1226" (QA-17, em substituirVariaveis)
    const texto = acabarLinha(substituirVariaveis(linha, vars));
    const camposVazios = campos.length > 0 && campos.every((c) => !(vars[c] ?? "").trim());
    if (camposVazios && (!texto || /:$/.test(texto))) return [];
    return [texto];
  });
  return linhas.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** "3" equipamentos atendidos; zero = vazio (a linha some) */
export const textoQuantidade = (n: number) => (n > 0 ? String(n) : "");

/** Exemplo para a prévia da tela de Configurações */
export const DADOS_EXEMPLO: DadosMensagem = {
  contato_nome: "Mariana", servico: "Manutenção preventiva", quantidade_equipamentos: "6", localizacao: "Matriz, 2º andar",
  numero_os: "4471", link_relatorio: "https://exemplo.com.br/r/aB3dE5fG7hJ9", empresa_nome: "Sua Empresa",
};

/* ───────── a mensagem no e-mail ───────── */

const escaparHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * A mesma mensagem no corpo do e-mail: texto escapado, links clicáveis, uma linha por linha. A linha que é só o link do
 * botão (`linkNoBotao`) sai do corpo: o e-mail já tem o botão para o mesmo endereço (Varredura EML-08).
 */
export function mensagemParaHtml(texto: string, linkNoBotao?: string): string {
  const semLink = linkNoBotao ? texto.split("\n").filter((l) => l.trim() !== linkNoBotao).join("\n").replace(/\n{3,}/g, "\n\n").trim() : texto;
  return semLink.split(/\n{2,}/).map((par) => `<p>${par.split("\n").map((l) => escaparHtml(l)
    .replace(/(https?:\/\/[^\s<]+)/g, (u) => `<a href="${u}">${u}</a>`)).join("<br/>")}</p>`).join("");
}

/* ───────── pendência ───────── */

/** A OS concluída há até tantos dias, sem envio, de cliente sem contato marcado, vira pendência */
export const DIAS_PENDENCIA_SEM_CONTATO = 30;
