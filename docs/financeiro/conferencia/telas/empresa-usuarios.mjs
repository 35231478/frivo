// Configurações, Dados da empresa e Usuários. Usuários pendentes da semente c.ts; nada do que é digitado aqui é salvo.
const EMP = "/configuracoes?aba=empresa&secao=empresa", USU = "/configuracoes?aba=pessoas&secao=usuarios";
const janelaDe = (t) => t.achar("[role=dialog]").last();
const cartaoUsuario = (t, nome) => t.achar("[data-cadastro=usuarios] li, [data-cadastro=usuarios] article, [data-cartao]").filter({ has: t.pg.locator("[data-login-usuario]", { hasText: nome }) }).last();
const dentroUsuarios = async (t) => { await t.achar("[data-login-usuario]").first().waitFor({ timeout: 10_000 }); };
const campo = (t, rotulo) => t.achar("[data-form-empresa]").first().getByLabel(rotulo, { exact: false }).first();
const editarUsuario = async (t, nome) => { await dentroUsuarios(t); await t.clicar("[data-editar-usuario]", nome); await t.pronta(500); };
/** O mesmo CNPJ com os dígitos verificadores certos */
const comDigitos = (cnpj) => {
  const d = [...cnpj.replace(/\D/g, "").slice(0, 12)].map(Number);
  for (let i = 0; i < 2; i++) { const r = [...d].reverse().reduce((a, x, k) => a + x * (2 + (k % 8)), 0) % 11; d.push(r < 2 ? 0 : 11 - r); }
  return d.join("").replace(/(..)(...)(...)(....)(..)/, "$1.$2.$3/$4-$5");
};
/** Uma logo de 1 por 1: só para abrir o recorte */
const LOGO = { name: "robo-logo.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") };

