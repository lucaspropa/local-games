# Release & CI/CD — `local-games`

Este documento descreve o fluxo de versionamento (Git Flow), a validação contínua (CI), a geração do **APK Android assinado** via GitHub Actions e o link direto de download da última versão.

---

## Download da Última Versão (APK Android Host)

Baixe sempre o APK mais recente assinado diretamente em:

https://github.com/lucaspropa/local-games/releases/latest

> O aplicativo Android (`android-host/`) embute o servidor Node.js + WebSocket e o frontend estático **100% offline** usando Capacitor + `@capawesome/capacitor-nodejs`.

---

## Git Flow

```text
feature/*  -->  develop  -->  main  -->  tag vX.Y.Z (ex.: v1.0.0)
```

1. **Desenvolvimento:** crie branches `feature/<nome>` (ou `fix/<nome>`) a partir de `develop`.
2. **Integração (`develop`):** ao abrir PR ou fazer push em `develop`, o workflow [CI](../.github/workflows/ci.yml) executa:
   - `npm ci`
   - `npm run lint` (Oxlint)
   - `npm test` (todos os modos em `server/src/modes/*.test.ts`)
   - `npm run build` (`shared`, `client` e `server`)
   - **Auditoria 100% offline** (falha se houver qualquer `http://` ou `https://` em `client/index.html` ou `client/src/**`)
3. **Produção (`main`):** abra Pull Request de `develop` para `main` (o CI valida novamente).
4. **Publicação de Release (`vX.Y.Z`):** na `main`, crie e envie uma tag semântica:
   ```bash
   git checkout main
   git pull origin main
   git tag v1.0.0
   git push origin v1.0.0
   ```
   O workflow [Release APK](../.github/workflows/release-apk.yml) gera, assina, renomeia (`local-games-host-v1.0.0.apk`) e anexa o APK automaticamente na GitHub Release com notas geradas automaticamente.

---

## Secrets Necessários no GitHub

Configure em **Settings → Secrets and variables → Actions → New repository secret**:

| Secret | Descrição |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | Arquivo `.keystore` codificado em Base64 (sem quebras de linha) |
| `ANDROID_KEYSTORE_PASSWORD` | Senha da keystore |
| `ANDROID_KEY_ALIAS` | Alias da chave de assinatura |
| `ANDROID_KEY_PASSWORD` | Senha da chave privada |

### Como gerar a keystore localmente (NUNCA commite o arquivo)

```bash
keytool -genkeypair -v -storetype JKS \
  -keystore release.keystore \
  -alias local-games-host \
  -keyalg RSA -keysize 2048 -validity 10000
```

### Como converter para Base64

- **Linux / macOS:**
  ```bash
  base64 -w 0 release.keystore
  ```
- **Windows (PowerShell):**
  ```powershell
  [Convert]::ToBase64String([IO.File]::ReadAllBytes("release.keystore")) | Set-Clipboard
  ```

Cole o resultado no secret `ANDROID_KEYSTORE_BASE64` e guarde o arquivo `release.keystore` em local seguro fora do repositório.

---

## Build Local do `android-host` (Opcional)

Requer **Node.js 22+**, **Java 21 (Temurin)** (exigido pelo Capacitor 9 / AGP 9) e **Android SDK**.

```bash
# 1. Build do monorepo na raiz
npm run build

# 2. Preparar bundle Node.js + assets do cliente
cd android-host
npm ci
node scripts/prepare-assets.mjs
npx cap sync android

# 3. Gerar APK (unsigned se as variáveis de keystore não estiverem definidas)
cd android
./gradlew assembleRelease
```

---

## Segurança e Regras de Repositório

Os arquivos abaixo são bloqueados tanto no `.gitignore` da raiz quanto em `android-host/.gitignore`:
- `*.apk`, `*.aab`, `*.keystore`, `*.jks`
- `android-host/android/app/build/`
- `android-host/android/.gradle/`
- `android-host/nodejs-assets/nodejs-project/main.js`
- `android-host/nodejs-assets/nodejs-project/public/`

No workflow de release, a keystore decodificada em `${{ runner.temp }}/release.keystore` é removida automaticamente ao final (`if: always()`).
