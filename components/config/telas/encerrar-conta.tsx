import { auth } from "@/lib/auth";
import { PageHeader } from "@/components/ui/page-header";
import { EncerrarContaClient } from "@/components/config/encerrar-conta-client";
import { formaDeConfirmar } from "@/lib/acesso/confirmar-identidade";
import { nomeDaEmpresa } from "@/lib/empresa/nome";
import { limparVencidas, listarExportacoes } from "@/lib/exportacao/segundo-plano";
import { PARTE_COMPLETA } from "@/lib/exportacao/segundo-plano-regras";
import { linhasDePendencia, MSG_CONTA_DO_FRIVO, MSG_SO_ADMIN_ENCERRA } from "@/lib/encerramento/regras";
import { ehContaDoFrivo, encerramentoVigente, pendenciasDoEncerramento, prazoDoEncerramento } from "@/lib/encerramento/servidor";
import { formatarMoeda } from "@/lib/utils";

/**
 * Configurações › Encerrar conta (LGPD), só para o administrador: o Backup da conta, o que ainda está em aberto e o
 * pedido, com o nome da empresa e a senha. Em encerramento, a mesma tela mostra o prazo e reativa.
 */
export async function TelaEncerrarConta() {
  const session = await auth();
  const u = session!.user!;
  const recusa = u.role !== "ADMIN" && u.role !== "SUPER_ADMIN" ? MSG_SO_ADMIN_ENCERRA : (await ehContaDoFrivo(u.empresaId)) ? MSG_CONTA_DO_FRIVO : null;
  return (
    <div>
      <PageHeader title="Encerrar conta" description="Encerramento da conta da empresa, com prazo para reativar" backHref="/configuracoes?aba=empresa" />
      {recusa ? <div className="card p-4 text-sm text-ink-muted" data-encerrar-recusa>{recusa}</div> : await conteudo(u.empresaId, u.id)}
    </div>
  );
}

async function conteudo(empresaId: string, usuarioId: string) {
  await limparVencidas(empresaId);
  const [andando, prazo, pendencias, forma, exportacoes, nome] = await Promise.all([
    encerramentoVigente(empresaId), prazoDoEncerramento(), pendenciasDoEncerramento(empresaId), formaDeConfirmar(usuarioId), listarExportacoes(empresaId), nomeDaEmpresa(empresaId),
  ]);
  return (
    <EncerrarContaClient
      empresa={nome ?? ""} prazoDias={prazo} pendencias={linhasDePendencia(pendencias, formatarMoeda)} confirmarCom={forma} usuarioId={usuarioId}
      backups={exportacoes.filter((e) => e.parte === PARTE_COMPLETA)}
      andamento={andando ? { solicitadoEm: andando.solicitadoEm.toISOString(), solicitadoPor: andando.solicitadoPorNome, reativarAte: andando.reativarAte.toISOString() } : null}
    />
  );
}
