"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileText, Pencil, Plus, Trash2, X } from "lucide-react";
import { BlocoRecolhido } from "@/components/orcamento/venda-campos";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { EscolherArquivo } from "@/components/ui/escolher-arquivo";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { InputNumero } from "@/components/ui/input-numero";
import { PrimeiraVez } from "@/components/ui/sem-dado";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/avisos";
import { mudaPrazo, mudaValor, MOVIMENTOS, nomeNoTermo, numeroSugerido, oQueFaltaNoContrato, TIPOS_ADITIVO, variacao, type AditivoParaVer, type EquipamentoDoTermo, type Movimento } from "@/lib/contratos/aditivos";
import { hrefAcaoDaFicha } from "@/lib/contratos/acoes-linha";
import { chaveDiaCivil, hojeDiaCivil } from "@/lib/fuso";
import { semAcento } from "@/lib/listagem";
import { formatarData, formatarMoeda } from "@/lib/utils";

interface ContratoDoTermo { id: string; clienteId: string; dataFim: string | null; valorMensal: number | null }

/** Os termos aditivos e as apostilas do contrato público: o que foi assinado, com o antes, o depois e o arquivo. Recolhido */
export function AditivosDoContrato({ contrato, aditivos, noPlano = null, podeEditar, podeRenovar }: { contrato: ContratoDoTermo; aditivos: AditivoParaVer[]; /** Os equipamentos nos planos do contrato; null = sem plano, ou a pessoa não vê PMOC */ noPlano?: string[] | null; podeEditar: boolean; podeRenovar: boolean }) {
  const [aberto, setAberto] = useState<AditivoParaVer | "novo" | null>(null);
  const faltas = oQueFaltaNoContrato(aditivos, contrato, chaveDiaCivil(hojeDiaCivil()), noPlano);
  return (
    <BlocoRecolhido titulo="Termos aditivos e apostilas" dado="aditivos" aberto={faltas.length > 0}
      resumo={aditivos.length ? `${aditivos.length === 1 ? "1 termo" : `${aditivos.length} termos`} · último: ${aditivos[0].numero}` : "Nenhum termo registrado"}>
      <div className="space-y-4" data-aditivos>
        {faltas.map((f) => (
          <p key={f.falta} className="rounded-lg bg-atencao-claro px-3 py-2 text-sm text-atencao-texto" data-falta-no-contrato={f.falta}>
            {f.termo}: {f.falta === "PRAZO" ? "o contrato ainda está com o término anterior." : f.falta === "VALOR" ? "o contrato ainda está com o valor anterior." : "os equipamentos do plano de manutenção ainda são os anteriores."}{" "}
            {f.falta === "EQUIPAMENTOS" ? <a href={`/contratos/${contrato.id}?aba=planos`} className="font-medium text-acento hover:underline">Ver planos</a> : podeEditar && <Link href={hrefAcaoDaFicha(contrato.id, f.falta === "PRAZO" && podeRenovar ? "renovar" : "editar")} className="font-medium text-acento hover:underline">{f.falta === "PRAZO" && podeRenovar ? "Renovar o contrato" : "Editar o contrato"}</Link>}
          </p>
        ))}
        {aditivos.length === 0 ? <PrimeiraVez compacto frase="Nenhum termo registrado." texto="Registre o termo assinado, com o antes, o depois e o arquivo." data-sem-aditivos /> : (
          <ul className="divide-y divide-surface-linha" data-lista-aditivos>
            {aditivos.map((a) => <Termo key={a.id} a={a} contratoId={contrato.id} onEditar={podeEditar ? () => setAberto(a) : null} />)}
          </ul>
        )}
        {podeEditar && <Button variant="secondary" size="sm" onClick={() => setAberto("novo")} data-novo-aditivo><Plus className="h-4 w-4" aria-hidden /> Novo termo</Button>}
      </div>
      {aberto && <GavetaAditivo contrato={contrato} aditivo={aberto === "novo" ? null : aberto} lista={aditivos} onFechar={() => setAberto(null)} />}
    </BlocoRecolhido>
  );
}

const ICONE = "inline-flex min-h-9 min-w-9 items-center justify-center rounded text-ink-muted hover:text-ink max-md:min-h-11 max-md:min-w-11";

