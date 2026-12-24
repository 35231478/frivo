// O dia de quem despacha: remarcar, passar para outro colaborador, cancelar, reabrir, repetir, ligar duas OS, arrastar na
// Linha do tempo, desfazer, ação em lote com permissão parcial e duas pessoas na mesma OS. Mesmo formato das cenas de
// regressao-casos.mjs, com uma diferença: aqui cada conferência olha o que ficou gravado na base, e não só a tela.
// As linhas levam o prefixo G ("gravado"). Os registros são os de despacho-base.mjs, um conjunto por largura.
import { DESPACHANTE, idDe, numeroDe } from "./despacho-base.mjs";

const COMP = 1440;
const rota = (t, nome) => `/ordens/${idDe(t.w, nome)}`;
const a = (t, nome) => `${idDe(t.w, nome)}-a`;
/** "11/02 09:00", no horário de Brasília */
const HORA = "to_char(v.data_agendada at time zone 'UTC' at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI')";
const visita = (t, nome) => t.sql(`select ${HORA}, tec.nome, v.status, coalesce(v.duracao_min, 0), v.sem_horario, coalesce(v.observacao, '') from atividades_os v left join tecnicos tec on tec.id = v.tecnico_id where v.id = '${a(t, nome)}'`)[0];
const situacaoOs = (t, nome) => t.sql(`select status from ordens_servico where id = '${idDe(t.w, nome)}'`)[0][0];
const historico = (t, nome) => t.sql(`select acao || ' ' || coalesce(translate(detalhes, E'\\n|', '  '), '') || ' ' || coalesce(translate(alteracoes::text, E'\\n|', '  '), '') from os_historico where ordem_servico_id = '${idDe(t.w, nome)}' order by criado_em desc`).map((l) => l[0]);
/** O dia da visita mais n, em "dd/mm/aaaa" e em "aaaa-mm-dd" */
const dia = (t, nome, n = 0) => t.sql(`select to_char(d, 'DD/MM/YYYY'), to_char(d, 'YYYY-MM-DD'), to_char(d, 'DD/MM') from (select (v.data_agendada at time zone 'UTC' at time zone 'America/Sao_Paulo')::date + ${n} d from atividades_os v where v.id = '${a(t, nome)}') x`)[0];
/** Espera a base ficar como deveria (a tela responde antes de o registro estar gravado) */
async function gravado(t, ler, esperado, oque) {
  let achado;
  for (const fim = Date.now() + 5000; Date.now() < fim; await t.pg.waitForTimeout(120)) {
    achado = [ler()].flat().map(String).join(" · ");
    if (achado === [esperado].flat().map(String).join(" · ")) return;
  }
  t.igual(achado, esperado, oque);
}
/** O histórico da OS diz o que foi feito; `vezes` pega o registro repetido */
async function noHistorico(t, nome, parte, vezes = 1) {
  await gravado(t, () => historico(t, nome).filter((x) => x.toLowerCase().includes(parte.toLowerCase())).length, vezes, `registros no histórico com "${parte}"`);
}
const abrirEdicao = async (t, nome) => {
  await t.ir(rota(t, nome)); await t.clicar(t.pg.locator("[data-lista-atividades]").getByRole("button", { name: "Editar atividade" }));
  await t.precisa("[data-editar-atividade-pagina]", "Editar atividade");
};
const campo = (t, nome) => t.l(t.pg.getByLabel(nome, { exact: true }));
const preencher = async (t, nome, valor) => { const c = campo(t, nome); await c.fill(valor); await c.press("Tab"); };
const maisOpcoes = async (t, item) => { await t.menu("[data-acoes-topo] [data-acao=menu], [data-cabecalho-os] [data-mais-acoes]"); await t.clicar(`[data-mais-${item}]`); };

