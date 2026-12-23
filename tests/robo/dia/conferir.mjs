// ROBÔ — UM DIA INTEIRO: compara o que cada técnico registrou com o que o escritório, o cliente e o financeiro veem.
//   DATABASE_URL=… node tests/robo/dia/conferir.mjs <pasta do roteiro>     → <pasta>/conferencia.json e a tabela na tela
// O escritório aprova os materiais e as despesas e fatura cada OS pelas mesmas rotas das telas; o cliente abre o link
// do relatório sem sessão. O banco local só é lido.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { carregarPlaywright } from "../../e2e/ambiente.mjs";
import { chamar, entrarNaApi } from "../api.mjs";
import { exigirBancoDeTeste } from "../seguranca.mjs";
import { toqueDeFoto } from "./celular.mjs";

exigirBancoDeTeste(process.env.DATABASE_URL);
const pasta = process.argv[2], base = "http://localhost:3399";
const d = JSON.parse(fs.readFileSync(path.join(pasta, "dia-feito.json"), "utf8"));
const sql = (q) => JSON.parse(execFileSync("psql", [process.env.DATABASE_URL, "-Atc", `select coalesce(json_agg(x),'[]') from (${q}) x`], { maxBuffer: 1 << 28 }).toString());
const lista = (l) => l.map((x) => `'${x}'`).join(",");
const pw = await carregarPlaywright();
const admin = await entrarNaApi(pw.request, base, "marina@polarclima.exemplo");
const cliente = await pw.request.newContext({ baseURL: base });
const problemas = [], linhas = [];
const toques = Object.entries(d.toques).flatMap(([quem, l]) => l.map((t) => ({ ...t, quem })));
const estimar = (ts) => ts.reduce((s, t) => s + (toqueDeFoto(t) ? 4 : 2.5), 0); // segundos por toque, para o tempo de quem usa

const osDb = sql(`select o.id, o.numero, o.status, (select count(*) from os_itens_orcamento i where i.ordem_servico_id=o.id) itens, (select sum(valor_total) from os_itens_orcamento i where i.ordem_servico_id=o.id) previsto from ordens_servico o where o.id in (${lista(d.os.map((o) => o.os))})`);
await chamar(admin, "POST", "/api/materiais/conferencia", { osIds: d.os.map((o) => o.os) });
const pend = sql(`select id from despesas_campo where status='PENDENTE' and ordem_servico_id in (${lista(d.os.map((o) => o.os))})`).map((x) => x.id);
if (pend.length) { const r = await chamar(admin, "POST", "/api/despesas-campo/lote", { ids: pend, acao: "aprovar" }); if (r.status >= 300) problemas.push(`despesas: ${r.status} ${r.corpo.slice(0, 150)}`); }

