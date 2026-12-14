import { Hono } from "hono";
import type { Env } from "../domain/types.js";

const CONTRIBUTE_HTML = `<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>open-blocklist — 차단 목록 기여</title>
  <style>
    :root { --bg: #0f1115; --card: #181c23; --border: #2a303c; --text: #eef1f6; --muted: #9aa4b2; --accent: #4f8cff; --ok: #34c759; --warn: #ff9f0a; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: var(--bg); color: var(--text); line-height: 1.5; }
    main { max-width: 760px; margin: 0 auto; padding: 32px 16px 64px; }
    h1 { font-size: 1.6rem; margin: 0 0 8px; }
    h2 { font-size: 1.15rem; margin: 0 0 12px; }
    p { color: var(--muted); margin: 0 0 12px; }
    a { color: var(--accent); }
    .card { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 20px; margin-top: 16px; }
    .row { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }
    button, .btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; padding: 10px 16px; border-radius: 8px; border: 1px solid var(--border); background: #232936; color: var(--text); font-size: 0.95rem; font-weight: 600; cursor: pointer; text-decoration: none; }
    button.primary { background: var(--accent); border-color: var(--accent); color: #fff; }
    button:disabled { opacity: 0.5; cursor: not-allowed; }
    .kakao { background: #fee500; border-color: #fee500; color: #191919; }
    textarea, select { width: 100%; background: #101319; color: var(--text); border: 1px solid var(--border); border-radius: 8px; padding: 10px; font-family: ui-monospace, SFMono-Regular, monospace; font-size: 0.9rem; }
    .list { max-height: 260px; overflow-y: auto; border: 1px solid var(--border); border-radius: 8px; padding: 8px 12px; margin: 12px 0; background: #101319; }
    .list label { display: flex; align-items: center; gap: 8px; padding: 4px 0; font-family: ui-monospace, monospace; font-size: 0.9rem; }
    .status { font-size: 0.9rem; margin-top: 10px; }
    .ok { color: var(--ok); }
    .warn { color: var(--warn); }
    pre { background: #101319; border: 1px solid var(--border); border-radius: 8px; padding: 12px; overflow-x: auto; font-size: 0.85rem; white-space: pre-wrap; }
    .hidden { display: none; }
  </style>
</head>
<body>
  <main>
    <h1>open-blocklist</h1>
    <p>개인용 AI 에이전트(피클, 뮤즈 등)가 읽고 대신 차단하는 집단지성 차단 목록입니다. <a href="/llms.txt">llms.txt 보기</a></p>

    <section class="card" id="auth-card">
      <h2>1. 로그인 (1인 1원장 중복 방지용)</h2>
      <p>이메일·이름 등 개인정보는 저장하지 않으며, 고유 식별자의 단방향 해시만 사용합니다.</p>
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
      <h2>2. 내 차단 목록 제출 (지인 제외 후 저장)</h2>
      <p>인스타그램 공식 <code>blocked_profiles.json</code> 파일을 올리거나, 핸들을 줄바꿈으로 붙여넣으세요. 재제출 시 기존 내 목록을 덮어씁니다.</p>
      <div class="row" style="margin-bottom: 10px;">
        <select id="platform-select" style="max-width: 220px;">
          <option value="instagram">Instagram</option>
        </select>
        <input type="file" id="file-input" accept=".json,.txt" />
      </div>
      <textarea id="raw-input" rows="5" placeholder="@spam_account_1&#10;@spam_account_2&#10;또는 blocked_profiles.json 내용 붙여넣기"></textarea>
      <div class="row" style="margin-top: 10px;">
        <button id="btn-parse">목록 미리보기</button>
      </div>
      <div id="preview-area" class="hidden">
        <p style="margin-top: 12px;">제출할 계정 (<span id="selected-count">0</span>개 선택됨 — 지인 계정은 체크를 해제하세요):</p>
        <div class="list" id="preview-list"></div>
        <button class="primary" id="btn-submit">선택한 계정 제출하기</button>
      </div>
      <div id="submit-status" class="status"></div>
    </section>

    <section class="card hidden" id="agent-card">
      <h2>3. AI 에이전트에게 대신 제출시키기 (선택)</h2>
      <p>1회용 업로드 코드(15분 유효)를 발급해 피클·뮤즈 등 에이전트에게 넘기면, 에이전트가 내 차단 목록을 직접 제출할 수 있습니다.</p>
      <button id="btn-token">1회용 업로드 코드 발급</button>
      <div id="token-area" class="hidden" style="margin-top: 12px;">
        <pre id="agent-prompt"></pre>
      </div>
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

    $("btn-parse").addEventListener("click", () => {
      renderPreview(parseClientInput($("raw-input").value));
    });

    $("btn-submit").addEventListener("click", async () => {
      const selected = Array.from($("preview-list").querySelectorAll("input:checked")).map((cb) => ({ handle: cb.value }));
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

export const uiRoutes = new Hono<{ Bindings: Env }>();

uiRoutes.get("/", (c) => c.redirect("/contribute"));

uiRoutes.get("/contribute", (c) => {
  return c.html(CONTRIBUTE_HTML);
});