/** Arrasta a barra da visita até a hora (e a linha) pedida, com o ponteiro, como a pessoa faz */
async function arrastar(t, nome, hora, tecnico) {
  const barra = t.l(`[data-atividade="${a(t, nome)}"]`); await barra.scrollIntoViewIfNeeded();
  const de = await barra.boundingBox(); const horaDe = visita(t, nome)[0].split(" ")[1];
  const min = (h) => Number(h.split(":")[0]) * 60 + Number(h.split(":")[1]);
  const porMinuto = de.width / Number(visita(t, nome)[3]);
  const linha = tecnico ? await t.l(`[data-linha-tecnico="${tecnico}"]`).boundingBox() : de;
  const x = de.x + 6, y = de.y + de.height / 2;
  await t.pg.mouse.move(x, y); await t.pg.mouse.down();
  await t.pg.mouse.move(x + 12, y, { steps: 3 });
  await t.pg.mouse.move(x + (min(hora) - min(horaDe)) * porMinuto, linha.y + linha.height / 2, { steps: 8 });
  await t.pg.mouse.up(); await t.precisa("[data-confirmar-mover]", "a confirmação do arrastar");
}
const abrirLinha = async (t, nome) => {
  await t.ir(`/linha-do-tempo?dia=${dia(t, nome)[1]}`); await t.precisa(`[data-atividade="${a(t, nome)}"]`, "a visita na Linha do tempo");
  const c = t.pg.locator("input[data-permitir-arrastar], [data-permitir-arrastar] input").first(); if (!(await c.isChecked())) { await c.check(); await t.assentar(); }
};
const idTecnico = (t, nome) => t.sql(`select id from tecnicos where nome = '${nome}'`)[0][0];
const marcar = async (t, ids) => { for (const id of ids) await t.l(`[data-selecao-linha="${id}"]`).check(); await t.assentar(); };

