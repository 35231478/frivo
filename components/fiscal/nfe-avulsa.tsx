"use client";

/**
 * NF-e avulsa de compra (entrada) e de remessa (saída), do "Nova ▾" da central. Só homologação (sandbox do PlugNotas) e
 * só para a empresa em teste. O CFOP, o CSOSN, os CST e o consumidor final começam vazios: quem emite escolhe, sempre.
 * Com `notaId`, abre a nota que voltou com falha para corrigir e enviar de novo, com o mesmo número.
 */
import { useEffect, useRef, useState } from "react";
import { CopyCheck, Loader2, Plus, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputDinheiro } from "@/components/ui/input-dinheiro";
import { InputNumero } from "@/components/ui/input-numero";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { BuscaSelect } from "@/components/ui/busca-select";
import { ErroAoCarregar } from "@/components/ui/sem-dado";
import { SeletorCadastro } from "@/components/cadastros/seletor-cadastro";
import { ListaPendencias } from "@/components/fiscal/emitir-nfe";
import { TRANSPORTE_VAZIO, TransporteCampos, transporteDaNota, transporteDoPedido, type Transporte } from "@/components/fiscal/transporte-nfe";
import { toast } from "@/components/ui/avisos";
import { formatarDocumento } from "@/lib/documento";
import { formatarMoeda } from "@/lib/utils";
import { CSOSNS, csosnPedeCredito } from "@/lib/nfe/fiscal-produto";
import { aguardandoNfe, rotuloSerieNf, valoresDaNota } from "@/lib/nfe/nota-nfe";
import { formatarNumeroNfe, formatarSerieNfe } from "@/lib/nfe/serie-nfe";
import { comecosDoCfop, cstsDaAvulsa, errosAvulsa, ROTULO_AVULSA, type TipoAvulsa } from "@/lib/nfe/avulsa-nfe";
import type { AberturaAvulsa, EntradaAvulsa } from "@/lib/nfe/avulsa-nfe-server";
import type { Pendencia } from "@/lib/nfse/nota";

interface Linha {
  chave: number; produtoId: string; quantidade: number | null; valorUnitario: number | null;
  cfop: string; csosn: string; aliquotaCreditoSn: number | null; cstPis: string; cstCofins: string;
}
const DICA_TRIBUTOS = "O CFOP e os tributos não vêm das regras fiscais nem de sugestão: são os que o contador da empresa indicar para esta operação.";
const NADA_MUDA = "Só a nota: contas a pagar, contas a receber e estoque não mudam.";
const CONSULTAS = 4;
const ESPERA_MS = 2000;

