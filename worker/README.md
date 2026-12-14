# open-blocklist Worker (Cloudflare Workers + D1)

기여 수집(Google/Kakao OAuth + 비공개 D1 원장)과 공개 에이전트 엔드포인트(`/llms.txt`, `/platforms/:id/AGENT.md`, `/platforms/:id/dist/*.json`)를 단일 도메인에서 서빙하는 Cloudflare Workers 앱입니다.

## 최초 배포 절차

1. Cloudflare 로그인 및 D1 데이터베이스 생성:
   ```bash
   cd worker
   npm install
   npx wrangler login
   npx wrangler d1 create open-blocklist-db
   ```
   출력된 `database_id`를 `worker/wrangler.toml`의 `database_id`에 반영합니다.

2. D1 마이그레이션 적용:
   ```bash
   npm run db:migrate:remote
   ```

3. 시크릿 등록 (Cloudflare Secrets):
   ```bash
   npx wrangler secret put SERVER_SECRET        # openssl rand -hex 32
   npx wrangler secret put GOOGLE_CLIENT_ID
   npx wrangler secret put GOOGLE_CLIENT_SECRET
   npx wrangler secret put KAKAO_CLIENT_ID
   npx wrangler secret put KAKAO_CLIENT_SECRET
   ```
   OAuth 콘솔의 Redirect URI에는 아래 주소를 등록합니다:
   - Google: `https://<your-worker-host>/auth/google/callback`
   - Kakao: `https://<your-worker-host>/auth/kakao/callback`

4. 배포:
   ```bash
   npm run deploy
   ```

## 로컬 개발 및 테스트

```bash
cp .dev.vars.example .dev.vars
npm run db:migrate:local
npm run typecheck
npm test
npm run dev
```
