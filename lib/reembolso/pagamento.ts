/**
 * REEMBOLSO — os DADOS DE PAGAMENTO do colaborador (regras PURAS: ficha, aprovação, app e testes usam as mesmas).
 *
 * A admissão já coleta banco, agência, conta, tipo de conta e chave PIX (Tecnico). Esta leva acrescenta o TIPO da
 * chave PIX e o TITULAR (nome + CPF/CNPJ, quando a conta não é do próprio colaborador), valida o formato e monta o
 * DESTINO do pagamento que a conta a pagar guarda (estruturado: é o que o pagamento pelo banco parceiro vai usar).
 *
 * Dado sensível: só quem tem Financeiro › Fluxo de caixa ou Financeiro › Custo de pessoal vê e edita (o administrador
 * sempre); o colaborador vê os dele no app, só leitura. A trilha guarda a chave MASCARADA, e trocar a chave PIX avisa o
 * gestor (é o caminho de uma fraude: trocar a chave de outra pessoa às vésperas do pagamento).
 */
import { z } from "zod";
import { cnpjValido, cpfValido, digitos } from "@/lib/documento";
import { pode, type Permissoes } from "@/lib/permissoes";
import { permissaoDeModuloDesligado, type ModulosDesligados } from "@/lib/modulos/catalogo";

export const TIPOS_CHAVE_PIX = ["CPF", "CNPJ", "EMAIL", "TELEFONE", "ALEATORIA"] as const;
export type TipoChavePix = (typeof TIPOS_CHAVE_PIX)[number];
export const ROTULO_TIPO_CHAVE: Record<TipoChavePix, string> = { CPF: "CPF", CNPJ: "CNPJ", EMAIL: "E-mail", TELEFONE: "Celular", ALEATORIA: "Chave aleatória" };
export const TIPOS_CONTA = ["CORRENTE", "POUPANCA", "SALARIO"] as const;
export type TipoConta = (typeof TIPOS_CONTA)[number];
export const ROTULO_TIPO_CONTA: Record<TipoConta, string> = { CORRENTE: "Corrente", POUPANCA: "Poupança", SALARIO: "Salário" };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ALEATORIA = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A chave como o PIX espera (só dígitos no CPF/CNPJ; +55 no celular; minúsculas no e-mail e na aleatória) ou null se inválida */
export function normalizarChavePix(tipo: TipoChavePix, chave: string): string | null {
  const c = chave.trim();
  if (!c) return null;
  switch (tipo) {
    case "CPF": return cpfValido(c) ? digitos(c) : null;
    case "CNPJ": return cnpjValido(c) ? digitos(c) : null;
    case "EMAIL": return EMAIL.test(c) && c.length <= 77 ? c.toLowerCase() : null;
    case "TELEFONE": {
      let d = digitos(c);
      if (d.length === 13 && d.startsWith("55")) d = d.slice(2);
      // DDD (11–99) + celular de 9 dígitos começando com 9
      return /^[1-9][1-9]9\d{8}$/.test(d) ? `+55${d}` : null;
    }
    case "ALEATORIA": return ALEATORIA.test(c) ? c.toLowerCase() : null;
  }
}

/** Mensagem do campo quando a chave não bate com o tipo */
export const MSG_CHAVE: Record<TipoChavePix, string> = {
  CPF: "CPF inválido: confira os dígitos.", CNPJ: "CNPJ inválido: confira os dígitos.", EMAIL: "E-mail inválido: confira o endereço.",
  TELEFONE: "Celular com DDD (11 dígitos), ex.: (31) 98888-0101.", ALEATORIA: "Chave aleatória: 32 letras e números com hífens (como o banco mostra).",
};

const textoOpc = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);
/**
 * O que a ficha manda. PIX: tipo + chave (os dois ou nenhum). Conta: banco, agência e conta (os três ou nenhum).
 * Titular: nome e CPF/CNPJ (os dois ou nenhum; vazio = o próprio colaborador).
 */