function Termo({ a, contratoId, onEditar }: { a: AditivoParaVer; contratoId: string; onEditar: (() => void) | null }) {
  const v = variacao(a);
  const dos = (m: Movimento) => a.equipamentos.filter((e) => e.movimento === m).map((e) => e.nome).join(", ");
  const linhas: [string, string | null][] = [
    ["Término", a.dataFimNova ? `${a.dataFimAnterior ? `${formatarData(a.dataFimAnterior)} → ` : ""}${formatarData(a.dataFimNova)}` : null],
    ["Valor da cobrança", a.valorNovo != null ? `${a.valorAnterior != null ? `${formatarMoeda(a.valorAnterior)} → ` : ""}${formatarMoeda(a.valorNovo)}${v != null ? ` (${v > 0 ? "+" : ""}${v.toLocaleString("pt-BR")}%)` : ""}` : null],
    ["Equipamentos que entraram", dos("ENTROU")], ["Equipamentos que saíram", dos("SAIU")], ["Motivo", a.motivo],
  ];
  return (
    <li className="flex items-start justify-between gap-3 py-3" data-aditivo={a.numero}>
      <div className="min-w-0 space-y-1.5">
        <p className="text-sm text-ink"><span className="font-medium">{a.numero}</span> <span className="text-ink-muted">· {TIPOS_ADITIVO[a.tipo]}</span></p>
        <p className="text-xs text-ink-muted">Vale desde {formatarData(a.valeDesde)}{a.assinadoEm ? ` · assinado em ${formatarData(a.assinadoEm)}` : " · sem data de assinatura"}</p>
        <dl className="space-y-1 text-sm">
          {linhas.filter(([, x]) => x).map(([rotulo, x]) => (
            <div key={rotulo} className="sm:flex sm:gap-2"><dt className="shrink-0 text-ink-muted">{rotulo}</dt><dd className="min-w-0 text-ink break-words">{x}</dd></div>
          ))}
        </dl>
      </div>
      <span className="inline-flex shrink-0 gap-1">
        {a.arquivoNome && <a href={`/api/contratos/${contratoId}/aditivos/${a.id}/arquivo?inline=1`} target="_blank" rel="noopener noreferrer" className={ICONE} title={a.arquivoNome} aria-label={`Ver o arquivo: ${a.numero}`}><FileText className="h-4 w-4" aria-hidden /></a>}
        {onEditar && <button type="button" onClick={onEditar} className={ICONE} aria-label={`Editar: ${a.numero}`} data-editar-aditivo><Pencil className="h-4 w-4" aria-hidden /></button>}
      </span>
    </li>
  );
}