for (const o of [...d.os].sort((a, b) => a.n - b.n)) {
  const f = d.feito[o.n] ?? { equipamentos: {}, material: [], despesas: [], pausas: [], tecnicos: [] };
  const erro = (t) => problemas.push(`OS ${o.n} (${o.numero}): ${t}`);
  const as = sql(`select id,status,tecnico_id,concluida_em,iniciada_em,recado_proxima from atividades_os where ordem_servico_id='${o.os}' order by criado_em`);
  const ids = lista(as.map((a) => a.id));
  const fotos = sql(`select equipamento_id e, momento, item_id, client_id, sha256, criado_por_id from fotos_atendimento where atividade_id in (${ids})`);
  const resp = sql(`select equipamento_id e, count(*)::int n, count(distinct item_id)::int d from checklist_respostas where atividade_id in (${ids}) group by 1`);
  const eqs = sql(`select equipamento_id e, feito, feito_por_id from atividade_equipamentos where atividade_id in (${ids})`);
  const mat = sql(`select descricao, quantidade::float q from atividade_materiais where ordem_servico_id='${o.os}' and removido_em is null`);
  const pausas = sql(`select motivo, nao_concluida, inicio, fim from atividade_pausas where atividade_id in (${ids}) order by inicio`);
  const desp = sql(`select valor::float v, status, (select count(*)::int from despesas_campo_fotos x where x.despesa_id=dc.id) fotos from despesas_campo dc where ordem_servico_id='${o.os}'`);
  const aceite = sql(`select situacao, nome, avaliacao, assinatura is not null ass, observacao, token from os_aceites where ordem_servico_id='${o.os}'`)[0] ?? null;

  // 1. o técnico × o escritório
  const meus = toques.filter((t) => t.os === o.n);
  // No iPhone simulado (sem câmera ao vivo), o botão da tela já chama a câmera do celular: um toque, uma foto
  const direta = (t) => /^(Câmera: fotos|Foto \(pedida\)|Antes$|Depois$)/.test(t.r) && !/^(Fotografar|Usar câmera|Fechar a câmera)/.test(toques[toques.indexOf(t) + 1]?.r ?? "");
  const tiradas = {}; for (const t of meus) if ((/^(Fotografar|Usar câmera do celular)/.test(t.r) || direta(t)) && t.e && !/cupom/i.test(t.r + t.d)) tiradas[t.e] = (tiradas[t.e] ?? 0) + 1;
  const feitos = Object.keys(f.equipamentos);
  for (const e of new Set([...feitos, ...Object.keys(tiradas)])) {
    const n = fotos.filter((x) => x.e === e).length, i = o.eqs.indexOf(e) + 1;
    if ((tiradas[e] ?? 0) !== n) erro(`equipamento ${i}: ${tiradas[e] ?? 0} foto(s) tirada(s), ${n} no escritório`);
    const r = resp.find((x) => x.e === e);
    if (feitos.includes(e) && !r && o.tipo !== "Vistoria") erro(`equipamento ${i}: sem respostas do checklist no escritório`);
    if (r && r.n !== r.d) erro(`equipamento ${i}: resposta em dobro`);
    if (feitos.includes(e) && !eqs.some((x) => x.e === e && x.feito)) erro(`equipamento ${i}: feito no app, não no escritório`);
  }
  const envio = fotos.map((x) => x.client_id).filter(Boolean);
  if (new Set(envio).size !== envio.length) erro("foto em dobro");
  const respostas = resp.reduce((s, x) => s + x.n, 0);
  const esperadoMat = f.material.length;
  if (mat.length < esperadoMat) erro(`material lançado no app não está no escritório (${mat.length} de ${esperadoMat})`);
  if (desp.length !== f.despesas.length) erro(`despesas: ${f.despesas.length} no app, ${desp.length} no escritório`);
  if (desp.some((x) => !x.fotos)) erro("despesa sem o cupom");
  if (pausas.length !== f.pausas.length) erro(`pausas: ${f.pausas.length} no app, ${pausas.length} no escritório`);
  const os = osDb.find((x) => x.id === o.os) ?? sql(`select id,numero,status from ordens_servico where id='${o.os}'`)[0];
  if (f.concluida && os.status !== "CONCLUIDA") erro(`concluída no app, "${os.status}" no escritório`);
  if (f.assinatura === "sim" && !(aceite?.situacao === "CONFIRMADO" && aceite.ass)) erro("a assinatura não chegou ao escritório");
  if (f.assinatura === "recusada" && !/não assinou/i.test(JSON.stringify(aceite) + JSON.stringify(sql(`select detalhes, acao from os_historico where ordem_servico_id='${o.os}'`)))) erro("a recusa da assinatura não aparece no escritório");

  // 2. o cliente, sem sessão, no link do relatório
  let cli = null;
  if (f.concluida) {
    const rel = (await chamar(admin, "GET", `/api/ordens/${o.os}/relatorios`)).json;
    const l = Array.isArray(rel) ? rel : rel?.relatorios ?? [];
    const token = (l.find((x) => x.escopo === "GERAL") ?? l[0])?.tokenPublico;
    if (!token) erro("sem link do relatório");
    else {
      const r = await chamar(cliente, "GET", `/relatorio/os/${token}`);
      const h = r.corpo.replace(/<script[\s\S]*?<\/script>/g, "");
      const refs = new Map([...h.matchAll(/(?:src|href)="([^"]*\/foto\/([^"?]+)\?[^"]*)"/g)].map((m) => [m[2], m[1].replace(/&amp;/g, "&")]));
      const noTexto = o.eqs.filter((_, i) => true).length;
      const texto = h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
      const salas = new Set([...texto.matchAll(/Sala (\d\d)/g)].map((m) => m[1])).size;
      cli = { status: r.status, fotos: refs.size, salas, assinado: /Confirmado|Assinad|Recebido por/i.test(texto) };
      fs.mkdirSync(path.join(pasta, "relatorios"), { recursive: true }); fs.writeFileSync(path.join(pasta, "relatorios", `${o.n}.html`), r.corpo);
      if (r.status !== 200) erro(`o relatório do cliente respondeu ${r.status}`);
      else {
        if (salas < noTexto) erro(`relatório do cliente: ${salas} de ${noTexto} equipamentos`);
        if (refs.size !== fotos.length) erro(`relatório do cliente: ${refs.size} fotos, o escritório tem ${fotos.length}`);
        for (const u of [...refs.values()].slice(0, 2)) { const ft = await chamar(cliente, "GET", u); if (ft.status !== 200) erro(`a foto do relatório respondeu ${ft.status}`); }
        if (!texto.includes(o.numero)) erro("o relatório do cliente não mostra o número da OS");
      }
    }
  }
  // 3. o financeiro: fatura e conta a receber; 4. a comissão
  let fin = null;
  if (f.concluida) {
    const r = await chamar(admin, "POST", `/api/ordens/${o.os}/faturar`, {});
    if (r.status >= 300) { fin = { erro: `${r.status} ${(r.json?.erro ?? r.corpo).slice(0, 140)}` }; if (o.n !== 27) erro(`faturar: ${fin.erro}`); }
    else {
      const m = sql(`select valor_liquido::float v, (select sum(valor)::float from contas_receber c where c.medicao_id=m.id) cr, (select count(*)::int from contas_receber c where c.medicao_id=m.id) n from medicoes m where id='${r.json.id}'`)[0];
      fin = { fatura: m.v, conta: m.cr, contas: m.n };
      if (m.v !== m.cr) erro(`fatura de ${m.v} e conta a receber de ${m.cr}`);
      const de = await chamar(admin, "POST", `/api/ordens/${o.os}/faturar`, {}); if (de.json?.id !== r.json.id) erro("faturar de novo criou outra fatura");
    }
  }
  const com = sql(`select beneficiario_nome quem, equipamento_id e, valor::float v from comissoes where ordem_servico_id='${o.os}'`);
  const soma = Math.round(com.reduce((s, x) => s + x.v, 0) * 100) / 100;
  if (f.concluida && soma !== 15 * o.qtd) erro(`comissão de R$ ${soma}, esperado R$ ${15 * o.qtd} (${o.qtd} equipamento(s) a R$ 15)`);
  const semFoto = meus.filter((t) => !toqueDeFoto(t));
  let telas = 0, ult = ""; for (const t of meus) { const k = t.u + "|" + t.d; if (k !== ult) { telas++; ult = k; } }
  linhas.push({ n: o.n, os: o.numero, tipo: o.tipo, qtd: o.qtd, quem: f.tecnicos.join(" e "), toques: meus.length, semFoto: semFoto.length, fotosToques: meus.length - semFoto.length, telas, segundos: Math.round(estimar(meus)), robo: Math.round((d.tempos[o.n] ?? 0) / 1000),
    app: { fotos: Object.values(tiradas).reduce((a, b) => a + b, 0), feitos: feitos.length }, escritorio: { status: os.status, fotos: fotos.length, feitos: eqs.filter((x) => x.feito).length, respostas, materiais: mat, pausas: pausas.length, despesas: desp, aceite: aceite && { situacao: aceite.situacao, nome: aceite.nome, obs: aceite.observacao }, inicio: as.at(-1)?.iniciada_em, fim: as.at(-1)?.concluida_em, visitas: as.length },
    cliente: cli, financeiro: fin, comissao: { soma, pessoas: [...new Set(com.map((x) => x.quem.split(" ")[0]))] } });
}
fs.writeFileSync(path.join(pasta, "conferencia.json"), JSON.stringify({ linhas, problemas }, null, 1));
for (const l of linhas) console.log([l.n, l.os, l.tipo, l.qtd, l.quem, `toques ${l.toques} (${l.semFoto} sem foto)`, `telas ${l.telas}`, `${l.segundos}s`, l.escritorio.status, `fotos ${l.app.fotos}/${l.escritorio.fotos}/${l.cliente?.fotos ?? "-"}`, `mat ${l.escritorio.materiais.map((m) => m.q).join("+") || 0}`, l.escritorio.aceite?.situacao ?? "-", l.cliente ? `cliente ${l.cliente.status}, ${l.cliente.salas} equip.` : "-", `R$ ${l.financeiro?.conta ?? l.financeiro?.erro ?? "-"}`, `com ${l.comissao.soma} ${l.comissao.pessoas.join("/")}`].join(" · "));
console.log(`\n${problemas.length} diferença(s):`); for (const p of problemas) console.log("- " + p);
await admin.dispose(); await cliente.dispose();
