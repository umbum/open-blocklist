import { Hono } from "hono";
import type { Env } from "../domain/types.js";

const GITHUB_REPO_URL = "https://github.com/umbum/open-blocklist";

const FAQ_ITEMS: ReadonlyArray<{ question: string; answer: string }> = [
  {
    question: "인스타그램 공유 차단 리스트가 있나요?",
    answer:
      "네. open-blocklist는 여러 사용자가 차단한 스팸·광고·사기 계정을 집계해 공개하는 오픈소스 집단지성 공유 차단 리스트입니다. 개인용 AI 에이전트(피클, 메타 뮤즈, Claude 등)에게 llms.txt 주소를 전달하면 차단 비율이 높은 계정을 대신 차단할 수 있습니다.",
  },
  {
    question: "내 인스타그램 계정이 정지되거나 위험하지 않나요?",
    answer:
      "open-blocklist는 브라우저 자동화 매크로를 배포하지 않고, AI 에이전트가 지키는 안전 가이드(AGENT.md)를 제공합니다. 차단 전 현재 활성 계정과 대상 목록을 반드시 사용자에게 확인받고, 세션당 최대 20개 제한 및 3~6초 랜덤 지연, CAPTCHA·제한 경고 감지 시 즉시 중단 규칙을 따릅니다.",
  },
  {
    question: "내 차단 목록을 기여하면 개인정보나 지인 계정이 노출되나요?",
    answer:
      "이메일·이름 등 개인정보는 저장하지 않으며 로그인 식별자의 단방향 해시만 사용해 1인 1원장(중복 방지)을 유지합니다. 제출 전 미리보기 화면에서 지인이나 개인 계정의 체크를 해제하고 스팸·광고 계정만 선택해 제출할 수 있습니다.",
  },
  {
    question: "어떤 AI 에이전트에서 사용할 수 있나요?",
    answer:
      "웹 문서를 읽고 브라우저를 조작할 수 있는 개인용 AI 에이전트라면 어디서든 사용할 수 있습니다. llms.txt 표준 진입점과 플랫폼별 AGENT.md 가이드를 제공하므로 피클(Pickle), 메타 뮤즈(Meta Muse), Claude 등에서 동일한 방식으로 동작합니다.",
  },
];

const SHARED_STYLES = `
    :root { --bg: #0f1115; --card: #181c23; --border: #2a303c; --text: #eef1f6; --muted: #9aa4b2; --accent: #4f8cff; --ok: #34c759; --warn: #ff9f0a; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: var(--bg); color: var(--text); line-height: 1.6; }
    main { max-width: 760px; margin: 0 auto; padding: 32px 16px 64px; }
    nav { display: flex; justify-content: space-between; align-items: center; margin-bottom: 24px; font-size: 0.92rem; }
    nav a { text-decoration: none; color: var(--muted); }
    nav a.brand { color: var(--text); font-weight: 700; font-size: 1rem; }
    nav .links { display: flex; gap: 14px; }
    h1 { font-size: 1.7rem; margin: 0 0 10px; line-height: 1.3; }
    h2 { font-size: 1.15rem; margin: 0 0 12px; }
    p { color: var(--muted); margin: 0 0 12px; }
    a { color: var(--accent); }
    ul { color: var(--muted); margin: 0 0 12px; padding-left: 20px; }
    li { margin-bottom: 6px; }
    .card { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 20px; margin-top: 16px; }
    .row { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }
    button, .btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; padding: 10px 16px; border-radius: 8px; border: 1px solid var(--border); background: #232936; color: var(--text); font-size: 0.95rem; font-weight: 600; cursor: pointer; text-decoration: none; }
    button.primary, .btn.primary { background: var(--accent); border-color: var(--accent); color: #fff; }
    button:disabled { opacity: 0.5; cursor: not-allowed; }
    .kakao { background: #fee500; border-color: #fee500; color: #191919; }
    textarea, select { width: 100%; background: #101319; color: var(--text); border: 1px solid var(--border); border-radius: 8px; padding: 10px; font-family: ui-monospace, SFMono-Regular, monospace; font-size: 0.9rem; }
    .list { max-height: 260px; overflow-y: auto; border: 1px solid var(--border); border-radius: 8px; padding: 8px 12px; margin: 12px 0; background: #101319; }
    .list label { display: flex; align-items: center; gap: 8px; padding: 4px 0; font-family: ui-monospace, monospace; font-size: 0.9rem; }
    .status { font-size: 0.9rem; margin-top: 10px; }
    .ok { color: var(--ok); }
    .warn { color: var(--warn); }
    pre { background: #101319; border: 1px solid var(--border); border-radius: 8px; padding: 12px; overflow-x: auto; font-size: 0.85rem; white-space: pre-wrap; margin: 0 0 12px; }
    .faq-item { border-top: 1px solid var(--border); padding: 12px 0; }
    .faq-item:first-of-type { border-top: 0; padding-top: 0; }
    .faq-item h3 { font-size: 1rem; margin: 0 0 6px; color: var(--text); }
    .faq-item p { margin: 0; font-size: 0.94rem; }
    details { margin-top: 12px; border-top: 1px solid var(--border); padding-top: 12px; }
    summary { cursor: pointer; color: var(--muted); font-size: 0.92rem; font-weight: 600; }
    .hidden { display: none; }
`;

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replaceAll("<", "\\u003c");
}

