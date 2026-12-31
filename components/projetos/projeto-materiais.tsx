"use client";

import { rotuloDaOs } from "@/lib/os/rotulo";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { PackageCheck, ShoppingCart, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { FormField } from "@/components/ui/form-field";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { ComprasSecao } from "@/components/compras/compras-secao";
import { SepararEtapa } from "@/components/projetos/separar-etapa";
import { cn } from "@/lib/utils";
import { lerNumero, textoNumero } from "@/lib/projetos/planilha";
import { HORIZONTES, LABEL_HORIZONTE, linhaDaEtapa, MSG_QUANTIDADE_RESERVA, osDaReserva, quantidadeDaReserva, type Horizonte, type LinhaMaterial } from "@/lib/projetos/materiais";
import type { MateriaisDaObra } from "@/lib/projetos/materiais-server";
import type { ProjetoTela } from "@/lib/projetos/servidor";
import { PrimeiraVez, SemResultado, ErroAoCarregar } from "@/components/ui/sem-dado";

const q = (n: number) => textoNumero(Math.round(n * 1000) / 1000, 3);
const dataCurta = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : null);

/**
 * A aba Materiais da obra: o que a planilha de custo prevê (por etapa), contra o estoque, a separação, os pedidos e as
 * notas da obra e o consumo nas OS. Só quantidades. Daqui: "Solicitar compra dos faltantes" (o fluxo do orçamento) e
 * "Reservar" (a separação da OS). Os pedidos da obra ficam embaixo, na seção de compras da casa.
 */
