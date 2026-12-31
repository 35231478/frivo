import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { PageHeader } from "@/components/ui/page-header";
import { DadosFiscaisClient } from "@/components/fiscal/dados-fiscais-client";
import { carregarEmitente } from "@/lib/nfse/emitente-server";
import { NumeracaoNfse } from "@/components/fiscal/numeracao-nfse";
import { IssMunicipios } from "@/components/fiscal/iss-municipios";
import { RegraRetencaoEmpresa } from "@/components/fiscal/regra-retencao";
import { ClassificacaoIbsCbsPadrao } from "@/components/fiscal/ibscbs-padrao";
import { NbsPorItem } from "@/components/fiscal/nbs-itens";
import { BlocosNotas } from "@/components/fiscal/status-tipos-nota";
import { blocosFiscais } from "@/lib/nfse/status-notas-server";

/**
 * Dados fiscais da empresa como emitente de NFS-e (PlugNotas). Abre na gaveta de Configurações e
 * em Financeiro › Fiscal. Gate: Financeiro › Fiscal (NFS-e), conferido aqui e em cada API.
 */
export async function TelaDadosFiscais({ voltar = "/configuracoes" }: { voltar?: string }) {
  const session = await auth();
  const u = session!.user!;
  if (!pode(u.permissoes, "financeiro", "fiscal", u.role)) redirect("/sem-permissao");
  const emitente = await carregarEmitente(u.empresaId);
  const notas = await blocosFiscais(u.empresaId, emitente);
  return (
    <div >
      <PageHeader title="Dados fiscais (NFS-e)" description="Emitente de NFS-e no PlugNotas"
        dica="Regime tributário, município, ambiente, autenticação na prefeitura e certificado digital A1 usados na emissão das notas fiscais de serviço." backHref={voltar} />
      {/* 22/12: cada tipo de nota, configurado ou não, e o que falta */}
      <div className="mb-4"><BlocosNotas alertas={notas.alertas} blocos={notas.blocos} /></div>
      <div className="bg-white rounded-card border border-surface-border p-4 sm:p-6">
        <DadosFiscaisClient inicial={emitente} />
      </div>
      {/* Prova das funções (linha 129): a série e o próximo número do RPS/DPS, guardados no emissor */}
      <div className="mt-4 bg-white rounded-card border border-surface-border p-4 sm:p-6">
        <NumeracaoNfse />
      </div>
      {/* Anotações 01/12 (B): a regra fiscal de cada cidade onde a empresa presta serviço */}
      <div className="mt-4 bg-white rounded-card border border-surface-border p-4 sm:p-6">
        <IssMunicipios />
      </div>
      {/* 17/12, item 3: quando reter IR, PIS, COFINS e CSLL, pelo regime do cliente */}
      <div className="mt-4 bg-white rounded-card border border-surface-border p-4 sm:p-6">
        <RegraRetencaoEmpresa />
      </div>
      {/* Reforma tributária: a classificação do IBS/CBS que todo serviço sem a sua usa */}
      <div className="mt-4 bg-white rounded-card border border-surface-border p-4 sm:p-6">
        <ClassificacaoIbsCbsPadrao />
      </div>
      {/* NBS: o código que todo serviço do item da LC 116 sem NBS própria usa (regra E0322) */}
      <div className="mt-4 bg-white rounded-card border border-surface-border p-4 sm:p-6">
        <NbsPorItem />
      </div>
    </div>
  );
}