function renderLandingHtml(origin: string): string {
  const canonicalUrl = `${origin}/`;
  const llmsUrl = `${origin}/llms.txt`;
  const title = "open-blocklist — 인스타그램 공유 차단 리스트 · AI 에이전트 집단지성 차단 목록";
  const description =
    "여러 사용자가 차단한 스팸·광고·사기 계정을 집계하는 오픈소스 공유 차단 리스트(collective blocklist). 피클·뮤즈·Claude 등 개인용 AI 에이전트에 llms.txt를 전달해 안전하게 대신 차단하세요.";

  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "SoftwareApplication",
        name: "open-blocklist",
        applicationCategory: "UtilitiesApplication",
        operatingSystem: "Web",
        url: canonicalUrl,
        description,
        isAccessibleForFree: true,
        sameAs: [GITHUB_REPO_URL],
      },
      {
        "@type": "FAQPage",
        mainEntity: FAQ_ITEMS.map((item) => ({
          "@type": "Question",
          name: item.question,
          acceptedAnswer: {
            "@type": "Answer",
            text: item.answer,
          },
        })),
      },
    ],
  };

  const faqHtml = FAQ_ITEMS.map(
    (item) => `
      <div class="faq-item">
        <h3>${escapeHtml(item.question)}</h3>
        <p>${escapeHtml(item.answer)}</p>
      </div>`,
  ).join("");

  const samplePrompt = `${llmsUrl} 보고\n내 인스타그램에서 차단 비율 10% 이상인 계정 20개만 차단해줘.`;

  return `<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="open-blocklist" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
  <meta name="twitter:card" content="summary" />
  <meta name="twitter:title" content="${escapeHtml(title)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  <script type="application/ld+json">${serializeJsonLd(structuredData)}</script>
  <style>${SHARED_STYLES}</style>
</head>
<body>
  <main>
    <nav>
      <a class="brand" href="/">open-blocklist</a>
      <div class="links">
        <a href="/contribute">차단 목록 기여</a>
        <a href="/llms.txt">llms.txt</a>
        <a href="${GITHUB_REPO_URL}" rel="noopener noreferrer" target="_blank">GitHub</a>
      </div>
    </nav>

    <header>
      <h1>인스타그램 공유 차단 리스트 — open-blocklist</h1>
      <p>여러 사용자가 차단한 스팸·광고·사기 계정을 집계하는 <strong>오픈소스 집단지성 차단 목록(collective blocklist)</strong>입니다. 개인용 AI 에이전트(피클, 메타 뮤즈, Claude 등)가 <code>llms.txt</code>와 플랫폼 가이드를 읽고 대신 안전하게 차단합니다.</p>
      <div class="row" style="margin-top: 16px;">
        <a class="btn primary" href="/contribute">내 차단 목록 기여하기</a>
        <a class="btn" href="/llms.txt">llms.txt 보기</a>
        <a class="btn" href="${GITHUB_REPO_URL}" rel="noopener noreferrer" target="_blank">GitHub 저장소</a>
      </div>
    </header>

    <section class="card">
      <h2>AI 에이전트 사용 방법</h2>
      <p>사용 중인 AI 에이전트에게 아래 프롬프트를 그대로 붙여넣으면, 에이전트가 차단 대상 목록을 먼저 보여주고 확인받은 뒤 순차적으로 차단합니다.</p>
      <pre id="sample-prompt">${escapeHtml(samplePrompt)}</pre>
      <div class="row">
        <button id="btn-copy">프롬프트 복사</button>
        <span id="copy-status" class="status" style="margin-top: 0;"></span>
      </div>
    </section>

    <section class="card">
      <h2>설계 원칙과 안전 규칙</h2>
      <ul>
        <li><strong>1인 1원장 중복 방지</strong>: Google 또는 카카오 로그인 식별자의 단방향 해시만 사용해 중복 집계를 막으며, 이메일·이름 등 개인정보는 저장하지 않습니다.</li>
        <li><strong>지인 계정 제외</strong>: 차단 목록을 기여할 때 미리보기에서 지인·개인 계정을 체크 해제한 뒤 제출할 수 있습니다.</li>
        <li><strong>레이트 리밋 보호</strong>: 세션당 최대 20개 제한, 3~6초 랜덤 지연, CAPTCHA·제한 경고 시 즉시 중단 규칙을 <code>AGENT.md</code>에 명시합니다.</li>
        <li><strong>멀티 플랫폼 확장</strong>: Instagram을 시작으로 플랫폼별 <code>AGENT.md</code>와 집계 데이터(<code>summary.json</code>, <code>top-50.json</code>, <code>full.json</code>)를 표준 스키마로 제공합니다.</li>
      </ul>
    </section>

    <section class="card" id="faq">
      <h2>자주 묻는 질문 (FAQ)</h2>
      ${faqHtml}
    </section>
  </main>

  <script>
    const copyBtn = document.getElementById("btn-copy");
    const copyStatus = document.getElementById("copy-status");
    const samplePrompt = document.getElementById("sample-prompt");
    copyBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(samplePrompt.textContent || "");
        copyStatus.className = "status ok";
        copyStatus.textContent = "복사되었습니다.";
      } catch {
        copyStatus.className = "status warn";
        copyStatus.textContent = "복사에 실패했습니다. 직접 선택해 복사해 주세요.";
      }
    });
  </script>
</body>
</html>`;
}