export const dadosPagamentoSchema = z.object({
  pixTipo: z.enum(TIPOS_CHAVE_PIX).nullable().optional(),
  pixChave: textoOpc(77),
  banco: textoOpc(60),
  agencia: z.string().trim().max(10).optional().transform((v) => v || null)
    .refine((v) => !v || /^\d{1,5}(-?[\dxX])?$/.test(v), "Agência: até 5 números (e o dígito, se houver)."),
  conta: z.string().trim().max(20).optional().transform((v) => v || null)
    .refine((v) => !v || /^\d{1,13}-?[\dxX]$/.test(v), "Conta: os números e o dígito, ex.: 12345-6."),
  contaTipo: z.enum(TIPOS_CONTA).nullable().optional(),
  titularNome: textoOpc(120),
  titularDocumento: textoOpc(20),
}).superRefine((d, ctx) => {
  if (!!d.pixTipo !== !!d.pixChave) ctx.addIssue({ code: "custom", path: [d.pixTipo ? "pixChave" : "pixTipo"], message: d.pixTipo ? "Informe a chave PIX." : "Escolha o tipo da chave." });
  else if (d.pixTipo && d.pixChave && !normalizarChavePix(d.pixTipo, d.pixChave)) ctx.addIssue({ code: "custom", path: ["pixChave"], message: MSG_CHAVE[d.pixTipo] });
  const conta = [d.banco, d.agencia, d.conta].filter(Boolean).length;
  if (conta > 0 && conta < 3) {
    for (const k of ["banco", "agencia", "conta"] as const) if (!d[k]) ctx.addIssue({ code: "custom", path: [k], message: "Banco, agência e conta vão juntos." });
  }
  if (!!d.titularNome !== !!d.titularDocumento) ctx.addIssue({ code: "custom", path: [d.titularNome ? "titularDocumento" : "titularNome"], message: "O titular vai com o nome e o CPF/CNPJ." });
  else if (d.titularDocumento && !cpfValido(d.titularDocumento) && !cnpjValido(d.titularDocumento)) ctx.addIssue({ code: "custom", path: ["titularDocumento"], message: "CPF ou CNPJ do titular inválido: confira os dígitos." });
});
export type DadosPagamentoEntrada = z.input<typeof dadosPagamentoSchema>;
export type DadosPagamento = z.output<typeof dadosPagamentoSchema>;

/** Os dados como estão no colaborador */
export interface DadosDoColaborador {
  nome: string; cpf: string | null;
  pixTipo: string | null; pixChave: string | null; banco: string | null; agencia: string | null; conta: string | null; contaTipo: string | null;
  titularNome: string | null; titularDocumento: string | null;
}

/** O que a gravação põe no colaborador (a chave já normalizada) */
export function paraGravar(d: DadosPagamento) {
  return {
    pixTipo: d.pixTipo ?? null, pixChave: d.pixTipo && d.pixChave ? normalizarChavePix(d.pixTipo, d.pixChave) : null,
    banco: d.banco, agencia: d.agencia, conta: d.conta, contaTipo: d.contaTipo ?? null,
    titularNome: d.titularNome, titularDocumento: d.titularDocumento ? digitos(d.titularDocumento) : null,
  };
}

/**
 * O DESTINO do pagamento (o que a conta a pagar guarda): PIX ou conta, com o titular. Estruturado para o banco
 * parceiro. Sem PIX nem conta = null (a conta nasce com "dados de pagamento pendentes").
 *  - a forma preferida da empresa vem primeiro; sem ela, a outra;
 *  - a chave PIX antiga, sem tipo (gravada pela admissão), vale se o tipo der para deduzir (CPF, e-mail, aleatória).
 */
