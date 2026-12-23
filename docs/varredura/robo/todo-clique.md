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

- Diferença de hidratação (#418) que sobrou depois da correção do robô, em parte das listas e do portal, quase sempre depois de um clique: a investigação está na seção abaixo. A varredura da madrugada segue acusando, tela por tela.

## Hidratação que sobrou

Depois da correção do robô, ainda aparecem diferenças de hidratação (#418) em algumas telas (listas do financeiro, OS nova, detalhes de cliente, equipamento e OS, portal). O que já se sabe:

- Aparecem só depois de um clique do robô, nunca no carregamento limpo da tela (conferido três vezes, inclusive com o navegador em outro fuso).
- Não são do fuso: com o servidor no horário de Brasília, igual ao navegador, seguem aparecendo (7 telas na rodada de conferência).
- Não se repetem de uma rodada para outra nas mesmas telas: a lista muda a cada rodada.

Próximo passo: rodar o robô em modo de desenvolvimento (`--dev`) só nessas telas, que mostra o texto da diferença, como foi feito para achar as marcas do robô. Até lá, o achado fica no relatório da madrugada.

## Cenários difíceis (23/12)

O robô roda também com a empresa vazia, com os módulos opcionais desligados e com a internet lenta. São os 4 perfis, no computador e no celular. Ele passou a acusar o botão que segue girando depois de 12 s e a tela que não termina de carregar.

| Cenário | Telas | Cliques | Achados | Fora a hidratação |
| --- | --- | --- | --- | --- |
| Empresa vazia | 1043 | 5417 | 47 | 16 |
| Módulos desligados | ver relatório | ver relatório | 12 | 4 |
| Internet lenta | rodando | rodando | | |

### Corrigidos no sistema

- **Abertura do app instalado:** no navegador comum, a camada "frivo" cobria a tela até a página hidratar. Com a internet lenta, escondia o título por segundos. Agora só aparece no app instalado, já pelo CSS.
- **Título das telas cheias** (Nova receita, Nova despesa, Nova fatura, Novo pedido avulso): no celular, com as ações ao lado, a (i) saía do quadro. O texto corta com reticências, o inteiro fica no title e a (i) fica à vista.
- **Passos da implantação** (Início, empresa vazia): a situação cortada da etapa aparece inteira ao passar o mouse.
- **Contas a pagar, Editar:** enquanto a conta carrega, o Editar não fecha mais (o marcador vazio vinha como cancelado).

### Conferidos e sem defeito

- **Relação de contas, Atualizar girando 13 s:** a rodada tinha três navegadores e duas varreduras ao mesmo tempo. Sozinho, o Atualizar volta na hora.
- **Encargos sem o módulo de folha, "não abriu":** de novo, abre o aviso do módulo desligado. Foi uma navegação interrompida.
- **Erros 500 de categorias e do Início:** a base local estava sem duas colunas novas do master. Não é defeito do sistema.

## Como rodar de novo

Ver `tests/robo/README.md`. Para refazer só as telas de um relatório:

```bash
node tests/robo/varredura.mjs --modo completo --rotas /financeiro/fiscal,/mapa --relatorio /tmp/robo
```
