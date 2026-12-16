# Ostrian Enterprise para Windows (.exe)

O app desktop é o **mesmo app web publicado** aberto numa janela própria. Toda atualização do site chega sozinha, sem reinstalar. O app web no navegador continua igual.

O que o `.exe` acrescenta:

- **Impressão direta na térmica**, sem a janela de impressão: cupom, pedido da cozinha e conta. Relatórios e documentos A4 continuam abrindo a janela para escolher a impressora.
- **Abrir junto com o Windows** e **abrir direto numa tela**:
  - Configurações → "Abrir na tela";
  - ou um atalho com `--pagina=cozinha`, `--pagina=pdv`, `--pagina=mesas`.
- **Menu**, que aparece ao apertar Alt:
  - Ostrian → Ir para / Nova janela;
  - Configurações e impressora (Ctrl+,);
  - Exibir → Tela cheia (F11), Zoom.
- **Tela "Sem conexão"**, que tenta de novo sozinha.

## Gerar o instalador

```bash
cd desktop
npm install
npm run dist        # gera dist/Ostrian-Enterprise-Setup-<versão>.exe
```

- `npm start` abre o app apontando para o site publicado.
- `npm run dev` abre o app apontando para o `npm run dev` do app web (`http://localhost:5173`).

Se o `npm install` não baixar o Electron (a pasta `node_modules/electron/dist` fica só com `locales`), extraia à mão o zip que ficou em `%LOCALAPPDATA%\electron\Cache\...\electron-v*-win32-x64.zip`:

1. Extraia o zip para `node_modules/electron/dist`.
2. Crie `node_modules/electron/path.txt` contendo `electron.exe`.

## Instalar no computador da loja

1. Rode `Ostrian-Enterprise-Setup-<versão>.exe`. O instalador ainda não é assinado. O Windows mostra "Editor desconhecido": clique em **Mais informações → Executar assim mesmo**.
2. Abra o app, aperte **Ctrl+,** e configure:
   - escolha a **impressora térmica** (ex.: Tomate POS80) e clique em **Imprimir teste**;
   - na cozinha, escolha **Abrir na tela: Cozinha** e marque **Abrir junto com o Windows**.

As configurações ficam em `%APPDATA%\Ostrian Enterprise\config.json` (a de quem usava a versão "Unyx Enterprise" é trazida automaticamente na primeira abertura).

## Versão nova do instalador

Só é preciso quando mudar algo desta pasta (`main.js`, impressão, menu). Mudanças no app web não pedem instalador novo.

1. Suba `version` no `package.json`.
2. Rode `npm run dist`.
