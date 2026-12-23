# Sistema de design do Frivo

> Este documento é a **identidade visual** citada em `docs/manifesto-produto-frivo.md` (lá chamada de `identidade-visual-frivo.md`): a referência aponta para cá, sem duplicar.

Fase 1 entregue: fundação (tokens, fontes, componentes-base), o shell global e duas telas-vitrine
(a central da OS e a lista de OS). Fase 2 em lotes: a varredura das demais telas, um PR por lote
(ver "Fase 2" abaixo). Este guia vale para as próximas varreduras.

## Princípios

- **Base neutra e um acento só.** O petróleo marca a ação principal, o item ativo, o foco e os links.
- **A cor do status tem função.** Verde = OK, âmbar = atenção, vermelho = atrasado, cinza = previsto,
  índigo = em deslocamento (o técnico a caminho; `docs/atividade-em-deslocamento.md`).
  A palavra sempre aparece junto; a cor só reforça.
- **Sem degradê, sem borda colorida à esquerda, sem emoji.** Respiro entre blocos: `gap-5`, `p-5`.
  - **Exceção registrada: o evento do calendário.** No cartão da OS do calendário o status é uma barra
    fina (3 px) à esquerda, sobre um cartão neutro — o desenho de calendário profissional (Google
    Calendar, Conta Azul). É pedido de produto e vale só ali (`components/calendario/calendario-grid.tsx`,
    `lib/calendario/cores.ts`); card, linha de lista e painel continuam sem faixa colorida. O teste
    `design-system.test.ts` garante que a barra não aparece em outro lugar.
  - **A lista de equipamentos da OS não tem mais barra** (item 17, pedido do Edione). Cada equipamento é um
    cartão (`components/tecnico/cartao-equipamento.tsx`) com o estado num chip à direita, cor = significado
    (A fazer neutro, Em andamento azul, Feito verde com ✓, Atenção âmbar, Parado vermelho, Não atendido
    cinza). A antiga `BarraEstado` de `components/tecnico/estado-linha.tsx` saiu; o teste trava que a barra
    de estado ficou só no calendário.
  - **Exceção registrada: a conta vencida** nas listas de Contas a receber e a pagar (decisão do Edione, como no
    Conta Azul): barra vermelha de 3 px à esquerda, linha branca, situação "Em aberto" e "venceu há N dias" embaixo
    do vencimento. Uma definição só (`components/financeiro/linha-conta.tsx`).
  - **Exceção registrada: a linha da OS no Meu dia** (A18, pedido do Edione). Na `LinhaOs` de
    `components/tecnico/meu-dia.tsx` (Meu dia e Agenda) a barra fina à esquerda é a COR DO TIPO DE OS
    (Cadastros › Tipos de OS, a mesma cor do calendário), e não mais o estado: o estado vai no ponto com o
    rótulo (`PontoEstado`; "Em andamento" verde com o ponto pulsando). Uma definição só, a `BarraTipo` de
    `components/tecnico/identidade-os.tsx`, com a mesma `LARGURA_BARRA`; ela também fica ao lado da
    identidade no topo da OS. Tipo sem cor cadastrada: sem barra. O teste trava as duas.
- **Acessível.** Contraste de 4.5:1 no texto, foco visível no teclado e `button`/`a`/`input` reais, com
  rótulo ligado ao campo.
- **Responsivo.** Toda tela é conferida em 390 px de largura.

## Tokens: fonte única em `lib/ui/tokens.ts`

O `tailwind.config.ts` lê os tokens desse arquivo e o `globals.css` usa via `theme()`. Não escreva hex
em componente.

| Papel | Token | Classe Tailwind |
|---|---|---|
| Fundo da página | `#F7F8FA` | `bg-surface-page` |
| Superfície (card, barra, campo) | `#FFFFFF` | `bg-white` |
| Borda | `#E4E7EC` | `border-surface-border` |
| Linha (divisória de lista) | `#EEF1F5` | `border-surface-linha`, `divide-surface-linha` |
| Texto | `#1A2230` | `text-ink` |
| Texto secundário | `#5B6472` | `text-ink-muted` |
| Suave (ícone, placeholder; **não** usar em texto para leitura, só tem 3.06:1) | `#8A94A6` | `text-ink-subtle` |
| Acento | `#0E7490` · hover `#0B5566` · claro `#E6F2F5` | `bg-acento`, `hover:bg-acento-hover`, `bg-acento-claro`, `text-acento` |
| OK | `#15803D` / `#E7F5EC` | `bg-ok-claro text-ok-texto`, `bg-ok` |
| Atenção | `#B45309` / `#FBF0E0` | `bg-atencao-claro text-atencao-texto` |
| Atrasado | `#B42318` / `#FBEAE8` | `bg-atrasado-claro text-atrasado-texto`, `bg-atrasado` |
| Previsto | `#475569` / `#EEF1F5` | `bg-previsto-claro text-previsto-texto` |
| Em deslocamento | `#4338CA` / `#EEF0FB` (texto `#3730A3`) | `bg-deslocamento-claro text-deslocamento-texto`, `bg-deslocamento` |

