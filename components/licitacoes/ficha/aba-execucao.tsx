"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Building2, ClipboardList, FilePlus2, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { Select } from "@/components/ui/select";
import { Modal } from "@/components/ui/modal";
import { Dica } from "@/components/ui/dica";
import { StatusPill } from "@/components/ui/status-pill";
import { confirmar, toast } from "@/components/ui/avisos";
import { SelectCadastroRapido } from "@/components/ui/select-cadastro-rapido";
import { CLIENTE } from "@/components/cadastro-rapido/definicoes";
import { Campo } from "@/components/licitacoes/form-licitacao";
import { ProjetoGaveta } from "@/components/projetos/projeto-gaveta";
import { compradorEhOrgaoPublico } from "@/lib/licitacoes/contrato";
import { obraDaLicitacao } from "@/lib/licitacoes/obra";
import { formatarData, formatarMoeda } from "@/lib/utils";
import { SALDO_BAIXO, valorFinalPorRepartir } from "@/lib/licitacoes/planilha";
import { chaveDiaCivil } from "@/lib/fuso";
import type { ItemDaFicha } from "@/lib/licitacoes/ficha-servidor";
import { Bloco, Dado, dinheiro, num, soNumero, type PropsAba } from "@/components/licitacoes/ficha/comum";
import { PrimeiraVez } from "@/components/ui/sem-dado";
import { LinkSePode } from "@/components/ui/link-se-pode";

type ClienteOpcao = { id: string; nome: string; nomeFantasia?: string | null };

/**
 * Licitações › ficha › Execução (só a ganha): o órgão no cadastro de clientes, o contrato, a OS, a ata de registro de
 * preços (validade com aviso), o valor final repartido nas linhas, o saldo de cada linha e os pedidos contra a ata.
 */
