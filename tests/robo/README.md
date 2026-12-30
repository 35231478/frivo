# Robô de varredura

Um teste Playwright que entra com os dados de teste, passa por todas as telas do Frivo e clica em tudo, para achar pontas soltas sem ninguém olhar. O resultado fica em `docs/varredura/robo/relatorio.md` (por módulo e tela) e `relatorio.json`. Os prints de cada achado ficam no artefato do CI (`tests/robo/saida/prints`) e nunca entram no repositório.

## Perfis

Todos vêm do seed de QA e entram com a senha de demonstração (nenhuma senha real):

| Perfil | Quem | Onde entra | O que percorre |
|---|---|---|---|
| `admin` | marina@polarclima.exemplo (seed de demonstração) | `/login` | todas as rotas do escritório; clica em tudo em 1440 e 390; cadastros |
| `financeiro` | financeiro.robo@polarclima.exemplo (perfil Financeiro) | `/login` | as rotas do escritório (as sem permissão contam como previstas); clica em tudo o que alcança, em 1440 e 390 |
| `supervisor` | gestor.robo@polarclima.exemplo (perfil Supervisor) | `/login` | as rotas do escritório; clica em tudo o que alcança, em 1440 e 390 |
| `tecnico` | rafael@polarclima.exemplo | `/login` | o app do técnico (`/tecnico`), clicando em 390 e 1440 |
| `portal-admin` | contato administrador do portal | `/portal/login` | o portal inteiro |
| `portal-local` | contato de um local só | `/portal/login` | o portal inteiro |
| `publico` | sem login | — | telas de entrada, institucionais e links públicos com token inexistente (devem dar 404, não erro) |

O seed do robô (`tests/robo/seed-robo.ts`) acrescenta à empresa de demonstração o usuário financeiro, liga o portal no primeiro cliente com dois contatos (administrador e de um local) e desliga o guia de primeiro acesso do app do técnico, porque os passos do guia gravam dados e o robô bloqueia toda escrita.

## Rotas

`rotas.mjs` lê `app/**/page.tsx`, tira os grupos `(x)` e ignora as camadas `@x` e as interceptações `(.)`. As rotas com registro (`[id]`, `[osId]`, `[token]`...) entram quando algum link ou clique da varredura leva a um registro daquele tipo. As que nenhuma tela alcançou aparecem em "Rotas sem cobertura" no relatório. Cada rota abre em 1440 e em 390.

## O que cada tela checa

Erro de servidor (5xx ou a tela de erro do sistema), tela em branco, 404, erro não tratado (exceção), erro no console, requisição com 4xx ou 5xx (401 e 403 não contam), rolagem para o lado (em 390 e em 1440; a tabela com rolagem própria não conta), título cortado ou coberto no topo, texto cortado sem como ler o resto (botão, aba, item de menu, cabeçalho de coluna, rótulo ou título com reticências e sem `title`, `aria-label` ou dica), imagem quebrada e link interno quebrado (cada link `href="/..."` é pedido uma vez por perfil).

Os quatro perfis do escritório (administrador, financeiro, supervisor e técnico) clicam no computador (1440) e no celular (390) na varredura de madrugada. No PR, cada largura fica com um perfil: administrador e supervisor em 1440, financeiro e técnico em 390.

Cliques (`explorar.mjs`): botões, abas, menus, filtros, ordenação, paginação, ícones e os itens de cada menu "...". Se o clique não muda a tela, não navega, não faz requisição e não abre nada (diálogo, menu, janela, download, seletor de arquivo, cópia, impressão, foco ou rolagem), entra como "botão que não faz nada", com print e o botão contornado em vermelho.

Janela que não fecha: quando o clique abre uma janela (diálogo), o robô aperta Esc; se ela continua aberta, clica no botão de fechar (X, Fechar, Cancelar, Voltar). Se nem o Esc nem o botão fecham, ou se não há botão de fechar, entra como "janela que não fecha".