O **texto** das pílulas de OK e de atenção usa um tom um pouco mais escuro do mesmo matiz
(`#137A3A` e `#A14A07`). O motivo: as cores aprovadas sobre o próprio fundo claro dão 4.46:1, abaixo
de 4.5. A cor aprovada continua igual em ícone, barra e preenchimento sólido.

**Compatibilidade.** As escalas antigas (`primary-*`, `success-*`, `ink`, `surface`) foram mantidas como
nomes e remapeadas para a identidade nova (`primary-500` = acento, `success-500` = OK). Assim, o app
inteiro já herdou o acento. Em código novo, prefira os nomes semânticos.

**Forma.**
- Raio: `rounded-card` (14px) em cards; `rounded-lg` (10px) em botões e campos.
- Sombra: `shadow-card` (levíssima), `shadow-card-hover`, `shadow-elevated` (menus, modais, gavetas).

**Tipografia.**
- Archivo 600/700 (`font-display`) em títulos (`h1`/`h2` já usam), números e KPIs.
- Inter 400/500/600 (`font-sans`) no corpo e nos dados.
- Números alinhados: `tabular-nums`.

## Componentes-base

| Componente | Uso |
|---|---|
| `Button` (`components/ui/button.tsx`) | `primary` = acento sólido · `secondary` = borda · `ghost` = só texto · `outline` = borda com texto no acento · `danger` = atrasado. Foco: `focus-visible:ring-acento`. |
| Classes `.btn-primary/.btn-secondary/.btn-ghost/.btn-danger` | Mesmas regras para `<Link>`/`<a>` com cara de botão. |
| `Card`, `CardTitulo` (`card.tsx`) | Superfície branca, borda, raio 14px, sombra levíssima, `p-5`. Título em caixa-alta pequena. |
| `StatusPill` (`status-pill.tsx`) | Pílula por **tom**: `ok`, `atencao`, `atrasado`, `previsto`, `acento`, `deslocamento`, `ok-solido`, `atrasado-solido`. Mapas prontos: `TOM_ESTAGIO_OS`, `TOM_PRIORIDADE`, `TOM_PRAZO`. Classes CSS equivalentes: `.pill-ok`, `.pill-atencao`… e os `.badge-*` antigos já apontam para elas. |
| `Stepper` (`stepper.tsx`) | Andamento em etapas: feitos e atual no acento, futuros neutros; `<ol>` com `aria-current="step"`. |
| `Kpi` (`kpi.tsx`) | Número-chave com rótulo pequeno e valor em Archivo; vira `<button>` quando tem ação. |
| `Tabs` (`tabs.tsx`) | Sublinhado no acento, `aria-current`. |
| `Input`/`Select`/`Textarea`/`FormField` | Borda neutra, foco no acento, erro em atrasado; o `FormField` liga o `label` ao campo. |
| `Modal`/`Drawer` | Superfície branca, borda e `shadow-elevated`; cabeçalho branco com título em Archivo. A gaveta deixou o navy. |
| `ToggleSwitch` | Ligado = acento. |
| Tabelas (`.table-base`) | Cabeçalho em `bg-surface-page`, linhas separadas pela "linha", sem zebra. |

## O que foi restilizado nesta fase

- **Shell**: menu lateral claro (item ativo em acento claro, sem barrinha colorida, um tema só para
  Operacional e Financeiro), cabeçalho, menu inferior do celular, gaveta do celular, logo sólido.
- **Central da OS** (`/ordens/[id]`): cabeçalho, stepper, KPIs, ajuste manual, as 6 abas (Resumo,
  Atividades, Comercial, Materiais, Financeiro, Relatórios) e o bloco de serviços adicionais.
- **Lista de OS** (`/ordens`): navegação por data, busca, filtros (com rótulos ligados), chips,
  tabela, cartões, paginação e a barra de ações em massa.
