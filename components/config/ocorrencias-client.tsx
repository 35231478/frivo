"use client";

import { useRouter } from "next/navigation";
import { aVista } from "@/components/ui/a-vista";
import { useGravarConfig } from "@/lib/ao-mesmo-tempo/gravar";
import { VoltarAoPadrao } from "@/components/config/voltar-ao-padrao";
import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { toast } from "@/components/ui/avisos";
import { SomenteLeitura } from "@/components/config/permissao-config";
import {
  CONFIG_OCORRENCIAS_PADRAO, DICA_PAPEL, DICA_RESPONSAVEL_CLIENTE, ETAPAS_COM_LEMBRETE, PAPEIS, REGRA_PADRAO, ROTULO_LEMBRETE, ROTULO_PAPEL, ROTULO_TIPO,
  TIPOS_OCORRENCIA, configOcorrenciasSchema, type Papel, type RegraQuemTrata, type TipoOcorrencia,
} from "@/lib/ocorrencias/regras";
import type { DadosConfigOcorrencias } from "@/lib/ocorrencias/config-server";

/** O valor do seletor "Responsável": PAPEL:<papel>, PESSOA:<id> ou RESPONSAVEL_CLIENTE */
const valorResponsavel = (r: RegraQuemTrata) =>
  r.responsavel === "PESSOA" ? `PESSOA:${r.usuarioId ?? ""}` : r.responsavel === "RESPONSAVEL_CLIENTE" ? "RESPONSAVEL_CLIENTE" : `PAPEL:${r.papel ?? ""}`;
const valorOrcamento = (r: RegraQuemTrata) =>
  !r.orcamentoResponsavel ? "" : r.orcamentoResponsavel === "PESSOA" ? `PESSOA:${r.orcamentoUsuarioId ?? ""}` : `PAPEL:${r.orcamentoPapel ?? ""}`;

/**
 * Configurações › Ocorrências (A34): ligar e desligar, a tabela "Quem trata" por tipo (responsável, escalonamento,
 * avisos e o responsável da etapa de orçamento), a reincidência, os lembretes e a comissão por indicação. Sem
 * Configurações › gerenciar: só leitura. O tipo sem ninguém com a permissão avisa que cai no administrador.
 */