export interface DestinoPagamento {
  forma: "PIX" | "TRANSFERENCIA";
  pix?: { tipo: TipoChavePix; chave: string };
  conta?: { banco: string; agencia: string; conta: string; tipo: TipoConta | null };
  titular: { nome: string; documento: string | null };
}
export function destinoDoColaborador(c: DadosDoColaborador, preferida: "PIX" | "TRANSFERENCIA" = "PIX"): DestinoPagamento | null {
  const titular = { nome: c.titularNome || c.nome, documento: c.titularDocumento ? digitos(c.titularDocumento) : c.cpf ? digitos(c.cpf) : null };
  const tipo = (TIPOS_CHAVE_PIX as readonly string[]).includes(c.pixTipo ?? "") ? (c.pixTipo as TipoChavePix) : c.pixChave ? deduzirTipo(c.pixChave) : null;
  const chave = tipo && c.pixChave ? normalizarChavePix(tipo, c.pixChave) : null;
  const pix = tipo && chave ? { tipo, chave } : undefined;
  const conta = c.banco && c.agencia && c.conta ? { banco: c.banco, agencia: c.agencia, conta: c.conta, tipo: (TIPOS_CONTA as readonly string[]).includes(c.contaTipo ?? "") ? (c.contaTipo as TipoConta) : null } : undefined;
  if (!pix && !conta) return null;
  const forma = preferida === "TRANSFERENCIA" ? (conta ? "TRANSFERENCIA" : "PIX") : (pix ? "PIX" : "TRANSFERENCIA");
  return { forma, ...(pix && { pix }), ...(conta && { conta }), titular };
}

/** A chave antiga (sem tipo): CPF/CNPJ válidos, e-mail ou aleatória. Celular sem tipo fica ambíguo (pode ser CPF). */
export function deduzirTipo(chave: string): TipoChavePix | null {
  const c = chave.trim();
  if (EMAIL.test(c)) return "EMAIL";
  if (ALEATORIA.test(c)) return "ALEATORIA";
  if (/^[\d.\-/\s]+$/.test(c)) { if (cpfValido(c)) return "CPF"; if (cnpjValido(c)) return "CNPJ"; }
  return null;
}

/* ───────── máscaras (a trilha e a tela de quem não pode ver) ───────── */

/** "***.456.789-**", "jo***@frivo.test", "(**) *****-0101", "a1b2…9z8y", conta "****2345" */
export function mascararChave(tipo: TipoChavePix | null, chave: string | null): string {
  if (!chave) return "(sem)";
  const d = digitos(chave);
  if (tipo === "CPF" && d.length === 11) return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
  if (tipo === "CNPJ" && d.length === 14) return `**.${d.slice(2, 5)}.${d.slice(5, 8)}/****-**`;
  if (tipo === "EMAIL" || chave.includes("@")) { const [u, dom] = chave.split("@"); return `${u.slice(0, 2)}***@${dom ?? ""}`; }
  if (tipo === "TELEFONE") return `(**) *****-${d.slice(-4)}`;
  return chave.length > 8 ? `${chave.slice(0, 4)}…${chave.slice(-4)}` : "****";
}
export const mascararConta = (conta: string | null) => (conta ? `****${digitos(conta).slice(-4)}` : "(sem)");

/**
 * A trilha: o que mudou, sempre mascarado ("Chave PIX: ***.456.789-** → jo***@x.com"). `pixTrocado` = a chave mudou
 * (de uma para outra, ou apagada) — é o que avisa o gestor. Cadastrar a primeira chave não é troca.
 */
