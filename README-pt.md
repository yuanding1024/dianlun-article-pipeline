# Dianlun · 典论 — bancada de redação longa

> Uma bancada de escrita chinesa de formato longo sobre [DeepSeek Harness](https://github.com/deepseek-ai) (DSH):
> **de uma frase de tema a um rascunho reescrito vinte vezes — tudo na sua própria máquina.**

> 版本：v20.1.0（DSH bundle 插件）

> 🌐 [English](README.md) ｜ [中文](README-zh.md) ｜ [Español](README-es.md) ｜ **Português**（este arquivo）｜ [हिन्दी](README-hi.md)

> Nota de renomeação: o projeto agora se chama **Dianlun** (repositório `dianlun-article-pipeline`); o pacote do plugin, os comandos de barra e os textos da interface ainda usam `lunheng` / 论衡 por compatibilidade com versões anteriores.

Dianlun nasceu como uma **pipeline de escrita profunda de 9 papéis** (tema → busca → análise → redação → crítica → auditoria → revisão → figuras → verificação final). O v20 adiciona uma **bancada de duas etapas**: gera um primeiro rascunho com um clique e depois opera sobre ele parágrafo a parágrafo. Ambos compartilham um único modelo de documento em blocos: cada caractere editado na interface volta ao disco como um arquivo Markdown.

---

## Recursos

| | Recurso | Em uma frase |
|---|---|---|
| 🚀 | **Fluxo em duas etapas** | L1 «rascunho rápido» preenche um formulário e emite o rascunho em streaming; L2 «mesa de pré-visualização» abre no mesmo lugar para polir linha a linha, sem saltos nem copiar e colar |
| 🩺 | **Cirurgia de parágrafos** | Passe o mouse em qualquer parágrafo →【expandir / condensar / acadêmico / reescrever / humanizar】; depois clique no vermelho para restaurar, no verde para remover e no branco para editar antes de aceitar ou rejeitar |
| ✏️ | **Edição direta** | Dê um clique duplo em qualquer parágrafo para digitar direto; Ctrl+Enter / Esc / perder o foco salva, e Ctrl+Z desfaz |
| 🎯 | **Material de fundo real** | Cole o fluxo real do evento, falas de entrevistas ou fatos que devem aparecer; o modelo escreve a partir deles em vez de inventar |
| ↩️ | **Desfazer tudo** | Cada aceitação ou edição direta é um snapshot; pilha de desfazer de 20 passos com Ctrl/Cmd+Z ou o botão da barra |
| 🔑 | **Traga sua própria chave** | Presets DeepSeek, Kimi, Qwen, GLM ou OpenAI, ou seu próprio endpoint; a chave é gravada apenas em `~/.dsh/lunheng/credentials.json`, nunca exibida nem registrada |
| 💾 | **Salvamento automático local** | Salvamento com debounce de 2 segundos em `run/<projeto>/doc.json`; a lista de histórico volta a qualquer rascunho anterior |
| 📤 | **Quatro formatos de exportação** | Word / PDF / Markdown / TXT — prontos para entregar |
| 🎛️ | **30 cenários × 9 tons** | De trabalhos de curso e propostas a artigos longos, cada um com sua extensão padrão |
| 🕵️ | **Pipeline de 9 papéis** | T1–T9, nenhum substituível; evidência triangulada + portão M mecânico de 26 itens + auditoria G0–G14 + portão de vestígios de IA em chinês |
| 📦 | **Zero dependências de terceiros** | `lib/index.js` é ESM puro e não importa nenhum módulo do host; a compilação é concatenação de texto, sem bundler |

## Instalação

Distribuído via **GitHub** — este repositório é o pacote instalável (`lib/client.js` está incluído). O pacote npm `lunheng-article-pipeline` pertence a outro mantenedor upstream; **não** o instale esperando este código v20.

Requer DSH (CLI `dsh`), Node 22+ e pnpm:

```bash
git clone https://github.com/yuanding1024/dianlun-article-pipeline.git
dsh plugin --profile <profile> add "file:<caminho absoluto para sua cópia do dianlun>"
```

No Windows você também pode rodar o instalador incluído (faz backup dos 5 arquivos de execução, verifica hashes e reverte se falhar):

```powershell
powershell -File dev/install-package.ps1 -TargetDir "$env:USERPROFILE\.dsh\profiles\<profile>\node_modules\lunheng-article-pipeline\lib"
```

Reinicie o DSH (incluindo a bandeja) depois. O plugin registra duas skills **sob demanda**:

- `lunheng-article-pipeline` — a skill principal: a pipeline de escrita profunda de 9 papéis
- `lunheng-commands` — um invólucro fino que expõe 13 comandos de barra `/lunheng-*` (draft / resume / cite / audit / journal / ppt / history / rollback / status / stats / gate / abort / help)

Pré-requisitos, compatibilidade de versões e versões incompatíveis conhecidas: [`docs/installation.md`](docs/installation.md).

## Uso

### 1. Obter um primeiro rascunho (L1)

Clique em «论衡运行» na barra lateral → escolha cenário / tom / modelo, digite um tema, ajuste o controle de palavras → **生成初稿**. O Markdown chega em streaming e vira blocos editáveis conforme aparece. Rascunhos existentes podem ser colados com «导入文本» e polidos diretamente.

### 2. Operar (L2)

A mesa de pré-visualização abre automaticamente: um sumário de 280 px à esquerda salta para qualquer seção; ao passar o mouse por um parágrafo sua barra aparece; os resultados de reescrita aparecem como diff — aceitar grava, rejeitar descarta, desfazer retrocede.

### 3. Entregar

No canto superior direito «导出 ▾» → Word / PDF / Markdown / TXT. O PDF passa pela impressão do navegador, então o layout coincide com o arquivo.

### 4. Ir a fundo (a pipeline)

Para textos longos que exigem literatura, dados e casos verificados de forma cruzada (artigos acadêmicos, análise setorial), use a pipeline de 9 papéis:

```
/lunheng-draft <tema> ──► busca paralela T1/T2/T3 ──► análise T4 ──► sumário confirmado por humano ──► redação T5
                                      └─► crítica T6 ──► auditoria T7 (G0–G14) ──► verificação final T8 (portão M) ──► entrega
```

Comandos e portões de etapa: [`skills/lunheng-commands/SKILL.md`](skills/lunheng-commands/SKILL.md).

## Convenções de desenvolvimento

**Zero dependências de terceiros é uma restrição rígida**, não um slogan:

- O lado do host usa apenas módulos nativos do Node; o cliente é lazy-CJS escrito à mão — sem React, sem bundler
- `src/client.base.js` é a base; `src/parts/*.js` são concatenados **literalmente** na fábrica por ordem de nome de arquivo (ver `build/build-client.mjs`)
- Depois de mexer em `src/parts/`, recompile e verifique:

```bash
node build/build-client.mjs          # gera lib/client.js
node build/build-client.mjs --check   # falha (exit 1) se o artefato estiver fora de sincronia com as fontes
```

- Os testes rodam em `node --test`. Se o ambiente proíbe processos filhos com pipes (CI em sandbox ou agentes), use o modo monoprocesso:

```bash
node --test --test-isolation=none "tests/*.test.mjs"
```

- Cada marco é etiquetado `phase-N-accepted`, um por documento de «etapa»
- Toda proteção de segurança precisa de teste; qualquer nova superfície de leitura/escrita deve atualizar `SECURITY.md`

## Segurança

Três superfícies HTTP — o painel de execução somente leitura, a ponte de modelos e o armazém local de documentos — estão **ativas por padrão**, mas só escutam em loopback, cada uma protegida por um cabeçalho personalizado + verificação de mesma origem + uma cerca de caminhos de três camadas (lexical → estrutural → realpath).

**Leia antes de instalar**: [`SECURITY.md`](SECURITY.md) — interruptores, padrões, riscos residuais e como reportar uma vulnerabilidade. O texto dos documentos exportados é sempre escapado e os links só permitem `http/https/mailto` ou caminhos relativos.

## Agradecimentos

Construído sobre o projeto anterior **lunheng-article-pipeline** (MIT, por 左运来 ([@zuoyunlai](https://github.com/zuoyunlai))).
A bancada v20 (interface de duas etapas), a ponte de modelos BYOK, o armazém local e a exportação multiformato ampliam essa base; o aviso de copyright original é mantido em [`LICENSE`](LICENSE).

- Projeto original: <https://github.com/zuoyunlai/lunheng-article-pipeline-dsh>
- Linha de versões anteriores: <https://github.com/zuoyunlai/lunheng-article-pipeline>

## Licença

[MIT](LICENSE). Uso comercial, modificação e redistribuição são permitidos; mantenha o aviso de copyright.

## Documentação

| Procurando | Vá para |
|---|---|
| Instalar ou não | [`docs/installation.md`](docs/installation.md) |
| Arquitetura e papéis | [`docs/architecture.md`](docs/architecture.md) |
| Contratos por recurso | [`docs/usage.md`](docs/usage.md) / [`docs/阶段7-接口契约.md`](docs/阶段7-接口契约.md) |
| API da ponte de modelos | [`docs/模型桥.md`](docs/模型桥.md) |
| Erros e solução de problemas | [`docs/troubleshooting.md`](docs/troubleshooting.md) / [`docs/faq.md`](docs/faq.md) |
