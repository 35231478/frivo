"use client";
/**
 * P-07 (varredura do app, g2-37) — a folha "ANTES DE CONCLUIR": tudo o que falta numa lista só, cada item um atalho.
 * Os mesmos cartões por bloco da lista da OS (components/tecnico/cartao-equipamento):
 *  - Falta para concluir: o atendido com pendência (o que falta embaixo de cada um) ou a trava sem equipamento;
 *  - Ficam como não atendidos: os a fazer; P-21: embaixo, "Marcar como não atendidos" (todos de uma vez, com o motivo);
 *  - Faltam fotos: as salas sem as fotos mínimas (components/tecnico/fotos-minimas), o atalho abre nas fotos;
 *  - Materiais: o passo a confirmar, o atalho abre o passo no Concluir.
 * Embaixo, conforme o que trava: "Concluir mesmo assim" (fotos, com a permissão), "Continuar" (só o aviso), "Tirar as
 * fotos" (só as fotos travam) e "Voltar". O Modal é o do Concluir (components/tecnico/execucao › ModalConcluir), que
 * troca o título. Regras: lib/tecnico/faltam-ao-concluir.ts.
 */
import { useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { CartaoEquipamento, ListaPorBloco } from "@/components/tecnico/cartao-equipamento";
import { AvisoFotosMinimas } from "@/components/tecnico/fotos-minimas";
import { Dica } from "@/components/ui/dica";
import { estadoAoLadoDaFalta, estadoDoEquipamento, faltasEmLinhas } from "@/lib/tecnico/estado-do-equipamento";
import {
  DICA_FALTAM_AO_CONCLUIR, ROTULO_ATALHO_MATERIAIS, ROTULO_FICAM_NAO_ATENDIDOS, ROTULO_MARCAR_NAO_ATENDIDOS, ROTULO_SEGUIR_PARA_CONCLUIR, TITULO_FALTA_PARA_CONCLUIR, TITULO_MATERIAIS_ANTES,
  seguirDaFolha, soFotosTravam, type AntesDeConcluir,
} from "@/lib/tecnico/faltam-ao-concluir";
import { DICA_SEM_PERMISSAO_FOTOS, ROTULO_CONCLUIR_MESMO_ASSIM, ROTULO_TIRAR_AS_FOTOS, type FotosMinimas, type SalaSemFoto } from "@/lib/tecnico/fotos-minimas";
import type { PendenciaEquipamento } from "@/lib/execucao/pendencias";
import type { EquipamentoTela } from "@/lib/tecnico/offline/tipos";

/** O atendido com pendência: o equipamento como o aparelho guarda (ou só o que a pendência traz), a pendência e a tela */
type CartaoDaPendencia = {
  equipamento: Pick<EquipamentoTela["equipamento"], "id" | "titulo" | "descricao" | "tag" | "local" | "marca" | "setor" | "ambiente">;
  p: PendenciaEquipamento; e: EquipamentoTela | null;
};

const TITULO = "text-base font-semibold text-ink";
const SECUNDARIO = "w-full rounded-card border border-surface-border bg-white text-ink py-3 font-semibold touch-target";

export function FolhaAntesDeConcluir({
  antes, incompletos, semEquipamento, formularios, naoAtendidos, regraFotos, salasSemFoto, qrDe, onIr, onMateriais, onSeguir, onVoltar, onMarcarNaoAtendidos,
}: {
  /** As contas da folha (lib/tecnico/faltam-ao-concluir) */
  antes: AntesDeConcluir;
  /** Os atendidos com pendência, como a trava os traz (execucao › pendenciasNaTela) */
  incompletos: readonly CartaoDaPendencia[];
  /** A trava sem equipamento (o que fazer e a justificativa), montada pelo Concluir; null = não trava */
  semEquipamento: ReactNode;
  /** Os formulários do tipo de OS que faltam (os cartões, com o atalho), montados pelo Concluir */
  formularios?: ReactNode;
  /** Os a fazer (lib/tecnico/faltam-ao-concluir › pendentesAoConcluir), na ordem da lista */
  naoAtendidos: readonly EquipamentoTela[];
  regraFotos: FotosMinimas | null;
  salasSemFoto: readonly SalaSemFoto<EquipamentoTela>[];
  /** O QR da etiqueta (o mesmo cartão da lista da OS) */
  qrDe?: (id: string) => string | null | undefined;
  /** O atalho: abre o equipamento (nas fotos, quando o que falta é foto) */
  onIr: (equipamentoId: string, nasFotos?: boolean | "camera") => void;
  /** O atalho do material: abre o passo Materiais */
  onMateriais: () => void;
  /** Continuar / Concluir mesmo assim: segue para o Concluir */
  onSeguir: () => void;
  onVoltar: () => void;
  /** P-21: marca os a fazer como não atendidos, com o motivo, pela fila (sem a fila, o botão não aparece) */
  onMarcarNaoAtendidos?: () => Promise<void>;
}) {
  const seguir = seguirDaFolha(antes);
  const [marcando, setMarcando] = useState(false);
  const marcar = async () => {
    if (!onMarcarNaoAtendidos) return;
    setMarcando(true);
    try { await onMarcarNaoAtendidos(); } finally { setMarcando(false); }
  };
  return (
    <div className="space-y-5" data-antes-de-concluir>
      {(incompletos.length > 0 || semEquipamento || formularios) && (
        <div className="space-y-3" data-pendencias>
          {/* g2-40: um título que diz o que é, em texto escuro (vermelho é erro; aqui é o que falta fazer) */}
          <p className={TITULO} data-titulo-pendencias>{TITULO_FALTA_PARA_CONCLUIR}</p>
          {formularios}
          {semEquipamento ?? (incompletos.length > 0 && (
            // Item 17: os mesmos cartões por bloco da lista da OS; o que falta em cada um, embaixo da linha curta
            <ListaPorBloco itens={incompletos} noModal>
              {({ equipamento, p, e }) => (
                <CartaoEquipamento equipamento={equipamento} qr={qrDe?.(p.equipamentoId)} estado={e ? estadoAoLadoDaFalta(e) : null} data-pendencia-concluir={p.equipamentoId}
                  onClick={() => onIr(p.equipamentoId)}
                  extra={(
                    // g2-40: um item por linha, embaixo do equipamento
                    <span className="block space-y-0.5" data-falta-concluir>
                      {faltasEmLinhas(p).map((t) => <span key={t} className="block text-sm font-semibold text-ink" data-falta-item>{t}</span>)}
                    </span>
                  )} />
              )}
            </ListaPorBloco>
          ))}
        </div>
      )}
      {naoAtendidos.length > 0 && (
        <div className="space-y-3" data-faltam-ao-concluir={naoAtendidos.length}>
          <p className="flex items-center justify-between gap-2">
            <span className={TITULO} data-ficam-nao-atendidos>{ROTULO_FICAM_NAO_ATENDIDOS}</span>
            <Dica rotulo="Equipamentos a fazer" texto={DICA_FALTAM_AO_CONCLUIR} lado="esquerda" />
          </p>
          <ListaPorBloco itens={naoAtendidos} noModal>
            {(e) => (
              <CartaoEquipamento equipamento={e.equipamento} qr={qrDe?.(e.equipamento.id)} estado={estadoDoEquipamento(e)}
                onClick={() => onIr(e.equipamento.id)} data-pendente-concluir={e.equipamento.id} />
            )}
          </ListaPorBloco>
          {/* P-21 (g2-39): marca todos de uma vez, com o motivo (a mesma gravação do "Não atendido" do equipamento) */}
          {onMarcarNaoAtendidos && (
            <button type="button" disabled={marcando} onClick={marcar} data-marcar-nao-atendidos className={`${SECUNDARIO} disabled:opacity-40`}>
              {ROTULO_MARCAR_NAO_ATENDIDOS}
            </button>
          )}
        </div>
      )}
      {/* Item 16: as salas sem as fotos mínimas; o atalho abre o equipamento já na etapa das fotos */}
      {regraFotos && salasSemFoto.length > 0 && (
        <AvisoFotosMinimas regra={regraFotos} salas={salasSemFoto} qrDe={qrDe} onIr={(id) => onIr(id, true)}
          dicaExtra={antes.podePularFotos ? undefined : DICA_SEM_PERMISSAO_FOTOS} />
      )}
      {antes.materiais && (
        <div className="space-y-3" data-falta-materiais>
          <p className={TITULO}>{TITULO_MATERIAIS_ANTES}</p>
          <button type="button" onClick={onMateriais} data-atalho-materiais
            className="w-full flex items-center justify-between gap-2 rounded-card border border-surface-border bg-white px-4 py-3 text-left text-base font-semibold text-ink active:bg-surface-alt touch-target">
            {ROTULO_ATALHO_MATERIAIS}
            <ChevronRight className="w-5 h-5 shrink-0 text-ink-subtle" aria-hidden />
          </button>
        </div>
      )}
      <div className="space-y-3">
        {seguir === "mesmo-assim" && (
          <button type="button" onClick={onSeguir} data-concluir-mesmo-assim className={SECUNDARIO}>{ROTULO_CONCLUIR_MESMO_ASSIM}</button>
        )}
        {seguir === "continuar" && (
          <button type="button" onClick={onSeguir} data-seguir-para-concluir className={SECUNDARIO}>{ROTULO_SEGUIR_PARA_CONCLUIR}</button>
        )}
        {/* g2-38: sem a permissão, o caminho é tirar as fotos — o botão principal abre a câmera na primeira sala que falta */}
        {soFotosTravam(antes) && salasSemFoto[0] && (
          <button type="button" onClick={() => onIr(salasSemFoto[0].equipamentoId, "camera")} data-tirar-as-fotos
            className="w-full rounded-card bg-primary-600 text-white py-4 text-base font-bold active:bg-primary-700 touch-target">{ROTULO_TIRAR_AS_FOTOS}</button>
        )}
        <button type="button" onClick={onVoltar} data-voltar-antes className="w-full rounded-card border border-surface-border py-3 font-semibold touch-target">Voltar</button>
      </div>
    </div>
  );
}
