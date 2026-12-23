# Todo clique funciona — o que o robô achou (22/12/2026)

Regra do Edione: todo clique funciona. O robô de varredura (`tests/robo`) foi ampliado e rodou só na base local (`frivo_qa`, no próprio computador, com o seed de demonstração e o do robô), sobre o build de produção.

## O que o robô faz agora

- Perfis: administrador, financeiro, supervisor (novo na varredura) e técnico, mais o portal do cliente e as telas públicas.
- Larguras: computador (1440) e celular (390). De madrugada, os quatro perfis do escritório clicam nas duas. No PR, cada largura fica com um perfil, para caber no prazo.
- Cliques: botões, menus e itens de menu, abas, filtros, ordenação, paginação e links.
- Fora por regra (`FORA_DA_VARREDURA`): envio para fora, boleto e nota. Não são clicados; o relatório conta quantos ficaram de fora.
- Acusa: botão que não faz nada, erro no console, resposta 4xx ou 5xx, tela em branco, texto cortado, rolagem para o lado e janela que não fecha.

Novidades nas checagens:

- Janela que não fecha: depois do clique que abre uma janela, Esc; se ela continua aberta, o botão de fechar (X, Fechar, Cancelar, Voltar).
- Texto cortado: botão, aba, item de menu, cabeçalho de coluna, rótulo e título com reticências e sem como ler o resto (`title`, `aria-label` ou dica).
- Rolagem para o lado: também no computador (antes, só no celular).
- Efeito do clique: conta também a mudança do próprio botão (marcou, desligou, trocou o texto) e a do valor de um campo. Antes, uma sugestão que entrava no campo de texto passava por "botão que não faz nada".
- Opção já escolhida (a aba aberta, a vista "Lista", o filtro "Todas"): não é clicada.
- `--rotas /a,/b`: refaz só as telas dadas, sem os cadastros, para conferir uma correção.

## Rodada completa local

- 1.137 telas abertas, 6.974 cliques, 238 de 255 rotas visitadas.
- 906 escritas cortadas na exploração; 90 cliques fora por regra.
- 117 achados (164 ocorrências), nenhum grave.

## Achados e o que foi feito

### Corrigidos no sistema

| Tela | Achado | Correção |
|---|---|---|
| Dados fiscais (`/financeiro/fiscal`) | "Buscar pelo endereço" sem resultado respondia 404 | Responde 200 com o motivo; a tela mostra o motivo e pede o código |
| Notas fiscais (`/financeiro/notas-fiscais`) | "Baixar as NFS-e do período" com o período vazio respondia 404 | O item fica desligado, com o motivo "O período não tem nota." |
| Extrato e competência | "Editar lançamento" de despesa paga abria o painel e o servidor recusava (409) | O motivo aparece na hora e o detalhe fica aberto, sem pedir o formulário |
| PMOC nova (`/pmoc/novo`), cadastro de ART | Salvar sem o número da ART ia ao servidor e voltava 400 | A tela confere os campos com as mesmas regras antes de enviar |
| Mapa (`/mapa`), celular | Erro no console do Leaflet ao abrir o cartão de um técnico que entrou num grupo | O cartão só abre com o marcador no mapa |
| Formulário de equipamento | Abas sem dizer qual está aberta | `role="tab"` e `aria-selected` |
| Listas (cabeçalho de coluna) | Título da coluna cortado sem como ler | O título inteiro ao passar o mouse; "Valor da cobrança" (contratos) e "Editar" (OS) mais largos |
| Clientes, orçamentos, painel, estoque, celular | Nome cortado sem como ler | Nome inteiro ao passar o mouse |
| Fluxo de caixa diário, celular | "Transferências (entrada/saída)" cortado | Texto inteiro ao passar o mouse |
| Checklist de veículo, equipe (veículos) | Nome e placa cortados | Texto inteiro ao passar o mouse; a placa não encolhe |
| Conta financeira, celular | Nome da conta cortado no título | Nome inteiro ao passar o mouse |

### Falsos alarmes do robô, corrigidos no robô

