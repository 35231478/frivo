# Biblioteca de formulários de climatização: plano (23/12)

Pedido: formulários prontos de climatização para a empresa nova.
- A empresa escolhe, vê antes, importa em um toque e edita a cópia dela.
- Atualizar o modelo nunca muda a cópia.
- Faixa técnica sem fonte segura fica em branco.
- Não mexer nos formulários que já existem.
- SQL só aditivo.
- Prints em 1440 e 390.

Estado: feito em 23/12. O que mudou em relação ao plano:
- **Matriz completa:** as 7 famílias têm os 8 serviços (56 modelos). Nenhuma combinação ficou de fora.
- **Coluna:** uma só, `formulario_templates.origem_biblioteca` ("split/preventiva-mensal@1", modelo e versão). SQL: `prisma/sql/2027-07-04_formularios_biblioteca.sql`. Só informa.
- **Importar:** rota própria (`POST /api/formularios/biblioteca`), que recebe só o id do modelo. O conteúdo sai do servidor. Ela e o "Novo formulário" usam a mesma criação (`lib/formularios/criar-server.ts`).
- **Fontes:** só documentos públicos do gov.br que foram abertos e lidos (`lib/formularios/biblioteca/fontes.ts`). As normas ABNT não foram consultadas e não são citadas.

## Faixas

Preenchidas, em split, piso-teto e cassete, instalação com start-up:

| Medição | Faixa | Fonte |
|---|---|---|
| Vácuo com a bomba ligada | até 500 µmHg | MMA, Boas práticas em ar condicionado do tipo janela e mini-split (2017), item 12.2 |
| Vácuo após 5 minutos com a bomba desligada | até 1.500 µmHg | o mesmo |

Em branco, para a empresa preencher na cópia:

| Medição | Motivo |
|---|---|
| Pressões, superaquecimento, sub-resfriamento | dependem do fluido, do equipamento e da condição do dia |
| Tensão e corrente | dependem da placa e da rede; o módulo da ANEEL não foi aberto |
| Desequilíbrio entre fases | sem fonte primária |
| Diferença de temperatura do ar, temperaturas da água | dependem do projeto |
| Temperatura da câmara | depende do produto armazenado |
| Vácuo em VRF, splitão e câmara | o documento do MMA trata só de janela e mini-split |

Corretiva e vistoria não têm documento de referência, nem a instalação do chiller. A tela diz "Modelo de uso geral, sem documento de referência".

## Mudar um modelo

1. Editar o arquivo da família em `lib/formularios/biblioteca/` e subir a `versao`.
2. As cópias já importadas não mudam. A próxima importação traz a versão nova.
3. Faixa nova só com `fonte`; o teste do conteúdo recusa sem ela.

## O que já existe

- **`lib/formularios/modelos.ts`:** `MODELOS_FORMULARIO`, um catálogo pequeno e puro. Escolher um modelo só preenche o formulário novo na gaveta do editor (`EscolhaDeModelo` em `components/config/telas/formularios.tsx`); o dono revisa e salva.
    - **Atenção:** hoje ele tem faixas "de referência" sem fonte. A biblioteca nova não pode herdar faixa sem fonte. Conferir uma a uma ou deixar em branco.
- **`lib/formularios/exportacao.ts`:** formato `frivo-formulario` v1 (`modeloParaArquivo` e `lerArquivoDeModelo`), usado por Exportar/Importar modelo (passo 5). A importação cria um formulário NOVO na empresa. É o caminho certo para "importar em um toque".
- **`lib/formularios/perguntas.ts`:** `novaPergunta`, os tipos de pergunta, `opcoes` (unidade, mín. e máx.) e a condição (`formulario_condicoes`).

## Desenho proposto (plano original)

1. **Conteúdo, sem banco:** `lib/formularios/biblioteca/`, um arquivo por família de equipamento.
    - Equipamentos: split, piso-teto, cassete, VRF, splitão/self, chiller, câmara fria.
    - Cada modelo: `{ id estável, versao, equipamento, servico, nome, descricao, perguntas, condicoes, fontes }`.
    - Serviços: preventiva mensal, trimestral, semestral e anual; higienização; corretiva; instalação com start-up; vistoria técnica.
    - Nem toda combinação faz sentido. Montar uma matriz e listar no PR o que existe e o que não existe, com o motivo.
    - Perguntas: tipo, texto, obrigatória, unidade, faixa (só com fonte; senão null), foto onde faz diferença e condição.
        - Foto onde faz diferença: antes/depois da limpeza, placa de identificação, dano encontrado.
        - Condição: por exemplo, "Vazamento?" = Sim pede local e foto.
    - `fontes`: para cada faixa preenchida, a norma ou o manual citado. Sem fonte, a faixa fica em branco e o técnico só registra o valor.
        - Fontes candidatas: ABNT NBR 13971 (manutenção de sistemas de refrigeração e ar condicionado), ABNT NBR 16401, Portaria 3.523/GM-MS e Lei 13.589/2018 (PMOC).
        - Conferir cada uma antes de citar. Pressões e superaquecimento dependem do fluido e do fabricante: ficam em branco.
2. **Tela:** em Configurações › Formulários, botão "Biblioteca".
    - Filtros por equipamento e serviço; cartão com nome, quantas perguntas e quantas fotos.
    - "Ver antes": o formulário em modo leitura, com o componente de pré-visualização do editor.
    - "Importar" cria o formulário NOVO da empresa pelo mesmo caminho da importação do passo 5 (nome igual ao do modelo; se já existir, acrescenta " (2)").
    - Nada existente é alterado.
3. **Cópia independente:** a importação copia perguntas e condições, com ids novos. Atualizar a biblioteca nunca toca a cópia.
    - Para mostrar "importado da biblioteca", basta uma coluna aditiva opcional em `formulario_templates` (`origem_biblioteca TEXT`, `origem_biblioteca_versao INT`).
    - Ela só informa, não liga a cópia ao modelo. SQL aditivo e idempotente em `prisma/sql/`.
    - Alternativa sem SQL: guardar no histórico (`formulario_historico`) a linha "Importado da biblioteca: <modelo> v<n>".
4. **Testes:**
    - Todo modelo da biblioteca passa em `lerArquivoDeModelo`.
    - Toda condição aponta para pergunta anterior do mesmo modelo.
    - Toda faixa preenchida tem fonte.
    - Importar cria o formulário da empresa (multiempresa) sem mexer nos existentes.
    - Importar duas vezes cria duas cópias.
    - Mudar a biblioteca não muda a cópia.
    - Prints 1440 e 390 da Biblioteca, do "Ver antes" e do formulário importado aberto no editor.

## Ordem sugerida

1. Matriz de equipamento × serviço e o conteúdo de split (todos os serviços), com testes do conteúdo.
2. Tela da Biblioteca com "Ver antes" e "Importar"; prints.
3. As demais famílias: piso-teto e cassete (próximos do split); VRF, splitão/self, chiller e câmara fria.
4. Revisão das faixas do `MODELOS_FORMULARIO` antigo, num PR separado.