export function NfeAvulsa({ tipo, notaId, onFechar, onPronto }: { tipo: TipoAvulsa; notaId?: string; onFechar: () => void; onPronto: () => void }) {
  const seq = useRef(1);
  const nova = (): Linha => ({ chave: ++seq.current, produtoId: "", quantidade: 1, valorUnitario: null, cfop: "", csosn: "", aliquotaCreditoSn: null, cstPis: "", cstCofins: "" });
  const [dados, setDados] = useState<AberturaAvulsa | null>(null);
  const [erroCarga, setErroCarga] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const [falha, setFalha] = useState<{ motivo: string | null; serie: number; numero: number } | null>(null);
  /** "FORNECEDOR:id" ou "CLIENTE:id" */
  const [pessoa, setPessoa] = useState("");
  const [natureza, setNatureza] = useState("");
  const [serieId, setSerieId] = useState("");
  const [consumidor, setConsumidor] = useState<"" | "sim" | "nao">("");
  const [classTrib, setClassTrib] = useState("");
  const [linhas, setLinhas] = useState<Linha[]>(() => [nova()]);
  const [frete, setFrete] = useState<number | null>(null);
  const [desconto, setDesconto] = useState<number | null>(null);
  const [transporte, setTransporte] = useState<Transporte>(TRANSPORTE_VAZIO);
  const [verTransporte, setVerTransporte] = useState(false);
  const [info, setInfo] = useState("");
  const [pendencias, setPendencias] = useState<Pendencia[]>([]);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const compra = tipo === "COMPRA";
  const url = notaId ? `/api/fiscal/nfe/${encodeURIComponent(notaId)}/avulsa` : "/api/fiscal/nfe/avulsa";

  useEffect(() => {
    let vivo = true;
    setErroCarga("");
    fetch(notaId ? url : `${url}?tipo=${tipo}`, { cache: "no-store" }).then(async (r) => {
      const d = await r.json().catch(() => ({}));
      if (!vivo) return;
      if (!r.ok) { setErroCarga(d.erro ?? "Não foi possível abrir a nota. Tente de novo."); return; }
      const a = (notaId ? d.abertura : d) as AberturaAvulsa;
      setDados(a);
      setPendencias(a.pendencias);
      setSerieId(a.series.find((s) => s.padrao)?.id ?? a.series[0]?.id ?? "");
      if (!notaId) return;
      const n = d.nota as EntradaAvulsa & { motivo: string | null; serie: number; numero: number };
      setFalha({ motivo: n.motivo, serie: n.serie, numero: n.numero });
      setPessoa(n.pessoa.id ? `${n.pessoa.tipo}:${n.pessoa.id}` : "");
      setNatureza(n.naturezaNome); setConsumidor(n.consumidorFinal ? "sim" : "nao"); setClassTrib(n.ibscbsClassTrib ?? "");
      setLinhas(n.itens.map((i) => ({ ...i, chave: ++seq.current, aliquotaCreditoSn: i.aliquotaCreditoSn ?? null })));
      setFrete(n.valorFrete || null); setDesconto(n.valorDesconto || null); setInfo(n.informacoesComplementares ?? "");
      setTransporte(transporteDaNota(n.transporte));
      setVerTransporte(!!n.transporte && n.transporte.modalidadeFrete !== 9);
    }).catch(() => { if (vivo) setErroCarga("Sem conexão. Tente de novo."); });
    return () => { vivo = false; };
  }, [url, notaId, tipo, tentativa]);

  const [tipoPessoa, idPessoa] = pessoa ? [pessoa.slice(0, pessoa.indexOf(":")) as "CLIENTE" | "FORNECEDOR", pessoa.slice(pessoa.indexOf(":") + 1)] : [compra ? "FORNECEDOR" as const : "CLIENTE" as const, ""];
  const escolhida = (tipoPessoa === "CLIENTE" ? dados?.clientes : dados?.fornecedores)?.find((p) => p.id === idPessoa);
  const comecos = comecosDoCfop(tipo, dados?.ufEmitente, escolhida?.uf);
  const csts = cstsDaAvulsa(tipo);
  const valores = valoresDaNota(linhas.map((l) => ({ quantidade: l.quantidade ?? 0, valorUnitario: l.valorUnitario ?? 0 })), frete ?? 0, desconto ?? 0);
  const serie = dados?.series.find((s) => s.id === serieId);
  const mudar = (chave: number, v: Partial<Linha>) => setLinhas((ls) => ls.map((l) => (l.chave === chave ? { ...l, ...v } : l)));
  const opcoes = (tipoP: "CLIENTE" | "FORNECEDOR", secao: string | undefined) => ((tipoP === "CLIENTE" ? dados?.clientes : dados?.fornecedores) ?? []).map((p) => ({
    value: `${tipoP}:${p.id}`, label: p.documento ? `${p.nome} · ${formatarDocumento(p.documento)}` : p.nome, busca: p.documento?.replace(/\D/g, "") ?? undefined, secao,
  }));

  async function emitir() {
    const entrada: EntradaAvulsa = {
      tipo, pessoa: { tipo: tipoPessoa, id: idPessoa }, naturezaNome: natureza, consumidorFinal: consumidor === "" ? null : consumidor === "sim",
      ibscbsClassTrib: dados?.pedeIbsCbs ? classTrib : null, serieId: serieId || null,
      itens: linhas.map(({ chave: _, quantidade, valorUnitario, ...l }) => ({ ...l, quantidade: quantidade ?? 0, valorUnitario: valorUnitario ?? 0 })),
      valorFrete: frete ?? 0, valorDesconto: desconto ?? 0, transporte: transporteDoPedido(transporte), informacoesComplementares: info,
    };
    // O que falta escolher aparece na hora; o servidor confere de novo, com os cadastros
    const faltam = errosAvulsa(entrada, { ufEmitente: dados?.ufEmitente, ufPessoa: escolhida?.uf, pedeIbsCbs: !!dados?.pedeIbsCbs });
    setErro("");
    if (faltam.length) { setPendencias([...(dados?.pendencias ?? []), ...faltam.map((texto) => ({ area: "nota" as const, texto }))]); return; }
    setEnviando(true); setPendencias([]);
    try {
      const r = await fetch(url, { method: notaId ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(entrada) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.nota) { setPendencias(d.pendencias ?? []); if (!d.pendencias?.length) setErro(d.erro ?? "Não foi possível emitir. Tente de novo."); return; }
      let nota = d.nota as { id: string; status: string; motivo: string | null };
      // O sandbox responde em segundos: pergunta algumas vezes antes de devolver a tela
      for (let i = 0; i < CONSULTAS && aguardandoNfe(nota.status); i++) {
        await new Promise((ok) => setTimeout(ok, ESPERA_MS));
        const c = await fetch(`/api/fiscal/nfe/${encodeURIComponent(nota.id)}`, { cache: "no-store" }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
        if (c?.nota) nota = c.nota;
      }
      if (nota.status === "CONCLUIDO") toast(`NF-e de ${ROTULO_AVULSA[tipo]} emitida.`);
      else if (aguardandoNfe(nota.status)) toast("Nota enviada. Aguardando a SEFAZ.");
      else toast(`A nota ficou com falha. ${nota.motivo ?? ""}`.trim(), "erro");
      onPronto();
    } catch { setErro("Sem conexão. Confira a lista antes de emitir de novo."); } finally { setEnviando(false); }
  }

  return (
    <Modal aberto onFechar={enviando ? () => {} : onFechar} titulo={falha ? `NF-e de ${ROTULO_AVULSA[tipo]} ${rotuloSerieNf(falha.serie, falha.numero)}` : `Nova NF-e de ${ROTULO_AVULSA[tipo]}`} tamanho="lg">
      <div className="space-y-4" data-nfe-avulsa={tipo}>
        <span className="inline-flex rounded-full bg-atencao-claro text-atencao-texto text-xs font-semibold px-2.5 py-1" data-homologacao>Homologação: sem valor fiscal</span>
        {!dados && erroCarga && <ErroAoCarregar compacto oque="a nota" motivo={erroCarga} onTentar={() => setTentativa((n) => n + 1)} />}
        {!dados && !erroCarga && <p className="text-sm text-ink-muted flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" aria-hidden />Abrindo a nota</p>}
        {dados && (
          <>
            {falha?.motivo && <div role="alert" className="bg-atrasado-claro text-atrasado-texto text-sm rounded-lg px-3 py-2" data-motivo-nfe>{falha.motivo}</div>}
            <FormField label={compra ? "Fornecedor" : "Destinatário"} required valor={pessoa}>
              <BuscaSelect value={pessoa} onChange={setPessoa} rotulo={compra ? "Fornecedor" : "Destinatário"} placeholder="Selecione" atributos={{ "data-campo": "pessoa" }}
                options={compra ? opcoes("FORNECEDOR", undefined) : [...opcoes("CLIENTE", "Clientes"), ...opcoes("FORNECEDOR", "Fornecedores")]} />
            </FormField>
            <div className="grid gap-3 sm:grid-cols-3">
              <FormField label="Natureza da operação" required>
                <Input value={natureza} onChange={(e) => setNatureza(e.target.value)} maxLength={60} data-campo="natureza" />
              </FormField>
              <FormField label="Consumidor final" required>
                <Select value={consumidor} onChange={(e) => setConsumidor(e.target.value as "" | "sim" | "nao")} data-campo="consumidor">
                  <option value="">Selecione</option><option value="sim">Sim</option><option value="nao">Não</option>
                </Select>
              </FormField>
              {falha ? (
                <FormField label="Série" hint="A nota mantém o número."><Input value={rotuloSerieNf(falha.serie, falha.numero)} disabled /></FormField>
              ) : (
                <FormField label="Série" hint={serie ? `Próximo número: ${formatarNumeroNfe(serie.proximoNumero)}` : undefined}>
                  <Select value={serieId} onChange={(e) => setSerieId(e.target.value)} data-campo="serie">
                    {!dados.series.length && <option value="">Nenhuma série ativa</option>}
                    {dados.series.map((s) => <option key={s.id} value={s.id}>Série {formatarSerieNfe(s.serie)}{s.padrao ? " (padrão)" : ""}</option>)}
                  </Select>
                </FormField>
              )}
              {dados.pedeIbsCbs && (
                <FormField label="Classificação do IBS/CBS" required dica="Código de 6 números da classificação tributária (cClassTrib).">
                  <Input value={classTrib} onChange={(e) => setClassTrib(e.target.value.replace(/\D/g, ""))} inputMode="numeric" maxLength={6} data-campo="classtrib" />
                </FormField>
              )}
            </div>

            <section className="space-y-3" data-itens-avulsa>
              <h3 className="text-sm font-semibold text-ink">Produtos</h3>
              {linhas.map((l, i) => (
                <div key={l.chave} className="rounded-lg border border-line p-3 space-y-3" data-item-avulsa={i}>
                  <div className="grid gap-3 grid-cols-2 sm:grid-cols-[1fr_6rem_9rem]">
                    <FormField label="Produto" required className="col-span-2 sm:col-span-1" valor={l.produtoId}>
                      <SeletorCadastro entidade="produtos" semCriar valor={l.produtoId} placeholder="Selecione" onChange={(v) => mudar(l.chave, { produtoId: v })} />
                    </FormField>
                    <FormField label="Quantidade" required><InputNumero valor={l.quantidade} onChange={(v) => mudar(l.chave, { quantidade: v })} data-campo="quantidade" /></FormField>
                    <FormField label="Preço unitário" required><InputDinheiro valor={l.valorUnitario} onChange={(v) => mudar(l.chave, { valorUnitario: v })} data-campo="preco" /></FormField>
                  </div>
                  <div className="grid gap-3 grid-cols-2 sm:grid-cols-[6rem_1fr_1fr_1fr]">
                    <FormField label="CFOP" required hint={`Começa com ${comecos.join(" ou ")}`} dica={i === 0 ? DICA_TRIBUTOS : undefined}>
                      <Input value={l.cfop} onChange={(e) => mudar(l.chave, { cfop: e.target.value.replace(/\D/g, "") })} inputMode="numeric" maxLength={4} className="tabular-nums" data-campo="cfop" />
                    </FormField>
                    <FormField label="CSOSN" required>
                      <Select value={l.csosn} onChange={(e) => mudar(l.chave, { csosn: e.target.value })} data-campo="csosn">
                        <option value="">Selecione</option>
                        {CSOSNS.map((c) => <option key={c.codigo} value={c.codigo}>{c.codigo} – {c.nome}</option>)}
                      </Select>
                    </FormField>
                    {([["cstPis", "CST do PIS"], ["cstCofins", "CST da COFINS"]] as const).map(([k, rotulo]) => (
                      <FormField key={k} label={rotulo} required>
                        <Select value={l[k]} onChange={(e) => mudar(l.chave, { [k]: e.target.value })} data-campo={k}>
                          <option value="">Selecione</option>
                          {csts.map((c) => <option key={c.codigo} value={c.codigo}>{c.codigo} – {c.nome}</option>)}
                        </Select>
                      </FormField>
                    ))}
                    {csosnPedeCredito(l.csosn) && (
                      <FormField label="Crédito do ICMS (%)" required><InputNumero valor={l.aliquotaCreditoSn} onChange={(v) => mudar(l.chave, { aliquotaCreditoSn: v })} data-campo="credito" /></FormField>
                    )}
                  </div>
                  {linhas.length > 1 && (
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {i > 0 && (
                        <Button variant="ghost" size="sm" data-acao="copiar-tributos"
                          onClick={() => mudar(l.chave, { cfop: linhas[0].cfop, csosn: linhas[0].csosn, aliquotaCreditoSn: linhas[0].aliquotaCreditoSn, cstPis: linhas[0].cstPis, cstCofins: linhas[0].cstCofins })}>
                          <CopyCheck className="w-4 h-4" />Copiar CFOP e tributos do item 1
                        </Button>
                      )}
                      <Button variant="ghost" size="sm" onClick={() => setLinhas((ls) => ls.filter((x) => x.chave !== l.chave))} data-acao="tirar-produto"><Trash2 className="w-4 h-4" />Remover</Button>
                    </div>
                  )}
                </div>
              ))}
              <Button variant="outline" size="sm" onClick={() => setLinhas((ls) => [...ls, nova()])} data-acao="mais-produto"><Plus className="w-4 h-4" />Adicionar produto</Button>
            </section>

            <div className="grid gap-3 grid-cols-2">
              <FormField label="Frete"><InputDinheiro valor={frete} onChange={setFrete} data-campo="frete" /></FormField>
              <FormField label="Desconto"><InputDinheiro valor={desconto} onChange={setDesconto} data-campo="desconto" /></FormField>
            </div>
            <TransporteCampos transporte={transporte} onChange={setTransporte} aberto={verTransporte} onAbrir={setVerTransporte} />
            <FormField label="Informações complementares">
              <Textarea rows={2} value={info} onChange={(e) => setInfo(e.target.value)} maxLength={2000} data-campo="informacoes" />
            </FormField>
            <div className="flex items-center justify-between rounded-lg bg-surface-alt px-3 py-2 text-sm">
              <span className="font-semibold text-ink">Total da nota</span>
              <span className="font-semibold text-ink tabular-nums" data-total-avulsa>{formatarMoeda(valores.valorTotal)}</span>
            </div>
            <p className="text-xs text-ink-muted">{NADA_MUDA}</p>
            <ListaPendencias pendencias={pendencias} />
          </>
        )}
        {erro && <div role="alert" className="bg-atrasado-claro text-atrasado-texto text-sm rounded-lg px-3 py-2" data-erro-avulsa>{erro}</div>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onFechar} disabled={enviando}>Cancelar</Button>
          <Button onClick={emitir} loading={enviando} disabled={!dados} data-acao="emitir-avulsa">{falha ? "Enviar de novo" : "Emitir NF-e"}</Button>
        </div>
      </div>
    </Modal>
  );
}