Fora por regra (`FORA_DA_VARREDURA`): o robô não clica em envio para fora (Enviar, Reenviar, Enviar por e-mail ou WhatsApp), boleto (qualquer botão com "boleto", segunda via) nem nota (emitir, cancelar, gerar ou imprimir NFS-e, NF-e, DANFE). O relatório conta quantos ficaram de fora.

Cadastros (`formularios.mjs`, só no modo completo e como administrador): em cada `.../novo` ou `.../nova` o robô abre a tela, tenta salvar vazio (tem de barrar), preenche, salva, confere na lista, edita e exclui o próprio registro (nome "Robô varredura <código>"). Quando o preenchimento genérico não completa um formulário, a tabela de cadastros mostra onde parou. Isso não conta como achado.

## Segurança

- Só roda contra `http://localhost` e um banco local com nome de teste (`qa`, `ci`, `teste`, `demo`, `robo`, `e2e`). Qualquer outro endereço ou banco faz o robô recusar antes de começar (`seguranca.mjs`).
- O robô sobe o próprio servidor (`servidor.mjs`): sem proxy, com as variáveis de serviços de fora vazias e com `bloquear-rede.cjs` carregado antes de tudo. Toda conexão do servidor para fora de localhost (Resend, Meta/WhatsApp, PlugNotas, Inter, Itaú, mapas, CEP, CNPJ, IA) é recusada e registrada. O relatório lista os destinos que o sistema tentou.
- No navegador, nada sai para fora de localhost. Imagens de fora recebem um PNG de 1 pixel, o resto é abortado, e o service worker fica bloqueado.
- Na exploração, toda requisição que escreve (POST, PUT, PATCH, DELETE e as server actions) é abortada. Um "Enviar", "Emitir nota", "Boleto", "Cancelar nota" ou "Pagar" só faz a requisição ser cortada. Diálogos de confirmação são fechados com Esc ou Cancelar, nunca confirmados, e `confirm()` recebe sempre "Cancelar". O robô nunca clica em "Sair".
- A escrita só fica liberada nos cadastros, e só no registro que o robô criou. Os cadastros que geram cobrança ao salvar (faturas e contas a receber) ficam de fora.

## Rodar

```bash
# banco de QA local com a demonstração e os perfis do robô
export DATABASE_URL=postgresql://postgres:postgres@localhost:5432/frivo_qa
npx prisma db push --skip-generate
npx vite-node --config vitest.config.ts scripts/vendas/seed-demo.ts
npm run robo:seed
npm run build                       # o robô usa o build de produção (ou --dev)
npm run robo:rapido                 # telas principais (o do PR)
npm run robo                        # tudo (1 a 2 h)
```

Opções: `--perfis admin,tecnico`, `--telas 390` (só o celular; `1440`, só o computador), `--limite-rotas 10`, `--paralelo 3` (trilhas ao mesmo tempo: perfil × largura, e a tela larga do administrador em partes; com `--telas 390`, o celular também), `--prazo 100` (minutos; passado o prazo, só as checagens de tela), `--dev` (next dev), `--porta 3399`, `--saida <pasta>`, `--relatorio <pasta>`. O Playwright não é dependência do projeto: o robô usa o da máquina, ou `npm i --no-save playwright` e `npx playwright install chromium`.

No GitHub Actions (`.github/workflows/robo-varredura.yml`): a varredura completa roda toda madrugada (05h UTC) e pode ser disparada à mão (Actions › Robô de varredura › Run workflow). Em todo PR roda o subconjunto rápido, com limite de 8 minutos. O relatório e os prints ficam no artefato `robo-varredura-<modo>`. O resumo também aparece na página da execução.

## Cenários difíceis: empresa vazia, módulos desligados e internet lenta

A mesma varredura (todas as telas, todos os cliques), com os quatro perfis do dia a dia (administrador, financeiro,
supervisor e técnico), no computador e no celular:

- `--cenario vazia`: a empresa "Robô Empresa Vazia", sem cliente, OS, conta nem cadastro;
- `--cenario modulos`: a empresa "Robô Sem Módulos", com todos os módulos opcionais desligados (só o app do colaborador
  fica ligado, para o técnico entrar);
- `--cenario rede-lenta`: a empresa de demonstração com a internet lenta (cada pedido espera 400 ms; a banda é a de um
  3G fraco). O robô espera até 6 s pela resposta do clique e até 30 s pelo fim do "carregando".
  Na CI, ele roda em duas máquinas, uma com `--telas 1440` e outra com `--telas 390`: numa só, passava dos 200 minutos.

As duas empresas vêm do `tests/robo/seed-cenarios.ts` (já no `npm run robo:seed`). Nos cenários, os cadastros não rodam
(a empresa vazia continua vazia). O relatório sai em `docs/varredura/robo/relatorio-<cenario>.md` e os prints em
`tests/robo/saida/<cenario>/`.

Além das checagens de sempre, em todos os cenários (no normal também):

- **Botão que fica girando:** o clique deixou um ícone girando (`.animate-spin`) ou uma região ocupada
  (`aria-busy`) que não acaba no prazo (12 s; 30 s com a internet lenta). Isso inclui a gravação que o robô bloqueia: a
  tela tem de parar de girar e avisar quando o pedido falha.
  Com mais de uma janela aberta, só conta o que gira na janela da frente: o botão que abriu a confirmação espera a
  resposta da pessoa.
- **Antes de medir a tela:** o robô espera as folhas de estilo e tira o mouse de cima do menu lateral. Sem isso, a página
  ainda sem estilo parecia rolar para o lado, e o menu aberto pelo mouse parecia cobrir o título.
- **Pedido recusado no console:** o achado traz o endereço do pedido entre colchetes. A própria tela que responde 404
  aparece uma vez só, como rota não encontrada.
- **Tela que fica carregando:** a tela abriu e o "carregando" não acaba no prazo. O esqueleto cinza (`animate-pulse`)
  não conta.
- **Botão que não responde:** antes de acusar, o robô espera mais um pouco pela resposta (1,2 s; 6 s com a internet
  lenta), porque a tela pode trocar só quando os dados chegam.

```
node tests/robo/varredura.mjs --modo completo --cenario vazia
node tests/robo/varredura.mjs --modo completo --cenario modulos
node tests/robo/varredura.mjs --modo completo --cenario rede-lenta
```

## Permissões (suíte própria, mesmo relatório)

`tests/robo/permissoes.mjs` gera `docs/varredura/robo/permissoes.md` e `permissoes.json`: a matriz permissão × verificação, com `ok` ou o código do achado (PERM-01…). O achado que já é um SEG de `docs/varredura/seguranca-18-12.md` aponta o SEG (lista `SEG_CONHECIDOS` em `permissoes-relatorio.mjs`) e não ganha código próprio.

