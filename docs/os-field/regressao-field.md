# Regressão contra o Field

Refaz, na tela rodando, a conferência de cada linha de `diferencas-field.csv` que já foi corrigida e de cada bloco de
`igual-ao-field.md`. Serve para achar o que era igual e voltou atrás depois de um pacote de PRs.

- `regressao-robo.mjs`: abre as telas em 1440 e 390 e confere a ordem dos blocos, das abas e das colunas, os textos dos
  botões e dos menus, o que cada clique abre e o estado depois de voltar.
- `regressao-casos.mjs`: as conferências, cada uma com o número da linha que protege.
- `regressao-base.mjs`: completa a base local com os registros fictícios que as cenas abrem. Pode rodar de novo.
- `regressao-field.csv`: o resultado da última volta, linha a linha, com a data.

## Como rodar

Só contra um servidor local e uma base de demonstração. O robô recusa outro endereço e outro banco.

```bash
E2E_BANCO=postgresql://usuario:senha@localhost:5432/base_local node docs/os-field/regressao-base.mjs
```

```bash
E2E_BASE_URL=http://localhost:3120 E2E_BANCO=postgresql://usuario:senha@localhost:5432/base_local E2E_SENHA=senha-da-demonstracao node docs/os-field/regressao-robo.mjs saida.json
```

```bash
node docs/os-field/regressao-robo.mjs --tabela docs/os-field/regressao-field.csv saida.json
```

Um terceiro argumento na primeira forma limita as cenas: `saida.json os-abas,nova-os`. A volta inteira leva uns quatro
minutos. Em máquina pequena, rode em partes, uma de cada vez: a tabela aceita vários arquivos separados por vírgula.

**Quando uma linha dá diferente**, olhe a tela antes de corrigir. Se a mudança foi decidida, a conferência é que muda, no
mesmo PR da decisão. As decisões do Edione que diferem do Field não entram aqui: estão em `diferencas-field.csv`.

## Volta de 24/12/2026

Master `03548ef22` (Pacote AH), servidor e base locais, em 1440 e 390, com as correções abaixo aplicadas: 449 conferências,
223 linhas, nenhuma diferente. O resultado de cada linha está em
`regressao-field.csv`.

### O que tinha voltado atrás

| Tela | O que estava diferente | Correção |
|---|---|---|
| OS aberta | Fechar levava sempre para a lista, e não para a tela de origem | #2220 |
| OS aberta | Vínculos, Movimentações e Despesas vazias sem a frase curta | #2220 |
| Editar atividade | Outros colaboradores sem o limite "(n/10)" | #2220 |
| Notificações | O sino não fechava com Esc | #2221 |
| Orçamentos, lista | Dois itens "Data" no menu Colunas | #2222 |
| Listas de OS e de Atividades em 390 | A setinha da seleção marcava a página inteira | #2223 |

Um PR por tela. Até eles entrarem, o robô acusa essas linhas na master.

### O que segue aberto

**Dá para fazer já**

- Feito: linha 229, filtros Situação e Localização em Relatórios, Orçamentos (#2224).
- Já em PR de outras frentes: linhas 244 a 248, 250, 251, 253, 255 a 258, 262 a 266, 268 a 271, 273, 274, 277 e 279 a 284.
  Entram no robô no mesmo PR que as publica ou na volta seguinte.

**Espera o Edione**

- 196: Recorrências. Pede tabela nova.
- 229, só a parte de equipamento e tipo de equipamento. Pede coluna nova no item do orçamento.
- 93 e 115: campos personalizados do equipamento e do cliente, para depois da virada.
- 157: responsável obrigatório na nova OS. 193: nova solicitação.
- 275: arquivar OS. Pede coluna nova.

**Espera print do Field**

- 194: ações em lote das Solicitações.
- 195: Gerenciar e o painel de números das Solicitações.
- 198: Opções na barra do dia do Mapa.
- Localizações: a lista e o local aberto foram conferidos pela descrição, sem print.

As demais linhas "fica" de `diferencas-field.csv` são decisões que diferem do Field e continuam valendo.
