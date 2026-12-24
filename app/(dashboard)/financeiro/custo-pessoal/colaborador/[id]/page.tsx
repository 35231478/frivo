import type { Metadata } from "next";
import { LinkSePode } from "@/components/ui/link-se-pode";
import { notFound, redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { prisma } from "@/lib/prisma";
import { LABELS_FUNCAO } from "@/lib/colaborador-listagem";
import { Dica } from "@/components/ui/dica";
import { TelaCheia } from "@/components/ui/tela-cheia";
import { Bloco } from "@/components/financeiro/detalhe/painel-detalhe";
import { FolhaColaborador } from "@/components/folha/folha-colaborador";
import { LancamentosDoMes } from "@/components/folha/lancamentos-do-mes";
import { DEMITIDO_NO_MES } from "@/lib/folha/quem-entra";
import { folhaAtual } from "@/lib/folha/server";
import { valorHoraExtraSugerido } from "@/lib/folha/lancamentos";
import { competenciaAtual } from "@/lib/folha/lancamentos-server";

export const metadata: Metadata = { title: "Dados financeiros do colaborador" };

const AJUDA = "Os encargos saem do modelo escolhido e alimentam o custo-hora da margem da OS. Alterar aqui não muda mês já fechado.";

/**
 * Dados financeiros / Folha de um colaborador, pelo Financeiro — para quem tem "Custo de pessoal"
 * mas não acessa Equipes → Colaboradores. Mesmo cadastro e mesma API da aba do colaborador.
 */
export default async function FolhaDoColaboradorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await exigirModuloNaPagina("folha");
  const user = session.user;
  if (!pode(user.permissoes, "financeiro", "folha", user.role)) redirect("/sem-permissao");

  const c = await prisma.tecnico.findFirst({
    where: { id, empresaId: user.empresaId },
    select: { id: true, nome: true, tipo: true, ativo: true, cargo: { select: { nome: true } } },
  });
  if (!c) notFound();
  const podeCadastro = pode(user.permissoes, "equipes", "visualizar", user.role);
  // Os lançamentos do mês (o mesmo componente da gaveta da lista); a sugestão da hora extra vem do custo do mês
  const linha = (await folhaAtual(user.empresaId, competenciaAtual())).linhas.find((l) => l.id === c.id);

  return (
    <TelaCheia titulo={c.nome} dica={AJUDA} lista="/financeiro/custo-pessoal" aoLadoDoTitulo={<span>{`${c.cargo?.nome ?? LABELS_FUNCAO[c.tipo] ?? c.tipo} · dados financeiros / folha${c.ativo ? "" : ` · ${linha?.demitidoNoMes ? DEMITIDO_NO_MES : "inativo"}`}`}</span>} dados={{ "data-tela-folha": c.id }}>
      <div className="space-y-4">
        <Bloco><FolhaColaborador colaboradorId={c.id} rodape={podeCadastro ? <LinkSePode href={`/colaboradores/${c.id}/editar`} className="btn-secondary">Cadastro completo</LinkSePode> : <></>} /></Bloco>
        <Bloco titulo="Lançamentos do mês" dados={{ "data-secao-lancamentos": "" }}
          acao={<Dica rotulo="Lançamentos do mês" texto="Hora extra, bônus e desconto deste mês. Entram no custo do mês na lista do Custo de pessoal e na foto do Fechar mês; o resumo acima é só o cadastro." />}>
          <LancamentosDoMes colaboradorId={c.id} nome={c.nome} valorHoraExtra={linha ? valorHoraExtraSugerido(linha.custo) : 0} />
        </Bloco>
      </div>
    </TelaCheia>
  );
}