- **Base**: todos os componentes de `components/ui` e a infraestrutura de listas
  (`components/listagem`), que as demais listas compartilham.

## Fase 2: varredura por lotes

Cada lote troca as cores soltas pelos tokens, tira degradê, emoji e borda colorida à esquerda e entra
na guarda do teste `tests/unit/design-system.test.ts` (lista `VARRIDAS`). A guarda reprova, nas pastas
varridas: classe de cor da paleta do Tailwind, degradê, `border-l-*` colorido, navy (`bg-sidebar`),
emoji e hex usado para pintar.

**Decisões que valem para todos os lotes**
- Categoria não é status: avatar, tipo de interação e afins usam acento ou neutro (previsto), nunca
  verde/âmbar/vermelho.
- Cor cadastrada pelo usuário (tipo de OS, equipe) aparece como **ponto** dentro de uma pílula neutra,
  nunca como fundo de texto branco (não dá para garantir contraste com uma cor qualquer).
- Linha de tempo com traço neutro à esquerda é permitida; faixa colorida não.
- O "✓" tipográfico (U+2713) não é emoji e pode ficar.

**Lote 1: uso diário** (feito)
- Execução da OS no escritório (`components/os/*`, `app/(dashboard)/ordens`), incluindo QR e checklist.
- App do técnico (`components/tecnico/*`, `app/tecnico`): cabeçalho branco no lugar do navy, barra de
  ações sem degradê, indicador de sincronização em pílulas claras, "Concluída" com ícone em vez de emoji.
- Calendário (mês, semana, gaveta de solicitações): cartão neutro, com o status numa barra fina à
  esquerda (a exceção registrada acima) e a prioridade por ícone em tom neutro. Histórico: fundo tingido +
  borda colorida → ponto de status em cartão branco → cartão inteiro pintado → o desenho atual, sóbrio.
  Detalhes em `docs/calendario.md`.
- Dashboard e Dashboard financeiro (`components/dashboard/*`, `app/(dashboard)/financeiro/page.tsx`),
  Nova OS, Prazos e SLA.

**Lote 2: cadastros** (feito)
- Cliente: ficha em abas (dados, contatos, endereços, comunicação, faturamento, contratos, portal,
  documentos, relacionamento) e lista. O "Salvar" passou a ser o botão primário (acento), não o verde.
  No celular, os botões do cabeçalho quebram linha em vez de sair da tela.
- Contratos: lista, formulário em abas, documentos e relatório de manutenções. A periodicidade é
  categoria e ficou neutra.
- Equipamentos: lista, perfil, formulário (sem degradê), cadastro por foto, tipo de equipamento e selos.
  O status da OS no histórico usa os mesmos tons da central.
- Colaboradores, equipes (montador sem emoji), frota (formulário, selos, CRLV por foto sem degradê,
  checklist), cadastros no padrão e os editores, orçamentos (lista, itens e envio).
- Hex em classe arbitrária (`bg-[#F8FAFC]`) também entrou na guarda.

**Lote 3: financeiro, estoque e configurações** (feito)
- Contas a receber e a pagar (lista, ações, formulário, boleto, cobrança), fluxo de caixa, contas
  bancárias, fornecedores, custo de pessoal e encargos, medições (lista, formulário, ações; o
  documento e a aprovação pública ficam no lote 4).
- Compras (pedidos, importar nota, conciliação, financeiro da nota) e estoque (lista, extrato,
  lançamento, preço de venda, situação).
- Configurações (seções, formulários, Inter, e-mail, portal, QR, impressão da OS, checklists),
  perfil (avatar sem degradê, "Salvar" no acento), leads do site, QR codes, importação de planilha,
  folha, "Sem permissão".
- Frivo IA: o botão flutuante e o cabeçalho do painel deixaram o navy (agora acento).
- "Enviar por WhatsApp" é secundário ao lado do e-mail (primário) também na medição.

**Lote 4: fora do painel** (feito)
- Login, esqueci e definir senha (painel e portal): o degradê navy virou fundo neutro; cartão branco com
  borda; logo escuro; "Entrar" no acento.
- Portal do cliente: cabeçalho branco com um filete no topo na cor da empresa (configurada no portal);
  texto e item ativo no acento, que tem contraste garantido. Sem emoji.
