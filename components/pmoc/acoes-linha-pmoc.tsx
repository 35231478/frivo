"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Ban, Copy, Download, Eye, FileText, Pencil, RefreshCw, RotateCcw, Send } from "lucide-react";
import { ItemExcluirRegistro, usePodeExcluir } from "@/components/exclusao/excluir-registro";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { InativarRegistro } from "@/components/ui/inativar-registro";
import { ItemMenu, MenuAcoes, SeparadorMenu } from "@/components/ui/menu-acoes";
import { copiarPmoc } from "@/components/pmoc/pmoc-copiar-botao";
import { PmocEnviar, type DestinoEnvio } from "@/components/pmoc/pmoc-envio";
import { PmocCancelarFuturas } from "@/components/pmoc/pmoc-futuras";
import { PmocRenovar } from "@/components/pmoc/pmoc-renovar";
import { hojeISO } from "@/lib/pmoc";
import { bloqueioEnvio, vigenciaEncerradaEm } from "@/lib/pmoc-avisos";
import { mesesDoRelatorio } from "@/lib/pmoc-relatorio-mensal";
import { alvoPortal } from "@/lib/ui/portal";

/** O plano como o menu da linha recebe (datas "AAAA-MM-DD") */
export interface PlanoDaLinha { id: string; nome: string; status: string; ativo: boolean; dataInicio: string; dataExpiracao: string }

/**
 * O menu de ações da linha da lista de PMOC, como no Field: as mesmas ações do "Mais" do plano aberto, com as mesmas
 * permissões e as mesmas janelas. Publicar e voltar para rascunho ficam no plano, onde se vê o que falta.
 */
export function AcoesLinhaPmoc({ plano: p, destino }: { plano: PlanoDaLinha; destino: DestinoEnvio | null }) {
  const router = useRouter();
  const { pode } = usePermissoes();
  const [janela, setJanela] = useState<"enviar" | "renovar" | "ativo" | "futuras" | null>(null);
  const editar = pode("pmoc", "editar"), criar = pode("pmoc", "criar"), inativar = pode("pmoc", "excluir");
  const excluir = usePodeExcluir("pmoc");
  const mudaAtivo = p.ativo ? inativar : editar;
  const semEnvio = bloqueioEnvio(p);
  const fecharJanela = () => setJanela(null);

  return (
    <span className="inline-flex items-center justify-end print:hidden" data-acoes-pmoc={p.id}>
      <MenuAcoes rotulo={`Ações de ${p.nome}`} largura="min-w-52">
        {(fechar) => (
          <>
            {editar
              ? <ItemMenu id="editar" icone={Pencil} href={`/pmoc/${p.id}`} onClick={fechar}>Editar</ItemMenu>
              : <ItemMenu id="visualizar" icone={Eye} href={`/pmoc/${p.id}`} onClick={fechar}>Visualizar</ItemMenu>}
            <ItemMenu id="ver" icone={FileText} href={`/api/pmocs/${p.id}/documento?inline=1`} novaAba onClick={fechar}>Ver documento</ItemMenu>
            <ItemMenu id="baixar" icone={Download} href={`/api/pmocs/${p.id}/documento`} download onClick={fechar}>Baixar documento</ItemMenu>
            {editar && <ItemMenu id="enviar" icone={Send} onClick={() => { fechar(); setJanela("enviar"); }} desabilitado={!!semEnvio} motivo={semEnvio}>Enviar ao cliente</ItemMenu>}
            {criar && (
              <>
                <SeparadorMenu />
                <ItemMenu id="renovar" icone={RefreshCw} onClick={() => { fechar(); setJanela("renovar"); }}>Renovar</ItemMenu>
                <ItemMenu id="copiar" icone={Copy} onClick={() => { fechar(); void copiarPmoc(p.id, router.push); }}>Criar cópia</ItemMenu>
              </>
            )}
            {(mudaAtivo || excluir) && <SeparadorMenu />}
            {mudaAtivo && (
              <ItemMenu id={p.ativo ? "inativar" : "reativar"} icone={p.ativo ? Ban : RotateCcw} perigo={p.ativo} onClick={() => { fechar(); setJanela("ativo"); }}>
                {p.ativo ? "Inativar" : "Reativar"}
              </ItemMenu>
            )}
            <ItemExcluirRegistro fechar={fechar} tipo="pmoc" id={p.id} nome={p.nome} />
          </>
        )}
      </MenuAcoes>
      {/* Fora da célula: a coluna presa à direita ficaria por cima da janela */}
      {(janela === "enviar" || janela === "renovar") && createPortal(
        janela === "enviar"
          ? <PmocEnviar pmocId={p.id} bloqueio={semEnvio} destino={destino ?? undefined} encerradaEm={vigenciaEncerradaEm(p)} meses={mesesDoRelatorio(p, hojeISO())} oculto abrirAoMontar onFechar={fecharJanela} />
          : <PmocRenovar pmocId={p.id} oculto abrirAoMontar onFechar={fecharJanela} />,
        alvoPortal(),
      )}
      {janela === "ativo" && (
        <InativarRegistro url={`/api/pmocs/${p.id}`} modulo="pmoc" acaoReativar="editar" variante="oculto" abrirAoMontar ativo={p.ativo} nome={p.nome} entidade="PMOC" comMotivo={false}
          onFechar={() => setJanela((j) => (j === "ativo" ? null : j))}
          // Inativado: antes de a linha sair da lista, as OS futuras que sobraram, como no plano aberto
          aoConcluir={(ativo) => { if (ativo) { fecharJanela(); router.refresh(); } else setJanela("futuras"); }} />
      )}
      {janela === "futuras" && <PmocCancelarFuturas pmocId={p.id} nomePlano={p.nome} contexto="inativado" onFechar={() => { fecharJanela(); router.refresh(); }} />}
    </span>
  );
}