- **Usuários** (`seed-permissoes.ts`, dentro do `npm run robo:seed`): para cada módulo × ação do catálogo de `lib/permissoes.ts`, um usuário com **só ela** e outro com **tudo menos ela** (`perm.so.<módulo>.<ação>@robo.exemplo`, `perm.menos.…`), e um sem permissão nenhuma. A marca restritiva "Ver só os próprios" fica de fora (ela tira acesso em vez de dar).
- **Rotas de API**: lidas do código (`permissoes-api.mjs`): cada método de `app/api/**/route.ts` com as permissões que cita (`exigirPermissao` = obrigatória; `exigirAlgumaPermissao` e `pode` = alternativa).
- **O que confere**: menu (o item principal aparece com a permissão e some sem ela); URL direta (abre com ela, cai em `/sem-permissao` sem ela, nunca 500); botões Novo e Editar; a API devolve 403 sem a permissão, chamada direto e não pela tela; o GET abre com ela; sem "Ver custo", nenhuma resposta GET traz custo ou margem. A administradora é o controle: o que nem ela vê (módulo desligado na empresa) não se aplica.
- **Sem login e sem permissão nenhuma**: toda rota do sistema logado recusa. As que devolvem dados só com o login vão para uma lista de revisão (muitas são de todos: perfil, avisos).
- **Multiempresa**: a empresa B (`Robô Empresa B`, só no banco de QA) tem um registro de cada tipo; a administradora da demonstração tenta cada um por API (GET, depois escrita, DELETE por último) e por tela. Tem que dar 403/404, ou 200 sem nenhum dado da B (essas vão para "devia ser 404").
- **Portal**: o contato de local não vê o outro local do cliente; o administrador do cliente não vê outro cliente nem a empresa B; o contato bloqueado pela empresa cai na requisição seguinte (o robô desbloqueia no fim).
- **App do técnico**: o Rafael não alcança a atividade de outro técnico, nem pela sincronização do app.

Escrita: sem permissão, a chamada para no portão e não grava. PUT/PATCH/POST vão com corpo vazio (a validação recusa) e DELETE sempre com id inexistente. No PR roda uma permissão por módulo (cerca de 1 min); de madrugada, a matriz inteira.

```bash
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/frivo_qa npm run robo:permissoes
```

## Isolamento entre empresas (suíte própria)

Duas empresas fictícias com uma linha em cada tabela e um login por perfil. O administrador, os perfis e o contato do portal da B usam os ids da A.

```bash
npm run robo:isolamento:seed   # recria os canários (rodar de novo depois da parte escrita, que os suja)
npm run robo:isolamento        # --partes leitura,listas,telas,portal,inativo,publico,busca,rotinas,escrita
npm run robo:isolamento:ia     # as ferramentas da Frivo IA, com os ids e os nomes da outra empresa
```

- `npm run robo:isolamento:seed -- --gemeas`: as duas empresas nascem com os mesmos nomes de cliente e os mesmos números de OS. Só o código do registro separa uma da outra.
- `publico`: links públicos, QR, foto e anexo com o token de uma empresa e o item da outra. `busca`: pesquisa e filtros pelos termos da outra empresa. `rotinas`: cada tarefa automática roda com as duas empresas no banco.
- Consulta nova sem a empresa reprova sozinha em `tests/unit/empresa-em-toda-consulta.test.ts`, sem precisar do robô.

- Achado: dado da A na resposta da B, linha da A alterada, vínculo gravado com id da A ou acesso que sobra ao usuário inativo.
- Sem controle: nem a própria empresa abriu o registro (o canário não serve para aquela rota). A rota não foi provada; conferir pela leitura do código.
- Sai com código 1 quando há achado. O detalhe fica em `tests/robo/saida`.

## Fluxos de ponta a ponta (suíte própria)

`tests/robo/fluxos.mjs` gera `docs/varredura/robo/fluxos.md` e `.json`. Cada fluxo anda pelas rotas que as telas usam, com a sessão de quem faz cada passo, e confere que os números batem entre as telas (API, ficha, link público, exportação):

1. Solicitação no portal → o escritório aceita e agenda → a OS aparece no app do técnico → a fila **offline** (operações com a hora em que aconteceram) sincroniza de uma vez, e reenviada não duplica → a OS conclui e o relatório nasce → o cliente dá o aceite pelo link → número igual no escritório, no portal e no relatório.
2. Orçamento → enviado pelo link → o cliente aprova (a segunda aprovação é recusada) → a OS e a fatura nascem com o mesmo valor → baixa → a exportação de contas a receber bate.
3. Contrato ativo → aparece no Faturar o mês com o mesmo valor → a fatura nasce → NFS-e e boleto → baixa.
4. Conta a pagar → pagamento → a linha do extrato (exportação) com o mesmo valor.
5. PMOC → equipamento novo no local → item de cronograma mensal → publicar gera uma OS por mês → a primeira é executada no app (checklist, medições e fotos mínimas) e o relatório nasce.

