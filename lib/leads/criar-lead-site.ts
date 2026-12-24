import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { enviarEmailInterno } from "@/lib/email";
import { formatarData } from "@/lib/utils";
import { calcularOrcamento } from "@/lib/orcamentos/calculo";
import { issDoOrcamentoNoBanco } from "@/lib/orcamentos/iss-orcamento-server";
import { camposDosPadroes, padroesOrcamento } from "@/lib/orcamentos/padroes-server";
import { comNumero } from "@/lib/numeracao-server";
import { caixaNome, caixaEndereco, caixaEmail } from "@/lib/texto/zod";

/**
 * Criação do lead do site (calculadora de BTU), num só lugar, usada tanto pelo endpoint público do
 * site institucional (`/api/publico/leads`, com token) quanto pela calculadora first-party deste app
 * (`/calculadora`, server action, mesma origem). O lead vira:
 *   - um CLIENTE com `origem = SITE` (reaproveitado se já existir por e-mail/telefone), e
 *   - um ORÇAMENTO nomeado "Lead do site — <nome>" (o que a tela "Leads do site" lê).
 *
 * Nunca falha em silêncio: devolve `{ ok:false, erro, campo? }` com mensagem clara, ou lança (e o
 * chamador loga). A notificação por e-mail é best-effort; o sino conta os leads recentes por conta
 * própria (lib/alertas via /api/alertas).
 */

/** Tetos do pedido público: sobram para quem calcula de verdade; o pedido desmedido não vira cadastro */
export const AMBIENTES_MAX_LEAD = 50;
const texto = (max: number) => z.string().max(max, `Texto longo: até ${max} caracteres.`);
const numero = z.number().nonnegative().max(100_000_000, "Valor acima do limite.");

export const ambienteLeadSchema = z.object({
  nome: texto(120).min(1),
  areaM2: numero,
  btuCalculado: numero,
  btuRecomendado: numero,
  tipoEquipamento: texto(200).min(1),
  justificativa: texto(2000).default(""),
});

export const leadSiteSchema = z.object({
  nome: texto(200).trim().min(3, "Informe o nome completo.").transform(caixaNome),
  whatsapp: texto(40).trim().min(10, "Informe um WhatsApp/telefone válido com DDD."),
  email: texto(200).trim().email("Informe um e-mail válido.").transform(caixaEmail),
  cidade: texto(120).trim().min(1, "Informe a cidade.").optional().default("").transform(caixaEndereco),
  tipoUso: texto(80).trim().min(1).default("Residencial"),
  mensagemAdicional: texto(5000).trim().optional(),
  recomendacao: texto(5000).trim().optional(),
  ambientes: z.array(ambienteLeadSchema).min(1, "Calcule ao menos um ambiente.").max(AMBIENTES_MAX_LEAD, `O pedido vai até ${AMBIENTES_MAX_LEAD} ambientes.`),
  preOrcamento: z.object({ totalMin: numero, totalMax: numero }).default({ totalMin: 0, totalMax: 0 }),
});

export type DadosLeadSite = z.infer<typeof leadSiteSchema>;
export type ResultadoLead =
  | { ok: true; orcamentoId: string; codigo: string; clienteId: string; empresaId: string }
  | { ok: false; erro: string; campo?: string };

/** Primeiro erro de campo do zod, em mensagem única e clara (padrão do manifesto). */
function primeiroErro(err: z.ZodError): { erro: string; campo?: string } {
  const issue = err.issues[0];
  return { erro: issue?.message ?? "Dados inválidos. Confira os campos e tente de novo.", campo: issue?.path?.[0] != null ? String(issue.path[0]) : undefined };
}

const fmt = (n: number) => n.toLocaleString("pt-BR");

/**
 * empresaId do tenant Termofrio (env). Sem a env, só aceita quando existe UMA empresa ativa
 * (instalação single-tenant) — com várias, o lead de um site não pode cair na empresa "mais antiga"
 * de outro cliente do sistema (CO10). Multiempresa: configure TERMOFRIO_EMPRESA_ID.
 */
async function resolverEmpresaId(): Promise<string | null> {
  const env = process.env.TERMOFRIO_EMPRESA_ID;
  if (env) return env;
  const empresas = await prisma.empresa.findMany({ where: { ativo: true }, select: { id: true }, take: 2 });
  if (empresas.length !== 1) {
    console.error("[lead-site] TERMOFRIO_EMPRESA_ID não configurado e há mais de uma empresa ativa: lead recusado");
    return null;
  }
  return empresas[0].id;
}

/** Usuário a quem o lead é atribuído (prefere ADMIN; senão, qualquer ativo). */
async function resolverCriadorId(empresaId: string): Promise<string | null> {
  const admin = await prisma.usuario.findFirst({
    where: { empresaId, ativo: true, role: { in: ["SUPER_ADMIN", "ADMIN"] } },
    orderBy: { criadoEm: "asc" }, select: { id: true },
  });
  if (admin) return admin.id;
  const qualquer = await prisma.usuario.findFirst({ where: { empresaId, ativo: true }, orderBy: { criadoEm: "asc" }, select: { id: true } });
  return qualquer?.id ?? null;
}

