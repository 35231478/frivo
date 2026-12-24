/**
 * CF-01 (decisão do Edione, 17/12): as preferências "Campos obrigatórios no cadastro de clientes" (Configurações ›
 * Preferências) valem no cadastro. A regra que vale é a do servidor (POST e PUT /api/clientes, a edição no contexto,
 * a importação); o formulário só antecipa, com o mesmo texto.
 *  - E-mail, Celular (WhatsApp), Telefone e CEP do endereço principal: os campos do próprio cadastro.
 *  - "Responsável técnico" e "Número ART": o cadastro do cliente não tem esses campos (o RT é escolhido em cada
 *    documento, da lista da empresa; a ART mora no cadastro de ARTs do cliente). Não entram aqui.
 *  - "Exigir CPF/CNPJ": o documento só é exigido na nota fiscal e no boleto (22/12).
 * Cliente que já existe sem o campo só é cobrado quando alguém edita e salva o cadastro.
 */
import type { ErrosDeCampo } from "@/lib/forms/erros";

/** Os campos do cadastro que uma preferência pode tornar obrigatórios, com a chave dela na Configuração */
export const CAMPOS_OBRIGATORIOS_CLIENTE = [
  { campo: "email", chave: "clienteEmailObrigatorio", rotulo: "e-mail" },
  { campo: "celular", chave: "clienteWhatsappObrigatorio", rotulo: "celular (WhatsApp)" },
  { campo: "telefone", chave: "clienteTelefoneObrigatorio", rotulo: "telefone" },
  { campo: "cep", chave: "clienteCepObrigatorio", rotulo: "CEP" },
] as const;

export type CampoObrigatorioCliente = (typeof CAMPOS_OBRIGATORIOS_CLIENTE)[number]["campo"];
type ChavePreferencia = (typeof CAMPOS_OBRIGATORIOS_CLIENTE)[number]["chave"];
/** As preferências da empresa (o que a Configuração tem; ausente = desligada) */
export type PreferenciasCadastroCliente = Partial<Record<ChavePreferencia, boolean | null>>;

/** O select do Prisma que traz só as preferências do cadastro */
export const SELECT_PREFERENCIAS_CLIENTE = Object.fromEntries(CAMPOS_OBRIGATORIOS_CLIENTE.map((c) => [c.chave, true])) as Record<ChavePreferencia, true>;

/** Os campos que a empresa exige */
export function camposExigidos(prefs: PreferenciasCadastroCliente | null | undefined): Set<CampoObrigatorioCliente> {
  return new Set(CAMPOS_OBRIGATORIOS_CLIENTE.filter((c) => prefs?.[c.chave] === true).map((c) => c.campo));
}

export const msgCampoObrigatorio = (rotulo: string) => `Informe o ${rotulo}: obrigatório nas preferências da empresa.`;

/** "Exigir pelo menos um endereço": o endereço principal (rua, CEP ou cidade) ou um local */
export const MSG_EXIGIR_ENDERECO = "Preencha o endereço principal ou adicione um local (configuração da empresa).";

const vazio = (v: unknown) => v == null || String(v).trim() === "";

/**
 * O que falta, por campo. `parcial`: só confere os campos que vieram (a edição no contexto e a atualização pela
 * planilha mexem só no que mandam; não apagar um campo exigido é o que conta).
 */
export function faltandoNoCliente(
  prefs: PreferenciasCadastroCliente | null | undefined,
  dados: Partial<Record<CampoObrigatorioCliente, unknown>>,
  opcoes: { parcial?: boolean } = {},
): ErrosDeCampo {
  const exigidos = camposExigidos(prefs);
  const erros: ErrosDeCampo = {};
  for (const c of CAMPOS_OBRIGATORIOS_CLIENTE) {
    if (!exigidos.has(c.campo)) continue;
    if (opcoes.parcial && !(c.campo in dados)) continue;
    if (vazio(dados[c.campo])) erros[c.campo] = msgCampoObrigatorio(c.rotulo);
  }
  return erros;
}

/** A frase geral (o cadastro rápido mostra só ela): todos os que faltam numa linha */
export function resumoFaltando(erros: ErrosDeCampo): string | null {
  const rotulos = CAMPOS_OBRIGATORIOS_CLIENTE.filter((c) => erros[c.campo]).map((c) => `o ${c.rotulo}`);
  if (!rotulos.length) return null;
  const lista = rotulos.length === 1 ? rotulos[0] : `${rotulos.slice(0, -1).join(", ")} e ${rotulos[rotulos.length - 1]}`;
  return `Informe ${lista}: obrigatório nas preferências da empresa.`;
}