NFS-e e boleto: o sistema não tem modo simulado, e o robô bloqueia a rede de fora. A etapa confere a recusa clara (pendência do emissor, banco não configurado), sem erro 500. A emissão de verdade espera um simulador local do PlugNotas e do banco.

O achado de cada suíte ganha um código **ROBO-xx** que não muda entre rodadas: a chave (suíte, etapa e detalhe sem ids, números e datas) fica em `docs/varredura/robo/codigos.json`.

```bash
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/frivo_qa npm run robo:fluxos
```

## Empresa nova do zero (suíte própria)

`tests/robo/empresa-nova.mjs` gera `docs/varredura/robo/empresa-nova.md` e `.json`. O dono do Frivo (usuário de teste do seed) cadastra uma empresa nova com CNPJ de teste e:

1. O primeiro administrador entra com a senha provisória, a API recusa até a troca, e a nova senha abre a API.
2. Implantação: a tela `/inicio` abre; marcar etapa sem dados recusa com mensagem.
3. Cada tela interna (sem `/admin`), com a empresa vazia, abre sem erro, sem tela em branco e sem erro de console; a lista que tem tela de "novo" mostra o aviso de vazia e o botão de criar.
4. Cada módulo opcional, desligado: some do menu e do painel, a tela redireciona para `/sem-permissao` (ou troca pelo aviso, como o app do técnico), a API não cria nada, e a busca e os avisos não levam a ele. Depois o robô religa.

As senhas da empresa nova são constantes de teste (`SENHAS_EMPRESA_NOVA`); nenhuma senha real entra.

```bash
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/frivo_qa npm run robo:empresa-nova
```

## PDFs, exportações e importações (suíte própria)

`tests/robo/pdfs.mjs` gera `docs/varredura/robo/pdfs.md` e `.json`:

1. **PDFs**: cada PDF que o sistema gera (relatório da atividade pelo link, documento e relatório mensal do PMOC, cumprimento de prazos, relação de contas, documento emitido, admissão e DANFE) abre como PDF, sem página vazia (sem texto e sem imagem), sem palavra para fora da página e sem acento quebrado. O texto sai do `pdftotext` e as imagens do `pdfimages` (pacote `poppler-utils`; sem ele, o robô só confere que o PDF abre). As telas de impressão (relatório da OS, recibo) viram PDF pelo Chromium e passam pela mesma conferência. O registro que o seed não tem fica como "pulado".
2. **Exportações**: em cada lista, o robô clica no Exportar da própria tela (no botão ou no menu "Mais opções"), guarda o endereço que a tela montou, com os filtros dela, e baixa o arquivo com a sessão. Confere que o arquivo abre (CSV ou Excel), tem BOM, acentos certos, nenhum `undefined`/`NaN`, o mesmo número de colunas em todas as linhas e o mesmo número de linhas que o total da tela ("Mostrando 1–50 de N").
3. **Importações**: o modelo de cada cadastro passa na prévia, e um arquivo ruim (texto com nome de planilha; CSV com colunas que não existem) é recusado com mensagem clara. Só a prévia: nada é gravado.

```bash
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/frivo_qa npm run robo:pdfs
```

Para depurar uma parte só: `--partes pdfs,impressao,exportacoes,importacoes`.

## Rotinas automáticas com o relógio simulado (suíte própria)

`tests/robo/rotinas.mjs` gera `docs/varredura/robo/rotinas.md` e `.json`. Para cada instante crítico (dia comum; 23:30 em Brasília com o UTC já no dia seguinte; 31/12 às 23:30 em Brasília com o UTC já em 2027; 1º/01 de manhã; 29/02/2028), o robô sobe um servidor próprio (porta 3398) com o relógio naquele instante (`tests/robo/relogio.cjs`, carregado antes do Next) e um segredo de cron local, e:

- roda cada rotina do `vercel.json` (e a do push) duas vezes: 200 nas duas, a primeira sem falha, e a segunda sem criar nem enviar nada de novo;
- confere que a rotina sem o segredo dá 401;
- liga o "Faturar o mês sozinho" no dia 1 (e desliga no fim): em 31/12 às 23:30 de Brasília não fatura; no dia 1º fatura uma vez;
- confere o "Vencido há N dias" de contas a receber pelo dia de Brasília;
- abre as telas que dependem da data (painel, agenda, calendário, financeiro, faturar).

O relógio simulado vale para o que o código calcula em JavaScript; o `now()` do banco continua o de verdade. Os instantes só andam para a frente (as rotinas mudam a base), e a suíte roda por último no CI.

```bash
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/frivo_qa npm run robo:rotinas
```

## E-mails (suíte própria)

`tests/robo/emails.mjs` gera `docs/varredura/robo/emails.md` e `.json`. Nenhum e-mail sai: o robô sobe um simulador do Resend em localhost, e o servidor do robô fala com ele por `RESEND_BASE_URL` (só localhost; o resto da rede continua bloqueado). Durante a suíte, a empresa de QA ganha uma configuração de e-mail de teste com chave falsa, desligada no fim. Se a empresa já tiver uma chave de verdade, o robô não toca nela e pula.

Os e-mails saem das ações de verdade: e-mail de teste, orçamento por e-mail, recuperação de senha do sistema e do portal, link da OS, confirmação do serviço, documento do PMOC e as rotinas de lembrete. Cada e-mail é conferido:

- assunto e corpo sem variável sobrando (`{{x}}`), sem valor vazado (`undefined`, `NaN`) e sem palavra repetida no assunto;
- acentos certos;
- os dados certos: número e valor do orçamento, número da OS, nome do PMOC e o destinatário de quem pediu;
- cada link abre no próprio sistema, nunca 404 ou 500.

Os e-mails capturados ficam no artefato, em `emails/capturados.json`.

```bash
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/frivo_qa npm run robo:emails
```

## Dados extremos (suíte própria)

`tests/robo/extremos.mjs` gera `docs/varredura/robo/extremos.md` e `.json`. Cada entrada tem de ser aceita e voltar igual (na API e na tela) ou ser recusada com mensagem no campo; erro 500 nunca:

- nome de 200 letras com acentos, cedilha e emoji: volta igual, aparece inteiro na ficha em 1440 e 390 sem rolagem lateral, e a busca com acento acha; nome de 5.000 letras tem de ser recusado;
- valor zero, centavos (0,01 × 3) e 99.999.999,99 no mesmo orçamento: total exato (R$ 100.000.000,02) na API e na ficha; valor negativo recusado;
- vencimento em 29/02/2028 volta igual; 29/02/2027 (não existe) tem de ser recusado;
- o cliente só com o obrigatório abre a ficha sem `undefined`, `null` nem `Invalid Date`;
- lista com 1.000 linhas, na empresa B (a demonstração não incha): o robô importa 1.000 clientes pela importação de verdade e confere o total, a última página, a busca, a exportação e o tempo de cada tela (até 3 s). Em `--modo rapido` essa parte fica de fora.

O que o robô cria na empresa de demonstração é excluído no fim.

```bash
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/frivo_qa npm run robo:extremos
```

## Desempenho (suíte própria)

`tests/robo/desempenho.mjs` gera `docs/varredura/robo/desempenho.md` e `.json`. Cada tela de cada perfil (as de detalhe com um registro de cada tipo do seed) é aberta em 1440 e cronometrada até estar pronta (load e o `<main>`; as de impressão, até o texto). Mais de 3 s é achado, com o tempo do servidor (até o primeiro byte: consultas e montagem) separado do tempo do navegador. Cada GET da API é chamado como administrador: mais de 1 s é consulta lenta (3 s para exportação, PDF e relatório). A medida que estoura é refeita uma vez e vale a menor.