function GavetaAditivo({ contrato, aditivo: a, lista, onFechar }: { contrato: ContratoDoTermo; aditivo: AditivoParaVer | null; lista: AditivoParaVer[]; onFechar: () => void }) {
  const router = useRouter();
  // No termo novo, o antes já vem do contrato; dá para corrigir, porque o termo pode ser registrado depois da mudança
  const inicial = useRef({
    tipo: a?.tipo ?? "", numero: a?.numero ?? "", assinadoEm: a?.assinadoEm ?? "", valeDesde: a?.valeDesde ?? "",
    dataFimAnterior: (a ? a.dataFimAnterior : contrato.dataFim) ?? "", dataFimNova: a?.dataFimNova ?? "",
    valorAnterior: a ? a.valorAnterior : contrato.valorMensal, valorNovo: a?.valorNovo ?? null, motivo: a?.motivo ?? "", equipamentos: a?.equipamentos ?? [],
  });
  const [v, setV] = useState(inicial.current);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const mudar = (x: Partial<typeof v>) => setV((y) => ({ ...y, ...x }));
  /** O número sugerido acompanha o tipo enquanto a pessoa não digitar outro */
  const mudarTipo = (tipo: string) => mudar({ tipo, numero: !v.numero || v.numero === numeroSugerido(v.tipo, lista) ? numeroSugerido(tipo, lista) : v.numero });

  async function enviar(metodo: "POST" | "PUT" | "DELETE", mensagem: string) {
    if (ocupado) return;
    setOcupado(true); setErro(""); setErros({});
    const f = new FormData();
    if (metodo !== "DELETE") {
      for (const [k, x] of Object.entries(v)) f.set(k, k === "equipamentos" ? JSON.stringify(v.equipamentos) : x == null ? "" : String(x));
      if (arquivo) f.set("arquivo", arquivo);
    }
    const r = await fetch(`/api/contratos/${contrato.id}/aditivos${a ? `/${a.id}` : ""}`, { method: metodo, body: metodo === "DELETE" ? undefined : f }).catch(() => null);
    const d = await r?.json().catch(() => null);
    setOcupado(false);
    if (!r) { setErro("Sem conexão: nada foi salvo. Tente de novo."); return; }
    if (!r.ok) { setExcluindo(false); setErros(d?.campos ?? {}); setErro(d?.campos ? "" : d?.erro ?? "Não foi possível salvar. Tente de novo."); return; }
    toast(mensagem);
    onFechar();
    router.refresh();
  }

  return (
    <Drawer aberto onFechar={onFechar} largura="sm:max-w-lg" titulo={a ? a.numero : "Novo termo"} alteracoesNaoSalvas={!!arquivo || JSON.stringify(v) !== JSON.stringify(inicial.current)}
      rodape={(
        <div className="flex w-full items-center gap-2">
          {a && (excluindo
            ? <Button variant="danger" size="sm" onClick={() => enviar("DELETE", "Termo excluído.")} loading={ocupado} data-confirmar-exclusao>Confirmar a exclusão</Button>
            : <Button variant="ghost" size="sm" onClick={() => setExcluindo(true)} data-excluir-aditivo><Trash2 className="h-4 w-4" aria-hidden /> Excluir</Button>)}
          <span className="ml-auto flex gap-2">
            <Button variant="secondary" onClick={onFechar} disabled={ocupado}>Cancelar</Button>
            <Button onClick={() => enviar(a ? "PUT" : "POST", "Termo salvo.")} loading={ocupado && !excluindo} data-salvar-aditivo>Salvar</Button>
          </span>
        </div>
      )}>
      <div className="space-y-4" data-gaveta-aditivo>
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="Tipo" required error={erros.tipo} dica="O termo registra o que foi assinado. O prazo e o valor do contrato mudam em Renovar, Editar e Reajustes.">
            <Select value={v.tipo} onChange={(e) => mudarTipo(e.target.value)} placeholder="Selecione" data-aditivo-tipo>
              {Object.entries(TIPOS_ADITIVO).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </Select>
          </FormField>
          <FormField label="Número" required error={erros.numero}><Input value={v.numero} onChange={(e) => mudar({ numero: e.target.value })} maxLength={80} placeholder="1º Termo Aditivo" data-aditivo-numero /></FormField>
          <FormField label="Assinado em" error={erros.assinadoEm}><InputData value={v.assinadoEm} onChange={(x) => mudar({ assinadoEm: x })} aria-label="Assinado em" /></FormField>
          <FormField label="Vale desde" required error={erros.valeDesde}><InputData value={v.valeDesde} onChange={(x) => mudar({ valeDesde: x })} aria-label="Vale desde" /></FormField>
          {mudaPrazo(v.tipo) && (<>
            <FormField label="Término anterior" error={erros.dataFimAnterior}><InputData value={v.dataFimAnterior} onChange={(x) => mudar({ dataFimAnterior: x })} aria-label="Término anterior" /></FormField>
            <FormField label="Novo término" required error={erros.dataFimNova}><InputData value={v.dataFimNova} onChange={(x) => mudar({ dataFimNova: x })} aria-label="Novo término" /></FormField>
          </>)}
          {mudaValor(v.tipo) && (<>
            <FormField label="Valor anterior (R$)" error={erros.valorAnterior} dica="O valor de cada cobrança do contrato."><InputNumero valor={v.valorAnterior} onChange={(x) => mudar({ valorAnterior: x })} placeholder="0,00" data-aditivo-valor-anterior /></FormField>
            <FormField label="Novo valor (R$)" required error={erros.valorNovo}><InputNumero valor={v.valorNovo} onChange={(x) => mudar({ valorNovo: x })} placeholder="0,00" data-aditivo-valor-novo /></FormField>
          </>)}
        </div>
        <EquipamentosDoTermo clienteId={contrato.clienteId} valor={v.equipamentos} onChange={(equipamentos) => mudar({ equipamentos })} erro={erros.equipamentos} />
        <FormField label="Motivo" error={erros.motivo}><Textarea value={v.motivo} onChange={(e) => mudar({ motivo: e.target.value })} rows={2} maxLength={1000} placeholder="Ex.: inclusão do bloco C" /></FormField>
        <FormField label="Termo assinado (PDF ou foto)" error={erros.arquivo}>
          <EscolherArquivo arquivo={arquivo} onChange={setArquivo} atual={a?.arquivoNome} data-arquivo="aditivo" />
        </FormField>
        {erro && <p role="alert" className="rounded-lg bg-atrasado-claro px-3 py-2 text-sm text-atrasado-texto" data-erro-aditivo>{erro}</p>}
      </div>
    </Drawer>
  );
}

const MAX_NA_BUSCA = 8;

/** O que entrou e o que saiu do contrato: pesquisa nos equipamentos do cliente e marca com um toque */
function EquipamentosDoTermo({ clienteId, valor, onChange, erro }: { clienteId: string; valor: EquipamentoDoTermo[]; onChange: (l: EquipamentoDoTermo[]) => void; erro?: string }) {
  const [todos, setTodos] = useState<{ id: string; nome: string }[]>([]);
  const [busca, setBusca] = useState("");
  useEffect(() => {
    let vale = true;
    fetch(`/api/equipamentos?clienteId=${encodeURIComponent(clienteId)}&resumo=1`).then((r) => (r.ok ? r.json() : [])).then((l) => {
      if (vale && Array.isArray(l)) setTodos(l.map((e: { id: string } & Parameters<typeof nomeNoTermo>[0]) => ({ id: e.id, nome: nomeNoTermo(e) })));
    }).catch(() => {});
    return () => { vale = false; };
  }, [clienteId]);
  const termo = semAcento(busca);
  const achados = termo ? todos.filter((e) => semAcento(e.nome).includes(termo) && !valor.some((x) => x.equipamentoId === e.id)) : [];
  const incluir = (e: { id: string; nome: string }, movimento: Movimento) => { onChange([...valor, { equipamentoId: e.id, nome: e.nome, movimento }]); setBusca(""); };
  if (!todos.length && !valor.length) return null;
  return (
    <FormField label="Equipamentos que entraram ou saíram" error={erro} dica="Fica registrado no termo. O plano de manutenção muda na tela do PMOC.">
      <div className="space-y-2" data-equipamentos-do-termo>
        {valor.map((e) => (
          <p key={e.equipamentoId} className="flex items-center justify-between gap-2 rounded-lg bg-surface-page px-3 py-1 text-sm text-ink" data-equipamento-escolhido={e.movimento}>
            <span className="min-w-0 truncate"><span className="text-ink-muted">{MOVIMENTOS[e.movimento]}: </span>{e.nome}</span>
            <button type="button" className={ICONE} onClick={() => onChange(valor.filter((x) => x !== e))} aria-label={`Tirar ${e.nome}`}><X className="h-4 w-4" aria-hidden /></button>
          </p>
        ))}
        <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar pelo nome ou local" aria-label="Pesquisar equipamento" data-pesquisar-equipamento />
        {termo && (
          <ul className="divide-y divide-surface-linha rounded-lg border border-surface-border">
            {achados.slice(0, MAX_NA_BUSCA).map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-2 px-3 py-1 text-sm" data-equipamento-achado>
                <span className="min-w-0 truncate text-ink">{e.nome}</span>
                <span className="flex shrink-0 gap-1">{(Object.keys(MOVIMENTOS) as Movimento[]).map((m) => <Button key={m} variant="ghost" size="sm" onClick={() => incluir(e, m)} data-marcar={m}>{MOVIMENTOS[m]}</Button>)}</span>
              </li>
            ))}
            {achados.length === 0 && <li className="px-3 py-2 text-sm text-ink-muted">Nenhum equipamento encontrado.</li>}
            {achados.length > MAX_NA_BUSCA && <li className="px-3 py-2 text-xs text-ink-muted">Mais {achados.length - MAX_NA_BUSCA}. Continue digitando para achar.</li>}
          </ul>
        )}
      </div>
    </FormField>
  );
}
