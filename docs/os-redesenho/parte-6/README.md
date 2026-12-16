# Ficha da OS, parte 6: o celular e a OS grande

Direção A aprovada (proposta, seção 3.8; maquete `a-4-os-grande`). Esta é a última parte da direção A. As partes 1 a 5 já foram publicadas, a 4 por último (#648). A OS de contrato, PMOC ou obra tem dezenas de equipamentos em várias visitas. Esta parte faz a lista longa não esconder o que precisa de alguém e deixa a visita mais curta no celular.

Sem SQL e sem rota nova. Nenhuma permissão e nenhum dado mudam.

## Quando a OS é "grande"

A OS é grande quando tem **mais de 8 equipamentos** somando as visitas (sem as canceladas). Na OS pequena nada muda: nem o bloco novo, nem o filtro, e as visitas que começaram continuam abrindo todas.

As regras puras estão em `lib/os/ficha/os-grande.ts`:

- `LIMITE_LISTA`, `ehOsGrande`;
- `precisaDeVoce`, `grupoDoEquipamento`, `contarEquipamentos`, `filtrarEquipamentos`;
- `visitasAbertasDeInicio`, `feitosDaVisita`, `pendentesDaOs`, `aDecidirDaVisita`.

## O que muda

### "Precisa de você", no alto do atendimento (OS grande)

O bloco aparece antes do plano de visitas e da lista de visitas. Ele traz, de todas as visitas que já começaram (recolhidas também), na ordem da tela:

- o equipamento em **Atenção**, **Parado** ou **Não atendido**;
- o equipamento com **adicional a decidir** (A avaliar).

Cada um mostra:

- a sala;
- a linha curta (tipo, marca, TAG);
- a visita;
- o chip do estado;
- o que está acontecendo, ou o relato;
- "N adicional a decidir".

**Ver na visita** abre a visita, se estiver recolhida, e leva até o equipamento, com o foco nele. O Cobrar e o Não cobrar ficam lá, no equipamento, como desde a parte 2. A decisão fica num lugar só: o bloco não repete os botões, para as duas cópias não mostrarem estados diferentes. Com mais de 8 itens, o bloco mostra 8 e "Ver mais N". Sem nada a mostrar, ele não aparece.

### Filtro e busca na visita com muitos equipamentos

Na visita com mais de 8 equipamentos:

- **Filtros** com contagem: Todos, Precisam de você, Feitos e A fazer. Cada equipamento cai num só, e os três somam o Todos. "A fazer" junta o "A fazer" e o "Em andamento" do chip.
- **Busca** "Pesquisar sala, TAG ou QR": procura na sala e na linha curta, sem acento e sem diferença de maiúscula.
- **Lista curta**: mostra os 8 primeiros e "Ver mais N equipamentos".

### As visitas concluídas recolhidas (OS grande)

Com mais de uma visita começada, a tela abre só a que está **em andamento**. Sem nenhuma em andamento, abre a última concluída. As outras concluídas vêm recolhidas, e o cabeçalho de cada visita começada diz **"N de M feitos"** (verde quando todos estão feitos). A contagem usa o mesmo estado do chip de cada equipamento.

### Celular

A maior parte da seção 3.8 já estava pronta desde as partes 1 a 3:

- a frase da situação;
- a próxima ação em largura total;
- "Conversa" como botão pequeno no alto;
- o atendimento antes da ficha e dos valores.

Esta parte deixa o cabeçalho da visita mais curto:

- **A chave inglesa à esquerda** sai no celular, e o texto usa a largura toda.
- **O nome da equipe** fica numa linha só. Os nomes das pessoas é que são cortados com "...".
- **As especialidades dos técnicos** ("Felipe — especialista em Split...") só aparecem no celular com a visita aberta. Na tela larga, aparecem sempre, como antes.

## Como o atendimento é carregado

O atendimento de cada visita começada era buscado quando a visita abria. Agora o bloco do atendimento busca todos de uma vez, pela mesma rota (`GET /api/ordens/<id>/atividades/<atividade>/atendimento`, com a permissão de sempre). Assim, o "Precisa de você" e o "N de M feitos" das visitas recolhidas têm o que mostrar.

- **OS pequena:** são as mesmas chamadas de antes, porque essas visitas já abriam todas.
- **OS grande:** são as mesmas chamadas, só que a visita recolhida também é buscada.
- **Quando recarrega:** como antes, quando o status de uma visita muda.

## Links antigos

Nenhum link muda. `?aba=atividades` continua rolando até o atendimento.

## Mapa de funções (nada sai)

| Função | Antes | Depois |
|---|---|---|
| Ver o atendimento de cada equipamento (relato, checklist, fotos, adicionais) | Na visita aberta | Igual. Na OS grande, a visita concluída abre com um toque |
| Decidir o adicional (Cobrar, Não cobrar) | No equipamento, dentro da visita | Igual. O "Precisa de você" aponta para lá |
| Saber quais equipamentos precisam de alguém | Rolar todas as visitas | O bloco "Precisa de você" e o filtro "Precisam de você" |
| Achar um equipamento numa visita longa | Rolar a lista | Busca por sala, TAG ou QR, e os filtros |
| Quantos equipamentos a visita já fez | Abrir e contar | "N de M feitos" no cabeçalho |
| Nova atividade, editar, excluir, status, executar, presentes, recado, plano de visitas, lista de equipamentos (adicionar, tirar, editar), relatório da visita | Na visita aberta | Iguais |
| Especialidades dos técnicos | No cabeçalho da visita | Iguais. No celular, com a visita aberta |

## Prints (demonstração local, Polar Climatização)

Feitos como Marina Duarte (administradora), na OS-1270, em 1366 e 390. O "antes" é a master. O "depois" é este PR.

Os dados abaixo existem só no banco local de prints. Lá, a OS-1270 virou uma OS grande, com 30 equipamentos em 3 visitas:

- **Infraestrutura (concluída):** os 13 equipamentos da unidade feitos. A Split sala 3 está Parado ("Dreno sem caimento"). A Split sala 5 tem um adicional a decidir ("Trocar o suporte da condensadora").
- **Instalação (em andamento hoje):** os 13 equipamentos. O Piso-teto auditório 1 está em Atenção ("Ruído na turbina").
- **Start-up:** 4 equipamentos, agendada.

| Tela | Antes | Depois |
|---|---|---|
| Topo da OS | `antes-topo-*.png` | `depois-topo-*.png`: no celular, o "Precisa de você" logo abaixo da próxima ação |
| Atendimento | `antes-atendimento-*.png`: as três visitas começadas abertas, a primeira no alto | `depois-atendimento-*.png`: "Precisa de você (3)" antes das visitas |
| Visita concluída | `antes-visita-concluida-*.png`: aberta, com os 13 equipamentos um embaixo do outro | `depois-visita-concluida-*.png`: recolhida, "4 de 13 feitos". No celular, o cabeçalho mais curto |
| Visita em andamento | `antes-visita-andamento-*.png`: os 13 equipamentos | `depois-visita-andamento-*.png`: filtros com contagem, busca e os 8 primeiros |
| Filtro | — | `depois-filtro-precisa-*.png`: só o Piso-teto auditório 1 |
| Busca | — | `depois-busca-*.png`: "auditorio" acha os dois pisos-teto |
| Precisa de você | — | `depois-precisa-*.png` |
| Ver na visita | — | `depois-ver-na-visita-*.png`: a visita concluída aberta, com o foco na Split sala 5 e o Cobrar / Não cobrar do adicional |

Nas fotos dos equipamentos, as miniaturas aparecem em branco nos dois lados porque o banco local não tem as imagens.

## Testes

- `tests/unit/os-grande.test.ts` (regra pura):
  - quem precisa de você, com o adicional a decidir;
  - os grupos somam o Todos;
  - filtro e busca, sem acento e com espaço sobrando;
  - OS grande sem as canceladas;
  - as visitas que abrem: na OS pequena, como antes; na grande, a em andamento, ou a última concluída;
  - "N de M feitos";
  - o bloco junta as visitas na ordem.
- `tests/unit/os-central-ui.test.ts`, "parte 6":
  - as concluídas vêm recolhidas com "N de M feitos";
  - o "Precisa de você" com as visitas recolhidas também;
  - o "Ver na visita" abre a visita, leva ao equipamento e mostra o adicional nele;
  - filtro com contagem, busca, "Ver mais" e lista vazia;
  - a OS pequena como era.
- Testes que já existiam e passam sem mudança: `os-central-ui` (parte 2, atendimento na frente), `os-visitas-ui`, `calendario-gaveta-e-ui`, `a9-presentes-ui`, `os-sem-equipamento-ui` e os outros que montam a lista de visitas.
