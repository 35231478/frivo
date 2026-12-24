import { temModulo } from "@/lib/modulos/servidor";
import type { Metadata } from "next";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { TelaCheia } from "@/components/ui/tela-cheia";
import { notFound } from "next/navigation";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { ClienteForm } from "@/components/forms/cliente-form";
import { aPagarDoCadastro } from "@/lib/clientes/a-pagar-server";
import { carregarFichaCliente } from "@/lib/clientes/ficha-server";
import { perdasParaTela, valoresDoCabecalho, veFinanceiroDoCliente } from "@/lib/clientes/cabecalho";
import { pode } from "@/lib/permissoes";
import { conversasDoCliente } from "@/lib/whatsapp/os-server";

export const metadata: Metadata = { title: "Editar cadastro" };

export default async function EditarClientePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ aba?: string; perfil?: string }> }) {
  const { id } = await params;
  const { aba, perfil } = await searchParams;
  const session = await exigirSessao();
  const ficha = await carregarFichaCliente(id, session.user.empresaId, session.user);
  if (!ficha) notFound();
  // Os valores do financeiro só saem do servidor para quem vê o financeiro (contas a receber ou faturas)
  const u = session.user;
  const veFinanceiro = veFinanceiroDoCliente((m, a) => pode(u.permissoes, m, a, u.role)) && (await temModulo(u.empresaId, "financeiro")); // desligado: sem valores, como na consulta
  const valores = valoresDoCabecalho(ficha, veFinanceiro);
  // A aba Atendimento igual à da ficha: as conversas do WhatsApp do cliente, com a mesma conferência
  // (módulo ligado e quem atende ou vê todas, dentro de conversasDoCliente)
  const conversasWhatsapp = await conversasDoCliente(u, u.empresaId, id).catch(() => []);
  const aPagar = await aPagarDoCadastro(u, ficha.dados.fornecedor?.id);
  const nome = ficha.dados.nomeFantasia || ficha.dados.nome;
  // Em tela cheia, a mesma do cadastro novo (23/12, como no Conta Azul); aberta por um link, o X leva à ficha
  return (
    <TelaCheia titulo="Editar cadastro" lista={`/clientes/${id}`} aoLadoDoTitulo={nome}>
      <ProtegerSaida>
        <ClienteForm abaInicial={aba} perfilInicial={perfil === "fornecedor" || perfil === "cliente" ? perfil : undefined} initialData={ficha.dados} {...valores} aPagar={aPagar}
          perdas12m={perdasParaTela(ficha.perdas12m, veFinanceiro)} satisfacaoAceite={ficha.satisfacao} conversasWhatsapp={conversasWhatsapp} />
      </ProtegerSaida>
    </TelaCheia>
  );
}