/** Observação legível com os dados do contato e do cálculo de BTU (o Zé lê direto no orçamento). */
function montarObservacao(data: DadosLeadSite, fonte: string): string {
  const INSTALACAO_UNIT = 900;
  const qtd = data.ambientes.length;
  const instalTotal = INSTALACAO_UNIT * qtd;
  const dataHora = formatarData(new Date(), "dd/MM/yyyy HH:mm");
  const linhasAmbientes = data.ambientes
    .map((a) => `• ${a.nome}: ${a.areaM2} m² → ${fmt(a.btuRecomendado)} BTU/h — ${a.tipoEquipamento}${a.justificativa ? `\n  ${a.justificativa}` : ""}`)
    .join("\n");
  const totalMin = fmt(data.preOrcamento.totalMin + instalTotal), totalMax = fmt(data.preOrcamento.totalMax + instalTotal);
  return [
    `Lead recebido via ${fonte} — ${dataHora}`,
    ``,
    `DADOS DO CLIENTE`,
    `Nome: ${data.nome}`,
    `WhatsApp: ${data.whatsapp}`,
    `E-mail: ${data.email}`,
    ...(data.cidade ? [`Cidade: ${data.cidade}`] : []),
    `Tipo de uso: ${data.tipoUso}`,
    ...(data.mensagemAdicional ? [`Mensagem: ${data.mensagemAdicional}`] : []),
    ``,
    `AMBIENTES CALCULADOS`,
    linhasAmbientes,
    ``,
    `PRÉ-ORÇAMENTO ESTIMADO`,
    `Equipamentos: R$ ${fmt(data.preOrcamento.totalMin)} a R$ ${fmt(data.preOrcamento.totalMax)}`,
    `Instalação (referência): R$ ${fmt(INSTALACAO_UNIT)} por unidade (${qtd}x = R$ ${fmt(instalTotal)})`,
    `Total estimado: R$ ${totalMin} a R$ ${totalMax}`,
    ``,
    `Valores de referência: orçamento definitivo após visita técnica.`,
  ].join("\n");
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function montarEmailLead(data: DadosLeadSite, codigo: string): string {
  const ambientes = data.ambientes.map((a) => `<li>${escapeHtml(a.nome)}: ${fmt(a.btuRecomendado)} BTU — ${escapeHtml(a.tipoEquipamento)}</li>`).join("");
  const valor = data.preOrcamento.totalMin === 0 && data.preOrcamento.totalMax === 0
    ? "Sob consulta" : `R$ ${fmt(data.preOrcamento.totalMin)} a R$ ${fmt(data.preOrcamento.totalMax)}`;
  return `
    <h2>Novo lead da calculadora do site</h2>
    <p><strong>Código do orçamento:</strong> ${escapeHtml(codigo)}</p>
    <p>
      <strong>Nome:</strong> ${escapeHtml(data.nome)}<br/>
      <strong>WhatsApp:</strong> ${escapeHtml(data.whatsapp)}<br/>
      <strong>E-mail:</strong> ${escapeHtml(data.email)}<br/>
      ${data.cidade ? `<strong>Cidade:</strong> ${escapeHtml(data.cidade)}<br/>` : ""}
      <strong>Tipo de uso:</strong> ${escapeHtml(data.tipoUso)}
    </p>
    <p><strong>Ambientes:</strong></p>
    <ul>${ambientes}</ul>
    <p><strong>Pré-orçamento estimado:</strong> ${valor}</p>
    ${data.mensagemAdicional ? `<p><strong>Mensagem:</strong> ${escapeHtml(data.mensagemAdicional)}</p>` : ""}
  `;
}

/** O cliente da empresa com este telefone (só os dígitos; o 55 do país à frente ou não), o mais antigo */
async function clientePeloTelefone(empresaId: string, digitos: string): Promise<{ id: string } | null> {
  if (digitos.length < 10) return null;
  const local = digitos.length >= 12 && digitos.startsWith("55") ? digitos.slice(2) : digitos;
  const formas = [local, `55${local}`];
  const achados = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id FROM clientes
    WHERE empresa_id = ${empresaId}
      AND (regexp_replace(coalesce(celular, ''), '\\D', '', 'g') = ANY(${formas})
        OR regexp_replace(coalesce(telefone, ''), '\\D', '', 'g') = ANY(${formas}))
    ORDER BY criado_em ASC
    LIMIT 1`;
  return achados[0] ?? null;
}

/**
 * Cria o lead. `fonte` entra na observação/log (ex.: "Calculadora de BTU do site", "Calculadora do Frivo").
 * Devolve erro claro em vez de lançar nos casos esperados (validação, tenant); erros de banco sobem.
 */
export async function criarLeadDoSite(entrada: unknown, fonte = "Calculadora de BTU do site"): Promise<ResultadoLead> {
  const empresaId = await resolverEmpresaId();
  const parsed = leadSiteSchema.safeParse(entrada);
  if (!parsed.success) return { ok: false, ...primeiroErro(parsed.error) };
  const data = parsed.data;

  if (!empresaId) return { ok: false, erro: "Não foi possível identificar a empresa do lead. Configure TERMOFRIO_EMPRESA_ID." };
  const criadoPorId = await resolverCriadorId(empresaId);
  if (!criadoPorId) return { ok: false, erro: "Nenhum usuário ativo para atribuir o lead." };

  // Cliente: reusa por e-mail; senão upsert por telefone (cpfCnpj placeholder — lead não informa CPF/CNPJ)
  const digits = data.whatsapp.replace(/\D/g, "");
  const cpfCnpjPlaceholder = `SITE-${digits || Date.now()}`;
  let cliente = await prisma.cliente.findFirst({ where: { empresaId, email: { equals: data.email, mode: "insensitive" } }, select: { id: true } });
  // SEG-08: o mesmo telefone já cadastrado (celular ou telefone, com ou sem máscara e o 55) é o mesmo cliente
  if (!cliente) cliente = await clientePeloTelefone(empresaId, digits);
  if (!cliente) {
    cliente = await prisma.cliente.upsert({
      where: { cpfCnpj_empresaId: { cpfCnpj: cpfCnpjPlaceholder, empresaId } },
      update: {}, // lead recorrente reaproveita o cadastro (pode já ser cliente de verdade — CO10)
      create: {
        empresaId, tipoPessoa: "FISICA", nome: data.nome, cpfCnpj: cpfCnpjPlaceholder, email: data.email,
        celular: data.whatsapp, cidade: data.cidade || null, origem: "SITE",
        observacoes: "Lead recebido pela calculadora de BTU do site.", ativo: true,
      },
      select: { id: true },
    });
  }

  // Itens do orçamento: por ambiente, 1 produto (equipamento) + 1 serviço (instalação de referência)
  const qtd = data.ambientes.length;
  const INSTALACAO_UNIT = 900;
  const equipUnit = Math.round(((data.preOrcamento.totalMin + data.preOrcamento.totalMax) / 2 / qtd) * 100) / 100;
  const produtosCreate = data.ambientes.map((a, idx) => ({
    descricao: `${a.tipoEquipamento} — ${fmt(a.btuRecomendado)} BTU/h (${a.nome})`,
    quantidade: 1, valorUnitario: equipUnit, valorTotal: equipUnit, observacao: a.justificativa || null, ordem: idx,
  }));
  const servicosCreate = data.ambientes.map((a, idx) => ({
    descricao: `Instalação e comissionamento — ${a.nome}`, quantidade: 1, valorUnitario: INSTALACAO_UNIT, valorTotal: INSTALACAO_UNIT, ordem: idx,
  }));
  // Os padrões de Configurações › Orçamentos e propostas e o ISS, como no orçamento novo da tela
  const [padroes, iss] = await Promise.all([padroesOrcamento(empresaId), issDoOrcamentoNoBanco(empresaId, { clienteId: cliente.id })]);
  const totais = calcularOrcamento({ servicos: servicosCreate, produtos: produtosCreate, issAliquota: iss.aliquota });

  const observacao = montarObservacao(data, fonte);
  // Orçamento numerado pelo contador da empresa, sob trava (nunca duplica)
  const orcamento = await comNumero(empresaId, "orcamento", (codigo, tx) =>
    tx.orcamento.create({
      data: {
        empresaId, codigo, nome: `Lead do site — ${data.nome}`, clienteId: cliente!.id, criadoPorId, vendedorId: criadoPorId,
        descricao: data.recomendacao ?? `Calculadora de BTU (${data.tipoUso})`, observacao, status: "RASCUNHO",
        ...camposDosPadroes(padroes), issAliquota: totais.issAliquota, valorIss: totais.valorIss,
        totalServicos: totais.subtotalServicos, totalProdutos: totais.subtotalProdutos, totalGeral: totais.totalGeral,
        tokenPublico: crypto.randomUUID(),
        produtos: { create: produtosCreate }, servicos: { create: servicosCreate },
      },
      select: { id: true, codigo: true },
    }));

  // Notificação por e-mail (best-effort — não derruba o lead; o sino conta o lead por conta própria)
  const dest = process.env.TERMOFRIO_EMAIL_NOTIFICACAO;
  if (dest) {
    try {
      await enviarEmailInterno(empresaId, dest, `Novo lead do site · ${data.nome} (${orcamento.codigo})`, montarEmailLead(data, orcamento.codigo));
    } catch (e) {
      console.error("[lead-site] Falha ao enviar notificação por e-mail:", e);
    }
  }

  return { ok: true, orcamentoId: orcamento.id, codigo: orcamento.codigo, clienteId: cliente.id, empresaId };
}
