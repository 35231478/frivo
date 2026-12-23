"use client";

import { useState } from "react";
import { PenLine, AlertCircle } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { ROTULO_SITUACAO, SITUACOES_EQUIPAMENTO, type SituacaoEquipamento } from "@/lib/relatorio-os/situacao";
import type { DadosHigienizacao } from "@/lib/relatorio-os/modelos";
import { ErroAoCarregar } from "@/components/ui/sem-dado";

interface EquipamentoConteudo { equipamentoId: string; titulo: string; ambiente: string | null; situacao: SituacaoEquipamento | null; necessidade: string | null }
interface ConteudoRelatorio {
  acompanhanteNome: string | null; acompanhanteFuncao: string | null; relatorioConclusao: string | null; relatorioProximoPasso: string | null;
  higienizacaoProduto: string | null; higienizacaoFabricante: string | null; higienizacaoRegistro: string | null; higienizacaoMetodo: string | null;
  modelo: string | null; higienizacaoPadrao: DadosHigienizacao; equipamentos: EquipamentoConteudo[];
  /** A17: produto, fabricante e registro dos materiais lançados com registro (null = nenhum) */
  higienizacaoDosMateriais?: Pick<DadosHigienizacao, "produto" | "fabricante" | "registro"> | null;
  /** R13: a conclusão e o próximo passo automáticos (das situações); em branco, saem estes */
  conclusaoAutomatica?: { texto: string; proximoPasso: string | null } | null;
}

/** O escritório mudou a situação ou o que precisa deste equipamento no editor? */
const mexido = (e: EquipamentoConteudo, lido: EquipamentoConteudo | undefined) =>
  !lido || (e.situacao ?? null) !== (lido.situacao ?? null) || (e.necessidade ?? "").trim() !== (lido.necessidade ?? "").trim();

/**
 * R13: a conclusão ou o próximo passo. Em branco, o relatório leva o automático (montado das situações), que aparece
 * no campo como sugestão; "Editar o automático" copia o texto para o campo, e o escritório ajusta
 */
function CampoComAutomatico({ rotulo, valor, automatico, onChange, campo, longo = false }: {
  rotulo: string; valor: string; automatico: string | null; onChange: (t: string) => void; campo: Campo; longo?: boolean;
}) {
  const sugestao = automatico ?? (campo === "relatorioProximoPasso" ? "Ex.: orçamento da troca do compressor" : "");
  return (
    <div className="space-y-1" data-campo-com-automatico={campo}>
      <FormField label={rotulo} dica={automatico ? "Em branco, o relatório leva este texto, montado das situações dos equipamentos." : undefined}>
        {longo
          ? <Textarea value={valor} maxLength={2000} placeholder={sugestao} onChange={(e) => onChange(e.target.value)} data-campo={campo} />
          : <Input value={valor} maxLength={2000} placeholder={sugestao} onChange={(e) => onChange(e.target.value)} data-campo={campo} />}
      </FormField>
      {automatico && !valor.trim() && (
        <Button variant="ghost" size="sm" onClick={() => onChange(automatico)} data-editar-automatico={campo}>Editar o automático</Button>
      )}
    </div>
  );
}

/**
 * R12: o "Produto aplicado" aparece no editor na higienização, quando a atividade tem material lançado com registro
 * ou quando o escritório já escreveu um produto
 */
const comProduto = (d: ConteudoRelatorio) => d.modelo === "HIGIENIZACAO" || !!d.higienizacaoDosMateriais
  || [d.higienizacaoProduto, d.higienizacaoFabricante, d.higienizacaoRegistro, d.higienizacaoMetodo].some((v) => (v ?? "").trim());

type Campo ="acompanhanteNome" | "acompanhanteFuncao" | "relatorioConclusao" | "relatorioProximoPasso" | "higienizacaoProduto" | "higienizacaoFabricante" | "higienizacaoRegistro" | "higienizacaoMetodo";

/**
 * R4 (teste de campo 05/12): o escritório escreve ou corrige o que sai no relatório da atividade: quem acompanhou no
 * local, a situação e o que precisa de cada equipamento atendido, a higienização (quando o tipo de OS usa esse
 * modelo), a conclusão e o próximo passo. Abre do cartão da atividade na aba Relatórios; só com "editar OS".
 */
