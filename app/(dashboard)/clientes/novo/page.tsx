import type { Metadata } from "next";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { TelaCheia } from "@/components/ui/tela-cheia";
import { redirect } from "next/navigation";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { pode } from "@/lib/permissoes";
import { podePerfilFornecedor } from "@/lib/clientes/perfis";
import { ClienteForm } from "@/components/forms/cliente-form";

export const metadata: Metadata = { title: "Novo cadastro" };

/**
 * Novo cadastro (tela única, 22/12): um formulário só, com as etiquetas Cliente e Fornecedor. Entra quem cria cliente
 * ou grava fornecedor. ?perfil=fornecedor (aba Fornecedores) já chega com Fornecedor marcado; quem só grava
 * fornecedor também.
 */
export default async function NovoClientePage({ searchParams }: { searchParams: Promise<{ perfil?: string }> }) {
  const session = await exigirSessao();
  const p = (m: string, a: Parameters<typeof pode>[2]) => pode(session.user.permissoes, m, a, session.user.role);
  const criaCliente = p("clientes", "criar");
  const criaFornecedor = podePerfilFornecedor(p);
  // Sem permissão de criar: "Sem permissão", como as outras telas (QA-20: antes voltava calado para a lista)
  if (!criaCliente && !criaFornecedor) redirect("/sem-permissao");
  const { perfil } = await searchParams;
  const perfilInicial = !criaCliente || (perfil === "fornecedor" && criaFornecedor) ? "fornecedor" : "cliente";
  // Em tela cheia, como no Conta Azul: o título na barra; o X, o Cancelar e o Esc voltam para onde a pessoa estava
  const lista = perfilInicial === "fornecedor" ? "/clientes?perfil=fornecedores" : "/clientes";
  return <TelaCheia titulo="Novo cadastro" lista={lista}><ProtegerSaida><ClienteForm perfilInicial={perfilInicial} /></ProtegerSaida></TelaCheia>;
}