export function ProjetoMateriais({ projeto }: { projeto: ProjetoTela }) {
  const { pode } = usePermissoes();
  const [horizonte, setHorizonte] = useState<Horizonte>(0);
  const [etapa, setEtapa] = useState("");
  const [dados, setDados] = useState<MateriaisDaObra | null>(null);
  const [erro, setErro] = useState("");
  const [comprando, setComprando] = useState(false);
  const [reservar, setReservar] = useState<LinhaMaterial | null>(null);
  const [devolvendo, setDevolvendo] = useState(false);
  const [separando, setSeparando] = useState(false);
  const [versaoPedidos, setVersaoPedidos] = useState(0);

  const carregar = useCallback(async (h: Horizonte) => {
    setErro("");
    const r = await fetch(`/api/projetos/${projeto.id}/materiais?horizonte=${h}`, { cache: "no-store" }).catch(() => null);
    const d = r ? await r.json().catch(() => null) : null;
    if (!r?.ok || !d) { setErro(d?.erro ?? "Não foi possível carregar os materiais. Tente de novo."); return; }
    setDados(d);
  }, [projeto.id]);
  useEffect(() => { void carregar(horizonte); }, [carregar, horizonte]);

  const linhas = useMemo(() => {
    if (!dados) return [];
    const porEtapa = etapa ? dados.linhas.map((l) => linhaDaEtapa(l, etapa)).filter((l): l is LinhaMaterial => !!l) : dados.linhas;
    return horizonte ? porEtapa.filter((l) => l.faltaHorizonte > 0) : porEtapa;
  }, [dados, etapa, horizonte]);
  const faltaNaTela = (l: LinhaMaterial) => (horizonte ? l.faltaHorizonte : l.falta);
  const algoFalta = (dados?.linhas ?? []).some((l) => (horizonte ? l.faltaHorizonte : l.falta) > 0);
  const podeComprar = !!dados?.compras && projeto.ativo && (pode("compras", "gerenciar") || pode("projetos", "editar"));
  const podeReservar = !!dados?.estoque && projeto.ativo && pode("estoque", "separar") && (dados?.osAbertas.length ?? 0) > 0;
  const podeSeparar = !!dados?.estoque && projeto.ativo && pode("estoque", "separar") && dados.linhas.some((l) => !l.naoPrevisto && l.etapas.some((e) => e.etapaId));
  const sobras = (dados?.sobras ?? []).filter((s) => !etapa || (s.etapaId ?? "") === etapa);
  const podeDevolver = !!dados?.estoque && pode("estoque", "separar") && sobras.length > 0;

  async function solicitar() {
    setComprando(true);
    try {
      const r = await fetch(`/api/projetos/${projeto.id}/materiais/compra`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ horizonte }) });
      const d = await r.json().catch(() => null);
      if (!r.ok) { toast(d?.erro ?? "Não foi possível solicitar a compra. Tente de novo.", "erro"); return; }
      const n = d.pedido?.numero ?? "";
      toast(d.acao === "criado" ? `Pedido ${n} solicitado.` : d.acao === "acrescentado" ? `Faltantes acrescentados ao pedido ${n}.` : `Já está tudo pedido${n ? ` (${n})` : ""}.`, d.acao === "nada" ? "info" : undefined);
      setVersaoPedidos((v) => v + 1);
      await carregar(horizonte);
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setComprando(false); }
  }

  if (erro) return <ErroAoCarregar oque="os materiais" motivo={erro} onTentar={() => void carregar(horizonte)} />;
  if (!dados) return <p className="text-sm text-ink-muted">Carregando…</p>;

  return (
    <div className="space-y-5" data-materiais-obra>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap gap-2 w-full sm:w-auto">
          <Select value={String(horizonte)} onChange={(e) => setHorizonte(Number(e.target.value) as Horizonte)} aria-label="Mostrar" className="sm:w-64" data-filtro-horizonte>
            {HORIZONTES.map((h) => <option key={h} value={h}>{LABEL_HORIZONTE[h]}</option>)}
          </Select>
          {dados.etapas.length > 0 && (
            <Select value={etapa} onChange={(e) => setEtapa(e.target.value)} aria-label="Etapa" className="sm:w-56" data-filtro-etapa>
              <option value="">Todas as etapas</option>
              {dados.etapas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
            </Select>
          )}
        </div>
        <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
          {podeDevolver && (
            <Button variant="secondary" onClick={() => setDevolvendo(true)} className="w-full sm:w-auto" data-devolver-sobras>
              <Undo2 className="w-4 h-4" aria-hidden /> Devolver sobras
            </Button>
          )}
          {podeSeparar && (
            <Button variant="secondary" onClick={() => setSeparando(true)} className="w-full sm:w-auto" data-separar-etapa-abrir>
              <PackageCheck className="w-4 h-4" aria-hidden /> Separar etapa
            </Button>
          )}
          {podeComprar && (
            <Button onClick={solicitar} loading={comprando} disabled={!algoFalta} className="w-full sm:w-auto" data-comprar-faltantes>
              <ShoppingCart className="w-4 h-4" aria-hidden /> Solicitar compra dos faltantes
            </Button>
          )}
        </div>
      </div>

      {linhas.length === 0 ? (
        horizonte
          ? <SemResultado compacto frase="Nada falta para as etapas deste período." data-materiais-vazio />
          : <PrimeiraVez compacto frase="Nenhum material previsto nesta etapa." data-materiais-vazio />
      ) : (
        <>
          {/* Computador: a tabela */}
          <div className="hidden md:block card overflow-x-auto" data-materiais-tabela>
            <table className="w-full text-sm">
              <thead className="bg-surface-alt text-xs text-ink-muted uppercase tracking-wide">
                <tr>
                  <th className="text-left px-3 py-2">Material</th>
                  <th className="text-right px-2 py-2">Previsto</th>
                  <th className="text-right px-2 py-2">Em estoque</th>
                  <th className="text-right px-2 py-2">Reservado</th>
                  <th className="text-right px-2 py-2">Solicitado</th>
                  <th className="text-right px-2 py-2">Comprado</th>
                  <th className="text-right px-2 py-2">Recebido</th>
                  <th className="text-right px-2 py-2">Usado</th>
                  <th className="text-right px-2 py-2">Saldo</th>
                  <th className="text-right px-2 py-2">Falta</th>
                  {podeReservar && <th className="w-24" aria-label="Ações" />}
                </tr>
              </thead>
              <tbody>
                {linhas.map((l) => (
                  <tr key={l.produtoId} className={cn("border-t border-surface-border/60 align-top", l.naoPrevisto && "bg-atencao-claro/40")} data-material={l.produtoId} data-nao-previsto={l.naoPrevisto || undefined}>
                    <td className="px-3 py-2 min-w-[14rem]">
                      <p className="text-ink break-words">{l.descricao} <span className="text-xs text-ink-muted">{l.unidade}</span>{l.naoPrevisto && <NaoPrevisto />}</p>
                      <Etapas l={l} />
                    </td>
                    <Num v={l.previsto} />
                    <Num v={l.emEstoque} />
                    <Num v={l.reservado} />
                    <Num v={l.solicitado} />
                    <Num v={l.comprado} />
                    <Num v={l.recebido} />
                    <Num v={l.usado} />
                    <td className={cn("px-2 py-2 text-right tabular-nums", l.saldo < 0 ? "text-atrasado-texto font-semibold" : "text-ink")} data-saldo-material>{q(l.saldo)}</td>
                    <td className={cn("px-2 py-2 text-right tabular-nums", faltaNaTela(l) > 0 ? "text-atencao-texto font-semibold" : "text-ink-muted")} data-falta-material>{faltaNaTela(l) > 0 ? q(faltaNaTela(l)) : "—"}</td>
                    {podeReservar && (
                      <td className="px-2 py-1.5 text-right">
                        {l.controlaEstoque && !l.naoPrevisto && <Button size="sm" variant="ghost" onClick={() => setReservar(l)} data-reservar={l.produtoId}>Reservar</Button>}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Celular: os cartões */}
          <ul className="md:hidden space-y-3" data-materiais-cartoes>
            {linhas.map((l) => (
              <li key={l.produtoId} className={cn("card p-3 space-y-2", l.naoPrevisto && "border-atencao/40")} data-material-cartao={l.produtoId}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink break-words">{l.descricao}{l.naoPrevisto && <NaoPrevisto />}</p>
                    <Etapas l={l} />
                  </div>
                  {faltaNaTela(l) > 0 && <span className="text-xs font-semibold text-atencao-texto shrink-0 tabular-nums">Falta {q(faltaNaTela(l))} {l.unidade}</span>}
                </div>
                <dl className="grid grid-cols-3 gap-x-3 gap-y-1 text-xs">
                  <Par r="Previsto" v={l.previsto} /><Par r="Em estoque" v={l.emEstoque} /><Par r="Reservado" v={l.reservado} />
                  <Par r="Solicitado" v={l.solicitado} /><Par r="Comprado" v={l.comprado} /><Par r="Recebido" v={l.recebido} />
                  <Par r="Usado" v={l.usado} /><Par r="Saldo" v={l.saldo} alerta={l.saldo < 0} />
                </dl>
                {podeReservar && l.controlaEstoque && !l.naoPrevisto && <Button size="sm" variant="secondary" className="w-full" onClick={() => setReservar(l)} data-reservar-cartao={l.produtoId}>Reservar</Button>}
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="card p-4">
        <ComprasSecao projetoId={projeto.id} versaoExterna={versaoPedidos} onMudou={() => void carregar(horizonte)} />
      </div>

      {separando && (
        <SepararEtapa projetoId={projeto.id} etapaInicial={etapa}
          etapas={dados.etapas.filter((e) => dados.linhas.some((l) => !l.naoPrevisto && l.etapas.some((x) => x.etapaId === e.id)))}
          onFechar={() => setSeparando(false)} onSeparado={() => { setSeparando(false); void carregar(horizonte); }} />
      )}

      {devolvendo && (
        <DevolverSobras projetoId={projeto.id} sobras={sobras} etapas={dados.etapas}
          onFechar={() => setDevolvendo(false)} onDevolvido={() => { setDevolvendo(false); void carregar(horizonte); }} />
      )}

      {reservar && dados && (
        <Reservar projetoId={projeto.id} linha={reservar} etapa={etapa} osAbertas={dados.osAbertas} etapas={dados.etapas}
          onFechar={() => setReservar(null)} onReservado={() => { setReservar(null); void carregar(horizonte); }} />
      )}
    </div>
  );
}

function NaoPrevisto() {
  return <span className="ml-1.5 inline-block text-[11px] font-semibold px-1.5 py-0.5 rounded bg-atencao-claro text-atencao-texto align-middle" data-selo-nao-previsto>Não previsto</span>;
}

/** Devolver ao estoque as sobras das OS da obra (o fim da etapa ou da obra): a devolução da OS, com a trilha */
function DevolverSobras({ projetoId, sobras, etapas, onFechar, onDevolvido }: {
  projetoId: string; sobras: MateriaisDaObra["sobras"]; etapas: MateriaisDaObra["etapas"]; onFechar: () => void; onDevolvido: () => void;
}) {
  const [marcados, setMarcados] = useState<Set<string>>(() => new Set(sobras.map((s) => s.materialId)));
  const [ocupado, setOcupado] = useState(false);
  const erros = useErrosDoFormulario();
  const nomeEtapa = (id: string | null) => etapas.find((e) => e.id === id)?.nome ?? "Sem etapa";
  const alternar = (id: string) => setMarcados((m) => { const n = new Set(m); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  async function devolver() {
    if (!erros.validar(marcados.size ? {} : { materiais: "Escolha o que devolver." })) return;
    setOcupado(true);
    try {
      const r = await fetch(`/api/projetos/${projetoId}/materiais/sobras`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ materiais: [...marcados] }) });
      const d = await r.json().catch(() => null);
      if (!r.ok) { erros.erroDaApi(d ?? {}, "Não foi possível devolver. Tente de novo."); return; }
      toast(d.devolvidos === 1 ? "1 sobra devolvida ao estoque." : `${d.devolvidos} sobras devolvidas ao estoque.`);
      for (const a of d.avisos ?? []) toast(a, "info");
      onDevolvido();
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setOcupado(false); }
  }

  return (
    <Modal aberto onFechar={onFechar} titulo="Devolver sobras ao estoque" tamanho="md">
      <ErrosDoFormulario valor={erros}>
        <div ref={erros.ref} className="space-y-4" data-devolver-sobras-modal>
          {erros.temErros && <ResumoDeErros />}
          <FormField label="Sobras" name="materiais" rotuloOculto>
            <ul className="divide-y divide-surface-border border border-surface-border rounded-lg max-h-[50vh] overflow-y-auto">
              {sobras.map((s) => (
                <li key={s.materialId}>
                  <label className="flex items-start gap-3 p-2.5 cursor-pointer min-h-[44px]">
                    <input type="checkbox" className="mt-1" checked={marcados.has(s.materialId)} onChange={() => alternar(s.materialId)} data-sobra={s.materialId} />
                    <span className="min-w-0 text-sm">
                      <span className="text-ink break-words">{s.descricao}</span>
                      <span className="block text-xs text-ink-muted">{rotuloDaOs(s.osNumero)} · {nomeEtapa(s.etapaId)}</span>
                    </span>
                    <span className="ml-auto text-sm font-semibold tabular-nums shrink-0">{q(s.quantidade)} {s.unidade}</span>
                  </label>
                </li>
              ))}
            </ul>
          </FormField>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
            <Button onClick={devolver} loading={ocupado} data-confirmar-devolucao><Undo2 className="w-4 h-4" aria-hidden /> Devolver</Button>
          </div>
        </div>
      </ErrosDoFormulario>
    </Modal>
  );
}

function Num({ v }: { v: number | null }) {
  return <td className="px-2 py-2 text-right tabular-nums text-ink">{v === null ? "—" : v ? q(v) : <span className="text-ink-muted">0</span>}</td>;
}
function Par({ r, v, alerta }: { r: string; v: number | null; alerta?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-ink-muted">{r}</dt>
      <dd className={cn("tabular-nums", alerta ? "text-atrasado-texto font-semibold" : "text-ink")}>{v === null ? "—" : q(v)}</dd>
    </div>
  );
}
function Etapas({ l }: { l: LinhaMaterial }) {
  const com = l.etapas.filter((e) => e.etapaId);
  if (!com.length) return null;
  return (
    <p className="text-xs text-ink-muted break-words" data-etapas-material>
      {l.etapas.map((e) => `${e.nome}${dataCurta(e.dataInicio) ? ` (${dataCurta(e.dataInicio)})` : ""}${l.naoPrevisto ? "" : ` ${q(e.previsto)}`}`).join(" · ")}
    </p>
  );
}

/** Reservar para a obra: a separação da OS escolhida (vem marcada a próxima que ainda precisa), com o que a etapa dela usa */
function Reservar({ projetoId, linha, etapa, osAbertas, etapas, onFechar, onReservado }: {
  projetoId: string; linha: LinhaMaterial; etapa: string; osAbertas: MateriaisDaObra["osAbertas"]; etapas: MateriaisDaObra["etapas"];
  onFechar: () => void; onReservado: () => void;
}) {
  const sugestaoDe = (o?: { etapaId: string | null }) => { const n = o ? quantidadeDaReserva(linha, o.etapaId) : 0; return n > 0 ? q(n) : ""; };
  const sugerida = osDaReserva(linha, osAbertas, etapa);
  const [osId, setOsId] = useState(sugerida?.id ?? "");
  const [quantidade, setQuantidade] = useState(sugestaoDe(sugerida));
  const [digitou, setDigitou] = useState(false);
  // Trocar a OS traz a quantidade da etapa dela; a que a pessoa digitou fica
  const trocarOs = (id: string) => { setOsId(id); if (!digitou) setQuantidade(sugestaoDe(osAbertas.find((o) => o.id === id))); };
  const [ocupado, setOcupado] = useState(false);
  const erros = useErrosDoFormulario();
  const nomeEtapa = (id: string | null) => etapas.find((e) => e.id === id)?.nome ?? "Sem etapa";

  async function confirmar() {
    const n = lerNumero(quantidade);
    if (!erros.validar({ ...(osId ? {} : { ordemServicoId: "Escolha a OS." }), ...(n !== null && n > 0 ? {} : { quantidade: MSG_QUANTIDADE_RESERVA }) })) return;
    setOcupado(true);
    try {
      const r = await fetch(`/api/projetos/${projetoId}/materiais/reserva`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ produtoId: linha.produtoId, ordemServicoId: osId, quantidade }) });
      const d = await r.json().catch(() => null);
      if (!r.ok) { erros.erroDaApi(d ?? {}, "Não foi possível reservar. Tente de novo."); return; }
      toast(`Reservado para a ${rotuloDaOs(d.os.numero)}.`);
      for (const a of d.avisos ?? []) toast(a, "info");
      onReservado();
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setOcupado(false); }
  }

  return (
    <Modal aberto onFechar={onFechar} titulo={`Reservar ${linha.descricao}`} tamanho="sm">
      <ErrosDoFormulario valor={erros}>
        <div ref={erros.ref} className="space-y-4" data-reservar-material>
          {erros.temErros && <ResumoDeErros />}
          <p className="text-xs text-ink-muted tabular-nums">Em estoque {linha.emEstoque === null ? "—" : q(linha.emEstoque)} {linha.unidade} · reservado {q(linha.reservado)} {linha.unidade}</p>
          <FormField label="OS" required name="ordemServicoId">
            <Select value={osId} onChange={(e) => trocarOs(e.target.value)} aria-label="OS" data-campo-os-reserva>
              {osAbertas.map((o) => <option key={o.id} value={o.id}>{o.numero} · {nomeEtapa(o.etapaId)}{o.data ? ` · ${dataCurta(o.data)}` : ""}</option>)}
            </Select>
          </FormField>
          <FormField label={`Quantidade (${linha.unidade})`} required name="quantidade">
            <Input value={quantidade} onChange={(e) => { setQuantidade(e.target.value); setDigitou(true); }} inputMode="decimal" data-campo-quantidade-reserva />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
            <Button onClick={confirmar} loading={ocupado} data-confirmar-reserva><PackageCheck className="w-4 h-4" aria-hidden /> Reservar</Button>
          </div>
          <Link href={`/estoque/separacao/${osId}`} className="inline-block text-xs text-acento hover:underline" data-abrir-separacao>Abrir a separação da OS</Link>
        </div>
      </ErrosDoFormulario>
    </Modal>
  );
}