export function ConteudoRelatorioAtividade({ osId, atividadeId }: { osId: string; atividadeId: string }) {
  const [aberto, setAberto] = useState(false);
  const [dados, setDados] = useState<ConteudoRelatorio | null>(null);
  // A situação como veio do servidor: salvar manda só o equipamento que o escritório mexeu (o que o técnico marcou
  // pelo app enquanto o editor estava aberto não volta para trás)
  const [lidos, setLidos] = useState<EquipamentoConteudo[]>([]);
  const carregar = (d: ConteudoRelatorio) => { setDados(d); setLidos(d.equipamentos); };
  const [carregando, setCarregando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [salvo, setSalvo] = useState(false);
  const url = `/api/ordens/${osId}/atividades/${atividadeId}/relatorio-conteudo`;

  async function abrir() {
    setAberto(true); setErro(""); setSalvo(false); setCarregando(true);
    try {
      const r = await fetch(url);
      if (!r.ok) { setErro("Não foi possível abrir o relatório desta atividade. Tente de novo."); return; }
      carregar(await r.json());
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setCarregando(false); }
  }

  const mudar = (c: Campo, v: string) => { setSalvo(false); setDados((d) => d && { ...d, [c]: v }); };
  const mudarEquip = (id: string, x: Partial<EquipamentoConteudo>) => {
    setSalvo(false);
    setDados((d) => d && { ...d, equipamentos: d.equipamentos.map((e) => (e.equipamentoId === id ? { ...e, ...x } : e)) });
  };

  async function salvar() {
    if (!dados) return;
    setSalvando(true); setErro("");
    const higienizacao = comProduto(dados) ? {
      higienizacaoProduto: dados.higienizacaoProduto, higienizacaoFabricante: dados.higienizacaoFabricante,
      higienizacaoRegistro: dados.higienizacaoRegistro, higienizacaoMetodo: dados.higienizacaoMetodo,
    } : {};
    try {
      const r = await fetch(url, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          acompanhanteNome: dados.acompanhanteNome, acompanhanteFuncao: dados.acompanhanteFuncao,
          relatorioConclusao: dados.relatorioConclusao, relatorioProximoPasso: dados.relatorioProximoPasso, ...higienizacao,
          equipamentos: dados.equipamentos.filter((e) => mexido(e, lidos.find((l) => l.equipamentoId === e.equipamentoId)))
            .map((e) => ({ equipamentoId: e.equipamentoId, situacao: e.situacao, necessidade: e.necessidade })),
        }),
      });
      if (!r.ok) { const e = await r.json().catch(() => ({})); setErro(e.erro ?? "Não foi possível salvar. Tente de novo."); return; }
      carregar(await r.json()); setSalvo(true);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  const v = (c: Campo) => dados?.[c] ?? "";
  // Em branco: os materiais lançados com registro; sem eles, o padrão da empresa (plano B)
  const materiais = dados?.higienizacaoDosMateriais ?? null;
  // O padrão da empresa só vale na higienização (R12: nos outros tipos, só o material lançado)
  const higienizacao = dados?.modelo === "HIGIENIZACAO";
  const padrao = materiais ? { ...materiais, metodo: higienizacao ? dados?.higienizacaoPadrao?.metodo ?? null : null } : higienizacao ? dados?.higienizacaoPadrao : null;
  const automatica = dados?.conclusaoAutomatica ?? null;

  return (
    <>
      <Button variant="secondary" size="sm" onClick={abrir} data-editar-conteudo-relatorio>
        <PenLine className="w-4 h-4" /> Conteúdo do relatório
      </Button>
      <Modal aberto={aberto} onFechar={() => setAberto(false)} titulo="Conteúdo do relatório" tamanho="lg">
        <div className="space-y-5" data-modal-conteudo-relatorio>
          {erro && !dados && !carregando && <ErroAoCarregar oque="o relatório desta atividade" motivo={erro} onTentar={() => void abrir()} />}
          {erro && dados && <div className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2 flex items-center gap-2"><AlertCircle className="w-4 h-4" />{erro}</div>}
          {carregando && <p className="text-sm text-ink-subtle">Carregando…</p>}
          {dados && (
            <>
              <fieldset className="space-y-3">
                <legend className="text-sm font-semibold text-ink mb-1">Quem acompanhou no local</legend>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <FormField label="Nome"><Input value={v("acompanhanteNome")} maxLength={120} caixa="nome" onChange={(e) => mudar("acompanhanteNome", e.target.value)} data-campo="acompanhanteNome" /></FormField>
                  <FormField label="Função"><Input value={v("acompanhanteFuncao")} maxLength={120} placeholder="Ex.: zelador, gerente" onChange={(e) => mudar("acompanhanteFuncao", e.target.value)} data-campo="acompanhanteFuncao" /></FormField>
                </div>
              </fieldset>

              {dados.equipamentos.length > 0 && (
                <fieldset className="space-y-3" data-situacoes>
                  <legend className="text-sm font-semibold text-ink mb-1">Situação de cada equipamento</legend>
                  {dados.equipamentos.map((e) => (
                    <div key={e.equipamentoId} className="border border-surface-border rounded-lg p-3 space-y-2" data-situacao-equipamento={e.equipamentoId}>
                      <div>
                        <p className="text-sm font-semibold text-ink break-words">{e.titulo}</p>
                        {e.ambiente && <p className="text-xs text-ink-muted break-words">{e.ambiente}</p>}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-[12rem_minmax(0,1fr)] gap-3">
                        <FormField label="Situação">
                          <Select value={e.situacao ?? ""} onChange={(ev) => mudarEquip(e.equipamentoId, { situacao: (ev.target.value || null) as SituacaoEquipamento | null })} placeholder="Não informada">
                            {SITUACOES_EQUIPAMENTO.map((s) => <option key={s} value={s}>{ROTULO_SITUACAO[s]}</option>)}
                          </Select>
                        </FormField>
                        <FormField label="O que precisa">
                          <Input value={e.necessidade ?? ""} maxLength={300} placeholder="Ex.: troca do capacitor" onChange={(ev) => mudarEquip(e.equipamentoId, { necessidade: ev.target.value })} />
                        </FormField>
                      </div>
                    </div>
                  ))}
                </fieldset>
              )}

              {comProduto(dados) && (
                <fieldset className="space-y-3" data-higienizacao-atividade>
                  <legend className="text-sm font-semibold text-ink mb-1">Produto aplicado</legend>
                  <p className="text-xs text-ink-muted" data-origem-higienizacao={materiais || !higienizacao ? "materiais" : "padrao"}>
                    {materiais || !higienizacao
                      ? "Em branco, sai o produto com registro lançado nesta atividade."
                      : "Em branco: o produto com registro lançado nesta atividade; sem nenhum, o padrão da empresa."}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <FormField label="Produto"><Input value={v("higienizacaoProduto")} maxLength={300} placeholder={padrao?.produto ?? ""} onChange={(e) => mudar("higienizacaoProduto", e.target.value)} /></FormField>
                    <FormField label="Fabricante"><Input value={v("higienizacaoFabricante")} maxLength={300} placeholder={padrao?.fabricante ?? ""} onChange={(e) => mudar("higienizacaoFabricante", e.target.value)} /></FormField>
                    <FormField label="Registro"><Input value={v("higienizacaoRegistro")} maxLength={300} placeholder={padrao?.registro ?? "Ex.: registro na Anvisa"} onChange={(e) => mudar("higienizacaoRegistro", e.target.value)} /></FormField>
                  </div>
                  <FormField label="Método"><Textarea value={v("higienizacaoMetodo")} maxLength={2000} placeholder={padrao?.metodo ?? ""} onChange={(e) => mudar("higienizacaoMetodo", e.target.value)} /></FormField>
                </fieldset>
              )}

              <fieldset className="space-y-3">
                <legend className="text-sm font-semibold text-ink mb-1">Conclusão</legend>
                {/* R13: em branco, sai o texto automático das situações (no campo, como sugestão); "Editar" o traz para o campo */}
                <CampoComAutomatico rotulo="Conclusão" valor={v("relatorioConclusao")} automatico={automatica?.texto ?? null} onChange={(t) => mudar("relatorioConclusao", t)} campo="relatorioConclusao" longo />
                <CampoComAutomatico rotulo="Próximo passo" valor={v("relatorioProximoPasso")} automatico={automatica?.proximoPasso ?? null} onChange={(t) => mudar("relatorioProximoPasso", t)} campo="relatorioProximoPasso" />
              </fieldset>

              <div className="flex flex-wrap items-center justify-end gap-3">
                {salvo && <span className="text-sm text-success-700" data-conteudo-salvo>Salvo.</span>}
                <Button variant="secondary" onClick={() => setAberto(false)}>Fechar</Button>
                <Button onClick={salvar} loading={salvando} data-salvar-conteudo-relatorio>Salvar</Button>
              </div>
            </>
          )}
        </div>
      </Modal>
    </>
  );
}