| Achado | Causa | Correção no robô |
|---|---|---|
| Diferença de hidratação (#418) em dezenas de telas | O robô marcava os botões (`data-robo-alvo`) antes de o React montar a tela; o React acusava a diferença. Visto no modo de desenvolvimento, com o texto da diferença | Espera a montagem e marca só o que já está montado |
| Sugestões do "Não incluso" (orçamento), especialidades do colaborador, "Mostrar avançado", "Expandir o dia" | O efeito era no valor do campo ou no próprio botão, que a contagem de mudanças não via numa tela com ruído de fundo | Conta a mudança do botão e a do valor dos campos |
| "Lista" (técnicos, veículos), "Todas" (conversas), "Quarto" (calculadora) | Opção já escolhida: clicar de novo não muda nada | Pula `aria-pressed="true"` e a opção marcada |
| Título "Colaboradores" coberto em `/equipes` | A gaveta "Equipes" abre por cima de propósito e não tem h1 | Qualquer janela aberta vale como camada de cima |
| Texto de leitor de tela ("Selecionar a página", "Ações") | Texto `sr-only`, recortado de propósito | Não entra na checagem de texto cortado |

### Em aberto

- Diferença de hidratação (#418) que sobrou depois da correção do robô, em parte das listas e do portal, quase sempre depois de um clique: a causa está na seção abaixo.

## Hidratação (#418)

A causa foi achada e corrigida no #1483: o React que vem no Next 15 perdia o lugar na leitura do HTML quando um pedaço da tela chegava na hora de montar. Detalhes em `docs/varredura/erro-418.md`, naquele PR.

## Cenários difíceis (23/12)

O robô roda também com a empresa vazia, com os módulos opcionais desligados e com a internet lenta. São os 4 perfis, no computador e no celular. Ele passou a acusar o botão que segue girando depois de 12 s e a tela que não termina de carregar.

| Cenário | Telas | Cliques | Achados | Fora a hidratação |
| --- | --- | --- | --- | --- |
| Empresa vazia | 1043 | 5417 | 47 | 16 |
| Módulos desligados | 1006 | 2150 | 12 | 4 |
| Internet lenta, celular (administrador e financeiro) | 366 | 1352 | 0 | 0 |

Estes números são do robô antigo, que deixava passar botão morto (seção seguinte). Na internet lenta, 75 das 267 rotas não foram abertas no celular: 58 do portal, das telas públicas e do app do técnico, fora dos perfis daquela rodada, e 17 de um registro que nenhuma tela levou a abrir.

### Corrigidos no sistema

- **Abertura do app instalado:** no navegador comum, a camada "frivo" cobria a tela até a página hidratar. Com a internet lenta, escondia o título por segundos. Agora só aparece no app instalado, já pelo CSS.
- **Título das telas cheias** (Nova receita, Nova despesa, Nova fatura, Novo pedido avulso): no celular, com as ações ao lado, a (i) saía do quadro. O texto corta com reticências, o inteiro fica no title e a (i) fica à vista.
- **Passos da implantação** (Início, empresa vazia): a situação cortada da etapa aparece inteira ao passar o mouse.
- **Contas a pagar, Editar:** enquanto a conta carrega, o Editar não fecha mais (o marcador vazio vinha como cancelado).

### Conferidos e sem defeito

- **Relação de contas, Atualizar girando 13 s:** a rodada tinha três navegadores e duas varreduras ao mesmo tempo. Sozinho, o Atualizar volta na hora.
- **Encargos sem o módulo de folha, "não abriu":** de novo, abre o aviso do módulo desligado. Foi uma navegação interrompida.
- **Erros 500 de categorias e do Início:** a base local estava sem duas colunas novas do master. Não é defeito do sistema.

## Botão morto que o robô não via (23/12)

O robô contava como efeito o foco sair do botão clicado antes. Isso acontece em qualquer clique, então um botão morto só aparecia se fosse o primeiro da tela. Os zeros de "botão que não faz nada" das rodadas anteriores não valem.

Agora só conta o foco que vai para outro lugar. `tests/unit/robo-ja-ativo-ui.test.ts` confere os dois casos.

### O que ele achou depois disso

| Tela | Achado | Situação |
|---|---|---|
| Orçamento, colaborador e fatura novos | O salvar do rodapé às vezes não fazia nada | Corrigido em PR próprio (`useIdDoForm`) |
| DRE e DRE por centro de custo, sem lançamentos | "Expandir/Recolher" abria um menu sem o que abrir | O menu não aparece |
| Contratos | "Valor da cobrança" e "Próximo vencimento" cortados no cabeçalho | Colunas mais largas |
| Estoque, extrato do produto, e Clientes, no celular | Nome cortado | Nome inteiro |
| Editar veículo | Abas sem dizer qual está aberta | `role="tab"` e `aria-selected` |
| Contas a pagar, a receber e faturas, "Imprimir" | Alarme falso: a página recarregava e o robô perdia o registro da impressão | Corrigido no robô |
| Plano e faturamento, "não encontrada" | De propósito, sem a cobrança do Frivo ligada na empresa | Exceção com motivo |

O filtro que girava sem fim na internet lenta tem a mesma causa da tela que não abria depois do clique. Quem resolve é a correção geral do #1502 (`lib/navegacao/soltar-troca.ts`).

## Como rodar de novo

Ver `tests/robo/README.md`. Para refazer só as telas de um relatório:

```bash
node tests/robo/varredura.mjs --modo completo --rotas /financeiro/fiscal,/mapa --relatorio /tmp/robo
```
