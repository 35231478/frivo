"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Check, ChevronDown, ChevronUp, PackageMinus, PackageOpen, Plus, Undo2, X } from "lucide-react";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { Dica } from "@/components/ui/dica";
import { Button } from "@/components/ui/button";
import { confirmar, toast } from "@/components/ui/avisos";
import { cn, formatarDataHora } from "@/lib/utils";
import { arred, formatarQtd } from "@/lib/estoque/regras";
import {
  aDevolver as aDevolverDe, LABEL_SITUACAO_MATERIAL, LABEL_SITUACAO_SEPARACAO, origemDoMaterial, ROTULO_CONTAS_PRESTADAS, situacaoDoMaterial,
  type EstadoSeparacao, type MaterialSeparavel, type ProdutoForaDaSeparacao, type ResumoSeparacao, type SituacaoMaterial, type SituacaoSeparacao,
} from "@/lib/estoque/separacao";
import { ProdutosForaSeparacao } from "@/components/estoque/produtos-fora-separacao";
import { PrimeiraVez } from "@/components/ui/sem-dado";
import { numeroDigitado } from "@/lib/forms/erros";

/**
 * Estoque E4.1/E4.2 — o material da OS dentro da central (aba Materiais & Compras): o que foi separado (parcial/total)
 * e por quem (E4.1), o consumo informado e a sobra pendente de devolução (E4.2), e a marca "prestação de contas
 * pendente" — o gancho das amarras. Quem separa vai pela tela Estoque › A separar; quem executa/conclui a OS informa o
 * consumo AQUI ("Informar consumo": padrão = o separado; menos = sobra pendente de devolução; mais = baixa a mais) e
 * pode desfazer enquanto a OS não foi finalizada. Com a amarra da empresa ligada, a OS não conclui sem o consumo.
 */

export interface MaterialDaOs extends MaterialSeparavel {
  item: string;
  kitNome: string | null;
  separadoEm: string | null;
  separadoPor: string | null;
  consumidoEm?: string | null;
  consumidoPor?: string | null;
  devolvidoEm?: string | null;
  devolvidoPor?: string | null;
}

const num = (v: unknown) => Number(v ?? 0);

/** Achata os materiais dos itens da OS (como vêm da página) no formato da regra pura. */
export function materiaisDaOs(itens: any[]): MaterialDaOs[] {
  return itens.flatMap((i) => (i.materiais ?? []).map((m: any): MaterialDaOs => ({
    id: m.id, produtoId: m.produtoId ?? null, descricao: m.descricao, unidade: m.unidade || "un",
    quantidade: num(m.quantidade), quantidadeSeparada: num(m.quantidadeSeparada), quantidadeConsumida: num(m.quantidadeConsumida),
    quantidadeDevolvida: num(m.quantidadeDevolvida), consumoInformado: m.consumidoEm != null,
    estadoSeparacao: (m.estadoSeparacao ?? null) as EstadoSeparacao | null,
    item: i.descricao, kitNome: m.kitNome ?? null,
    separadoEm: m.separadoEm ? new Date(m.separadoEm).toISOString() : null, separadoPor: m.separadoPor?.nome ?? null,
    consumidoEm: m.consumidoEm ? new Date(m.consumidoEm).toISOString() : null, consumidoPor: m.consumidoPor?.nome ?? null,
    devolvidoEm: m.devolvidoEm ? new Date(m.devolvidoEm).toISOString() : null, devolvidoPor: m.devolvidoPor?.nome ?? null,
  }))).filter((m) => m.quantidade > 0);
}

export const TOM_SITUACAO_MATERIAL: Record<SituacaoMaterial, TomStatus> = {
  "sem-produto": "previsto", pendente: "atencao", parcial: "atencao", separado: "ok", consumido: "ok-solido", devolvido: "acento",
};
export const TOM_SITUACAO_SEPARACAO: Record<SituacaoSeparacao, TomStatus> = { "sem-material": "previsto", pendente: "atencao", parcial: "atencao", completa: "ok" };

/** A ⓘ do título muda com o módulo: com Estoque fala de separação; sem ele, do custo da OS. */
const AJUDA_COM_ESTOQUE = "Antes de sair, o almoxarifado separa o material da OS (fica reservado no estoque). Na execução, quem conclui informa o que foi consumido de verdade: só isso sai do estoque; a sobra fica reservada até ser devolvida.";
const AJUDA_SEM_ESTOQUE = "O material usado no serviço, informado por quem executa — é o custo desta OS. A empresa não usa o módulo Estoque: não há separação, reserva nem devolução; o consumo fica registrado aqui.";
/** O rodapé da barra de consumo, pelo mesmo motivo. */
const RODAPE_COM_ESTOQUE = "Em branco, assume o separado. Menos: sobra pendente de devolução. Mais: a diferença sai do estoque.";
const RODAPE_SEM_ESTOQUE = "Quanto foi usado de verdade no serviço. Vem preenchido com o previsto do item — corrija o que for diferente.";