export function AbaExecucao({ f, podeEditar, acao, recarregar, podeCriarContrato, podeCriarOS, podeCriarObra, podeEditarCliente }: PropsAba & { podeCriarContrato: boolean; podeCriarOS: boolean; podeCriarObra: boolean; podeEditarCliente: boolean }) {
  const l = f.licitacao;
  const [clientes, setClientes] = useState<ClienteOpcao[]>([]);
  const [carregandoClientes, setCarregandoClientes] = useState(podeEditar);
  const [contratos, setContratos] = useState<{ id: string; numero: string; status: string }[] | null>(null);
  const [obras, setObras] = useState<{ id: string; numero: string; titulo: string }[] | null>(null);
  const [gerandoObra, setGerandoObra] = useState(false);
  const [ata, setAta] = useState({ ataNumero: l.ataNumero ?? "", ataAssinadaEm: l.ataAssinadaEm ?? "", ataValidaAte: l.ataValidaAte ?? "" });
  const [errosAta, setErrosAta] = useState<Record<string, string>>({});
  const [valorFinal, setValorFinal] = useState(l.valorProposta != null ? dinheiro(l.valorProposta) : "");
  const [errosValor, setErrosValor] = useState<Record<string, string>>({});
  const [precoFinal, setPrecoFinal] = useState<{ item: ItemDaFicha; valor: string } | null>(null);
  const [pedido, setPedido] = useState<{ numero: string; data: string; observacao: string; qtd: Record<string, string> } | null>(null);
  const [errosPedido, setErrosPedido] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState<string | null>(null);

  useEffect(() => {
    if (!podeEditar) return;
    fetch("/api/clientes").then((r) => (r.ok ? r.json() : [])).then((d) => setClientes(Array.isArray(d) ? d : [])).catch(() => {}).finally(() => setCarregandoClientes(false));
  }, [podeEditar]);
  useEffect(() => {
    if (!podeEditar || !f.veContratos || !l.clienteId) { setContratos(null); return; }
    fetch(`/api/licitacoes/${l.id}/contratos`).then((r) => (r.ok ? r.json() : null)).then((d) => setContratos(d?.contratos ?? [])).catch(() => setContratos([]));
  }, [podeEditar, f.veContratos, l.id, l.clienteId]);
  useEffect(() => {
    if (!podeEditar || !f.veObras || !l.clienteId) { setObras(null); return; }
    fetch(`/api/licitacoes/${l.id}/obras`).then((r) => (r.ok ? r.json() : null)).then((d) => setObras(d?.obras ?? [])).catch(() => setObras([]));
  }, [podeEditar, f.veObras, l.id, l.clienteId]);

  async function com(chave: string, fazer: () => Promise<unknown>) { setOcupado(chave); await fazer(); setOcupado(null); }
  const descricaoOS = `${l.numero}: ${l.objeto}`.slice(0, 500);
  const temItens = f.itens.length > 0;
  const compradorPublico = compradorEhOrgaoPublico(l.regulamento);
  async function marcarOrgaoPublico() {
    const r = await fetch(`/api/clientes/${l.clienteId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orgaoPublico: true }) }).catch(() => null);
    if (!r?.ok) { toast((await r?.json().catch(() => null))?.erro ?? "Não foi possível marcar. Tente de novo.", "erro"); return; }
    toast("Cliente marcado como órgão público.");
    await recarregar();
  }

  return (
    <div className="space-y-4" data-aba-execucao>
      <Bloco titulo="Cliente, contrato e OS" dado="cliente-contrato">
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo rotulo="Órgão no cadastro de clientes">
            {podeEditar
              ? (
                <SelectCadastroRapido value={l.clienteId ?? ""} opcoes={clientes.map(CLIENTE.opcao)} entidade={CLIENTE.entidade} placeholder="Escolha o cliente"
                  carregando={carregandoClientes} campos={CLIENTE.campos} valoresIniciais={{ ...CLIENTE.valoresIniciais, nome: l.orgao }} campoBusca="nome"
                  permissao={CLIENTE.permissao} linkCadastroCompleto={CLIENTE.link}
                  onChange={(v) => void com("cliente", () => acao({ acao: "cliente", clienteId: v || null }, v ? "Cliente vinculado." : "Cliente solto."))}
                  criar={async (v) => { const c = await CLIENTE.criar(compradorPublico ? { ...v, orgaoPublico: "SIM" } : v); setClientes((x) => [...x, c]); return CLIENTE.opcao(c); }} />
              )
              : <p className="text-sm text-ink">{f.cliente?.nome ?? "—"}</p>}
            {podeEditar && podeEditarCliente && compradorPublico && f.cliente && !f.cliente.orgaoPublico && (
              <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-atencao-texto" data-cliente-nao-publico>
                Não está como órgão público no cadastro.
                <button type="button" className="font-medium text-acento hover:underline disabled:opacity-60" disabled={ocupado === "publico"}
                  onClick={() => void com("publico", marcarOrgaoPublico)} data-marcar-orgao-publico>Marcar</button>
              </p>
            )}
          </Campo>
          {f.veContratos && (
            <Campo rotulo="Contrato">
              {f.contrato
                ? (
                  <div className="flex items-center gap-2 text-sm">
                    <LinkSePode href={`/contratos/${f.contrato.id}`} className="font-medium text-acento hover:underline" data-contrato-vinculado>Contrato {f.contrato.numero}</LinkSePode>
                    {podeEditar && <button type="button" className="text-xs text-ink-muted hover:text-ink" onClick={() => void com("contrato", () => acao({ acao: "contrato", contratoId: null }, "Contrato solto."))}>Soltar</button>}
                  </div>
                )
                : !l.clienteId
                  ? <p className="text-xs text-ink-muted">Escolha o cliente antes.</p>
                  : podeEditar
                    ? (
                      <Select value="" onChange={(e) => e.target.value && void com("contrato", () => acao({ acao: "contrato", contratoId: e.target.value }, "Contrato vinculado."))}
                        placeholder={contratos == null ? "Carregando" : contratos.length ? "Vincular um contrato" : "Nenhum contrato deste cliente"} disabled={!contratos?.length} data-vincular-contrato>
                        {(contratos ?? []).map((c) => <option key={c.id} value={c.id}>{c.numero}</option>)}
                      </Select>
                    )
                    : <p className="text-sm text-ink">—</p>}
            </Campo>
          )}
          {f.veObras && (
            <Campo rotulo="Obra">
              {f.obra
                ? (
                  <div className="flex items-center gap-2 text-sm">
                    <LinkSePode href={`/projetos/${f.obra.id}`} className="font-medium text-acento hover:underline" data-obra-vinculada>Obra {f.obra.numero}</LinkSePode>
                    {podeEditar && <button type="button" className="text-xs text-ink-muted hover:text-ink" onClick={() => void com("obra", () => acao({ acao: "obra", projetoId: null }, "Obra solta."))}>Soltar</button>}
                  </div>
                )
                : !l.clienteId
                  ? <p className="text-xs text-ink-muted">Escolha o cliente antes.</p>
                  : podeEditar
                    ? (
                      <Select value="" onChange={(e) => e.target.value && void com("obra", () => acao({ acao: "obra", projetoId: e.target.value }, "Obra vinculada."))}
                        placeholder={obras == null ? "Carregando" : obras.length ? "Vincular uma obra" : "Nenhuma obra deste cliente"} disabled={!obras?.length} data-vincular-obra>
                        {(obras ?? []).map((o) => <option key={o.id} value={o.id}>{o.numero} · {o.titulo}</option>)}
                      </Select>
                    )
                    : <p className="text-sm text-ink">—</p>}
            </Campo>
          )}
        </div>
        {l.clienteId && (
          <div className="flex flex-wrap gap-2">
            {f.veContratos && podeCriarContrato && !f.contrato && (
              <Link href={`/contratos/novo?licitacaoId=${l.id}&clienteId=${l.clienteId}`} className="inline-flex items-center gap-1.5 rounded-md border border-surface-border bg-white px-3 py-1.5 text-xs font-medium text-acento hover:bg-acento-claro" data-gerar-contrato>
                <FilePlus2 className="w-4 h-4" aria-hidden /> Gerar contrato
              </Link>
            )}
            {f.veObras && podeCriarObra && !f.obra && (
              <button type="button" onClick={() => setGerandoObra(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-surface-border bg-white px-3 py-1.5 text-xs font-medium text-acento hover:bg-acento-claro" data-gerar-obra>
                <Building2 className="w-4 h-4" aria-hidden /> Gerar obra
              </button>
            )}
            {podeCriarOS && (
              <Link href={`/ordens/nova?clienteId=${l.clienteId}&descricao=${encodeURIComponent(descricaoOS)}`} className="inline-flex items-center gap-1.5 rounded-md border border-surface-border bg-white px-3 py-1.5 text-xs font-medium text-acento hover:bg-acento-claro" data-abrir-os>
                <ClipboardList className="w-4 h-4" aria-hidden /> Abrir OS
              </Link>
            )}
          </div>
        )}
        {l.clienteId && ((f.veContratos && !f.contrato) || (f.veObras && !f.obra)) && (
          <p className="text-xs text-ink-muted">Depois de gerar {f.veContratos && !f.contrato ? (f.veObras && !f.obra ? "o contrato ou a obra" : "o contrato") : "a obra"}, vincule aqui.</p>
        )}
        {gerandoObra && l.clienteId && (
          <ProjetoGaveta aberto={gerandoObra} onFechar={() => setGerandoObra(false)} usuarios={f.pessoas}
            inicial={{ ...obraDaLicitacao(l), clienteNome: f.cliente?.nome ?? null }} />
        )}
      </Bloco>

      <Bloco titulo="Ata de registro de preços" dado="ata"
        acoes={<Dica texto="A validade entra nas datas da licitação, com aviso 30 dias antes, no sino e nas Pendências." rotulo="Sobre a validade da ata" />}>
        <div className="grid gap-3 sm:grid-cols-3">
          <Campo rotulo="Número da ata" erro={errosAta.ataNumero}>
            <Input value={ata.ataNumero} onChange={(e) => setAta({ ...ata, ataNumero: e.target.value })} maxLength={60} disabled={!podeEditar} data-campo-ata-numero />
          </Campo>
          <Campo rotulo="Assinada em" erro={errosAta.ataAssinadaEm}>
            <InputData value={ata.ataAssinadaEm} onChange={(v) => setAta({ ...ata, ataAssinadaEm: v })} disabled={!podeEditar} />
          </Campo>
          <Campo rotulo="Válida até" erro={errosAta.ataValidaAte}>
            <InputData value={ata.ataValidaAte} onChange={(v) => setAta({ ...ata, ataValidaAte: v })} disabled={!podeEditar} />
          </Campo>
        </div>
        {l.ataValidaAte && l.ataValidaAte < chaveDiaCivil(new Date()) && <p className="text-xs font-medium text-atrasado-texto" role="alert" data-ata-vencida>Ata vencida em {formatarData(l.ataValidaAte)}: pedidos novos não valem.</p>}
        {podeEditar && (
          <div className="flex justify-end">
            <Button size="sm" variant="secondary" loading={ocupado === "ata"} data-salvar-ata
              onClick={() => void com("ata", async () => { setErrosAta({}); await acao({ acao: "ata", ...ata }, "Ata salva.", { campos: setErrosAta }); })}>
              Salvar ata
            </Button>
          </div>
        )}
      </Bloco>

      <Bloco titulo="Saldo da ata" dado="saldo"
        acoes={podeEditar && temItens ? (
          <Button size="sm" onClick={() => { setErrosPedido({}); setPedido({ numero: "", data: chaveDiaCivil(new Date()), observacao: "", qtd: {} }); }} data-novo-pedido>
            <Plus className="w-4 h-4" aria-hidden /> Novo pedido
          </Button>
        ) : null}>
        {!temItens && <p className="text-sm text-ink-muted">Inclua as linhas na Planilha para controlar o saldo.</p>}
        {temItens && podeEditar && (
          <div className="flex flex-wrap items-end gap-2">
            <Campo rotulo="Valor final da disputa" erro={errosValor.valorFinal}>
              <Input value={valorFinal} onChange={(e) => setValorFinal(soNumero(e.target.value))} inputMode="decimal" placeholder="0,00" className="w-40" data-campo-valor-final />
            </Campo>
            <Button size="sm" variant="outline" loading={ocupado === "valor"} data-aplicar-valor-final
              onClick={() => void com("valor", async () => { setErrosValor({}); await acao({ acao: "ata.valorFinal", valorFinal }, "Preço final repartido nas linhas.", { campos: setErrosValor }); })}>
              Repartir nas linhas
            </Button>
            <Dica texto="Reparte o valor final na proporção da proposta. O preço final de cada linha pode ser ajustado depois." rotulo="Sobre o valor final" />
          </div>
        )}
        {temItens && valorFinalPorRepartir({ etapa: l.etapa, valorProposta: l.valorProposta, totalProposta: f.totais.proposta, itens: f.itens }) && (
          <p className="text-xs font-medium text-atencao-texto" role="alert" data-valor-por-repartir>
            Ganha por {formatarMoeda(l.valorProposta ?? 0)}, e a planilha soma {formatarMoeda(f.totais.proposta)}. Reparta nas linhas para o saldo conferir.
          </p>
        )}
        {temItens && (
          <>
          <ul className="divide-y divide-surface-border sm:hidden" data-cartoes-saldo>
            {f.itens.map((i) => (
              <li key={i.id} className="py-3 text-sm" data-saldo-cartao={i.id}>
                <p className="text-ink line-clamp-2">{i.descricao}</p>
                <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
                  <Dado rotulo="Preço final">
                    {i.precoFinal != null ? formatarMoeda(i.precoFinal) : <span className="text-ink-muted">{i.preco != null ? formatarMoeda(i.preco) : "—"}</span>}
                    {podeEditar && (
                      <button type="button" className="ml-1 rounded p-0.5 align-middle text-ink-muted hover:text-ink" aria-label="Editar preço final"
                        onClick={() => setPrecoFinal({ item: i, valor: dinheiro(i.precoFinal ?? i.preco, 4) })}><Pencil className="w-3.5 h-3.5" aria-hidden /></button>
                    )}
                  </Dado>
                  <Dado rotulo="Registrado">{num(i.quantidade, 3)} {i.unidade ?? ""}</Dado>
                  <Dado rotulo="Pedido">{num(i.consumido, 3)}</Dado>
                  <Dado rotulo="Saldo">
                    {num(i.saldo, 3)}
                    {i.percentualUsado >= SALDO_BAIXO && <StatusPill tom={i.saldo <= 0 ? "atrasado" : "atencao"} tamanho="sm" className="ml-1">{i.saldo <= 0 ? "Esgotado" : "Baixo"}</StatusPill>}
                  </Dado>
                  <Dado rotulo="Valor do saldo">{i.valorSaldo != null ? formatarMoeda(i.valorSaldo) : "—"}</Dado>
                </dl>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto -mx-4 px-4 sm:block">
            <table className="w-full min-w-[40rem] text-sm" data-tabela-saldo>
              <thead>
                <tr className="border-b border-surface-border text-left text-xs text-ink-muted">
                  <th className="py-2 pr-2 font-medium">Item</th>
                  <th className="py-2 pr-2 text-right font-medium">Preço final</th>
                  <th className="py-2 pr-2 text-right font-medium">Registrado</th>
                  <th className="py-2 pr-2 text-right font-medium">Pedido</th>
                  <th className="py-2 pr-2 text-right font-medium">Saldo</th>
                  <th className="py-2 text-right font-medium">Valor do saldo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {f.itens.map((i) => (
                  <tr key={i.id} data-saldo-item={i.id}>
                    <td className="py-2 pr-2"><span className="line-clamp-2">{i.descricao}</span></td>
                    <td className="py-2 pr-2 text-right whitespace-nowrap">
                      {i.precoFinal != null ? formatarMoeda(i.precoFinal) : <span className="text-ink-muted">{i.preco != null ? formatarMoeda(i.preco) : "—"}</span>}
                      {podeEditar && (
                        <button type="button" className="ml-1 rounded p-0.5 align-middle text-ink-muted hover:text-ink" aria-label="Editar preço final"
                          onClick={() => setPrecoFinal({ item: i, valor: dinheiro(i.precoFinal ?? i.preco, 4) })}><Pencil className="w-3.5 h-3.5" aria-hidden /></button>
                      )}
                    </td>
                    <td className="py-2 pr-2 text-right whitespace-nowrap">{num(i.quantidade, 3)} {i.unidade ?? ""}</td>
                    <td className="py-2 pr-2 text-right whitespace-nowrap">{num(i.consumido, 3)}</td>
                    <td className="py-2 pr-2 text-right whitespace-nowrap">
                      {num(i.saldo, 3)}
                      {i.percentualUsado >= SALDO_BAIXO && <StatusPill tom={i.saldo <= 0 ? "atrasado" : "atencao"} tamanho="sm" className="ml-1" data-saldo-baixo>{i.saldo <= 0 ? "Esgotado" : "Baixo"}</StatusPill>}
                    </td>
                    <td className="py-2 text-right whitespace-nowrap">{i.valorSaldo != null ? formatarMoeda(i.valorSaldo) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </Bloco>

      <Bloco titulo="Pedidos" dado="pedidos">
        {!f.pedidos.length
          ? <PrimeiraVez compacto frase="Nenhum pedido contra a ata." data-sem-pedidos />
          : (
            <ul className="divide-y divide-surface-border" data-lista-pedidos>
              {f.pedidos.map((p) => (
                <li key={p.id} className="flex items-start gap-2 py-2 text-sm" data-pedido={p.id}>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-ink">{p.numero} <span className="font-normal text-ink-muted">· {formatarData(p.data)}</span></p>
                    <p className="text-xs text-ink-muted line-clamp-2">{p.itens.map((x) => `${num(x.quantidade, 3)} ${x.unidade ?? ""} ${x.descricao}`.replace(/\s+/g, " ")).join("; ")}</p>
                  </div>
                  <span className="font-medium whitespace-nowrap">{formatarMoeda(p.valor)}</span>
                  {podeEditar && (
                    <button type="button" className="rounded p-1 text-ink-muted hover:text-atrasado-texto" aria-label={`Excluir pedido ${p.numero}`}
                      onClick={async () => { if (await confirmar({ titulo: "Excluir pedido", mensagem: `Excluir o pedido ${p.numero}? O saldo volta para a ata.`, confirmarTexto: "Excluir", perigo: true })) await acao({ acao: "pedido.excluir", alvoId: p.id }, "Pedido excluído."); }}>
                      <Trash2 className="w-4 h-4" aria-hidden />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
      </Bloco>

      <Modal aberto={!!precoFinal} onFechar={() => setPrecoFinal(null)} titulo="Preço final" tamanho="sm">
        {precoFinal && (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void com("preco", async () => { if (await acao({ acao: "item.precoFinal", alvoId: precoFinal.item.id, precoFinal: precoFinal.valor }, "Preço final salvo.")) setPrecoFinal(null); }); }}>
            <p className="text-sm text-ink line-clamp-2">{precoFinal.item.descricao}</p>
            <Campo rotulo="Preço por unidade"><Input value={precoFinal.valor} onChange={(e) => setPrecoFinal({ ...precoFinal, valor: soNumero(e.target.value) })} inputMode="decimal" data-campo-preco-final /></Campo>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setPrecoFinal(null)}>Cancelar</Button>
              <Button type="submit" size="sm" loading={ocupado === "preco"}>Salvar</Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal aberto={!!pedido} onFechar={() => setPedido(null)} titulo="Novo pedido" tamanho="lg">
        {pedido && (
          <form className="space-y-3" data-form-pedido onSubmit={(e) => {
            e.preventDefault();
            void com("pedido", async () => {
              setErrosPedido({});
              const itens = f.itens.map((i) => ({ itemId: i.id, quantidade: pedido.qtd[i.id] ?? "" }));
              const r = await acao({ acao: "pedido.criar", numero: pedido.numero, data: pedido.data, observacao: pedido.observacao, itens }, "Pedido registrado.", { campos: setErrosPedido });
              if (r) setPedido(null);
            });
          }}>
            <div className="grid gap-3 sm:grid-cols-3">
              <Campo rotulo="Número (empenho ou ordem)" erro={errosPedido.numero}><Input value={pedido.numero} onChange={(e) => setPedido({ ...pedido, numero: e.target.value })} maxLength={60} data-campo-pedido-numero /></Campo>
              <Campo rotulo="Data" erro={errosPedido.data}><InputData value={pedido.data} onChange={(v) => setPedido({ ...pedido, data: v })} /></Campo>
              <Campo rotulo="Observação" erro={errosPedido.observacao}><Input value={pedido.observacao} onChange={(e) => setPedido({ ...pedido, observacao: e.target.value })} maxLength={500} placeholder="Opcional" /></Campo>
            </div>
            <ul className="divide-y divide-surface-border rounded-md border border-surface-border">
              {f.itens.map((i) => (
                <li key={i.id} className="flex items-center gap-3 p-2 text-sm">
                  <span className="min-w-0 flex-1"><span className="line-clamp-2">{i.descricao}</span><span className="text-xs text-ink-muted">Saldo {num(i.saldo, 3)} {i.unidade ?? ""}</span></span>
                  <Input value={pedido.qtd[i.id] ?? ""} onChange={(e) => setPedido({ ...pedido, qtd: { ...pedido.qtd, [i.id]: soNumero(e.target.value) } })} inputMode="decimal" placeholder="0" className="w-24"
                    disabled={i.saldo <= 0} aria-label={`Quantidade de ${i.descricao.slice(0, 40)}`} data-qtd-pedido={i.id} />
                </li>
              ))}
            </ul>
            {(errosPedido.itens || errosPedido.geral || Object.keys(errosPedido).some((k) => k.startsWith("item:"))) && (
              <p className="text-sm text-atrasado-texto" role="alert">{errosPedido.itens ?? errosPedido.geral ?? "Passa do saldo."}</p>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setPedido(null)} disabled={ocupado === "pedido"}>Cancelar</Button>
              <Button type="submit" size="sm" loading={ocupado === "pedido"} data-salvar-pedido>Registrar</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