export default [{
  id: "gaveta-configuracoes", nome: "Configurações", rota: "/financeiro",
  retrato: { menus: [["Menu da pessoa", "[data-acao=menu-pessoa]"]], cliques: [["Configurações", "[data-acao=configuracoes-topo]"]], celular: { cliques: [] } },
  linhas: {
    297: { confere: "Configurações no alto à direita, embaixo do nome da empresa, em qualquer tela", rota: null, faz: async (t) => {
      for (const r of ["/financeiro", "/orcamentos", "/estoque"]) { await t.ir(r); const e = await t.caixa("[data-empresa-topo] > span"), b = await t.caixa("[data-acao=configuracoes-topo]"); t.certo(b.y >= e.y + e.height - 4 && b.x > 720 && b.y < 70, `em ${r}, o link não fica embaixo do nome da empresa`); }
      t.certo(/^Configurações( e plano)?$/.test(await t.texto("[data-acao=configuracoes-topo]")), "texto do link"); await t.clicar("[data-acao=configuracoes-topo]"); t.certo(/^Configurações/.test(await t.janela()), "o link não abre a gaveta");
    } },
    298: { confere: "Gaveta à direita com os links em três blocos; Mais configurações troca a lista na mesma gaveta", faz: async (t) => {
      const url = t.rota(); await t.clicar("[data-acao=configuracoes-topo]"); const g = await janelaDe(t).boundingBox(); t.certo(g.x > 700 && g.x + g.width >= 1438, "a gaveta não abre à direita"); t.igual(await t.quantos("[data-bloco-gaveta-config]"), 3, "blocos");
      await t.clicar("[data-mais-configuracoes]"); t.igual(await t.janela(), "Mais configurações", "título"); t.certo(await t.quantos("[data-grupo-gaveta-config]") > 2 && t.rota() === url, "a lista não troca na mesma gaveta"); await t.clicar("[data-voltar-gaveta-config]"); t.igual(await t.quantos("[data-bloco-gaveta-config]"), 3, "blocos depois de Voltar"); t.certo(await t.ha("main h1", "Painel financeiro"), "a tela de trás sumiu");
    } },
    299: { confere: "Importar dados reúne o caminho de todas as planilhas", faz: async (t) => {
      await t.clicar("[data-acao=configuracoes-topo]"); await t.clicar("[data-mais-configuracoes]"); await t.clicar("[data-item-gaveta-config]", /^\s*Importar dados\s*$/); await t.pg.waitForTimeout(600); await t.pronta(500);
      const s = await t.texto("body"); for (const x of ["Clientes", "Produtos", "Receitas", "Contratos"]) t.certo(new RegExp(x, "i").test(s.split("Importar dados").slice(1).join(" ")), `falta ${x} em Importar dados`);
    } },
    300: { confere: "Não há Limpar dados", decisao: "apagaria lançamentos sem volta (a confirmar com o Edione)", faz: async (t) => { await t.clicar("[data-acao=configuracoes-topo]"); await t.clicar("[data-mais-configuracoes]"); await t.semTexto(/Limpar (dados|CA)/i, janelaDe(t)); } },
  },
}, {
  id: "dados-da-empresa", nome: "Dados da empresa", rota: EMP,
  // a atividade e a cidade chegam depois da página
  retrato: { antes: (t) => t.achar("[data-form-empresa] button", "Goiânia").first().waitFor({ timeout: 20000 }).then(() => t.pronta(300)), cliques: [["Índice: Endereço", "[data-indice-empresa] button", "Endereço"]], celular: { cliques: [["Índice: Endereço", "[data-indice-empresa] button", "Endereço"]] } },
  linhas: {
    301: { confere: "Consultar ao lado do CNPJ traz os dados da empresa", faz: async (t) => {
      const [c, b] = [await campo(t, "CNPJ").boundingBox(), await t.caixa("[data-buscar-cnpj]")]; t.certo(b.x >= c.x + c.width && Math.abs(b.y + b.height / 2 - c.y - c.height / 2) < 6, "o botão não fica ao lado do CNPJ"); t.igual(await t.texto("[data-buscar-cnpj]"), "Consultar", "botão");
      // O CNPJ da empresa de mentira tem dígito inválido, e a consulta sai para a Receita: a página chega com um CNPJ de dígito certo e a resposta é de mentira
      const lido = await campo(t, "CNPJ").inputValue(); let pediu = ""; await t.pg.route(/\/configuracoes\?/, async (r) => { const x = await r.fetch(); return r.fulfill({ response: x, body: (await x.text()).replaceAll(lido, comDigitos(lido)) }); });
      await t.pg.route(/\/api\/cnpj\//, (r) => { pediu = r.request().url(); return r.fulfill({ json: { nome: "EMPRESA LIDA DO ROBO LTDA", cnae: "4322302", dataAbertura: "2011-05-10", email: "", telefone: "" } }); });
      await t.ir(EMP); await t.clicar("[data-buscar-cnpj]"); await t.pg.waitForTimeout(500); t.certo(pediu, "o botão não consulta nada"); t.certo(/lida do robo/i.test(await campo(t, "Razão social").inputValue()), "a consulta não preenche a razão social");
      await t.pg.unrouteAll({ behavior: "ignoreErrors" });
    } },
    302: { confere: "Só CNPJ na tela", decisao: "o CNPJ continua obrigatório, sem Pessoa física (a confirmar com o Edione)", faz: async (t) => { await t.semTexto(/Tipo de pessoa|Pessoa física/i, "[data-form-empresa]"); await t.temTexto("CNPJ", "[data-form-empresa]"); } },
    303: { confere: "Regime de tributação na mesma tela, com Optante MEI ao lado", faz: async (t) => {
      await t.temTexto("Regime de tributação", "[data-form-empresa]"); t.certo(await t.quantos("[data-regime-tributario] select, [data-regime-tributario] button"), "o regime é só para leitura"); const mei = t.achar("[data-form-empresa] label", /MEI/).first(); t.certo(await mei.count(), "falta a caixa Optante MEI");
      const c = mei.locator("input[type=checkbox]"), antes = await c.isChecked(); await mei.click(); t.certo((await c.isChecked()) !== antes, "a caixa não marca"); await mei.click();
    } },
    304: { confere: "Data de fundação, e Produto e Serviço em Minha empresa vende, que mostram as inscrições", faz: async (t) => {
      const f = "[data-form-empresa]"; await t.temTexto("Data de fundação", f); await t.temTexto("Minha empresa vende", f); t.igual(await t.textos("[data-empresa-vende] label"), ["Produto", "Serviço"], "caixas");
      for (const [k, r] of [["vendeProduto", "Inscrição estadual"], ["vendeServico", "Inscrição municipal"]]) { const c = t.achar(`[data-vende=${k}]`).first(); await c.check(); await t.temTexto(r, f); await c.uncheck(); await t.semTexto(new RegExp(`${r}(?! Editar)`), "[data-form-empresa] fieldset"); await c.check(); }
    } },
    305: { confere: "CNAE em lista, com busca por código ou por nome da atividade", faz: async (t) => {
      const c = t.achar("[data-campo=cnae-principal]:not(input)").first(); t.certo(await c.waitFor({ timeout: 15_000 }).then(() => 1, () => 0), "o CNAE é um campo de texto, não uma lista");
      await c.click(); await t.pg.keyboard.type("ar condicionado"); await t.pg.waitForTimeout(400); const n = await t.textos("[data-lista-busca] [role=option]"); t.certo(n.length > 0 && n.every((x) => /\d{4}-\d\/\d{2}/.test(x) && /ar.condicionado/i.test(x)), `por nome: ${n.slice(0, 2)}`);
      await t.achar("[data-campo-busca]").first().fill("4322"); await t.pg.waitForTimeout(400); t.certo((await t.textos("[data-lista-busca] [role=option]")).some((x) => /^4322/.test(x)), "não acha pelo código");
    } },
    306: { confere: "Caixa Isenta de inscrição estadual, que trava o campo", faz: async (t) => {
      await t.achar("[data-vende=vendeProduto]").first().check(); const c = t.achar("[data-ie-isenta]").first(), i = t.achar("div:has(> label [data-ie-isenta]) input:not([type=checkbox])").first(); await c.check(); t.certo(await i.isDisabled(), "o campo continua aberto"); await c.uncheck(); t.certo(await i.isEnabled(), "desmarcar não devolve o campo");
    } },
    307: { confere: "Rodapé preso com Cancelar à esquerda e Salvar à direita; índice ao lado do formulário", faz: async (t) => {
      const r = "[data-rodape-empresa]"; for (const y of [0, 500]) { await t.rolar(y); t.certo(await t.aVista("[data-salvar-empresa]"), `o rodapé some com a tela rolada em ${y}`); t.certo(await t.aVista("[data-indice-empresa] button", "Dados da empresa"), `o índice some com a tela rolada em ${y}`); }
      const [c, s, k, i, f] = [await t.caixa("[data-cancelar-empresa]"), await t.caixa("[data-salvar-empresa]"), await t.caixa(r), await t.caixa("[data-indice-empresa]"), await t.caixa("[data-form-empresa] fieldset")];
      t.certo(c.x < k.x + 60 && s.x + s.width > k.x + k.width - 60, "Cancelar à esquerda e Salvar à direita"); t.certo(i.x + i.width <= f.x + 4, "o índice não fica ao lado do formulário"); t.ordem(await t.textos("[data-indice-empresa] button"), ["Dados da empresa", /^Endereço/], "índice");
      const n = campo(t, "Nome fantasia"), antes = await n.inputValue(); await n.fill("Troca do robô"); await t.clicar("[data-cancelar-empresa]"); t.igual(await n.inputValue(), antes, "Cancelar desfaz a mudança");
    } },
    308: { confere: "Enviar a logo abre a janela para recortar e posicionar, com Cancelar e Salvar", faz: async (t) => {
      await t.pg.locator("[data-form-empresa] input[type=file]").first().setInputFiles(LOGO); await t.achar("[data-recortar-logo]").first().waitFor(); t.igual(await t.janela(), "Recortar a logo", "janela"); await t.achar("[data-quadro-logo]").first().waitFor(); t.certo(await t.ha("[data-zoom-logo]"), "não dá para aproximar");
      const [c, s] = [await t.caixa("[data-recortar-logo] button", /^\s*Cancelar\s*$/), await t.caixa("[data-salvar-logo]")]; t.certo(c.x < s.x, "Cancelar à esquerda e Salvar à direita"); await t.clicar("[data-recortar-logo] button", /^\s*Cancelar\s*$/); t.certo(!(await t.ha("[data-recortar-logo]")), "Cancelar não fecha o recorte");
    } },
  },
}, {
  id: "usuarios", nome: "Usuários", rota: USU,
  retrato: { antes: dentroUsuarios, cliques: [["Novo usuário", "[data-acao=novo-cadastro]"], ["Editar usuário", "[data-editar-usuario]", "Bianca Prado"]], celular: {} },
  linhas: {
    309: { confere: "Cartões agrupados por perfil, com Tipo de usuário, Login e Pendente", faz: async (t) => {
      await dentroUsuarios(t); t.igual(await t.quantos("[data-cadastro=usuarios] table"), 0, "tabelas"); const s = await t.texto("[data-cadastro=usuarios]"); t.ordem(s.split(/(?=Administrador)/).slice(0, 1).concat(s).slice(-1).join(" ").match(/Administrador|Tipo de usuário|Login/g) ?? [], ["Administrador", "Tipo de usuário", "Login"], "cartões");
      const b = cartaoUsuario(t, "bianca@"); t.igual(await b.locator("[data-usuario-pendente]").count(), 1, "Pendente em quem não aceitou"); t.igual(await cartaoUsuario(t, "marina@").locator("[data-usuario-pendente]").count(), 0, "Pendente em quem já entrou");
      const grupos = await t.textos("[data-cadastro=usuarios] h2, [data-cadastro=usuarios] h3"); t.certo(grupos.some((g) => /^Administrador/.test(g)) && grupos.length > 1, `grupos: ${grupos.join(", ")}`);
    } },
    310: { confere: "Excluir em cada usuário, com confirmação", faz: async (t) => {
      await dentroUsuarios(t); const c = cartaoUsuario(t, "otavio@"), b = c.locator("button[aria-label^=Excluir], button[title^=Excluir]").first(); t.certo(await c.count(), "não achei o cartão do usuário");
      if (await b.count()) await b.click(); else { t.certo((await t.menu(c.locator("button[aria-haspopup=menu]"))).includes("Excluir"), "o cartão não tem Excluir, nem no ⋮"); await t.clicar("[role=menuitem]", "Excluir"); } const j = t.pg.locator("[role=dialog], [role=alertdialog]").filter({ hasText: "Excluir o usuário?" }).last();
      t.certo(await j.waitFor({ timeout: 6000 }).then(() => 1, () => 0), `Excluir não pede confirmação; abriu ${await t.janela() || "nada"}`); await t.clicar(j.locator("button"), /^\s*(Cancelar|Voltar)\s*$/); t.certo(await c.count(), "Cancelar excluiu o usuário");
    } },
    311: { confere: "Editar não tem Redefinir senha; o acesso é refeito pelo convite", decisao: "o convite evita que outra pessoa saiba a senha (a confirmar com o Edione)", faz: async (t) => {
      await editarUsuario(t, "Bianca Prado"); await t.semTexto(/Redefinir senha/i, janelaDe(t)); await t.clicar(janelaDe(t).locator("button"), /^\s*Cancelar\s*$/); t.certo(await cartaoUsuario(t, "bianca@").locator("[data-abrir-acesso]").count(), "não há Acesso e convite no cartão");
    } },
    312: { confere: "Ao escolher o perfil no Novo usuário, as permissões aparecem embaixo, em grupos que abrem", decisao: "a permissão se muda no perfil, não no usuário (decisão do Edione)", faz: async (t) => {
      await dentroUsuarios(t); await t.clicar("[data-acao=novo-cadastro]"); await t.pronta(500); const j = janelaDe(t); t.igual(await t.quantos("[data-permissoes-do-perfil]"), 0, "permissões antes do perfil"); await j.locator("[data-busca-select], select").first().click(); await t.pg.keyboard.press("ArrowDown"); await t.pg.keyboard.press("Enter"); await t.pg.waitForTimeout(400);
      t.certo(await t.ha("[data-permissoes-do-perfil]"), "as permissões do perfil não aparecem"); const g = t.pg.locator("[data-permissoes-do-perfil] details"); t.certo(await g.count() > 1, "as permissões não vêm em grupos"); const f = t.pg.locator("[data-permissoes-do-perfil] details:not([open])").first(); t.certo(await f.count(), "nenhum grupo fechado"); const n = await t.quantos("[data-permissoes-do-perfil] li"); await f.locator("summary").click(); await t.pg.waitForTimeout(300); t.certo((await t.quantos("[data-permissoes-do-perfil] li")) > n, "o grupo não abre");
    } },
    313: { confere: "Avisos por e-mail no Editar do usuário, que ligam e desligam", faz: async (t) => {
      await editarUsuario(t, "Bianca Prado"); const s = t.achar("[data-avisos-email-usuario]").first(); t.certo(await s.count(), "o Editar não tem Avisos por e-mail"); await t.temTexto("Avisos por e-mail", s); const c = s.locator("input[type=checkbox], [role=switch]").first(); await c.waitFor({ timeout: 5000 }); 
      const ligada = () => c.evaluate((e) => e.checked ?? e.getAttribute("aria-checked") === "true"), antes = await ligada(); for (const v of [!antes, antes]) { await c.click({ force: true }); await t.pg.waitForTimeout(700); t.igual(await ligada(), v, "aviso"); }
    } },
  },
}];