const paraNumero = (v: string) => numeroDigitado(v) ?? NaN;
/** Material que ainda aceita consumo: tem produto e não está consumido/devolvido */
const aceitaConsumo = (m: MaterialDaOs) => !!m.produtoId && m.estadoSeparacao !== "CONSUMIDO" && m.estadoSeparacao !== "DEVOLVIDO";

export function OsSeparacao({ osId, materiais: iniciais, resumo: resumoInicial, podeSeparar, podeConsumir = false, finalizada = false, cancelada = false, exigirPrestacao = false, temEstoque = true, produtosFora = [], onIrComercial, onMudou }: {
  osId: string; materiais: MaterialDaOs[]; resumo: ResumoSeparacao; podeSeparar: boolean;
  /** QA-38: produtos do catálogo nos itens, fora de um serviço (não entram na separação; só com Estoque) */
  produtosFora?: ProdutoForaDaSeparacao[]; onIrComercial?: () => void;
  podeConsumir?: boolean; finalizada?: boolean; cancelada?: boolean; exigirPrestacao?: boolean;
  /**
   * A empresa tem o módulo Estoque? (Loja de Módulos). Sem ele NÃO existe separação, reserva nem
   * devolução — some tudo o que é ponte com o razão. O que FICA é o material do serviço: a lista,
   * o quanto foi consumido e quem informou. O custo do material é da OS (núcleo), não do Estoque;
   * confundir os dois apagaria da OS uma informação que é dela.
   */
  temEstoque?: boolean;
  onMudou?: () => void;
}) {
  const [materiais, setMateriais] = useState<MaterialDaOs[]>(iniciais);
  const [resumo, setResumo] = useState<ResumoSeparacao>(resumoInicial);
  useEffect(() => { setMateriais(iniciais); setResumo(resumoInicial); }, [iniciais, resumoInicial]);
  const [informando, setInformando] = useState(false);
  // E5: visão INTERNA por material (separado / consumido / devolvido / sobra, com quem e quando) — nunca vai ao cliente
  const [detalhe, setDetalhe] = useState<string | null>(null);
  const [agora, setAgora] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  const consumiveis = materiais.filter(aceitaConsumo);
  const mostrarInformar = podeConsumir && !cancelada && consumiveis.length > 0;

  function abrirConsumo() {
    // Com Estoque: o padrão é o que foi separado. Sem Estoque: o previsto do item — não há separação
    setAgora(Object.fromEntries(consumiveis.map((m) => [m.id, formatarQtd(temEstoque ? m.quantidadeSeparada : m.quantidade)])));
    setErro(""); setInformando(true);
  }

  async function chamar(metodo: "POST" | "DELETE", corpo: unknown, rotulo: string) {
    setSalvando(true); setErro("");
    try {
      const res = await fetch(`/api/ordens/${osId}/consumo`, { method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setErro(d.erro ?? "Não foi possível registrar. Tente de novo."); return false; }
      setMateriais(d.separacao.materiais); setResumo(d.separacao.resumo);
      toast(d.avisos?.length ? `${rotulo}. ${d.avisos.join(" ")}` : rotulo, d.avisos?.length ? "info" : "sucesso");
      onMudou?.();
      return true;
    } catch { setErro("Sem conexão. Tente de novo."); return false; } finally { setSalvando(false); }
  }

  async function confirmarConsumo() {
    const alvos: { id: string; quantidade: number }[] = [];
    const aMais: string[] = [];
    for (const m of consumiveis) {
      const n = paraNumero(agora[m.id] ?? "");
      if (!Number.isFinite(n) || n < 0) { setErro(`${m.descricao}: informe quanto foi consumido (0 se nada).`); return; }
      const q = arred(n);
      if (q === 0 && m.quantidadeSeparada <= 0) continue; // nem separado nem consumido: fica de fora
      if (q > m.quantidadeSeparada) aMais.push(`${m.descricao} (+${formatarQtd(arred(q - m.quantidadeSeparada))} ${m.unidade})`);
      alvos.push({ id: m.id, quantidade: q });
    }
    if (!alvos.length) { setErro("Informe o consumo de ao menos um material."); return; }
    if (aMais.length && !(await confirmar({ titulo: "Consumo acima do separado", mensagem: `${aMais.join(", ")}: a diferença sai do estoque agora (baixa a mais). Confirmar?`, confirmarTexto: "Baixar mesmo assim" }))) return;
    if (await chamar("POST", { materiais: alvos }, alvos.length === 1 ? "Consumo de 1 material informado" : `Consumo de ${alvos.length} materiais informado`)) setInformando(false);
  }

  async function desfazer(m: MaterialDaOs) {
    const qtd = `${formatarQtd(m.quantidadeConsumida ?? 0)} ${m.unidade} de ${m.descricao}`;
    if (!(await confirmar({ titulo: "Desfazer consumo", mensagem: `Estornar a baixa de ${qtd}? Volta a "separado".`, confirmarTexto: "Desfazer", perigo: true }))) return;
    await chamar("DELETE", { id: m.id }, `Consumo de ${m.descricao} desfeito`);
  }

  const semConsumo = resumo.consumoPendente;
  // O bloco recolhido já se chama "Materiais da OS": aqui, o que esta parte faz
  const tituloDoBloco = temEstoque ? "Separação e consumo" : "Consumo";

  return (
    <section data-os-separacao data-situacao-separacao={resumo.situacao} data-prestacao-pendente={resumo.prestacaoPendente ? "true" : undefined} data-consumo-pendente={semConsumo || undefined} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="section-title flex items-center gap-2">
          <PackageOpen className="w-4 h-4 text-primary-600" /> {tituloDoBloco}
          <Dica rotulo={tituloDoBloco} texto={temEstoque ? AJUDA_COM_ESTOQUE : AJUDA_SEM_ESTOQUE} />
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          {temEstoque && (
          <StatusPill tom={TOM_SITUACAO_SEPARACAO[resumo.situacao]} data-resumo-separacao={resumo.situacao}>
            {LABEL_SITUACAO_SEPARACAO[resumo.situacao]}{resumo.total > 0 && resumo.situacao !== "completa" ? ` · ${resumo.aSeparar} de ${resumo.total} a separar` : ""}
          </StatusPill>
          )}
          {semConsumo > 0 && (
            <StatusPill tom={exigirPrestacao ? "atrasado" : "atencao"} data-consumo-pendente-pill={semConsumo}>
              {semConsumo === 1 ? "1 consumo a informar" : `${semConsumo} consumos a informar`}{exigirPrestacao ? " · trava a conclusão" : ""}
            </StatusPill>
          )}
          {temEstoque && resumo.aDevolver > 0 && <StatusPill tom={cancelada ? "atrasado" : "atencao"} data-pendentes-devolucao={resumo.aDevolver}>{cancelada ? "OS cancelada · liberar reserva" : resumo.aDevolver === 1 ? "1 sobra a devolver" : `${resumo.aDevolver} sobras a devolver`}</StatusPill>}
          {temEstoque && resumo.prestado && (
            <span className="inline-flex items-center gap-1">
              <StatusPill tom="ok" data-prestado>{ROTULO_CONTAS_PRESTADAS}</StatusPill>
              <Dica rotulo={ROTULO_CONTAS_PRESTADAS} texto="Todo material separado teve o consumo informado e a sobra devolvida ao estoque: nada pendente para faturar." />
            </span>
          )}
          {temEstoque && resumo.prestacaoPendente && (
            <span className="inline-flex items-center gap-1">
              <StatusPill tom="acento" data-flag-prestacao>Prestação de contas pendente</StatusPill>
              <Dica rotulo="Prestação de contas pendente" texto={exigirPrestacao
                ? "Material sem consumo informado ou sobra sem devolução. Com a exigência ligada, a OS não conclui nem fatura."
                : "Material sem consumo informado ou sobra sem devolução. Só avisa; a trava fica em Configurações."} />
            </span>
          )}
          {temEstoque && podeSeparar && resumo.total > 0 && !informando && resumo.aDevolver > 0 && (
            <Link href={`/estoque/devolucao/${osId}`} className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary-600 hover:underline" data-acao="ir-devolver">
              <PackageMinus className="w-3.5 h-3.5" /> Devolver material
            </Link>
          )}
          {temEstoque && podeSeparar && resumo.total > 0 && !informando && !cancelada && (
            <Link href={`/estoque/separacao/${osId}`} className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary-600 hover:underline" data-acao="ir-separar">
              <PackageOpen className="w-3.5 h-3.5" /> {resumo.aSeparar > 0 ? "Separar material" : "Ver separação"}
            </Link>
          )}
          {mostrarInformar && !informando && (
            <Button size="sm" variant={semConsumo > 0 ? "primary" : "outline"} onClick={abrirConsumo} data-acao="informar-consumo"><Check className="w-4 h-4" /> Informar consumo</Button>
          )}
        </div>
      </div>

      {erro && (
        <div role="alert" className="flex items-start gap-2 text-sm text-atrasado-texto bg-atrasado-claro rounded-lg px-3 py-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" /> {erro}
        </div>
      )}

      {temEstoque && <ProdutosForaSeparacao produtos={produtosFora} onIrComercial={onIrComercial} />}

      {materiais.length === 0 ? (
        <PrimeiraVez compacto frase="Nenhum material nos itens desta OS." texto={cancelada || finalizada ? undefined : "O material entra pela aba Produtos ou pela composição do serviço."} data-sem-materiais
          acao={onIrComercial && !cancelada && !finalizada ? <Button size="sm" variant="outline" onClick={onIrComercial} data-acao="ir-produtos"><Plus className="w-4 h-4" /> Registrar uso do produto</Button> : undefined} />
      ) : (
        <ul className="divide-y divide-surface-linha border border-surface-border rounded-lg overflow-hidden" data-lista-separacao>
          {materiais.map((m) => {
            const sit = situacaoDoMaterial(m);
            const sobra = aDevolverDe(m, cancelada);
            const editando = informando && aceitaConsumo(m);
            const q = editando ? paraNumero(agora[m.id] ?? "") : NaN;
            const aMais = editando && Number.isFinite(q) && q > m.quantidadeSeparada;
            return (
              <li key={m.id} data-material-estado={m.id} data-situacao-material={sit} data-pendente-devolucao={sobra > 0 ? sobra : undefined} className={cn("px-3 py-2 text-sm sm:flex sm:flex-wrap sm:items-center sm:gap-3", aMais && "bg-atencao-claro/40")}>
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-ink truncate">{m.descricao}</p>
                  {origemDoMaterial(m.item, m.kitNome, m.descricao) && <p className="text-xs text-ink-subtle truncate" data-origem-material>{origemDoMaterial(m.item, m.kitNome, m.descricao)}</p>}
                </div>
                <div className="mt-1 sm:mt-0 flex flex-wrap items-center gap-x-3 gap-y-1 shrink-0">
                  {temEstoque ? (
                    <span className="tabular-nums text-ink-muted" data-separado-de>
                      <span className="text-[10px] uppercase text-ink-subtle mr-1">Separado</span>{" "}
                      {formatarQtd(m.quantidadeSeparada)} de {formatarQtd(m.quantidade)} {m.unidade}
                    </span>
                  ) : (
                    <span className="tabular-nums text-ink-muted" data-previsto-de>
                      <span className="text-[10px] uppercase text-ink-subtle mr-1">Previsto</span>{" "}
                      {formatarQtd(m.quantidade)} {m.unidade}
                    </span>
                  )}
                  {editando ? (
                    <label className="inline-flex items-center gap-1.5">
                      <span className="text-[10px] uppercase text-ink-subtle">Consumir</span>
                      <input type="text" inputMode="decimal" value={agora[m.id] ?? ""} onChange={(e) => setAgora((a) => ({ ...a, [m.id]: e.target.value }))}
                        className={cn("input-base w-20 py-1 text-right tabular-nums", aMais && "border-atencao text-atencao-texto")} aria-label={`Consumir: ${m.descricao}`} data-consumir />
                      <span className="text-xs text-ink-subtle">{m.unidade}</span>
                      {aMais && <span className="text-[11px] text-atencao-texto" data-baixa-a-mais>+{formatarQtd(arred(q - m.quantidadeSeparada))} a mais</span>}
                    </label>
                  ) : (
                    <>
                      {(sit === "consumido" || (sit === "devolvido" && m.consumoInformado)) && (
                        <span className="tabular-nums text-ink" data-consumido>
                          <span className="text-[10px] uppercase text-ink-subtle mr-1">Consumido</span>{" "}
                          {formatarQtd(m.quantidadeConsumida ?? 0)} {m.unidade}
                        </span>
                      )}
                      {sit === "devolvido" && (
                        <span className="tabular-nums text-ink" data-devolvido>
                          <span className="text-[10px] uppercase text-ink-subtle mr-1">Devolvido</span>{" "}
                          {formatarQtd(m.quantidadeDevolvida ?? 0)} {m.unidade}
                        </span>
                      )}
                      {temEstoque && sobra > 0 && <StatusPill tom="atencao" tamanho="sm" data-sobra>{cancelada && sit !== "consumido" ? "Reservado · devolver" : "Pend. devolução"} {formatarQtd(sobra)} {m.unidade}</StatusPill>}
                      <StatusPill tom={TOM_SITUACAO_MATERIAL[sit]} tamanho="sm">{LABEL_SITUACAO_MATERIAL[sit]}</StatusPill>
                      {sit === "devolvido" && m.devolvidoPor && m.devolvidoEm
                        ? <span className="text-xs text-ink-subtle" data-devolvido-por>por {m.devolvidoPor} · {formatarDataHora(m.devolvidoEm)}</span>
                        : sit === "consumido" && m.consumidoPor && m.consumidoEm
                        ? <span className="text-xs text-ink-subtle" data-consumido-por>por {m.consumidoPor} · {formatarDataHora(m.consumidoEm)}</span>
                        : m.separadoPor && m.separadoEm && <span className="text-xs text-ink-subtle" data-separado-por>por {m.separadoPor} · {formatarDataHora(m.separadoEm)}</span>}
                      {sit === "consumido" && podeConsumir && !finalizada && (
                        <button type="button" onClick={() => desfazer(m)} disabled={salvando} className="inline-flex items-center gap-1 text-xs font-semibold text-atrasado hover:underline" data-acao="desfazer-consumo"><Undo2 className="w-3.5 h-3.5" /> Desfazer</button>
                      )}
                      {temEstoque && m.quantidadeSeparada > 0 && (
                        <button type="button" onClick={() => setDetalhe((d) => (d === m.id ? null : m.id))} aria-expanded={detalhe === m.id} aria-label={`Histórico de ${m.descricao}`}
                          className="inline-flex items-center gap-0.5 text-xs text-ink-muted hover:text-ink" data-acao="historico-material">
                          {detalhe === m.id ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        </button>
                      )}
                    </>
                  )}
                </div>
                {detalhe === m.id && !editando && (
                  <dl className="sm:basis-full mt-2 grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-1 text-xs border-t border-surface-linha pt-2" data-historico-material={m.id}>
                    <div><dt className="uppercase text-[10px] text-ink-subtle">Separado</dt><dd className="tabular-nums text-ink" data-hist-separado>{formatarQtd(m.quantidadeSeparada)} {m.unidade}{m.separadoPor ? <>{" "}<span className="block text-ink-subtle">por {m.separadoPor}{m.separadoEm ? ` · ${formatarDataHora(m.separadoEm)}` : ""}</span></> : null}</dd></div>
                    <div><dt className="uppercase text-[10px] text-ink-subtle">Consumido</dt><dd className="tabular-nums text-ink" data-hist-consumido>{m.consumoInformado ? <>{formatarQtd(m.quantidadeConsumida ?? 0)} {m.unidade}{m.consumidoPor ? <>{" "}<span className="block text-ink-subtle">por {m.consumidoPor}{m.consumidoEm ? ` · ${formatarDataHora(m.consumidoEm)}` : ""}</span></> : null}</> : <span className="text-ink-subtle">não informado</span>}</dd></div>
                    <div><dt className="uppercase text-[10px] text-ink-subtle">Devolvido</dt><dd className="tabular-nums text-ink" data-hist-devolvido>{(m.quantidadeDevolvida ?? 0) > 0 ? <>{formatarQtd(m.quantidadeDevolvida ?? 0)} {m.unidade}{m.devolvidoPor ? <>{" "}<span className="block text-ink-subtle">por {m.devolvidoPor}{m.devolvidoEm ? ` · ${formatarDataHora(m.devolvidoEm)}` : ""}</span></> : null}</> : <span className="text-ink-subtle">—</span>}</dd></div>
                    <div><dt className="uppercase text-[10px] text-ink-subtle">Sobra</dt><dd className="tabular-nums text-ink" data-hist-sobra>{sobra > 0 ? `${formatarQtd(sobra)} ${m.unidade} a devolver` : m.consumoInformado || sit === "devolvido" ? "nenhuma" : <span className="text-ink-subtle">—</span>}</dd></div>
                  </dl>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {informando && (
        <div className="flex flex-wrap items-center justify-between gap-2" data-barra-consumo>
          <p className="text-xs text-ink-muted">{temEstoque ? RODAPE_COM_ESTOQUE : RODAPE_SEM_ESTOQUE}</p>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="ghost" onClick={() => { setInformando(false); setErro(""); }} disabled={salvando} data-acao="cancelar-consumo"><X className="w-4 h-4" /> Cancelar</Button>
            <Button size="sm" onClick={confirmarConsumo} loading={salvando} data-acao="confirmar-consumo"><Check className="w-4 h-4" /> Confirmar consumo</Button>
          </div>
        </div>
      )}
    </section>
  );
}