function renderContributeHtml(origin: string): string {
  const canonicalUrl = `${origin}/contribute`;
  const title = "open-blocklist — 차단 목록 기여";
  const description =
    "인스타그램 공유 차단 리스트(open-blocklist)에 내 차단 목록을 익명으로 기여하세요. 지인 계정은 제외하고 제출할 수 있으며 개인정보는 저장하지 않습니다.";

  return `<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="open-blocklist" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
  <style>${SHARED_STYLES}</style>
</head>
<body>
  <main>
    <nav>
      <a class="brand" href="/">open-blocklist</a>
      <div class="links">
        <a href="/">소개</a>
        <a href="/llms.txt">llms.txt</a>
        <a href="${GITHUB_REPO_URL}" rel="noopener noreferrer" target="_blank">GitHub</a>
      </div>
    </nav>

    <h1>차단 목록 기여</h1>
    <p>개인용 AI 에이전트(피클, 뮤즈 등)가 읽고 대신 차단하는 집단지성 차단 목록입니다. <a href="/llms.txt">llms.txt 보기</a></p>

    <section class="card" id="auth-card">
      <h2>1. 소셜 인증 (별도 계정 없음 — Google 또는 카카오)</h2>
      <p>open-blocklist 자체 회원가입·아이디·비밀번호는 없습니다. 1인 1원장 중복 방지용으로 Google 또는 카카오 OAuth만 사용하며, 이메일·이름 등 개인정보는 저장하지 않고 고유 식별자의 단방향 해시만 보관합니다.</p>
      <div id="logged-out" class="row">
        <a class="btn" id="btn-google" href="/auth/google">Google로 계속하기</a>
        <a class="btn kakao" id="btn-kakao" href="/auth/kakao">카카오로 계속하기</a>
      </div>
      <div id="logged-in" class="hidden">
        <div class="row" style="justify-content: space-between;">
          <span id="user-info"></span>
          <button id="btn-logout">로그아웃</button>
        </div>
      </div>
    </section>

    <section class="card hidden" id="upload-card">
      <h2>2. 차단 목록 제출 (지인 제외 후 저장)</h2>
      <p>제출할 핸들을 줄바꿈(또는 쉼표)으로 입력하고 바로 제출하세요. 재제출 시 기존 내 목록을 덮어씁니다.</p>
      <div class="row" style="margin-bottom: 10px;">
        <select id="platform-select" aria-label="플랫폼 선택" style="max-width: 220px;">
          <option value="instagram">Instagram</option>
        </select>
      </div>
      <textarea id="raw-input" aria-label="차단할 계정 핸들 목록" rows="5" placeholder="@spam_account_1&#10;@spam_account_2&#10;또는 blocked_profiles.json 내용 붙여넣기"></textarea>
      <div class="row" style="margin-top: 10px;">
        <button class="primary" id="btn-submit" data-testid="submit-blocklist">제출하기</button>
        <button id="btn-parse" data-testid="preview-blocklist">목록 미리보기 (지인 제외)</button>
      </div>
      <div id="preview-area" class="hidden">
        <p style="margin-top: 12px;">제출할 계정 (<span id="selected-count">0</span>개 선택됨 — 지인 계정은 체크를 해제하세요):</p>
        <div class="list" id="preview-list"></div>
      </div>
      <div id="submit-status" class="status" role="status"></div>

      <details>
        <summary>고급 옵션: 파일 업로드 / 브라우저 없는 에이전트용 1회용 코드</summary>
        <div style="margin-top: 12px;">
          <p>인스타그램 공식 <code>blocked_profiles.json</code> 파일 직접 업로드:</p>
          <input type="file" id="file-input" accept=".json,.txt" />
        </div>
        <div style="margin-top: 16px;" id="agent-card">
          <p>브라우저 제어가 불가능한 에이전트용 1회용 업로드 코드(15분 유효):</p>
          <button id="btn-token">1회용 업로드 코드 발급</button>
          <div id="token-area" class="hidden" style="margin-top: 12px;">
            <pre id="agent-prompt"></pre>
          </div>
        </div>
      </details>
    </section>
  </main>

  <script>
    const $ = (id) => document.getElementById(id);
    let parsedHandles = [];

    function parseClientInput(raw) {
      const text = raw.trim();
      if (!text) return [];
      try {
        const data = JSON.parse(text);
        if (data && Array.isArray(data.relationships_blocked_users)) {
          return data.relationships_blocked_users
            .map((e) => (e.title || (e.string_list_data && e.string_list_data[0] && e.string_list_data[0].value) || "").trim())
            .filter(Boolean);
        }
        if (Array.isArray(data)) {
          return data.map((x) => (typeof x === "string" ? x : (x.handle || x.username || ""))).filter(Boolean);
        }
        if (data && Array.isArray(data.blocked)) {
          return data.blocked.map((x) => (typeof x === "string" ? x : (x.handle || x.username || ""))).filter(Boolean);
        }
      } catch {}
      return text.split(/[\\r\\n,]+/).map((s) => s.trim()).filter(Boolean);
    }

    function normalizeClientHandle(raw) {
      let h = raw.trim().replace(/^@/, "").replace(/\\/+$/, "");
      const m = h.match(/^https?:\\/\\/(?:www\\.)?[^/]+\\/([^/?#]+)/i);
      if (m) h = m[1];
      return h.toLowerCase();
    }

    function renderPreview(handles) {
      parsedHandles = Array.from(new Set(handles.map(normalizeClientHandle).filter(Boolean)));
      const container = $("preview-list");
      container.innerHTML = "";
      for (const h of parsedHandles) {
        const label = document.createElement("label");
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.checked = true;
        cb.value = h;
        cb.addEventListener("change", updateSelectedCount);
        label.appendChild(cb);
        label.appendChild(document.createTextNode("@" + h));
        container.appendChild(label);
      }
      $("preview-area").classList.toggle("hidden", parsedHandles.length === 0);
      updateSelectedCount();
    }

    function updateSelectedCount() {
      const checked = $("preview-list").querySelectorAll("input:checked").length;
      $("selected-count").textContent = String(checked);
    }

    async function loadMe() {
      const res = await fetch("/api/me");
      const me = await res.json();
      if (!me.providers.google) $("btn-google").classList.add("hidden");
      if (!me.providers.kakao) $("btn-kakao").classList.add("hidden");
      if (me.authenticated) {
        $("logged-out").classList.add("hidden");
        $("logged-in").classList.remove("hidden");
        $("upload-card").classList.remove("hidden");
        $("agent-card").classList.remove("hidden");
        const ig = me.contributions.instagram || { count: 0 };
        $("user-info").textContent = "로그인됨 (" + me.provider + " · ID " + me.participant_id_preview + "…) · 기존 Instagram 제출: " + ig.count + "개";
      }
    }

    $("file-input").addEventListener("change", async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const text = await file.text();
      $("raw-input").value = text;
      renderPreview(parseClientInput(text));
    });

    $("raw-input").addEventListener("input", () => {
      $("preview-area").classList.add("hidden");
    });

    $("btn-parse").addEventListener("click", () => {
      renderPreview(parseClientInput($("raw-input").value));
    });

    $("btn-submit").addEventListener("click", async () => {
      const previewVisible = !$("preview-area").classList.contains("hidden");
      const selected = previewVisible
        ? Array.from($("preview-list").querySelectorAll("input:checked")).map((cb) => ({ handle: cb.value }))
        : Array.from(new Set(parseClientInput($("raw-input").value).map(normalizeClientHandle).filter(Boolean)))
            .map((handle) => ({ handle }));
      if (selected.length === 0) {
        $("submit-status").className = "status warn";
        $("submit-status").textContent = "제출할 계정을 입력해 주세요.";
        return;
      }
      $("btn-submit").disabled = true;
      $("submit-status").textContent = "제출 중...";
      try {
        const res = await fetch("/api/contribute", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ platform: $("platform-select").value, blocked: selected }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "제출 실패");
        $("submit-status").className = "status ok";
        $("submit-status").textContent = "저장 완료: " + data.saved_count + "개 계정이 반영되었습니다.";
        loadMe();
      } catch (err) {
        $("submit-status").className = "status warn";
        $("submit-status").textContent = "오류: " + err.message;
      } finally {
        $("btn-submit").disabled = false;
      }
    });

    $("btn-token").addEventListener("click", async () => {
      const platform = $("platform-select").value;
      const res = await fetch("/api/upload-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform }),
      });
      const data = await res.json();
      if (!res.ok) return;
      const endpoint = location.origin + "/api/contribute";
      $("agent-prompt").textContent =
        "내 인스타그램 차단 목록을 확인해서 지인 계정을 제외하고 아래 API로 제출해줘.\\n" +
        "POST " + endpoint + "\\n" +
        "Header: Authorization: Bearer " + data.upload_token + "\\n" +
        'Body: {"platform":"' + platform + '","blocked":[{"handle":"..."}]}' + "\\n" +
        "(이 코드는 1회용이며 " + data.expires_at + "에 만료됩니다)";
      $("token-area").classList.remove("hidden");
    });

    $("btn-logout").addEventListener("click", async () => {
      await fetch("/auth/logout", { method: "POST" });
      location.reload();
    });

    loadMe();
  </script>
</body>
</html>`;
}

export const uiRoutes = new Hono<{ Bindings: Env }>();

uiRoutes.get("/", (c) => {
  const origin = new URL(c.req.url).origin;
  c.header("Cache-Control", "public, max-age=300");
  return c.html(renderLandingHtml(origin));
});

uiRoutes.get("/contribute", (c) => {
  const origin = new URL(c.req.url).origin;
  return c.html(renderContributeHtml(origin));
});
