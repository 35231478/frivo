# Robô de varredura

Um teste Playwright que entra com os dados de teste, passa por todas as telas do Frivo e clica em tudo, para achar pontas soltas sem ninguém olhar. O resultado fica em `docs/varredura/robo/relatorio.md` (por módulo e tela) e `relatorio.json`. Os prints de cada achado ficam no artefato do CI (`tests/robo/saida/prints`) e nunca entram no repositório.

## Perfis

Todos vêm do seed de QA e entram com a senha de demonstração (nenhuma senha real):

| Perfil | Quem | Onde entra | O que percorre |
|---|---|---|---|
| `admin` | marina@polarclima.exemplo (seed de demonstração) | `/login` | todas as rotas do escritório; clica em tudo em 1440; cadastros |
| `financeiro` | financeiro.robo@polarclima.exemplo (perfil Financeiro) | `/login` | as rotas do escritório (as sem permissão contam como previstas); clica no `/financeiro` |
| `tecnico` | rafael@polarclima.exemplo | `/login` | o app do técnico (`/tecnico`), clicando em 390 e 1440 |
| `portal-admin` | contato administrador do portal | `/portal/login` | o portal inteiro |
| `portal-local` | contato de um local só | `/portal/login` | o portal inteiro |
| `publico` | sem login | — | telas de entrada, institucionais e links públicos com token inexistente (devem dar 404, não erro) |

O seed do robô (`tests/robo/seed-robo.ts`) acrescenta à empresa de demonstração o usuário financeiro, liga o portal no primeiro cliente com dois contatos (administrador e de um local) e desliga o guia de primeiro acesso do app do técnico, porque os passos do guia gravam dados e o robô bloqueia toda escrita.

## Rotas

`rotas.mjs` lê `app/**/page.tsx`, tira os grupos `(x)` e ignora as camadas `@x` e as interceptações `(.)`. As rotas com registro (`[id]`, `[osId]`, `[token]`...) entram quando algum link ou clique da varredura leva a um registro daquele tipo. As que nenhuma tela alcançou aparecem em "Rotas sem cobertura" no relatório. Cada rota abre em 1440 e em 390.

## O que cada tela checa

Erro de servidor (5xx ou a tela de erro do sistema), tela em branco, 404, erro não tratado (exceção), erro no console, requisição com 4xx ou 5xx (401 e 403 não contam), rolagem horizontal em 390, título cortado ou coberto no topo, imagem quebrada e link interno quebrado (cada link `href="/..."` é pedido uma vez por perfil).

Cliques (`explorar.mjs`): botões, abas, menus, filtros, ordenação, paginação, ícones e os itens de cada menu "...". Se o clique não muda a tela, não navega, não faz requisição e não abre nada (diálogo, menu, janela, download, seletor de arquivo, cópia, impressão, foco ou rolagem), entra como "botão que não faz nada", com print e o botão contornado em vermelho.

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

Opções: `--perfis admin,tecnico`, `--limite-rotas 10`, `--paralelo 3` (trilhas ao mesmo tempo: perfil × largura, e a tela larga do administrador em partes), `--prazo 100` (minutos; passado o prazo, só as checagens de tela), `--dev` (next dev), `--porta 3399`, `--saida <pasta>`, `--relatorio <pasta>`. O Playwright não é dependência do projeto: o robô usa o da máquina, ou `npm i --no-save playwright` e `npx playwright install chromium`.

No GitHub Actions (`.github/workflows/robo-varredura.yml`): a varredura completa roda toda madrugada (05h UTC) e pode ser disparada à mão (Actions › Robô de varredura › Run workflow). Em todo PR roda o subconjunto rápido, com limite de 8 minutos. O relatório e os prints ficam no artefato `robo-varredura-<modo>`. O resumo também aparece na página da execução.

## Achados aceitos

Um achado conhecido e aceito vai para `excecoes.mjs`, com motivo e quem aceitou. Ele sai da lista principal e aparece na seção "Aceitos" do relatório.

## Ruído conhecido do próprio robô

- `Cannot read properties of undefined (reading 'waiting')`: o registro do PWA lê o service worker que o robô bloqueia. Ele é ignorado.
- Erros de console e de rede logo depois de uma escrita bloqueada são do próprio robô e são ignorados.
