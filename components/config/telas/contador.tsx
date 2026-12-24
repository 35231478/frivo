import { PageHeader } from "@/components/ui/page-header";
import { AcessosContador } from "@/components/contador/acessos-contador";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { limiteDeContadores, listarContadores, perfilDoContador } from "@/lib/contador/acessos-server";
import { PERFIL_CONTADOR_PADRAO } from "@/lib/contador/acessos";
import { PacoteContador } from "@/components/contador/pacote-contador";
import { historicoDoPacote } from "@/lib/contador/pacote-server";
import { mesAnterior, mesesDoPacote } from "@/lib/contador/pacote";
import { PRESETS, permissoesExcedentes, type Permissoes } from "@/lib/permissoes";
import { emailConfigAtiva } from "@/lib/email";
import { chaveHojeBR } from "@/lib/fuso";
import { temModulo } from "@/lib/modulos/servidor";

/**
 * Acesso e contador: Configurações › Contador. PR 4: convidar até 2, reenviar, revogar. PR 5: o pacote mensal (só para
 * quem vê tudo o que o contador vê). Permissão: Configurações › Gerenciar.
 */
export async function TelaContador() {
  const session = await auth();
  const empresaId = session?.user?.empresaId;
  if (!empresaId) return null;
  const u = session!.user!;
  // O pacote do mês é do financeiro: com o módulo desligado, a conferência e o envio respondem 403, e o bloco não aparece
  const verPacote = permissoesExcedentes(u.permissoes as Permissoes, PRESETS.CONTADOR, u.role).length === 0 && (await temModulo(empresaId, "financeiro"));
  const [contadores, limite, empresa, envios, emailConfigurado, perfil] = await Promise.all([
    listarContadores(empresaId),
    limiteDeContadores(empresaId),
    prisma.empresa.findUnique({ where: { id: empresaId }, select: { nome: true, nomeFantasia: true } }),
    verPacote ? historicoDoPacote(empresaId) : Promise.resolve([]),
    verPacote ? emailConfigAtiva(empresaId) : Promise.resolve(false),
    perfilDoContador(empresaId, prisma, { criar: false }),
  ]);
  // Sem perfil ainda: o primeiro convite cria um que já exige a verificação em duas etapas
  const exigeDoisFatores = perfil ? perfil.exigirDoisFatores : PERFIL_CONTADOR_PADRAO.exigirDoisFatores;
  const hoje = chaveHojeBR();
  return (
    <div >
      <PageHeader title="Contador" description="Acesso do contador ao financeiro e ao fiscal, somente leitura" backHref="/configuracoes" />
      <div className="bg-white rounded-card border border-surface-border p-4 sm:p-6">
        <AcessosContador inicial={contadores} limiteInicial={limite} empresaNome={empresa?.nomeFantasia || empresa?.nome || ""} exigeDoisFatores={exigeDoisFatores} />
      </div>
      {verPacote && (
        <div className="mt-4 bg-white rounded-card border border-surface-border p-4 sm:p-6">
          <PacoteContador inicial={envios} meses={mesesDoPacote(hoje)} padrao={mesAnterior(hoje)} contadores={contadores.length} emailConfigurado={emailConfigurado} />
        </div>
      )}
    </div>
  );
}
