import type { Metadata } from "next";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { carregarListaOs, type SPOrdens } from "@/lib/os/lista-server";
import { OrdensListaClient } from "@/components/ordens/ordens-lista-client";
import { SelecaoMassaProvider } from "@/components/acoes-massa/selecao";
import { BarraAcoesMassa } from "@/components/acoes-massa/barra";
import { TrocarTecnicoDasOs } from "@/components/atividades/trocar-tecnico-das-abertas";
import { FILTRO_SEM_TECNICO } from "@/lib/os/sem-tecnico";
import { AcaoMassaPedido } from "@/components/pedido-cliente/acao-massa-pedido";

export const metadata: Metadata = { title: "Ordens de serviço" };

/** A lista de OS: o carregamento (duas ondas de consultas em paralelo) está em lib/os/lista-server. */
export default async function OrdensPage({ searchParams }: { searchParams: Promise<SPOrdens> }) {
  const sp = await searchParams;
  const session = await exigirSessao();
  const { total, pagina, porPagina, periodo, linhas, opcoes, resumoPedido, semAgendamento, materialConferir, orcamentoAFazer, materiaisAConferir, osAFaturar } = await carregarListaOs(session.user.empresaId, sp, new Date(), session.user); // COM-1: escopo

  const semTecnico = sp.tecnico === FILTRO_SEM_TECNICO;

  return (
    <SelecaoMassaProvider entidade="ordens" idsPagina={linhas.map((o) => o.id)} total={total}>
    <OrdensListaClient ordens={linhas} total={total} pagina={pagina} porPagina={porPagina} periodo={periodo} opcoes={opcoes} resumoPedido={resumoPedido} semAgendamento={semAgendamento} materialConferir={materialConferir} orcamentoAFazer={orcamentoAFazer} materiaisAConferir={materiaisAConferir} osAFaturar={osAFaturar} />
    <BarraAcoesMassa extra={resumoPedido || semTecnico ? <>{semTecnico && <TrocarTecnicoDasOs />}{resumoPedido && <AcaoMassaPedido />}</> : null} />
    </SelecaoMassaProvider>
  );
}
