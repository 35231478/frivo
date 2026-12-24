import { prisma } from "@/lib/prisma";
import { bancoDeEmissao } from "@/lib/bancos";
import { encargosDaEmpresa } from "@/lib/financeiro/boleto-server";
import { emailConfigAtiva, getEmailsCobranca } from "@/lib/email";
import { ErroConta } from "@/lib/financeiro/parcelas-server";
import { nomeExibido } from "@/lib/clientes/nome-exibido";

/** O que a tela precisa além das contas: o contato, o banco que emite, os encargos do boleto e se o lembrete sai */
export async function contextoDaRenegociacao(empresaId: string, clienteId: string) {
  const cliente = await prisma.cliente.findFirst({
    where: { id: clienteId, empresaId },
    select: { id: true, nome: true, nomeFantasia: true, email: true, emailsFaturamento: true, emailReceberLembretes: true, reguaCobrancaAtiva: true, whatsappFaturamento: true, celular: true, telefone: true },
  });
  if (!cliente) throw new ErroConta(404, "Cliente não encontrado. Atualize a página.");
  const [empresa, bancos, bloqueio, emailAtivo, emails, encargos] = await Promise.all([
    prisma.empresa.findUnique({ where: { id: empresaId }, select: { nome: true, nomeFantasia: true, pixChave: true } }),
    prisma.contaBancaria.findMany({ where: { empresaId, ativo: true }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
    bancoDeEmissao(empresaId).then((b) => b.bloqueioDeEmissao(empresaId)),
    emailConfigAtiva(empresaId), getEmailsCobranca(cliente), encargosDaEmpresa(empresaId),
  ]);
  return {
    cliente: { id: cliente.id, nome: nomeExibido(cliente), email: emails[0] ?? null, whatsapp: cliente.whatsappFaturamento ?? cliente.celular ?? cliente.telefone ?? null },
    remetente: empresa ? { empresa: nomeExibido(empresa), pix: empresa.pixChave } : null,
    contasBancarias: bancos,
    boleto: { bloqueio, multaPercentual: encargos.multaPercentual, jurosPercentualMes: encargos.jurosPercentualMes },
    /** Por que o lembrete não sai (null = sai) */
    semLembrete: !emailAtivo ? "O e-mail da empresa não está configurado." : !cliente.emailReceberLembretes ? "O cliente não recebe lembretes por e-mail (cadastro do cliente)."
      : !cliente.reguaCobrancaAtiva ? "O cliente está fora dos lembretes automáticos (Configurações › Régua de cobrança)." : emails.length ? null : "O cliente não tem e-mail de cobrança.",
  };
}
export type ContextoRenegociacao = Awaited<ReturnType<typeof contextoDaRenegociacao>>;