Os tempos são do servidor do robô (next start na máquina do CI, base de QA): servem para comparar telas e rodadas, não como tempo de produção. Todas as medidas ficam no artefato, em `desempenho/medidas.json`; o relatório traz as 10 telas mais lentas. Em `--modo rapido`, só as telas principais e sem a API.

```bash
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/frivo_qa npm run robo:desempenho
```

## Acessibilidade básica (suíte própria)

`tests/robo/acessibilidade.mjs` gera `docs/varredura/robo/acessibilidade.md` e `.json`. Em cada tela do administrador, do app do técnico (em 390), do portal e das telas públicas, o axe-core (que já vem no `npm ci`, pelo eslint-plugin-jsx-a11y) procura:

- botão ou link só com ícone e sem nome;
- campo ou lista de opções sem rótulo;
- contraste ruim (abaixo de 4,5:1, ou 3:1 em texto grande).

E o foco em modal: os botões que abrem diálogo (`aria-haspopup="dialog"` e os "Novo…", "Adicionar", "Filtros") são clicados; o foco tem de entrar no diálogo, ficar preso com Tab e voltar ao botão quando o Esc fecha. O mesmo problema em várias telas (o mesmo componente) é um achado só, com as telas onde aparece. Cada ocorrência fica no artefato, em `acessibilidade/ocorrencias.json`.

```bash
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/frivo_qa npm run robo:acessibilidade
```

## Celular de verdade: WebKit/Safari (suíte própria)

`tests/robo/webkit.mjs` gera `docs/varredura/robo/webkit.md` e `.json`. O app do técnico e o portal (contato administrador e contato de um local) são abertos num celular emulado com o WebKit, o motor do Safari (390 px, toque), e depois no Chrome em 390, tela por tela. Em cada uma: erro de servidor, tela em branco, 404, erro não tratado, erro no console, requisição com erro, rolagem horizontal, texto cortado no topo e imagem quebrada. No app do técnico, cada aba da barra de baixo e os detalhes da primeira OS do dia são tocados.

O que dá errado só no Safari é achado desta suíte; o que dá errado nos dois já está no relatório da varredura e aparece aqui só como nota. As duas passadas são uma depois da outra porque o técnico só tem uma sessão por vez (entrar no segundo aparelho derruba o primeiro). O CI instala o WebKit (`npx playwright install --with-deps chromium webkit`); numa máquina sem ele, `--navegador chromium` testa o próprio robô (compara o Chrome com ele mesmo).

Dois cuidados do robô que só o WebKit exige (não são defeitos do produto):

- **Hidratação.** O login espera a página carregar (`load`) e confere o campo antes de enviar: no WebKit a hidratação do React chega depois e apagava o e-mail que o robô já tinha digitado ("E-mail inválido").
- **Cookie `Secure` em http.** O servidor do robô roda em produção e em http://localhost, e o cookie da sessão do portal sai com `Secure` (sempre em produção). O Chromium aceita `Secure` em localhost; o WebKit o descarta, e o portal voltava para o login só no Safari. Em produção (https) isso não acontece. Por isso, só em http://localhost, o robô grava de volta, sem `Secure`, o cookie que o navegador recusou (`navegador.mjs › devolverCookiesSeguros`).

```bash
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/frivo_qa npm run robo:webkit
```

## App do gestor no celular (suíte própria)

O sistema do escritório usado no celular, instalado na tela inicial (barra de baixo Início, OS, Agenda, Clientes e Mais). O mapa de telas, botões e resultados fica em `docs/varredura/app-gestor-mapa.md`.

