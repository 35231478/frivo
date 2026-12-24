import { temModulo } from "@/lib/modulos/servidor";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { ClienteForm } from "@/components/forms/cliente-form";
import { aPagarDoCadastro } from "@/lib/clientes/a-pagar-server";
import { carregarFichaCliente } from "@/lib/clientes/ficha-server";
import { perdasParaTela, valoresDoCabecalho, veFinanceiroDoCliente } from "@/lib/clientes/cabecalho";
import { pode } from "@/lib/permissoes";
import { conversasDoCliente } from "@/lib/whatsapp/os-server";
import { PainelSobreLista } from "@/components/listagem/painel-sobre-lista";
import { ROTA_LISTA_CLIENTES } from "@/lib/clientes/painel";
import { clientesExcluiveis } from "@/lib/clientes/exclusao-server";
import { visitasEmAberto } from "@/lib/clientes/visitas-cabecalho-server";
import { ocorrenciasLigadas } from "@/lib/ocorrencias/quem-trata-server";

export const metadata: Metadata = { title: "Cliente" };

/**
 * A FICHA do cliente em modo consulta — é para onde a lista, a busca e os atalhos levam. O cadastro aparece
 * como texto; "Editar" é uma ação do cabeçalho (/clientes/[id]/editar). Mesmas abas da edição.
 */
export default async function ClienteFichaPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ aba?: string }> }) {
  const { id } = await params;
  const { aba } = await searchParams;
  const session = await exigirSessao();
  const ficha = await carregarFichaCliente(id, session.user.empresaId, session.user);
  if (!ficha) notFound();
  // Os valores do financeiro só saem do servidor para quem vê o financeiro (contas a receber ou faturas)
  const u = session.user;
  // Financeiro desligado (Loja de Módulos): o sinal de atraso continua (é o retrato das contas que existem), sem
  // valores nem o atalho para as contas a receber (a tela do financeiro não abre)
  const veFinanceiro = veFinanceiroDoCliente((m, a) => pode(u.permissoes, m, a, u.role)) && (await temModulo(u.empresaId, "financeiro"));
  const valores = valoresDoCabecalho(ficha, veFinanceiro);
  // Atendimento WhatsApp (PR 4): as conversas do cliente na aba Atendimento (só as que a pessoa vê)
  // Excluir (Mais ações): só no cadastro sem nenhum histórico, e só calcula para quem pode excluir
  const [aPagar, conversasWhatsapp, excluiveis, visitas, comOcorrencias] = await Promise.all([
    aPagarDoCadastro(u, ficha.dados.fornecedor?.id),
    conversasDoCliente(u, u.empresaId, id).catch(() => []),
    pode(u.permissoes, "clientes", "excluir", u.role) ? clientesExcluiveis(u.empresaId, [id]) : new Set<string>(),
    visitasEmAberto(u, id).catch(() => []),
    ocorrenciasLigadas(u.empresaId).catch(() => false),
  ]);
  // Como no Field: a ficha abre num painel por cima da lista (aberta pela lista, a lista fica montada por baixo; por um
  // link, a lista vem por baixo pela camada @camada/[id]); o X volta à lista
  return <PainelSobreLista titulo={ficha.dados.nomeFantasia || ficha.dados.nome} rotaLista={ROTA_LISTA_CLIENTES}><ClienteForm consulta abaInicial={aba} initialData={ficha.dados} {...valores} aPagar={aPagar} perdas12m={perdasParaTela(ficha.perdas12m, veFinanceiro)} excluivel={excluiveis ? excluiveis.has(id) : "conferir"} satisfacaoAceite={ficha.satisfacao} conversasWhatsapp={conversasWhatsapp} visitas={visitas} ocorrenciasLigadas={comOcorrencias} /></PainelSobreLista>;
}