export function mudancasDosDados(antes: DadosDoColaborador, depois: ReturnType<typeof paraGravar>): { detalhes: string[]; pixTrocado: boolean } {
  const m: string[] = [];
  const tA = (TIPOS_CHAVE_PIX as readonly string[]).includes(antes.pixTipo ?? "") ? (antes.pixTipo as TipoChavePix) : antes.pixChave ? deduzirTipo(antes.pixChave) : null;
  const chaveA = antes.pixChave && tA ? normalizarChavePix(tA, antes.pixChave) ?? antes.pixChave : antes.pixChave;
  const mudouChave = (chaveA ?? null) !== (depois.pixChave ?? null) || (antes.pixChave ? tA : null) !== (depois.pixTipo ?? null);
  if (mudouChave) m.push(`Chave PIX: ${mascararChave(tA, chaveA)} → ${mascararChave(depois.pixTipo, depois.pixChave)}`);
  const campo = (rotulo: string, a: string | null, b: string | null, mascara = false) => {
    if ((a ?? "") !== (b ?? "")) m.push(`${rotulo}: ${mascara ? mascararConta(a) : a || "(sem)"} → ${mascara ? mascararConta(b) : b || "(sem)"}`);
  };
  campo("Banco", antes.banco, depois.banco);
  campo("Agência", antes.agencia, depois.agencia);
  campo("Conta", antes.conta, depois.conta, true);
  campo("Tipo de conta", antes.contaTipo, depois.contaTipo);
  campo("Titular", antes.titularNome, depois.titularNome);
  if ((antes.titularDocumento ? digitos(antes.titularDocumento) : "") !== (depois.titularDocumento ?? "")) m.push(`Documento do titular: ${antes.titularDocumento ? "***" + digitos(antes.titularDocumento).slice(-4) : "(sem)"} → ${depois.titularDocumento ? "***" + depois.titularDocumento.slice(-4) : "(sem)"}`);
  return { detalhes: m, pixTrocado: mudouChave && !!chaveA };
}

/**
 * Quem vê e edita os dados de pagamento de qualquer colaborador. Com `desligados` (Loja de Módulos), cada porta
 * só conta com o módulo dela ligado — fluxo de caixa no Financeiro, folha no Custo de pessoal — como a API.
 */
export const podeVerDadosPagamento = (perm: Permissoes | null | undefined, role?: string, desligados?: ModulosDesligados | null) =>
  (pode(perm, "financeiro", "fluxoCaixa", role) && !permissaoDeModuloDesligado(desligados, "financeiro", "fluxoCaixa"))
  || (pode(perm, "financeiro", "folha", role) && !permissaoDeModuloDesligado(desligados, "financeiro", "folha"));

/**
 * A conta a pagar como a API devolve: o destino do pagamento (PIX, conta, documento do titular) só vai para quem pode
 * ver esses dados. O painel "Detalhe do lançamento" já mostra mascarado para os demais (`resumoDestino`).
 */
export function semDestinoDePagamento<T extends { pagamentoDestino?: unknown }>(conta: T, podeVer: boolean): T {
  return podeVer || conta.pagamentoDestino == null ? conta : { ...conta, pagamentoDestino: null };
}

/** Uma linha para a tela: "PIX (CPF) ***.456.789-** · titular Ana Lima" / "Itaú · ag. 1234 · c/c ****2345" */
export function resumoDestino(d: DestinoPagamento | null, mascarar = true): string {
  if (!d) return "Sem dados de pagamento";
  const pix = d.pix ? `PIX (${ROTULO_TIPO_CHAVE[d.pix.tipo]}) ${mascarar ? mascararChave(d.pix.tipo, d.pix.chave) : d.pix.chave}` : null;
  const conta = d.conta ? `${d.conta.banco} · ag. ${d.conta.agencia} · ${d.conta.tipo === "POUPANCA" ? "poup." : "c/c"} ${mascarar ? mascararConta(d.conta.conta) : d.conta.conta}` : null;
  const principal = d.forma === "PIX" ? pix ?? conta : conta ?? pix;
  return `${principal} · titular ${d.titular.nome}`;
}

export const MSG_SEM_DADOS_PAGAMENTO = "Sem dados de pagamento: a conta nasce incompleta. Cadastre o PIX ou a conta na ficha do colaborador.";
