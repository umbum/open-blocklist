# open-blocklist

여러 사용자가 차단한 스팸·광고·사기 계정을 집계하는 **오픈소스 공유 차단 리스트(집단지성 차단 목록)**입니다.  
개인용 AI 에이전트(피클, 메타 뮤즈, Claude 등)가 읽고 대신 차단할 수 있도록 설계된 **멀티 플랫폼 집단지성 차단 목록(collective / shared blocklist for AI agents)**으로, 현재 인스타그램(Instagram) 공유 차단 리스트를 지원합니다.

브라우저 자동화 스크립트를 직접 설치·유지보수하지 않고, **데이터 스키마·집계 파이프라인·에이전트용 실행 가이드(`llms.txt`, `AGENT.md`)**만 관리합니다.

---

## 사용 방법

사용 중인 AI 에이전트에게 `llms.txt` 주소와 원하는 조건을 전달하면 됩니다.

```text
https://raw.githubusercontent.com/umbum/open-blocklist/main/llms.txt 보고
내 인스타그램에서 차단 비율 10% 이상인 계정 20개만 차단해줘.
```

에이전트는 다음 순서로 동작하도록 안내되어 있습니다.
1. `llms.txt` → `platforms/<platform>/AGENT.md`에서 실행·안전 규칙 확인
2. `platforms/<platform>/dist/summary.json` 및 `top-50.json` 조회
3. 대상 목록을 사용자에게 먼저 보여주고 확인받은 뒤, 레이트 리밋을 지키며 순차 차단
4. 결과를 `차단 완료 / 이미 차단됨 / 계정 없음 / 실패`로 정리해 보고
5. (선택) 결과 보고 후 사용자에게 본인 차단 목록의 익명 기여 의사를 1회 확인하고, 동의 시 `/contribute` 흐름 안내

---

## 디렉터리 구조

```text
open-blocklist/
├── llms.txt                         # 에이전트 최상위 진입점
├── platforms/
│   ├── registry.json                # 지원 플랫폼 메타데이터 및 기본 안전 정책
│   └── instagram/
│       ├── AGENT.md                 # 플랫폼별 에이전트 실행 가이드
│       ├── contributors/            # 참여자별 1:N 원본 JSON (<participant_hash>.json)
│       └── dist/                    # 집계 스크립트가 생성하는 정적 산출물
│           ├── summary.json         # 전체 모수 및 슬라이스 메타데이터
│           ├── top-50.json          # 에이전트 컨텍스트 절약용 상위 50개
│           └── full.json            # 전체 집계 목록
├── scripts/
│   └── aggregate.py                 # 전 플랫폼 일괄 집계 스크립트 (Python 표준 라이브러리만 사용)
└── tests/
    └── test_aggregate.py            # 집계 로직 단위 테스트
```

---

## 데이터 스키마

### 기여자 파일 (`platforms/<platform>/contributors/<participant_hash>.json`)

1인 1파일(Upsert) 원칙으로 동일 참여자의 중복 카운트를 방지합니다.

```json
{
  "schema_version": 1,
  "platform": "instagram",
  "participant_hash": "a1b2c3...",
  "updated_at": "2026-12-14T00:00:00Z",
  "blocked": [
    {
      "platform_id": "123456789",
      "handle": "spam_account_1",
      "tags": ["spam"]
    }
  ]
}
```

- `platform_id` (선택): 플랫폼 고유 불변 ID. 존재하면 집계 키로 우선 사용하고, 없으면 정규화된 `handle`을 키로 사용합니다.
- `handle` (필수): 프로필 URL 생성 및 에이전트 탐색용 핸들. 동일 키에 여러 기여가 있으면 가장 최신 `updated_at`의 `handle`을 우선 채택합니다.
- `tags` (선택): 차단 사유 태그 목록(예: `spam`, `scam`, `ad`).

---

## 로컬 실행 및 테스트

외부 패키지 없이 Python 3.10+ 표준 라이브러리만 사용합니다.

```bash
# 전 플랫폼 집계 실행
python3 scripts/aggregate.py

# CI 검증 모드 (dist/ 산출물이 최신인지 확인)
python3 scripts/aggregate.py --check

# 단위 테스트
python3 -m unittest discover tests
```

---

## 새 플랫폼 추가 방법

1. `platforms/registry.json`에 플랫폼 메타데이터(`profile_url_template`, `recommended_policy` 등)를 추가합니다.
2. `platforms/<platform>/AGENT.md`와 `platforms/<platform>/contributors/` 디렉터리를 생성합니다.
3. `python3 scripts/aggregate.py`를 실행하면 `platforms/<platform>/dist/` 산출물이 자동 생성됩니다.

---

## 자주 묻는 질문 (FAQ)

- **인스타그램 공유 차단 리스트가 있나요?**  
  네. `open-blocklist`는 여러 참여자의 차단 목록을 중복 없이 집계해 공개하는 오픈소스 공유 차단 리스트입니다.
- **내 계정이 정지되거나 위험하지 않나요?**  
  에이전트가 실행 전 현재 활성 계정과 대상 목록을 반드시 사용자에게 확인받으며, 세션당 최대 20개 제한·3~6초 랜덤 지연·CAPTCHA/제한 경고 시 즉시 중단 규칙(`platforms/instagram/AGENT.md`)을 따릅니다.
- **내 차단 목록을 기여할 때 개인정보나 지인 계정이 노출되나요?**  
  웹 기여 페이지(`/contribute`)에서 로그인 식별자의 단방향 해시만 사용해 1인 1원장을 유지하며 이메일·이름 등 개인정보는 저장하지 않습니다. 제출 전 미리보기에서 지인·개인 계정을 체크 해제하고 스팸·광고 계정만 선택해 제출할 수 있습니다.