export const CENAS_DESPACHO = [
  { id: "despacho-remarcar", tela: "Editar atividade", confere: [
    ["G1", "Abre a atividade e remarca o dia e a hora: grava os dois, e só eles", async (t) => {
      await abrirEdicao(t, "remarcar"); const d = dia(t, "remarcar", 1);
      await preencher(t, "Data/hora do agendamento — data", d[0]); await preencher(t, "Data/hora do agendamento — hora", "10:30"); await t.clicar("[data-salvar-atividade]");
      await gravado(t, () => visita(t, "remarcar"), [`${d[2]} 10:30`, "Igor Nogueira", "AGENDADA", "60", "f", ""], "a visita");
      t.igual(situacaoOs(t, "remarcar"), "AGENDADA", "a situação da OS");
    }],
    ["G1", "Remarcar aparece uma vez no histórico da OS", async (t) => { await noHistorico(t, "remarcar", "10:30"); }],
    ["G1", "A OS reaberta na tela mostra o horário novo", async (t) => { await t.ir(rota(t, "remarcar")); await t.emOrdem("[data-lista-atividades]", ["Data/hora do agendamento:", dia(t, "remarcar")[2], "10:30"]); }],
  ] },
  { id: "despacho-trocar", tela: "Editar atividade", confere: [
    ["G2", "Abre a atividade e passa para outro colaborador: sai um, entra o outro, no mesmo horário", async (t) => {
      await abrirEdicao(t, "trocar"); const antes = visita(t, "trocar");
      await t.clicar("[data-trocar-responsavel]"); await t.l("[data-busca-quem-executa]").fill("Diego Santana"); await t.clicar(`[data-opcao-colaborador="${idTecnico(t, "Diego Santana")}"]`); await t.clicar("[data-salvar-atividade]");
      await gravado(t, () => visita(t, "trocar"), [antes[0], "Diego Santana", ...antes.slice(2)], "a visita");
      t.igual(t.sql(`select count(*) from atividade_tecnicos where atividade_id = '${a(t, "trocar")}' and tecnico_id = '${idTecnico(t, "Igor Nogueira")}'`)[0][0], "0", "quem saiu ainda na visita");
    }],
    ["G2", "O histórico diz quem saiu e quem entrou", async (t) => { await noHistorico(t, "trocar", "Diego Santana"); }],
  ] },
  { id: "despacho-cancelar", tela: "OS aberta", confere: [
    ["G3", "Abre Cancelar a OS; Voltar não grava nada", async (t) => {
      await t.ir(rota(t, "cancelar")); await maisOpcoes(t, "cancelar"); await t.emOrdem(t.janela(), ["Cancelar a", "Motivo"]);
      await t.clicar(t.janela().getByRole("button", { name: "Voltar" })); t.igual(situacaoOs(t, "cancelar"), "AGENDADA", "a situação depois de Voltar");
    }],
    ["G3", "Abre de novo e cancela com o motivo: a OS fica Cancelada e o motivo fica no histórico, uma vez", async (t) => {
      await maisOpcoes(t, "cancelar"); await t.janela().locator("textarea").fill("Aberta em duplicidade"); const sim = t.janela().getByRole("button", { name: "Sim, cancelar" }); await sim.dblclick().catch(() => {}); await t.assentar();
      await gravado(t, () => situacaoOs(t, "cancelar"), "CANCELADA", "a situação"); await noHistorico(t, "cancelar", "Motivo: Aberta em duplicidade");
    }],
    ["G3", "Na lista de Atividades do dia, a cancelada aparece como Cancelada, e não como Agendada", async (t) => {
      const d = dia(t, "cancelar")[1]; await t.ir(`/atividades?de=${d}&ate=${d}`); await t.precisa(`main :text("${numeroDe(t.w, "repetir").replace("OS-", "")}")`, "a outra OS do dia na lista");
      const linha = (await t.texto("main")).split(numeroDe(t.w, "cancelar"))[1]?.split(/OS-\d/)[0] ?? "";
      t.exige(linha, "a OS cancelada não está na lista"); t.exige(/Cancelada/i.test(linha) && !/Agendada/i.test(linha), `a visita da OS cancelada aparece como: ${linha.replace(/\s+/g, " ").trim().slice(0, 120)}`);
    }],
  ] },
  { id: "despacho-reabrir", tela: "OS aberta", confere: [
    ["G4", "Abre Reabrir na concluída; sem motivo, avisa e não grava", async (t) => {
      await t.ir(rota(t, "reabrir")); await maisOpcoes(t, "reabrir"); await t.precisa("[data-form-reabrir]", "o motivo"); await t.clicar("[data-confirmar-reabrir]");
      await t.precisa("[data-erro-reabrir]", "o aviso do motivo"); t.igual(situacaoOs(t, "reabrir"), "CONCLUIDA", "a situação sem motivo");
    }],
    ["G4", "Reabre com o motivo: a OS e a atividade voltam para Em andamento e o motivo fica gravado", async (t) => {
      await t.l("[data-motivo-reabrir]").fill("Faltou um aparelho"); await t.clicar("[data-confirmar-reabrir]");
      await gravado(t, () => [situacaoOs(t, "reabrir"), visita(t, "reabrir")[2]], ["EM_ANDAMENTO", "EM_ANDAMENTO"], "as situações");
      await noHistorico(t, "reabrir", "Motivo: Faltou um aparelho");
    }],
  ] },
  { id: "despacho-repetir", tela: "Nova OS", confere: [
    ["G5", "Abre Clonar OS com o cliente e a descrição preenchidos", async (t) => {
      await t.ir(rota(t, "repetir")); await maisOpcoes(t, "duplicar"); await t.pg.waitForURL((u) => u.pathname === "/ordens/nova"); await t.assentar();
      await t.emOrdem("main", ["Robô Despacho Condomínio"]);
    }],
    ["G5", "Salvar cria uma OS só, do mesmo cliente e local, e a de origem não muda", async (t) => {
      const antes = JSON.stringify([situacaoOs(t, "repetir"), visita(t, "repetir")]);
      const novas = () => t.sql(`select cliente_id, unidade_id, descricao from ordens_servico where cliente_id = 'regdesp-cli' and id not like 'regdesp-%' and descricao = 'Conferência mensal da casa de máquinas (${t.w}).'`);
      const texto = t.pg.locator("textarea").filter({ visible: true }); const n = await texto.count(); let achou = false;
      for (let i = 0; i < n && !achou; i++) if ((await texto.nth(i).inputValue()).startsWith("Conferência mensal")) { await texto.nth(i).fill(`Conferência mensal da casa de máquinas (${t.w}).`); achou = true; }
      t.exige(achou, "a descrição não veio"); await t.clicar(t.botao("Usar")); await t.assentar();
      await t.l(t.botao("Abrir ordem de serviço")).dblclick(); await gravado(t, () => novas().map((l) => l.join("/")), [`regdesp-cli/regdesp-uni/Conferência mensal da casa de máquinas (${t.w}).`], "as OS novas");
      await t.pg.waitForTimeout(800); t.igual(novas().length, 1, "quantas OS o clique criou"); t.igual(JSON.stringify([situacaoOs(t, "repetir"), visita(t, "repetir")]), antes, "a OS de origem");
    }],
  ] },
  { id: "despacho-ligar", tela: "OS aberta", confere: [
    ["G6", "Abre Vínculos e liga duas OS do mesmo cliente: um vínculo só, com registro nas duas", async (t) => {
      await t.ir(rota(t, "ligar-a")); await t.clicar('[data-aba-os="vinculos"]'); await t.clicar("[data-adicionar-vinculo]"); const n = numeroDe(t.w, "ligar-b");
      await t.l("[data-buscar-os-vinculo] input").fill(n); await t.clicar(`[data-opcao-os-vinculo="${n}"]`);
      await gravado(t, () => t.sql(`select count(*) from os_vinculos where ordem_servico_id = '${idDe(t.w, "ligar-a")}' and vinculada_id = '${idDe(t.w, "ligar-b")}'`)[0][0], "1", "os vínculos");
      await noHistorico(t, "ligar-a", "Vínculo adicionado"); await noHistorico(t, "ligar-b", "Vínculo adicionado");
    }],
    ["G6", "A outra OS mostra o vínculo; remover por ela tira das duas e não mexe nas OS", async (t) => {
      await t.ir(rota(t, "ligar-b")); await t.clicar('[data-aba-os="vinculos"]'); await t.emOrdem("[data-lista-vinculos]", [numeroDe(t.w, "ligar-a").replace("OS-", "")]);
      await t.clicar("[data-remover-vinculo]"); await t.clicar("[data-confirmar-sim]");
      await gravado(t, () => t.sql(`select count(*) from os_vinculos where ordem_servico_id = '${idDe(t.w, "ligar-a")}'`)[0][0], "0", "os vínculos");
      t.igual([situacaoOs(t, "ligar-a"), situacaoOs(t, "ligar-b")], ["AGENDADA", "AGENDADA"], "as OS");
    }],
  ] },
  { id: "despacho-arrastar", tela: "Linha do tempo", confere: [
    ["G7", "Abre a Linha do tempo no dia e arrasta; Cancelar deixa tudo como estava", async (t) => {
      await abrirLinha(t, "arrastar"); const antes = visita(t, "arrastar"); await arrastar(t, "arrastar", "11:00");
      await t.clicar(t.janela().getByRole("button", { name: "Cancelar" })); t.igual(visita(t, "arrastar"), antes, "a visita depois de Cancelar");
    }, COMP],
    ["G7", "Arrastar para outra hora e outro colaborador grava os dois e uma linha no histórico", async (t) => {
      const antes = visita(t, "arrastar"); await arrastar(t, "arrastar", "11:00", idTecnico(t, "Diego Santana")); await t.emOrdem("[data-confirmar-mover]", ["Lucas Pereira, 09:00", "Diego Santana, 11:00"]);
      await t.clicar("[data-confirmar]"); await gravado(t, () => visita(t, "arrastar"), [`${antes[0].split(" ")[0]} 11:00`, "Diego Santana", ...antes.slice(2)], "a visita"); await noHistorico(t, "arrastar", "de Lucas Pereira para Diego Santana");
    }, COMP],
    [["G7", "G8"], "Desfazer o arrastar é levar de volta: a visita fica como era", async (t) => {
      await t.assentar(); await arrastar(t, "arrastar", "09:00", idTecnico(t, "Lucas Pereira")); await t.clicar("[data-confirmar]");
      await gravado(t, () => visita(t, "arrastar").slice(0, 3), [`${dia(t, "arrastar")[2]} 09:00`, "Lucas Pereira", "AGENDADA"], "a visita de volta");
    }, COMP],
    ["G7", "Em cima de outra visita, avisa o conflito antes de gravar", async (t) => {
      await t.assentar(); const antes = visita(t, "arrastar"); await arrastar(t, "arrastar", "15:00"); await t.emOrdem("[data-conflito]", ["Conflito de horário", numeroDe(t.w, "ocupado").replace("OS-", "")]);
      await t.clicar(t.janela().getByRole("button", { name: "Cancelar" })); t.igual(visita(t, "arrastar"), antes, "a visita com conflito");
    }, COMP],
    ["G7", "Se outra pessoa mudou a visita, o arrastar é recusado e a mudança dela fica", async (t) => {
      await t.ir(`/linha-do-tempo?dia=${dia(t, "arrastar")[1]}`); await t.precisa(`[data-atividade="${a(t, "arrastar")}"]`, "a visita"); const [d, , curto] = dia(t, "arrastar");
      const r = await t.pg.evaluate(async (corpo) => { const x = await fetch("/api/linha-do-tempo/mover", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }); return [x.status, (await x.json()).codigo]; },
        { atividadeId: a(t, "arrastar"), de: idTecnico(t, "Lucas Pereira"), para: idTecnico(t, "Lucas Pereira"), dia: d.split("/").reverse().join("-"), hora: "13:00", horaNaTela: "07:00" });
      t.igual(r, ["409", "MUDOU"], "a resposta"); t.igual(visita(t, "arrastar")[0], `${curto} 09:00`, "a visita");
    }],
  ] },
  { id: "despacho-desfazer", tela: "Clientes", confere: [
    ["G8", "Abre Clientes, inativa dois em lote e grava os dois", async (t) => {
      const lojas = [1, 2].map((n) => `regdesp-${t.w}-loja${n}`); await t.ir(`/clientes?busca=${encodeURIComponent(`Robô Despacho Loja ${t.w}`)}`); await marcar(t, lojas);
      await t.clicar(t.celular ? '[data-acao-massa="inativar"]' : t.pg.locator("main").getByRole("button", { name: "Inativar", exact: true })); await t.clicar('[data-acao="confirmar-massa"]'); await t.precisa("[data-resultado-massa]", "o resultado", 8000);
      await gravado(t, () => t.sql(`select count(*) from clientes where id like 'regdesp-${t.w}-loja%' and not ativo`)[0][0], "2", "os inativados");
    }],
    ["G8", "Desfazer volta os dois, e só eles", async (t) => {
      const outros = () => t.sql("select count(*) from clientes where not ativo and id not like 'regdesp-%'")[0][0]; const antes = outros();
      await t.clicar('[data-acao="desfazer-massa"]'); await gravado(t, () => t.sql(`select count(*) from clientes where id like 'regdesp-${t.w}-loja%' and ativo`)[0][0], "2", "os que voltaram"); t.igual(outros(), antes, "os outros inativos");
    }],
  ] },
  { id: "despacho-lote", tela: "Atividades", confere: [
    ["G9", "Abre Atividades com quem edita mas não cancela: remarcar em lote grava as duas que dá e recusa a que já começou, com o motivo", async (t) => {
      const p = await t.pessoa(DESPACHANTE); t.outra = p; const d = dia(t, "lote-1"), novo = dia(t, "lote-1", 3); const ids = ["lote-1", "lote-2", "lote-3"].map((n) => a(t, n)); const terceira = visita(t, "lote-3");
      await p.ir(`/atividades?de=${d[1]}&ate=${d[1]}`); await marcar(p, ids); await p.clicar("[data-lote-remarcar]"); const c = p.l("[data-lote-dia] input"); await c.fill(novo[0]); await c.press("Tab");
      const comMotivo = await p.ha("[data-motivo-remarcar]"); /* entrou com o #2180 */ if (comMotivo) await p.l("[data-motivo-remarcar]").fill("Chuva"); await p.l("[data-lote-avisar] input").uncheck(); await p.clicar("[data-confirmar-lote]"); await p.precisa("[data-resultado-lote]", "o resultado", 8000);
      t.igual([await p.ha('[data-item-lote="ok"]'), await p.ha('[data-item-lote="falha"]')], ["2", "1"], "feitas e recusadas");
      await gravado(t, () => [visita(t, "lote-1")[0], visita(t, "lote-2")[0]], [`${novo[2]} 08:00`, `${novo[2]} 11:00`], "as remarcadas"); t.igual(visita(t, "lote-3"), terceira, "a que já começou"); if (comMotivo) await noHistorico(t, "lote-1", "motivo: Chuva");
    }],
    ["G9", "Sem a permissão de cancelar, a ação não aparece nem no lote nem na OS", async (t) => {
      const p = t.outra; await p.ir(`/ordens?busca=${numeroDe(t.w, "lote-1")}`); await marcar(p, [idDe(t.w, "lote-1")]);
      if (await p.ha("[data-acoes-lote]")) await p.clicar("[data-acoes-lote]"); t.exige(!(await p.ha('[data-acao-massa="inativar"]')), "Cancelar apareceu no lote");
      await p.ir(rota(t, "lote-1")); await p.menu("[data-acoes-topo] [data-acao=menu], [data-cabecalho-os] [data-mais-acoes]"); t.exige(!(await p.ha("[data-mais-cancelar]")), "Cancelar apareceu no Mais opções");
    }],
    ["G9", "Pedido de cancelar em lote sem a permissão é recusado e nada muda", async (t) => {
      const ids = ["lote-1", "lote-2"].map((n) => idDe(t.w, n));
      const r = await t.outra.pg.evaluate(async (ids) => (await fetch("/api/acoes-massa", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ entidade: "ordens", acao: "inativar", ids, motivo: "teste" }) })).status, ids);
      t.igual(r, 403, "a resposta"); t.igual(ids.map((id) => t.sql(`select status from ordens_servico where id = '${id}'`)[0][0]), ["AGENDADA", "AGENDADA"], "as OS");
    }],
  ] },
  { id: "despacho-dupla", tela: "Editar atividade", confere: [
    ["G10", "Abre a mesma atividade em duas pessoas: campos diferentes, as duas gravações ficam", async (t) => {
      const p = await t.pessoa(DESPACHANTE); t.outra = p; await abrirEdicao(t, "dupla"); await abrirEdicao(p, "dupla");
      await campo(p, "Observação da atividade").fill("Levar escada"); await p.clicar("[data-salvar-atividade]"); await gravado(t, () => visita(t, "dupla")[5], "Levar escada", "a observação");
      await campo(t, "Duração estimada").fill("90"); await t.clicar("[data-salvar-atividade]"); await gravado(t, () => [visita(t, "dupla")[3], visita(t, "dupla")[5]], ["90", "Levar escada"], "a duração e a observação");
    }],
    ["G10", "No mesmo campo, a segunda pessoa é avisada antes; Voltar não apaga o que a primeira gravou", async (t) => {
      const p = t.outra; await abrirEdicao(t, "dupla"); await abrirEdicao(p, "dupla");
      await campo(p, "Observação da atividade").fill("Entrar pela garagem"); await p.clicar("[data-salvar-atividade]"); await gravado(t, () => visita(t, "dupla")[5], "Entrar pela garagem", "a observação da primeira");
      await campo(t, "Observação da atividade").fill("Entrar pela portaria"); await t.clicar("[data-salvar-atividade]"); await t.emOrdem("[data-confirmacao]", ["Alterado por", "Dora Despacho"]);
      await t.clicar("[data-confirmar-nao]"); t.igual(visita(t, "dupla")[5], "Entrar pela garagem", "a observação depois de Voltar"); t.igual(await campo(t, "Observação da atividade").inputValue(), "Entrar pela portaria", "o texto digitado");
    }],
    ["G10", "Salvar mesmo assim grava o da segunda, e só esse campo", async (t) => {
      await t.clicar("[data-salvar-atividade]"); await t.clicar("[data-confirmar-sim]");
      await gravado(t, () => [visita(t, "dupla")[1], visita(t, "dupla")[3], visita(t, "dupla")[5]], ["Diego Santana", "90", "Entrar pela portaria"], "a visita");
    }],
  ] },
];
