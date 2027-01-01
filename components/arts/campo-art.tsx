"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { FileSignature, Plus } from "lucide-react";
import { AbrirArt } from "@/components/arts/abrir-art";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { ART_VAZIA, FormArt, type RtOpcao, type ValoresArt } from "@/components/arts/form-art";
import { ROTULO_TIPO_ART, textoDias, type SituacaoArt, type TipoArt } from "@/lib/arts/art";

type Opcao = { id: string; numero: string; tipo: string; termino: string | null; situacao: SituacaoArt; dias: number | null; encerrada: boolean };
const LEGADO = "__legado__";

function rotulo(o: Opcao) {
  const fim = o.encerrada ? "encerrada" : o.situacao === "VENCENDO" || o.situacao === "VENCIDA" ? textoDias(o.dias)
    : o.termino ? `até ${o.termino.split("-").reverse().join("/")}` : "sem término";
  return `${o.numero} · ${ROTULO_TIPO_ART[o.tipo as TipoArt] ?? o.tipo} · ${fim}`;
}

/**
 * Anotações 01/12 (D): o campo "ART" do contrato, do PMOC e do orçamento — escolhe uma ART do CADASTRO do cliente
 * (um jeito só). O número digitado antes do cadastro aparece como "digitado, sem cadastro" até alguém escolher a ART.
 * "Cadastrar ART" abre o mesmo formulário da tela de ARTs, já com o cliente.
 * Anotação do Edione (varredura operacional, PR 4): "Abrir a ART" mostra a escolhida na gaveta, sem sair da tela.
 */
export function CampoArt({ clienteId, artId, numeroLegado, onChange, podeCadastrar = true, id, invalido, sugestao }: {
  clienteId: string | null | undefined; artId: string | null | undefined; numeroLegado?: string | null;
  onChange: (artId: string | null, numero: string | null) => void; podeCadastrar?: boolean; id?: string; invalido?: boolean;
  /** O que a tela já tem (responsável técnico, registro e vigência): a ART nova abre com isso, sem escolher de novo */
  sugestao?: Partial<Pick<ValoresArt, "responsavelTecnicoId" | "registroRt" | "inicio" | "termino">>;
}) {
  const { pode } = usePermissoes();
  const [opcoes, setOpcoes] = useState<Opcao[]>([]);
  const [cadastrando, setCadastrando] = useState(false);
  const [rts, setRts] = useState<RtOpcao[] | null>(null);

  const carregar = useCallback(async () => {
    if (!clienteId) { setOpcoes([]); return; }
    const q = new URLSearchParams({ escolher: "1", clienteId, ...(artId ? { incluir: artId } : {}) });
    const r = await fetch(`/api/arts?${q}`).catch(() => null);
    setOpcoes(r?.ok ? await r.json() : []);
  }, [clienteId, artId]);
  useEffect(() => { void carregar(); }, [carregar]);

  async function abrirCadastro() {
    if (!rts) { const r = await fetch("/api/arts?rts=1").catch(() => null); setRts(r?.ok ? await r.json() : []); }
    setCadastrando(true);
  }

  const legado = !artId && numeroLegado?.trim() ? numeroLegado.trim() : null;
  return (
    <div className="space-y-1" data-campo-art>
      <Select id={id} value={artId ?? (legado ? LEGADO : "")} disabled={!clienteId} aria-invalid={invalido || undefined}
        placeholder={clienteId ? "Sem ART" : "Selecione um cliente primeiro"} data-select-art
        onChange={(e) => {
          const v = e.target.value;
          if (v === LEGADO) return;
          const o = opcoes.find((x) => x.id === v);
          onChange(o ? o.id : null, o ? o.numero : null);
        }}>
        {legado && <option value={LEGADO}>{legado} (digitado, sem cadastro)</option>}
        {opcoes.map((o) => <option key={o.id} value={o.id}>{rotulo(o)}</option>)}
      </Select>
      {clienteId && (
        <div className="flex flex-wrap gap-3 text-xs">
          {podeCadastrar && (
            <button type="button" onClick={abrirCadastro} className="inline-flex items-center gap-1 font-medium text-acento hover:underline" data-cadastrar-art>
              <Plus className="h-3 w-3" /> Cadastrar ART
            </button>
          )}
          {artId && pode("clientes") && (
            <AbrirArt artId={artId} onAlterada={() => void carregar()} className="inline-flex items-center gap-1 font-medium text-acento hover:underline" data-abrir-art>
              <FileSignature className="h-3 w-3" /> Abrir a ART
            </AbrirArt>
          )}
          <Link href={`/arts?cliente=${encodeURIComponent(clienteId)}`} target="_blank" className="text-ink-muted hover:underline">
            Ver as ARTs do cliente
          </Link>
        </div>
      )}
      <Modal aberto={cadastrando} onFechar={() => setCadastrando(false)} titulo="Cadastrar ART" tamanho="lg">
        {cadastrando && clienteId && rts && (
          <FormArt inicial={{ ...ART_VAZIA, ...sugestao, clienteId, numero: legado ?? "" }} clientes={[]} rts={rts} clienteFixo
            onSalvo={async (novo) => {
              setCadastrando(false);
              const r = await fetch(`/api/arts?${new URLSearchParams({ escolher: "1", clienteId, incluir: novo })}`).catch(() => null);
              const lista: Opcao[] = r?.ok ? await r.json() : [];
              setOpcoes(lista);
              const o = lista.find((x) => x.id === novo);
              onChange(novo, o?.numero ?? null);
            }}
            onCancelar={() => setCadastrando(false)} />
        )}
      </Modal>
    </div>
  );
}