- Páginas públicas (relatório, relatório da OS, medição, orçamento, QR): cabeçalho branco no lugar do
  navy; o QR troca o degradê navy pelo mesmo filete na cor da empresa. Blocos de aprovação sem degradê;
  a caneta da assinatura usa o token de texto.
- Documentos (relatório, medição, orçamento, proposta): o selo com as iniciais da empresa ficou sólido
  no acento; "Resultado" sem faixa colorida à esquerda; Sim/Não com ícone em vez de emoji.
- Offline, splash e banner de instalação: base clara, sem navy, sem emoji.
- PWA: `manifest.json` com `theme_color` branco e `background_color` igual ao fundo; ícones regerados
  (`scripts/gen-pwa-icons.mjs`) em acento sólido.
- E-mails transacionais (`lib/email-templates.ts`) e QR do portal leem as cores dos tokens.
- O apelido `sidebar` (navy) saiu do `tailwind.config.ts`: nenhuma tela usa mais.

## Varredura seguinte: o que falta

Inventário pelo código, com o número de classes de cor fora do sistema (`gray-*`, `red-*`, `blue-*`…),
degradês e emojis. Essas telas já herdam o acento, as fontes e os componentes-base; falta trocar as
cores soltas pelos tokens e conferir respiro e status.

**Prioridade 1: telas de uso diário** (feito no lote 1)
1. Execução da OS no escritório: `components/os/execucao-equipamento.tsx` (65), `atividade-execucao.tsx` (32), `scanner-qr.tsx`.
2. App do técnico: casca/cabeçalho próprios, `components/tecnico/*` (Meu dia, execução, equipamento; tem degradê e emoji).
3. Calendário: `components/calendario/calendario-grid.tsx`, `solicitacoes-gaveta.tsx`.
4. Dashboard (`components/dashboard/*`) e Dashboard financeiro (`app/(dashboard)/financeiro/page.tsx`).
5. Nova OS / Editar OS (`app/(dashboard)/ordens/nova`).

**Prioridade 2: cadastros e formulários** (feito no lote 2; o documento e a aprovação pública do
orçamento passaram para o lote 4)
6. Cliente: `components/forms/cliente-form.tsx` (52), `unidades-manager` (42), `unidades-local` (31), `contatos-*`, `interacoes-manager`, `anexos-*`, `cliente-contratos`.
7. Contratos: `contrato-form` (45), `contratos-lista-client` (38), `contrato-documentos`, `relatorio-contratos-client`.
8. Equipamentos: `tipo-equipamento` (36), `cadastro-por-foto` (32), `equipamento-perfil` (29), `equipamento-form` (degradê), `selos`.
9. Colaboradores/Equipes: `colaboradores-lista-client` (27), `montador-equipes` (emoji), `tecnico-form`, `colaborador-form`.
10. Frota: `veiculo-form`, `veiculos/selos`, `crlv-por-foto` (degradê), `checklist-preenchimento`, `veiculos-lista-client`.
11. Cadastros no padrão: `cadastros/cadastro-padrao`, editores (`tipo-equipamento`, `tabela-preco`).

**Prioridade 3: financeiro, estoque e configurações** (feito no lote 3)
12. Contas a receber/pagar (ações), medições (`components/medicao/*`, degradê), compras/notas (`conciliacao-nota`), estoque.
13. Configurações: `configuracoes-client`, `configuracoes/formularios`, Inter, QR, perfil (degradê).
14. Leads do site, QR codes, importação de planilha, folha.

**Prioridade 4: fora do painel** (feito no lote 4)
15. Login, esqueci/definir senha: fundo em degradê navy → base neutra.
16. Portal do cliente (`app/(portal)`, `components/portal`): degradê e emoji.
17. Páginas públicas (orçamento, medição, relatório, QR) e o documento do relatório da OS: cabeçalho navy (`bg-sidebar`) e degradê.
18. Offline, splash do PWA e `manifest.json` (`theme_color`/`background_color` ainda navy).

Com o lote 4, a varredura da fase 2 cobre todas as pastas de `app/` e `components/`: a contagem abaixo
dá zero, e o teste `design-system` reprova qualquer volta de cor solta, degradê, faixa colorida à
esquerda, navy, emoji ou hex de pintura. Para conferir:

```bash
grep -rEo "\b(bg|text|border|ring|divide)-(gray|slate|red|amber|orange|yellow|green|emerald|blue|sky|cyan|indigo|violet|purple|pink|rose|teal|lime)-[0-9]{2,3}\b" app components | wc -l
```