- **Perfis** (`seed-robo.ts`): além da administradora (Marina) e do financeiro, `gestor.robo@polarclima.exemplo` (Supervisor: só o operacional) e `minimo.robo@polarclima.exemplo` (só o painel). Mesma senha da demonstração.
- **Volume** (`npm run robo:volume`, depois do `robo:seed`): 200 clientes, fornecedores, equipamentos, OS, orçamentos, contas a receber e a pagar, com nomes longos e acentuados, valores até R$ 9.876.543,21 e metade vencida; e 6 despesas de campo a aprovar (pagas pela empresa e do bolso). Tudo leva "Volume QA" e a rodada seguinte apaga a anterior.
- **Telas** (`app-gestor.mjs`): cada perfil em dois aparelhos: iPhone (WebKit 390x844, relógio de 47 px e barra de início de 34 px simulados, como no app instalado) e Android (Chromium 360x800). Em cada tela: rolagem para o lado, elemento fora da tela, toque menor que 44 px, item sob o relógio ou sob a barra de início, item coberto pela barra de baixo, tabela que não virou cartão, título ou valor cortado e excesso de texto. Rola até o fim, abre cada menu de três pontos e cada janela (Filtros, Novo...) e confere se ela cabe, rola até o fim e deixa o botão à vista. A administradora também é lida em 1440 px: a ação que existe no computador e some no celular vira achado. Nada é gravado (a escrita é bloqueada).
- **Fluxos** (`app-gestor-fluxos.mjs`): os que gravam na base local. Entrar e sair; link aberto sem sessão (volta ao link depois do login); cadastros; toque duplo no salvar (grava uma vez); internet lenta e internet caindo no meio do salvar; sessão vencida no meio do formulário; teclado aberto; girar o aparelho; voltar do Android com a gaveta aberta; PDF; trocar senha (com o perfil mínimo, e volta a senha); duas etapas (até o QR, sem ligar); anexo de foto; informar recebimento e pagamento pela linha; reagendar OS; trocar a equipe da atividade (relida do servidor); acompanhar e encerrar OS; aprovar e recusar despesa de campo (as do `robo:volume`); aprovar orçamento (Cliente aprovou); busca do topo; sino (abrir por notificação); conversas.

```bash
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/frivo_qa npm run robo:volume
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/frivo_qa npm run robo:app-gestor -- --perfis admin,gestor
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/frivo_qa npm run robo:app-gestor-fluxos -- --fluxos sessao-vencida,voltar-android
```

O WebKit precisa estar instalado (`npx playwright install --with-deps webkit`). Os relatórios ficam em `tests/robo/saida/app-gestor/` (fora do repositório).

## Achados aceitos

Um achado conhecido e aceito vai para `excecoes.mjs`, com motivo e quem aceitou. Ele sai da lista principal e aparece na seção "Aceitos" do relatório.

Para o relatório já gravado refletir uma exceção nova sem rodar a varredura de novo, `npm run robo:reaplicar-excecoes` refaz `relatorio.md` e `relatorio.json` a partir do `relatorio.json` da última rodada. Ele não abre navegador nem servidor e não toca no banco.

## Ruído conhecido do próprio robô

- `Cannot read properties of undefined (reading 'waiting')` (Chromium) e `undefined is not an object (evaluating '….waiting')` (WebKit): o registro do PWA lê o service worker que o robô bloqueia. Ele é ignorado.
- Erros de console e de rede logo depois de uma escrita bloqueada são do próprio robô e são ignorados.

Refazer só algumas telas (para conferir uma correção, sem os cadastros): `node tests/robo/varredura.mjs --modo completo --rotas /financeiro/fiscal,/mapa --relatorio /tmp/robo`.

O robô espera o React montar cada tela antes de marcar os botões: marcar antes muda o HTML e o React acusa uma diferença de hidratação (#418) que seria do robô. A lista do que a ampliação de 22/12 achou e corrigiu está em `docs/varredura/robo/todo-clique.md`.
