"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { UNIDADE } from "@/components/cadastro-rapido/definicoes";
import { Button } from "@/components/ui/button";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/avisos";
import { opcoesTipoEquipamento, PREFIXO_TIPO_CUSTOM, type TipoEquipamentoCadastro } from "@/lib/cadastros/tipos-equipamento";
import { MAX_EM_QUANTIDADE } from "@/lib/equipamento/em-quantidade";
import type { LocalDaProposta } from "@/components/orcamento/equipamentos-cobertos";

const NOVO_LOCAL = "__novo__";
const VAZIO = { tipo: "AR_CONDICIONADO_SPLIT", marca: "", modelo: "", capacidade: "", nome: "", quantidade: "1" };

/**
 * PMOC do zero: o levantamento da venda, por lote (local, tipo, marca, modelo, capacidade e quantidade). Os equipamentos
 * entram no cadastro do cliente e já ficam marcados na proposta. "Adicionar e continuar" mantém o local e o tipo para o
 * próximo lote.
 */
export function EquipamentosEmQuantidade({ clienteId, locais: iniciais, onFechar, onCadastrados, noPlano = false }: {
  clienteId: string; locais: LocalDaProposta[]; onFechar: () => void; onCadastrados: (ids: string[]) => void | Promise<boolean>;
  /** Aberto no plano (PMOC): só o local do plano, e os cadastrados já entram nele */
  noPlano?: boolean;
}) {
  const podeCriarLocal = usePermissoes().pode("clientes", "editar") && !noPlano; // o local é do cadastro do cliente
  const [locais, setLocais] = useState(iniciais);
  const [local, setLocal] = useState(iniciais.length ? (iniciais.length === 1 ? iniciais[0].id : "") : podeCriarLocal ? NOVO_LOCAL : "");
  const [novoLocal, setNovoLocal] = useState("");
  const [f, setF] = useState(VAZIO);
  const [tipos, setTipos] = useState<TipoEquipamentoCadastro[]>([]);
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState<"" | "fechar" | "continuar">("");
  const ocupado = useRef(false); // o segundo clique antes de o botão travar não cadastra o lote de novo
  const [adicionados, setAdicionados] = useState(0);
  useEffect(() => { fetch("/api/tipos-equipamento").then((r) => r.json()).then((d) => setTipos(Array.isArray(d) ? d : [])).catch(() => {}); }, []);
  const opcoes = useMemo(() => opcoesTipoEquipamento(tipos), [tipos]);
  const mudar = (p: Partial<typeof VAZIO>) => setF((a) => ({ ...a, ...p }));

  async function salvar(modo: "fechar" | "continuar") {
    if (ocupado.current) return;
    const faltam: Record<string, string> = {};
    if (!local) faltam.unidadeId = "Selecione o local.";
    if (local === NOVO_LOCAL && !novoLocal.trim()) faltam.novoLocal = "Informe o nome do local.";
    if (!f.marca.trim()) faltam.marca = "Informe a marca.";
    if (!f.modelo.trim()) faltam.modelo = "Informe o modelo.";
    const q = Number(f.quantidade);
    if (!Number.isInteger(q) || q < 1 || q > MAX_EM_QUANTIDADE) faltam.quantidade = `De 1 a ${MAX_EM_QUANTIDADE}.`;
    setCampos(faltam); setErro("");
    if (Object.keys(faltam).length) return;
    ocupado.current = true; setSalvando(modo);
    try {
      let unidadeId = local;
      if (local === NOVO_LOCAL) {
        const u = await UNIDADE.criar(clienteId, { nome: novoLocal.trim() }, locais.length === 0);
        unidadeId = u.id;
        setLocais((l) => [...l, { id: u.id, nome: u.nome }]); setLocal(u.id); setNovoLocal("");
      }
      const custom = f.tipo.startsWith(PREFIXO_TIPO_CUSTOM) ? f.tipo.slice(PREFIXO_TIPO_CUSTOM.length) : undefined;
      const res = await fetch("/api/equipamentos/em-quantidade", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ unidadeId, tipo: custom ? "OUTRO" : f.tipo, tipoEquipamentoId: custom, marca: f.marca.trim(), modelo: f.modelo.trim(), capacidade: f.capacidade.trim() || undefined, nome: f.nome.trim() || undefined, quantidade: q }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setCampos(d.campos ?? {}); setErro(d.erro ?? "Não foi possível cadastrar os equipamentos. Tente de novo."); return; }
      // O plano recusou: o motivo está na tela do plano, e os equipamentos já estão no cadastro do local
      if ((await onCadastrados(d.ids)) === false) { onFechar(); return; }
      // No "Adicionar e continuar", a contagem fica na própria janela: um aviso por lote cobriria os campos no celular
      if (modo === "fechar") { toast(d.ids.length === 1 ? `1 equipamento cadastrado e ${noPlano ? "incluído no plano" : "marcado"}.` : `${d.ids.length} equipamentos cadastrados e ${noPlano ? "incluídos no plano" : "marcados"}.`); onFechar(); return; }
      setAdicionados((n) => n + d.ids.length);
      mudar({ nome: "", quantidade: "1" });
    } catch (e) { setErro(e instanceof Error && e.message ? e.message : "Sem conexão. Tente de novo."); } finally { ocupado.current = false; setSalvando(""); }
  }

  return (
    <Modal aberto onFechar={onFechar} titulo="Adicionar equipamentos" tamanho="media">
      <div className="space-y-4" data-equipamentos-em-quantidade>
        <FormGrid cols={2}>
          <FormField label="Local" required error={campos.unidadeId}>
            <Select value={local} onChange={(e) => setLocal(e.target.value)} placeholder="Selecione..." data-lote-local>
              {locais.map((u) => <option key={u.id} value={u.id}>{u.nome}{u.cidade ? ` — ${u.cidade}` : ""}</option>)}
              {podeCriarLocal && <option value={NOVO_LOCAL}>Novo local</option>}
            </Select>
          </FormField>
          {local === NOVO_LOCAL && (
            <FormField label="Nome do local" required error={campos.novoLocal} dica="Fica no cadastro do cliente. O endereço é completado depois.">
              <Input value={novoLocal} onChange={(e) => setNovoLocal(e.target.value)} placeholder="Ex.: Matriz" data-lote-novo-local />
            </FormField>
          )}
          <FormField label="Tipo" required error={campos.tipo}>
            <Select value={f.tipo} onChange={(e) => mudar({ tipo: e.target.value })} data-lote-tipo>
              {opcoes.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
          </FormField>
          <FormField label="Marca" required error={campos.marca}><Input value={f.marca} onChange={(e) => mudar({ marca: e.target.value })} data-lote-marca /></FormField>
          <FormField label="Modelo" required error={campos.modelo}><Input value={f.modelo} onChange={(e) => mudar({ modelo: e.target.value })} data-lote-modelo /></FormField>
          <FormField label="Capacidade" error={campos.capacidade}><Input value={f.capacidade} onChange={(e) => mudar({ capacidade: e.target.value })} placeholder="Ex.: 12.000 BTU/h" data-lote-capacidade /></FormField>
          <FormField label="Quantidade" required error={campos.quantidade}><Input type="number" min="1" max={MAX_EM_QUANTIDADE} value={f.quantidade} onChange={(e) => mudar({ quantidade: e.target.value })} data-lote-quantidade /></FormField>
          <FormField label="Nome" error={campos.nome} dica="Numerado em sequência: Recepção 01, Recepção 02. Em branco, o equipamento é identificado pelo tipo e pela marca.">
            <Input value={f.nome} onChange={(e) => mudar({ nome: e.target.value })} placeholder="Ex.: Recepção" data-lote-nome />
          </FormField>
        </FormGrid>
        <p className="text-xs text-ink-muted">
          {noPlano ? "Entram no cadastro do cliente e neste plano." : "Entram no cadastro do cliente e ficam nele mesmo se a proposta for recusada."}
          {adicionados > 0 && <span className="font-medium text-ok-texto" data-lote-adicionados> {adicionados} adicionados até agora.</span>}
        </p>
        {erro && <p role="alert" className="text-sm text-atrasado-texto" data-erro-lote>{erro}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onFechar}>{adicionados > 0 ? "Fechar" : "Cancelar"}</Button>
          <Button type="button" variant="secondary" loading={salvando === "continuar"} disabled={!!salvando} onClick={() => void salvar("continuar")} data-lote-continuar>Adicionar e continuar</Button>
          <Button type="button" variant="primary" loading={salvando === "fechar"} disabled={!!salvando} onClick={() => void salvar("fechar")} data-lote-adicionar>Adicionar</Button>
        </div>
      </div>
    </Modal>
  );
}