export function OcorrenciasConfigClient({ inicial, podeEditar }: { inicial: DadosConfigOcorrencias; podeEditar: boolean }) {
  const router = useRouter();
  const [dados, setDados] = useState(inicial);
  const [config, setConfig] = useState(inicial.config);
  const [regras, setRegras] = useState<RegraQuemTrata[]>(inicial.regras);
  const gravar = useGravarConfig("/api/configuracoes/ocorrencias", { ...config, regras });
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const mudarRegra = (tipo: TipoOcorrencia, m: Partial<RegraQuemTrata>) => { setRegras((l) => l.map((r) => (r.tipo === tipo ? { ...r, ...m } : r))); setErro(null); };
  const pessoasDoTipo = (tipo: TipoOcorrencia) => dados.pessoas.filter((p) => p.tipos.includes(tipo));

  function escolherResponsavel(tipo: TipoOcorrencia, v: string) {
    const [qual, id] = v.split(":");
    if (qual === "PESSOA") mudarRegra(tipo, { responsavel: "PESSOA", usuarioId: id || null, papel: null });
    else if (qual === "RESPONSAVEL_CLIENTE") mudarRegra(tipo, { responsavel: "RESPONSAVEL_CLIENTE", usuarioId: null, papel: null });
    else mudarRegra(tipo, { responsavel: "PAPEL", papel: (id as Papel) || null, usuarioId: null });
  }
  function escolherOrcamento(tipo: TipoOcorrencia, v: string) {
    const [qual, id] = v.split(":");
    if (!v) mudarRegra(tipo, { orcamentoResponsavel: null, orcamentoPapel: null, orcamentoUsuarioId: null });
    else if (qual === "PESSOA") mudarRegra(tipo, { orcamentoResponsavel: "PESSOA", orcamentoUsuarioId: id || null, orcamentoPapel: null });
    else mudarRegra(tipo, { orcamentoResponsavel: "PAPEL", orcamentoPapel: (id as Papel) || null, orcamentoUsuarioId: null });
  }

  async function salvar() {
    const corpo = { ...config, regras };
    const lido = configOcorrenciasSchema.safeParse(corpo);
    if (!lido.success) { setErro(lido.error.issues[0]?.message ?? "Configuração inválida. Confira os campos e tente de novo."); return; }
    setSalvando(true); setErro(null);
    try {
      const r = await gravar(corpo);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(j.erro ?? "Não foi possível salvar. Tente de novo."); return; }
      setDados(j); setConfig(j.config); setRegras(j.regras);
      toast("Pendências técnicas salvas.");
      router.refresh();
    } catch {
      setErro("Sem conexão. Tente de novo.");
    } finally { setSalvando(false); }
  }

  function restaurar() {
    setConfig({ ...CONFIG_OCORRENCIAS_PADRAO, ligadas: config.ligadas });
    setRegras(TIPOS_OCORRENCIA.map((t) => REGRA_PADRAO[t]));
    setErro(null);
  }

  const numero = (v: string) => (v === "" ? 0 : Math.max(0, Math.floor(Number(v)) || 0));

  return (
    <div className="space-y-6" data-ocorrencias-config>
      <fieldset disabled={!podeEditar} className="space-y-6 min-w-0">
        <section className="card-padded" data-ocorrencias-ligadas>
          <ToggleSwitch checked={config.ligadas} onChange={(v) => setConfig({ ...config, ligadas: v })} label="Pendências técnicas ligadas"
            dica="Desligadas, nada abre sozinho, e o menu e o portal não mostram. Religar não traz o que aconteceu enquanto estava desligado." />
        </section>

        <section className="space-y-2">
          <h3 className="section-title flex items-center gap-1.5">Quem trata
            <Dica texto="Encarregado é o líder da equipe de quem atendeu; Gestor é quem tem a permissão do tipo no escritório. Escalonar soma outro papel depois dos dias sem solução." />
          </h3>
          <p className="text-xs text-ink-muted" data-aviso-quem-trata>Ao salvar, o responsável das pendências abertas é refeito.</p>
          <div className="hidden lg:grid grid-cols-[10rem_1fr_1.5fr_1fr] gap-3 px-3 text-xs text-ink-muted">
            <span>Tipo</span><span>Responsável</span><span>Escalona para</span><span>Etapa de orçamento</span>
          </div>
          <div className="space-y-2">
            {regras.map((r) => {
              const pessoas = pessoasDoTipo(r.tipo);
              const aviso = dados.avisos[r.tipo];
              return (
                <div key={r.tipo} className="card p-3 space-y-2" data-regra={r.tipo}>
                  <div className="grid grid-cols-1 lg:grid-cols-[10rem_1fr_1.5fr_1fr] gap-3 lg:items-center">
                    <p className="text-sm font-semibold text-ink">{ROTULO_TIPO[r.tipo]}</p>
                    <label className="block min-w-0">
                      <span className="lg:sr-only text-xs text-ink-muted">Responsável</span>
                      <Select aria-label={`Responsável: ${ROTULO_TIPO[r.tipo]}`} value={valorResponsavel(r)} onChange={(e) => escolherResponsavel(r.tipo, e.target.value)} data-responsavel>
                        <optgroup label="Papel">{PAPEIS.map((p) => <option key={p} value={`PAPEL:${p}`} title={DICA_PAPEL[p]}>{ROTULO_PAPEL[p]}</option>)}</optgroup>
                        <option value="RESPONSAVEL_CLIENTE" title={DICA_RESPONSAVEL_CLIENTE}>Responsável do cliente</option>
                        {pessoas.length > 0 && <optgroup label="Pessoa">{pessoas.map((p) => <option key={p.id} value={`PESSOA:${p.id}`}>{p.nome}</option>)}</optgroup>}
                        {r.responsavel === "PESSOA" && !pessoas.some((p) => p.id === r.usuarioId) && <option value={valorResponsavel(r)}>Pessoa sem a permissão</option>}
                      </Select>
                    </label>
                    <div className="flex gap-2 min-w-0">
                      <label className="block flex-1 min-w-0">
                        <span className="lg:sr-only text-xs text-ink-muted">Escalona para</span>
                        <Select aria-label={`Escalona para: ${ROTULO_TIPO[r.tipo]}`} value={r.escalonaPapel ?? ""} data-escalona
                          onChange={(e) => mudarRegra(r.tipo, { escalonaPapel: (e.target.value as Papel) || null, escalonaDias: e.target.value ? r.escalonaDias ?? 7 : null })}>
                          <option value="">Não escalona</option>
                          {PAPEIS.map((p) => <option key={p} value={p}>{ROTULO_PAPEL[p]}</option>)}
                        </Select>
                      </label>
                      {r.escalonaPapel && (
                        <label className="block w-24 shrink-0">
                          <span className="lg:sr-only text-xs text-ink-muted">Dias</span>
                          <div className="flex items-center gap-1">
                            <Input type="number" min={1} max={365} inputMode="numeric" aria-label={`Dias para escalonar: ${ROTULO_TIPO[r.tipo]}`} value={r.escalonaDias ?? ""}
                              onChange={(e) => mudarRegra(r.tipo, { escalonaDias: e.target.value === "" ? null : numero(e.target.value) })} data-escalona-dias />
                            <span className="text-xs text-ink-muted">dias</span>
                          </div>
                        </label>
                      )}
                    </div>
                    <label className="block min-w-0">
                      <span className="lg:sr-only text-xs text-ink-muted">Etapa de orçamento</span>
                      <Select aria-label={`Etapa de orçamento: ${ROTULO_TIPO[r.tipo]}`} value={valorOrcamento(r)} onChange={(e) => escolherOrcamento(r.tipo, e.target.value)} data-orcamento-responsavel>
                        <option value="">O mesmo responsável</option>
                        <optgroup label="Papel">{PAPEIS.map((p) => <option key={p} value={`PAPEL:${p}`}>{ROTULO_PAPEL[p]}</option>)}</optgroup>
                        {pessoas.length > 0 && <optgroup label="Pessoa">{pessoas.map((p) => <option key={p.id} value={`PESSOA:${p.id}`}>{p.nome}</option>)}</optgroup>}
                      </Select>
                    </label>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm lg:col-start-2 lg:col-span-3">
                      <span className="text-xs text-ink-muted">Avisos</span>
                      {([["avisoSino", "Sino"], ["avisoPush", "Push"], ["avisoResumo", "Resumo diário"]] as const).map(([campo, rotulo]) => (
                        <label key={campo} className="flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
                          <input type="checkbox" checked={r[campo]} onChange={(e) => mudarRegra(r.tipo, { [campo]: e.target.checked })} data-aviso={campo} /> {rotulo}
                        </label>
                      ))}
                    </div>
                  </div>
                  {aviso && (
                    <p className="flex items-start gap-1.5 text-xs text-atencao" data-aviso-quem-trata={r.tipo}>
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden /> {aviso}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
          <p className="text-xs text-ink-muted">Resumo diário: um e-mail de manhã a cada responsável com as abertas dele.</p>
        </section>

        <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="card-padded space-y-3">
            <h3 className="section-title flex items-center gap-1.5">Lembretes
              <Dica texto="Depois destes dias parada na etapa, quem trata recebe um lembrete (push e resumo diário). Zero desliga o lembrete da etapa." />
            </h3>
            {ETAPAS_COM_LEMBRETE.map((e) => (
              <label key={e} className="flex items-center justify-between gap-3 text-sm">
                <span className="text-ink min-w-0">{ROTULO_LEMBRETE[e]}</span>
                <span className="flex items-center gap-1 shrink-0">
                  <Input type="number" min={0} max={365} inputMode="numeric" className="w-20" aria-label={`Lembrete: ${ROTULO_LEMBRETE[e]}`} value={config.lembretes[e]}
                    onChange={(ev) => setConfig({ ...config, lembretes: { ...config.lembretes, [e]: numero(ev.target.value) } })} data-lembrete={e} />
                  <span className="text-xs text-ink-muted">dias</span>
                </span>
              </label>
            ))}
          </div>
          <div className="card-padded space-y-4">
            <label className="flex items-center justify-between gap-3 text-sm">
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 font-semibold text-ink">Reincidência
                  <Dica texto="O mesmo problema volta dentro destes dias depois de resolvido: a pendência nova vem marcada como reincidente. Zero desliga." rotulo="Reincidência" />
                </span>
              </span>
              <span className="flex items-center gap-1 shrink-0">
                <Input type="number" min={0} max={730} inputMode="numeric" className="w-20" aria-label="Dias da reincidência" value={config.reincidenciaDias}
                  onChange={(e) => setConfig({ ...config, reincidenciaDias: numero(e.target.value) })} data-reincidencia />
                <span className="text-xs text-ink-muted">dias</span>
              </span>
            </label>
            <div data-comissao-indicacao>
              <ToggleSwitch checked={config.comissaoIndicacao} onChange={(v) => setConfig({ ...config, comissaoIndicacao: v })} label="Comissão por indicação do técnico"
                dica="Ligada, o orçamento gerado das pendências indicadas por um técnico leva esse técnico como vendedor. A comissão segue Configurações › Comissões." />
            </div>
          </div>
        </section>

        <section className="card-padded space-y-4" data-ocorrencias-portal>
          <h3 className="section-title">Portal do cliente</h3>
          <ToggleSwitch checked={config.portalAtencao} onChange={(v) => setConfig({ ...config, portalAtencao: v })} label="Equipamentos que precisam de atenção"
            dica="O cliente vê no portal os equipamentos parados e em atenção que ainda estão abertos: a situação, desde quando, a foto e a etapa. Só para o contato que vê os equipamentos." />
          <ToggleSwitch checked={config.portalReclamacao} onChange={(v) => setConfig({ ...config, portalReclamacao: v })} label="Registrar reclamação pelo portal"
            dica="O contato que abre chamados também pode registrar uma reclamação, que entra aqui como pendência do tipo Reclamação." />
        </section>
      </fieldset>

      {erro && <p ref={aVista} role="alert" className="text-sm font-medium text-atrasado" data-erro-ocorrencias-config>{erro}</p>}
      {podeEditar ? (
        <div className="flex flex-wrap justify-end gap-2">
          <VoltarAoPadrao aplicar={restaurar} />
          <Button type="button" onClick={salvar} loading={salvando} data-salvar-ocorrencias>Salvar</Button>
        </div>
      ) : (
        <SomenteLeitura />
      )}
    </div>
  );
}
