"use client";

import { useEffect, useState } from "react";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { ClienteCombobox } from "@/components/ui/cliente-combobox";
import { SelectCadastroRapido } from "@/components/ui/select-cadastro-rapido";
import { UNIDADE } from "@/components/cadastro-rapido/definicoes";
import { useModulos } from "@/components/providers/modulos-provider";
import { ehRegraContrato, type RegraContratoTela } from "@/lib/contratos/contrato-do-chamado";

type Local = { id: string; nome: string; cidade?: string | null; estado?: string | null };
type Valores = { clienteId: string; unidadeId: string; contratoId: string };
interface Previa { motivo: string | null; equipamentos: number; linkEnviado: boolean }

const DICA_CLIENTE = "Para corrigir a OS aberta no cliente errado. Vale enquanto nada foi feito nem cobrado neste cliente.";
const DICA_CONTRATO = "O contrato vigente do cliente para o local. Dele vêm a cobrança e o prazo de atendimento.";

/** "Saem da OS: 2 equipamentos. O link já enviado deixa de abrir." */
export function avisoDaTroca(p: Pick<Previa, "equipamentos" | "linkEnviado">): string | null {
  const frases = [
    p.equipamentos > 0 && (p.equipamentos === 1 ? "Sai da OS: 1 equipamento do cliente anterior." : `Saem da OS: ${p.equipamentos} equipamentos do cliente anterior.`),
    p.linkEnviado && "O link já enviado deixa de abrir.",
  ].filter(Boolean);
  return frases.length ? frases.join(" ") : null;
}

/**
 * "Editar a OS": o Cliente e o Local como campos, como no Field. Trocado o cliente, o local volta a ser escolhido (o único
 * já vem), o contrato segue a regra da Nova OS e a tela diz antes de salvar o que sai junto ou por que não dá.
 */
export function ClienteELocal({ os, valores, original, travado, onMudar }: {
  os: { id: string; cliente?: { nome: string; nomeFantasia?: string | null } | null; unidade?: Local | null; origem?: string | null };
  valores: Valores; original: Valores; travado: boolean;
  onMudar: (parcial: Partial<Valores>) => void;
}) {
  const { clienteId, unidadeId, contratoId } = valores;
  const temContratos = useModulos().tem("contratos");
  const [locais, setLocais] = useState<Local[]>(os.unidade ? [os.unidade] : []);
  const [carregando, setCarregando] = useState(false);
  const [regra, setRegra] = useState<RegraContratoTela | null>(null);
  const [previa, setPrevia] = useState<Previa | null>(null);
  const trocou = clienteId !== original.clienteId;
  // O contrato só entra em jogo quando o cliente ou o local mudou; a OS que o contrato gerou fica nele
  const revisarContrato = temContratos && !!clienteId && os.origem !== "RECORRENTE" && (trocou || unidadeId !== original.unidadeId);

  useEffect(() => {
    if (!clienteId) { setLocais([]); return; }
    let vivo = true;
    setCarregando(true);
    fetch(`/api/unidades?clienteId=${clienteId}`).then((r) => (r.ok ? r.json() : [])).then((d) => {
      if (!vivo) return;
      const lista: Local[] = Array.isArray(d) ? d : [];
      setLocais(!trocou && os.unidade && !lista.some((u) => u.id === os.unidade!.id) ? [os.unidade, ...lista] : lista);
      if (trocou && lista.length === 1) onMudar({ unidadeId: lista[0].id });
    }).catch(() => {}).finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clienteId]);

  useEffect(() => {
    if (!trocou || !clienteId || previa) return;
    let vivo = true;
    fetch(`/api/ordens/${os.id}/trocar-cliente`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (vivo && d && typeof d === "object") setPrevia({ motivo: d.motivo ?? null, equipamentos: Number(d.equipamentos) || 0, linkEnviado: !!d.linkEnviado }); }).catch(() => {});
    return () => { vivo = false; };
  }, [trocou, clienteId, os.id, previa]);

  useEffect(() => {
    if (!revisarContrato) { setRegra(null); if (contratoId !== original.contratoId && !trocou) onMudar({ contratoId: original.contratoId }); return; }
    let vivo = true;
    const q = new URLSearchParams({ clienteId, ...(unidadeId ? { unidadeId } : {}) });
    fetch(`/api/contratos/atendimento?${q}`).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (!vivo || !ehRegraContrato(d)) return;
      setRegra(d);
      const fica = d.opcoes.some((o) => o.id === contratoId);
      onMudar({ contratoId: d.modo === "sem-contrato" ? "" : fica ? contratoId : d.contratoId ?? "" });
    }).catch(() => {});
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clienteId, unidadeId, revisarContrato]);

  const aviso = trocou && previa && !previa.motivo ? avisoDaTroca(previa) : null;
  return (
    <div className="space-y-3" data-cliente-os>
      <FormField label="Cliente" required name="clienteId" valor={clienteId} dica={DICA_CLIENTE}>
        <ClienteCombobox value={clienteId} initialLabel={os.cliente?.nomeFantasia || os.cliente?.nome} disabled={travado} soDoTipo nome="clienteId" placeholder="Selecione o cliente"
          onChange={(v) => onMudar({ clienteId: v, unidadeId: v === original.clienteId ? original.unidadeId : "", contratoId: v === original.clienteId ? original.contratoId : "" })} />
      </FormField>
      {trocou && previa?.motivo && <p role="alert" className="text-sm text-atrasado-texto bg-atrasado-claro rounded-lg px-3 py-2" data-troca-recusada>{previa.motivo}</p>}
      {aviso && <p role="status" className="text-sm text-atencao-texto bg-atencao-claro border border-atencao/30 rounded-lg px-3 py-2" data-troca-aviso>{aviso}</p>}
      <FormField label="Local" name="unidadeId" valor={unidadeId}>
        <SelectCadastroRapido
          value={unidadeId} onChange={(v) => onMudar({ unidadeId: v })} opcoes={locais.map(UNIDADE.opcao)}
          entidade={UNIDADE.entidade} contexto="para este cliente" placeholder="Selecione"
          disabled={travado || !clienteId} textoDesabilitado={clienteId ? undefined : "Selecione um cliente primeiro"} carregando={carregando}
          campos={UNIDADE.campos} campoBusca="nome" permissao={UNIDADE.permissao} linkCadastroCompleto={clienteId ? UNIDADE.link(clienteId) : undefined}
          criar={async (v) => { const u = await UNIDADE.criar(clienteId, v, locais.length === 0); setLocais((l) => [...l, u]); return UNIDADE.opcao(u); }}
        />
      </FormField>
      {revisarContrato && regra && (
        <FormField label="Contrato vinculado" name="contratoId" dica={DICA_CONTRATO}>
          <Select value={contratoId} onChange={(e) => onMudar({ contratoId: e.target.value })} disabled={travado || regra.modo !== "escolher"} data-contrato-da-troca>
            {regra.modo !== "travado" && <option value="">Sem contrato</option>}
            {regra.opcoes.map((c) => <option key={c.id} value={c.id}>{c.numero}</option>)}
          </Select>
        </FormField>
      )}
    </div>
  );
}
