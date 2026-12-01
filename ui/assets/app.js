// API helper with better error handling
async function apiGet(path) {
  console.log("API GET:", path);
  try {
    const res = await fetch(path);
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`HTTP ${res.status}: ${text}`);
    }
    const data = await res.json();
    return data;
  } catch (err) {
    console.error("API error:", err);
    throw err;
  }
}

async function apiPost(path, body) {
  console.log("API POST:", path);
  try {
    const res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`HTTP ${res.status}: ${text}`);
    }
    return res.json();
  } catch (err) {
    console.error("API POST error:", err);
    throw err;
  }
}

async function apiPatch(path, body) {
  console.log("API PATCH:", path);
  try {
    const res = await fetch(path, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`HTTP ${res.status}: ${text}`);
    }
    return res.json();
  } catch (err) {
    console.error("API PATCH error:", err);
    throw err;
  }
}

// =============================================
// API HEALTH MONITOR
// =============================================

const apiHealth = {
  isDown: false,
  isDismissed: false,
  retryTimer: null,
  countdownTimer: null,
  autoHideTimer: null,
  countdownSecs: 30,
  consecutiveFailures: 0,
  failureThreshold: 2,
  recoveryCheckInterval: 30,

  get banner()    { return document.getElementById("apiBanner"); },
  get msgEl()     { return document.getElementById("apiBannerMsg"); },
  get countdownEl(){ return document.getElementById("apiBannerCountdown"); },
  get retryLabel(){ return document.getElementById("apiBannerRetry"); },

  /** Turn a raw error into a short, human-readable sentence. */
  _friendlyMsg(err) {
    if (!err) return null;
    const msg = err.message || "";
    const lc  = msg.toLowerCase();
    if (err.name === "AbortError" || lc.includes("timeout") || lc.includes("timed out"))
      return "Request timed out — the API server took too long to respond.";
    if (lc.includes("502")) return "Bad Gateway (502) — the API server is unreachable right now.";
    if (lc.includes("503")) return "Service Unavailable (503) — the API server is temporarily down.";
    if (lc.includes("504")) return "Gateway Timeout (504) — the API server is not responding.";
    if (lc.includes("401") || lc.includes("403"))
      return "Access denied — check your kubeconfig credentials.";
    if (lc.includes("404")) return "API endpoint not found — the backend may have moved.";
    if (err.name === "TypeError" || lc.includes("failed to fetch") || lc.includes("network"))
      return "Cannot reach the API server — check your network or backend service.";
    return msg.length > 80 ? msg.substring(0, 80) + "…" : msg;
  },

  showDown(errOrMsg) {
    this.isDown = true;
    const banner = this.banner;
    if (!banner) return;
    if (this.autoHideTimer) { clearTimeout(this.autoHideTimer); this.autoHideTimer = null; }
    banner.classList.remove("api-banner-recovered");
    const icon = banner.querySelector(".api-banner-icon");
    if (icon) icon.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>`;

    const friendly = (typeof errOrMsg === "string")
      ? errOrMsg
      : (this._friendlyMsg(errOrMsg) || "API server is not responding — the backend may be down.");
    if (this.msgEl) this.msgEl.textContent = friendly;

    banner.style.display = "block";
    banner.classList.remove("banner-hide");
    const retryLabel = this.retryLabel;
    if (retryLabel) retryLabel.style.display = "inline";
    this.startCountdown();
  },

  showRecovered() {
    this.isDown = false;
    this.isDismissed = false;
    this.consecutiveFailures = 0;
    this.stopCountdown();
    const banner = this.banner;
    if (!banner) return;
    banner.classList.add("api-banner-recovered");
    const icon = banner.querySelector(".api-banner-icon");
    if (icon) icon.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
    if (this.msgEl) this.msgEl.textContent = "Connection restored — API server is back online.";
    const retryLabel = this.retryLabel;
    if (retryLabel) retryLabel.style.display = "none";
    banner.style.display = "block";
    banner.classList.remove("banner-hide");
    if (this.autoHideTimer) clearTimeout(this.autoHideTimer);
    this.autoHideTimer = setTimeout(() => this.hide(), 5000);
  },

  hide() {
    const banner = this.banner;
    if (!banner) return;
    banner.classList.add("banner-hide");
    setTimeout(() => { banner.style.display = "none"; }, 280);
    this.stopCountdown();
    if (this.autoHideTimer) { clearTimeout(this.autoHideTimer); this.autoHideTimer = null; }
  },

  dismiss() {
    this.isDismissed = true;
    this.hide();
  },

  startCountdown() {
    this.stopCountdown();
    this.countdownSecs = this.recoveryCheckInterval;
    this._tick();
    this.countdownTimer = setInterval(() => this._tick(), 1000);
    this.retryTimer = setTimeout(() => this.autoRetry(), this.recoveryCheckInterval * 1000);
  },

  _tick() {
    if (this.countdownEl) this.countdownEl.textContent = this.countdownSecs;
    if (this.countdownSecs > 0) this.countdownSecs--;
  },

  stopCountdown() {
    if (this.countdownTimer) { clearInterval(this.countdownTimer); this.countdownTimer = null; }
    if (this.retryTimer)     { clearTimeout(this.retryTimer);      this.retryTimer = null; }
  },

  async autoRetry() {
    this.stopCountdown();
    const retryBtn = document.getElementById("apiBannerRetryBtn");
    if (retryBtn) { retryBtn.disabled = true; retryBtn.textContent = "Checking…"; }
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      const res = await fetch("/api/namespaces", { signal: controller.signal });
      clearTimeout(timeoutId);
      if (res.ok) {
        this.showRecovered();
        await refreshAll();
      } else {
        this.showDown(`API server returned error ${res.status} — service may be degraded.`);
      }
    } catch(e) {
      this.showDown(e);
    } finally {
      if (retryBtn) {
        retryBtn.disabled = false;
        retryBtn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="1 4 1 10 7 10"></polyline><path d="M3.51 15a9 9 0 1 0 .49-4"></path></svg> Retry Now`;
      }
    }
  },

  recordSuccess() {
    if (this.isDown) {
      this.showRecovered();
    }
    this.consecutiveFailures = 0;
    this.isDismissed = false;
  },

  recordFailure(err) {
    this.consecutiveFailures++;
    if (this.consecutiveFailures >= this.failureThreshold && !this.isDismissed) {
      const msg = err?.message || String(err) || "Unknown error";
      const isNetwork = err?.name === "TypeError" || /fetch|network|Failed to|ECONNREFUSED/i.test(msg);
      const isTimeout = err?.name === "AbortError" || /timeout|504|502|503/i.test(msg);
      const is404 = /404/.test(msg);
      const is401 = /401|403|denied/i.test(msg);
      let friendly;
      if (isNetwork || isTimeout) friendly = "API server not responding — service may be down.";
      else if (is404)              friendly = "API endpoint not found — backend may have moved.";
      else if (is401)              friendly = "Access denied — check RBAC permissions.";
      else {
        const clean = msg.replace(/\{.*?\}/gs, "").replace(/HTTP \d+:?\s*/i, "").trim();
        friendly = clean.length > 0 ? clean : "Backend error — service may be degraded.";
        if (friendly.length > 80) friendly = friendly.substring(0, 80) + "…";
      }
      this.showDown(friendly);
    }
  },
};

function initApiBanner() {
  const closeBtn = document.getElementById("apiBannerClose");
  const retryBtn = document.getElementById("apiBannerRetryBtn");
  if (closeBtn) closeBtn.onclick = () => apiHealth.dismiss();
  if (retryBtn) retryBtn.onclick = () => apiHealth.autoRetry();
}

// Wrap apiGet to track health
const _origApiGet = apiGet;
apiGet = async function(path) {
  try {
    const result = await _origApiGet(path);
    apiHealth.recordSuccess();
    return result;
  } catch(err) {
    apiHealth.recordFailure(err);
    throw err;
  }
};

// Wrap apiPost to track health
const _origApiPost = apiPost;
apiPost = async function(path, body) {
  try {
    const result = await _origApiPost(path, body);
    apiHealth.recordSuccess();
    return result;
  } catch(err) {
    apiHealth.recordFailure(err);
    throw err;
  }
};

let state = {
  namespaces: [],
  resourceTypes: [],
  namespace: "default",
  resource: "pods",
  resources: [],
  search: "",
  selectedPod: null,
  selectedResource: null,
  activeTab: "overview",
  sse: null,
  sortColumn: null,
  sortDirection: "asc",
};

// Load saved namespace from localStorage
function loadSavedNamespace() {
  try { return localStorage.getItem('webk8s-namespace') || null; } catch(e) { return null; }
}

function saveNamespace(namespace) {
  try { localStorage.setItem('webk8s-namespace', namespace); } catch(e) {}
}

// =============================================
// STATUS BADGE HELPERS — Full Priority Chain
// =============================================

const RED_WAITING = new Set([
  "ErrImagePull","ImagePullBackOff","RegistryUnavailable","InvalidImageName",
  "CreateContainerConfigError","CreateContainerError","CrashLoopBackOff",
  "RunContainerError","StartError","ContainerCannotRun","ErrImageNeverPull",
  "ErrImageInspect","ErrImageInspectError","ErrImagePullBackOff",
  "ErrContainerConfig","ConfigError","InvalidImagePullPolicy",
  "CreatePodSandboxError","CreatePodSandboxFailed","ErrPodSandbox",
  "SandboxChanged","ErrContainerStatus","ErrContainerExited",
  "ErrPreempting","Preempting","PostStartHookError","ImageInspectError",
  "ErrImagePullSecret",
]);
const RED_WAITING_LC = new Set([...RED_WAITING].map(s => s.toLowerCase()));

const RED_TERMINATED = new Set([
  "Error","OOMKilled","ContainerCannotRun","StartError","Shutdown",
  "Failed","DeadlineExceeded","ExceededGracePeriod","Killed","Signal",
]);
const RED_TERMINATED_LC = new Set([...RED_TERMINATED].map(s => s.toLowerCase()));

const RED_POD_REASONS = new Set([
  "Evicted","Preempted","NodeLost","NodeShutdown",
  "OutOfcpu","OutOfmemory","DiskPressure","MemoryPressure","PIDPressure",
  "NetworkUnavailable","Insufficient cpu","Insufficient memory",
  "Insufficient ephemeral-storage","Unschedulable","FailedScheduling",
  "BackoffLimitExceeded",
]);
const RED_POD_REASONS_LC = new Set([...RED_POD_REASONS].map(s => s.toLowerCase()));

const YELLOW_WAITING = new Set([
  "ContainerCreating","PodInitializing",
]);
const YELLOW_WAITING_LC = new Set([...YELLOW_WAITING].map(s => s.toLowerCase()));

function isRedWaiting(r) {
  return r ? RED_WAITING_LC.has(r.toLowerCase()) : false;
}
function isRedTerminated(r) {
  return r ? RED_TERMINATED_LC.has(r.toLowerCase()) : false;
}
function isRedPodReason(r) {
  return r ? RED_POD_REASONS_LC.has(r.toLowerCase()) : false;
}
function isYellowWaiting(r) {
  return r ? YELLOW_WAITING_LC.has(r.toLowerCase()) : false;
}

function badge(cls, text) {
  return `<span class="${cls}">${escapeHtml(text)}</span>`;
}

function statusBadgePod(st) {
  if (!st) return badge("badge-bad", "Unknown");

  const phase   = st.phase   || "Unknown";
  const phaseLC = phase.toLowerCase();
  const ready   = st.ready   || "0/0";

  if (st.terminating) return badge("badge-warn", "Terminating");

  if (st.initStatus) {
    const is    = st.initStatus;
    const isLC  = is.toLowerCase();
    if (
      isLC.includes("crashloopbackoff") ||
      isLC.includes("imagepullbackoff") ||
      isLC.includes("errimagepull")     ||
      isLC.includes("error")            ||
      isLC.includes("runcontainererror")||
      isLC.includes("containercannotrun")
    ) return badge("badge-bad", is);
    return badge("badge-warn", is);
  }

  if (st.waitingReason) {
    const wr = st.waitingReason;
    if (isRedWaiting(wr))   return badge("badge-bad",  wr);
    if (isYellowWaiting(wr)) return badge("badge-warn", wr);
    return badge("badge-bad", wr);
  }

  if (st.terminatedReason) {
    const tr = st.terminatedReason;
    if (isRedTerminated(tr))         return badge("badge-bad", tr);
    if (st.terminatedExitCode && st.terminatedExitCode !== 0)
      return badge("badge-bad", tr || "Error");
  } else if (st.terminatedExitCode && st.terminatedExitCode !== 0) {
    return badge("badge-bad", "Error");
  }

  if (st.reason) {
    const r = st.reason;
    if (isRedPodReason(r)) return badge("badge-bad",  r);
    if (isRedWaiting(r))   return badge("badge-bad",  r);
  }

  if (phaseLC === "succeeded" || phaseLC === "completed")
    return badge("badge-complete", phase);

  if (phaseLC === "failed")  return badge("badge-bad", "Failed");
  if (phaseLC === "unknown") return badge("badge-bad", "Unknown");

  if (phaseLC === "pending") {
    if (st.conditionsScheduled === false) return badge("badge-warn", "Unschedulable");
    return badge("badge-warn", "Pending");
  }

  if (phaseLC === "running") {
    const parts      = ready.split("/");
    const readyCount = parseInt(parts[0], 10) || 0;
    const totalCount = parseInt(parts[1], 10) || 0;

    if (st.conditionsReady === false && totalCount > 0 && readyCount < totalCount)
      return badge("badge-warn", "Running");

    if (totalCount > 0 && readyCount === totalCount)
      return badge("badge-run", "Running");

    return badge("badge-warn", "Running");
  }

  return badge("badge-bad", st.reason || phase);
}

function statusBadgeNode(st) {
  const ready = st?.ready || "Unknown";
  if (ready === "Ready") return `<span class="badge-run">Ready</span>`;
  return `<span class="badge-bad">NotReady</span>`;
}

function statusBadgeWorkload(st) {
  const ready = st?.readyReplicas ?? 0;
  const rep = st?.replicas ?? 0;
  const color = ready === rep && rep > 0 ? "badge-run" : ready > 0 ? "badge-warn" : "badge-bad";
  return `<span class="${color}">${ready}/${rep}</span>`;
}

function statusBadgeJob(st) {
  if (!st) return `<span class="badge-bad">Unknown</span>`;
  const succeeded  = st.succeeded  || 0;
  const active     = st.active     || 0;
  const failed     = st.failed     || 0;
  const completions= st.completions|| 1;

  if (failed > 0 && active === 0 && succeeded === 0) return `<span class="badge-bad">Failed</span>`;
  if (active > 0) return `<span class="badge-active">Running</span>`;
  if (succeeded >= completions)                       return `<span class="badge-complete">Completed</span>`;
  if (succeeded > 0)                                  return `<span class="badge-warn">Partial</span>`;
  return `<span class="badge-warn">Pending</span>`;
}

function statusBadgeCronJob(st) {
  if (!st) return `<span class="badge-bad">Unknown</span>`;
  const suspended = st.suspend === "true";
  const active    = st.activeJobs || 0;
  if (suspended) return `<span class="badge-warn">Suspended</span>`;
  if (active > 0) return `<span class="badge-active">Running</span>`;
  return `<span class="badge-complete">Scheduled</span>`;
}

function statusBadgePodPhase(phase) {
  const lc = (phase || "").toLowerCase();
  if (lc === "running")                          return `<span class="badge-run">Running</span>`;
  if (lc === "succeeded" || lc === "completed")  return `<span class="badge-complete">Succeeded</span>`;
  if (lc === "pending")                          return `<span class="badge-warn">Pending</span>`;
  if (lc === "failed")                           return `<span class="badge-bad">Failed</span>`;
  return `<span class="badge-bad">${escapeHtml(phase || "Unknown")}</span>`;
}

// =============================================
// TOAST NOTIFICATIONS
// =============================================

function showToast(message, type = "success") {
  const existing = document.getElementById("toast");
  if (existing) existing.remove();

  const toast = document.createElement("div");
  toast.id = "toast";
  toast.className = `toast toast-${type}`;
  toast.textContent = message;
  document.body.appendChild(toast);

  setTimeout(() => toast.classList.add("toast-show"), 10);
  setTimeout(() => {
    toast.classList.remove("toast-show");
    setTimeout(() => toast.remove(), 300);
  }, 3500);
}

// =============================================
// INIT
// =============================================

async function init() {
  initApiBanner();
  document.getElementById("drawerClose").onclick = () => closeDrawer();
  document.getElementById("refreshBtn").onclick = () => refreshAll();

  UI.search().oninput = (e) => {
    state.search = e.target.value.trim().toLowerCase();
    renderTable();
  };

  document.querySelectorAll(".drawer-tab").forEach(a => {
    a.onclick = (e) => {
      e.preventDefault();
      const tab = a.getAttribute("data-tab");

      if (tab === "logs") {
        if (!state.selectedResource || state.selectedResource.type !== "pod") return;
        const url = `/logs.html?namespace=${encodeURIComponent(state.namespace)}&pod=${encodeURIComponent(state.selectedResource.name)}`;
        window.open(url, "_blank");
        return;
      }

      document.querySelectorAll(".drawer-tab").forEach(x => x.classList.remove("active"));
      a.classList.add("active");
      state.activeTab = tab;
      renderResourceDrawer();
    };
  });

  // Load app version for footer
  try {
    const info = await apiGet("/api/app-info");
    const versionEl = document.getElementById("footerVersion");
    if (versionEl && info.version) {
      versionEl.textContent = `Version: ${info.version}`;
    }
  } catch(e) {
    console.warn("Could not load app info:", e);
  }

  try {
    state.namespaces = await apiGet("/api/namespaces");
    state.resourceTypes = await apiGet("/api/resources/types");

    if (!state.namespaces || state.namespaces.length === 0) {
      alert("No namespaces found. Check RBAC permissions.");
      return;
    }

    UI.nsSel().innerHTML = state.namespaces.map(ns => `<option value="${ns}">${ns}</option>`).join("");

    const savedNamespace = loadSavedNamespace();
    if (savedNamespace && state.namespaces.includes(savedNamespace)) {
      state.namespace = savedNamespace;
    } else if (state.namespaces.includes("default")) {
      state.namespace = "default";
    } else if (state.namespaces.includes("kube-system")) {
      state.namespace = "kube-system";
    } else if (state.namespaces.length > 0) {
      state.namespace = state.namespaces[0];
    }

    UI.nsSel().value = state.namespace;

    UI.nsSel().onchange = async (e) => {
      state.namespace = e.target.value;
      saveNamespace(state.namespace);
      closeDrawer();
      await refreshAll();
    };

    buildResourceTabs();
    state.resource = "pods";
    setActiveResourceTab("pods");
    await refreshAll();
  } catch (err) {
    console.error("Initialization error:", err);
    alert("Failed to initialize: " + err.message);
  }
}

function buildResourceTabs() {
  const order = ["pods","nodes","deployments","replicasets","statefulsets","daemonsets","jobs","cronjobs","configmaps","services","hpa"];
  const typesByKey = {};
  state.resourceTypes.forEach(t => typesByKey[t.key] = t.label);

  const tabs = order.filter(k => typesByKey[k]).map(k => ({ key: k, label: typesByKey[k] }));

  UI.tabsContainer().innerHTML = tabs.map(t =>
    `<a href="#" class="tab-btn" data-key="${t.key}">${escapeHtml(t.label)}</a>`
  ).join("");

  document.querySelectorAll(".tab-btn").forEach(a => {
    a.onclick = async (e) => {
      e.preventDefault();
      const key = a.getAttribute("data-key");
      state.resource = key;
      state.sortColumn = null;
      state.sortDirection = "asc";
      closeDrawer();
      setActiveResourceTab(key);
      await refreshAll();
    };
  });
}

function setActiveResourceTab(key) {
  document.querySelectorAll(".tab-btn").forEach(x => x.classList.remove("active"));
  const el = document.querySelector(`.tab-btn[data-key="${key}"]`);
  if (el) el.classList.add("active");
}

async function refreshAll() {
  try {
    UI.title().textContent = capitalize(state.resource);
    const ns = state.resource === "nodes" ? "" : state.namespace;
    state.resources = await apiGet(`/api/resources?namespace=${encodeURIComponent(ns)}&type=${encodeURIComponent(state.resource)}`);
    renderTable();
  } catch (err) {
    console.error("Refresh error:", err);
    UI.countInfo().textContent = "Error loading data";
    UI.body().innerHTML = `<tr><td colspan="10" style="text-align:center;padding:40px;color:#dc3545;">Failed to load ${state.resource}: ${err.message}</td></tr>`;
  }
}

// =============================================
// SORTING & FILTERING
// =============================================

function sortTable(column) {
  if (state.sortColumn === column) {
    state.sortDirection = state.sortDirection === "asc" ? "desc" : "asc";
  } else {
    state.sortColumn = column;
    state.sortDirection = "asc";
  }
  renderTable();
}

function getSortedAndFilteredItems() {
  let items = [...state.resources];

  if (state.search) {
    items = items.filter(x => {
      const searchStr = state.search.toLowerCase();
      if (x.name.toLowerCase().includes(searchStr)) return true;
      if (x.namespace && x.namespace.toLowerCase().includes(searchStr)) return true;
      if (x.status) {
        for (let key in x.status) {
          const val = String(x.status[key]).toLowerCase();
          if (val.includes(searchStr)) return true;
        }
      }
      return false;
    });
  }

  if (state.sortColumn) {
    items.sort((a, b) => {
      let aVal, bVal;
      if (state.sortColumn === "name") {
        aVal = a.name; bVal = b.name;
      } else if (state.sortColumn === "age") {
        aVal = new Date(a.creationTimestamp).getTime();
        bVal = new Date(b.creationTimestamp).getTime();
      } else if (state.sortColumn === "ready") {
        const parseReady = (x) => {
          const r = x.status?.ready || x.status?.readyReplicas;
          if (typeof r === "string" && r.includes("/")) {
            const parts = r.split("/");
            return parseInt(parts[0]) || 0;
          }
          return parseInt(r) || 0;
        };
        aVal = parseReady(a); bVal = parseReady(b);
      } else if (a.status && a.status[state.sortColumn] !== undefined) {
        aVal = a.status[state.sortColumn];
        bVal = b.status[state.sortColumn];
      } else {
        return 0;
      }
      if (typeof aVal === "string") { aVal = aVal.toLowerCase(); bVal = bVal.toLowerCase(); }
      if (state.sortDirection === "asc") return aVal > bVal ? 1 : aVal < bVal ? -1 : 0;
      else return aVal < bVal ? 1 : aVal > bVal ? -1 : 0;
    });
  }

  return items;
}

function renderSortIcon(column) {
  if (state.sortColumn !== column) return `<span class="sort-icon">⇅</span>`;
  return state.sortDirection === "asc" ? `<span class="sort-icon active">▲</span>` : `<span class="sort-icon active">▼</span>`;
}

// =============================================
// SCALE FEATURE
// =============================================

async function scaleResource(name, type, replicas) {
  const ns = state.namespace;
  try {
    const body = { replicas: parseInt(replicas) };
    await apiPost(`/api/resource/scale?namespace=${encodeURIComponent(ns)}&name=${encodeURIComponent(name)}&type=${encodeURIComponent(type)}`, body);
    showToast(`✔ ${name} scaled to ${replicas} replica${replicas == 1 ? "" : "s"}`, "success");
    await refreshAll();
  } catch(e) {
    let msg = e.message || "Unknown error";
    try { const m = msg.match(/\{.*\}/s); if (m) { const p = JSON.parse(m[0]); msg = p.error || p.message || msg; } } catch(_) {}
    showToast(`✖ Failed to scale ${name}: ${msg}`, "error");
    throw e;
  }
}

function buildScaleControl(name, type, currentReplicas) {
  const safeN = escapeHtml(name);
  const safeT = escapeHtml(type);
  return `<div class="stepper-ctrl" onclick="event.stopPropagation()">
    <button class="stepper-btn" onclick="stepperChange('${safeN}','${safeT}',${currentReplicas},-1)" title="Scale down">−</button>
    <span class="stepper-val" id="stval-${safeN}">${currentReplicas}</span>
    <button class="stepper-btn" onclick="stepperChange('${safeN}','${safeT}',${currentReplicas},1)" title="Scale up">+</button>
  </div>`;
}

async function stepperChange(name, type, current, delta) {
  const next = Math.max(0, current + delta);
  if (next === current) return;
  const el = document.getElementById(`stval-${name}`);
  if (el) el.textContent = next;
  try {
    await scaleResource(name, type, next);
  } catch(e) {
    if (el) el.textContent = current;
  }
}

// =============================================
// STANDALONE POD SCALING
// =============================================

function buildPodScaleControl(podName) {
  const safe = escapeHtml(podName);
  return `<div class="stepper-ctrl" onclick="event.stopPropagation()">
    <button class="stepper-btn" onclick="podScaleDelta('${safe}', -1)" title="Delete this pod">−</button>
    <span class="stepper-val" id="podstval-${safe}">1</span>
    <button class="stepper-btn" onclick="podScaleDelta('${safe}', 1)" title="Clone this pod">+</button>
  </div>`;
}

async function podScaleDelta(podName, delta) {
  const ns = state.namespace;
  try {
    if (delta < 0) {
      await apiPost(`/api/pod/delete?namespace=${encodeURIComponent(ns)}&pod=${encodeURIComponent(podName)}`, {});
      showToast(`✔ Pod ${podName} deleted`, "success");
    } else {
      await apiPost(`/api/pod/clone?namespace=${encodeURIComponent(ns)}&pod=${encodeURIComponent(podName)}`, {});
      showToast(`✔ Cloned ${podName} successfully`, "success");
    }
    await refreshAll();
  } catch(e) {
    let msg = e.message || "Unknown error";
    try { const m = msg.match(/\{.*\}/s); if (m) { const p = JSON.parse(m[0]); msg = p.error || p.message || msg; } } catch(_) {}
    showToast(`✖ ${delta < 0 ? 'Delete' : 'Clone'} failed: ${msg}`, "error");
  }
}

async function podScaleToCount(podName, input) {
  const val = parseInt(input.value);
  if (isNaN(val) || val < 0) { input.value = 1; return; }
  const ns = state.namespace;
  try {
    if (val === 0) {
      await apiPost(`/api/pod/delete?namespace=${encodeURIComponent(ns)}&pod=${encodeURIComponent(podName)}`, {});
      showToast(`✓ Pod ${podName} deleted`, "success");
      await refreshAll();
    } else if (val > 1) {
      for (let i = 1; i < val; i++) {
        await apiPost(`/api/pod/clone?namespace=${encodeURIComponent(ns)}&pod=${encodeURIComponent(podName)}`, {});
      }
      showToast(`✓ Created ${val - 1} clone(s) of ${podName}`, "success");
      await refreshAll();
    }
  } catch(e) {
    showToast(`✗ Scale failed: ${e.message}`, "error");
  }
}

// =============================================
// TABLE RENDERING
// =============================================

function renderTable() {
  const items = getSortedAndFilteredItems();
  UI.countInfo().textContent = `${items.length} items`;

  const r = state.resource;

  // ---- PODS ----
  if (r === "pods") {
    UI.head().innerHTML = `<tr>
      <th onclick="sortTable('name')" class="sortable">Name${renderSortIcon('name')}</th>
      <th onclick="sortTable('ready')" class="sortable">Ready${renderSortIcon('ready')}</th>
      <th onclick="sortTable('phase')" class="sortable">Status${renderSortIcon('phase')}</th>
      <th>Replicas</th>
      <th onclick="sortTable('restarts')" class="sortable">Restarts${renderSortIcon('restarts')}</th>
      <th onclick="sortTable('nodeName')" class="sortable">Node${renderSortIcon('nodeName')}</th>
      <th onclick="sortTable('age')" class="sortable">Age${renderSortIcon('age')}</th>
    </tr>`;
    UI.body().innerHTML = items.map(x => {
      const ownerKind = x.status?.ownerKind || "";
      const isStandalone = ownerKind === "";
      const replicasCell = isStandalone
        ? buildPodScaleControl(x.name)
        : `<span class="pod-scale-managed" title="Managed by ${escapeHtml(ownerKind)} — scale the parent controller">—</span>`;
      return `
      <tr class="resource-row" data-name="${escapeHtml(x.name)}" data-type="pod">
        <td class="fw-bold">${escapeHtml(x.name)}</td>
        <td>${escapeHtml(x.status?.ready || "-")}</td>
        <td>${statusBadgePod(x.status)}</td>
        <td>${replicasCell}</td>
        <td>${escapeHtml(x.status?.restarts ?? 0)}</td>
        <td class="small-muted">${escapeHtml(x.status?.nodeName || "-")}</td>
        <td class="small-muted">${fmtAge(x.creationTimestamp)}</td>
      </tr>`;
    }).join("");

  // ---- NODES ----
  } else if (r === "nodes") {
    UI.head().innerHTML = `<tr>
      <th onclick="sortTable('name')" class="sortable">Name${renderSortIcon('name')}</th>
      <th onclick="sortTable('ready')" class="sortable">Status${renderSortIcon('ready')}</th>
      <th onclick="sortTable('role')" class="sortable">Role${renderSortIcon('role')}</th>
      <th onclick="sortTable('version')" class="sortable">Version${renderSortIcon('version')}</th>
      <th onclick="sortTable('ip')" class="sortable">Internal IP${renderSortIcon('ip')}</th>
      <th onclick="sortTable('os')" class="sortable">OS${renderSortIcon('os')}</th>
      <th onclick="sortTable('age')" class="sortable">Age${renderSortIcon('age')}</th>
    </tr>`;
    UI.body().innerHTML = items.map(x => `
      <tr class="resource-row" data-name="${escapeHtml(x.name)}" data-type="node">
        <td class="fw-bold">${escapeHtml(x.name)}</td>
        <td>${statusBadgeNode(x.status)}</td>
        <td class="small-muted">${escapeHtml(x.status?.role || "-")}</td>
        <td class="small-muted">${escapeHtml(x.status?.version || "-")}</td>
        <td class="small-muted">${escapeHtml(x.status?.ip || "-")}</td>
        <td class="small-muted">${escapeHtml(x.status?.os || "-")}</td>
        <td class="small-muted">${fmtAge(x.creationTimestamp)}</td>
      </tr>`).join("");

  // ---- SERVICES ----
  } else if (r === "services") {
    UI.head().innerHTML = `<tr>
      <th onclick="sortTable('name')" class="sortable">Name${renderSortIcon('name')}</th>
      <th onclick="sortTable('type')" class="sortable">Type${renderSortIcon('type')}</th>
      <th onclick="sortTable('clusterIP')" class="sortable">Value${renderSortIcon('clusterIP')}</th>
      <th onclick="sortTable('ports')" class="sortable">Ports${renderSortIcon('ports')}</th>
      <th onclick="sortTable('age')" class="sortable">Age${renderSortIcon('age')}</th>
    </tr>`;
    UI.body().innerHTML = items.map(x => {
      const svcType = x.status?.type || "-";
      const clusterIP = x.status?.clusterIP || "-";

      let valueCell;
      if (svcType === "LoadBalancer") {
        const extIP = x.status?.externalIP || x.status?.clusterIP || "Pending";
        valueCell = `<span class="svc-value-badge svc-value-loadbalancer">${escapeHtml(extIP)}</span>`;
      } else if (svcType === "NodePort") {
        valueCell = `<span class="svc-value-badge svc-value-nodeport">${escapeHtml(clusterIP)}</span>`;
      } else if (svcType === "ExternalName") {
        valueCell = `<span class="svc-value-badge svc-value-externalname">${escapeHtml(clusterIP)}</span>`;
      } else {
        valueCell = `<span class="svc-value-badge svc-value-clusterip">${escapeHtml(clusterIP)}</span>`;
      }

      const ports = x.status?.ports || [];
      let portsCell = '<span class="small-muted">—</span>';
      if (ports.length > 0) {
        portsCell = ports.map(p => {
          const portStr = p.nodePort
            ? `${p.port}:${p.nodePort}/${p.protocol}`
            : `${p.port}/${p.protocol}`;
          return `<span class="port-badge">${escapeHtml(portStr)}</span>`;
        }).join(" ");
      }

      return `<tr class="resource-row" data-name="${escapeHtml(x.name)}" data-type="services">
        <td class="fw-bold">${escapeHtml(x.name)}</td>
        <td><span class="svc-type-badge svc-type-${escapeHtml(svcType.toLowerCase())}">${escapeHtml(svcType)}</span></td>
        <td>${valueCell}</td>
        <td>${portsCell}</td>
        <td class="small-muted">${fmtAge(x.creationTimestamp)}</td>
      </tr>`;
    }).join("");

  // ---- HPA ----
  } else if (r === "hpa") {
    UI.head().innerHTML = `<tr>
      <th onclick="sortTable('name')" class="sortable">Name${renderSortIcon('name')}</th>
      <th onclick="sortTable('targetRef')" class="sortable">Target${renderSortIcon('targetRef')}</th>
      <th onclick="sortTable('minReplicas')" class="sortable">Min${renderSortIcon('minReplicas')}</th>
      <th onclick="sortTable('maxReplicas')" class="sortable">Max${renderSortIcon('maxReplicas')}</th>
      <th onclick="sortTable('currentReplicas')" class="sortable">Current${renderSortIcon('currentReplicas')}</th>
      <th onclick="sortTable('cpuPercent')" class="sortable">CPU%${renderSortIcon('cpuPercent')}</th>
      <th onclick="sortTable('age')" class="sortable">Age${renderSortIcon('age')}</th>
    </tr>`;
    UI.body().innerHTML = items.map(x => {
      const st = x.status || {};
      const cpuPct = st.cpuPercent != null ? `<span class="badge-soft">${st.cpuPercent}%</span>` : `<span class="small-muted">—</span>`;
      const memPct = st.memPercent != null ? ` <span class="badge-soft">${st.memPercent}%</span>` : "";
      const target = st.targetRef ? `${escapeHtml(st.targetRef)}` : "—";
      return `<tr class="resource-row" data-name="${escapeHtml(x.name)}" data-type="hpa">
        <td class="fw-bold">${escapeHtml(x.name)}</td>
        <td class="small-muted">${target}</td>
        <td><span class="badge-soft">${st.minReplicas ?? "—"}</span></td>
        <td><span class="badge-soft">${st.maxReplicas ?? "—"}</span></td>
        <td><span class="${st.currentReplicas >= st.maxReplicas ? 'badge-warn' : 'badge-run'}">${st.currentReplicas ?? "—"}</span></td>
        <td>${cpuPct}${memPct}</td>
        <td class="small-muted">${fmtAge(x.creationTimestamp)}</td>
      </tr>`;
    }).join("");

  // ---- CONFIGMAPS ----
  } else if (r === "configmaps") {
    UI.head().innerHTML = `<tr>
      <th onclick="sortTable('name')" class="sortable">Name${renderSortIcon('name')}</th>
      <th onclick="sortTable('keys')" class="sortable">Keys${renderSortIcon('keys')}</th>
      <th onclick="sortTable('age')" class="sortable">Age${renderSortIcon('age')}</th>
    </tr>`;
    UI.body().innerHTML = items.map(x => {
      const keyCount = x.status?.keys ?? 0;
      return `<tr class="resource-row" data-name="${escapeHtml(x.name)}" data-type="configmaps">
        <td class="fw-bold">${escapeHtml(x.name)}</td>
        <td><span class="badge-soft">${keyCount} keys</span></td>
        <td class="small-muted">${fmtAge(x.creationTimestamp)}</td>
      </tr>`;
    }).join("");

  // ---- JOBS ----
  } else if (r === "jobs") {
    UI.head().innerHTML = `<tr>
      <th onclick="sortTable('name')" class="sortable">Name${renderSortIcon('name')}</th>
      <th>Status</th>
      <th onclick="sortTable('age')" class="sortable">Age${renderSortIcon('age')}</th>
    </tr>`;
    UI.body().innerHTML = items.map(x => `
      <tr class="resource-row" data-name="${escapeHtml(x.name)}" data-type="jobs">
        <td class="fw-bold">${escapeHtml(x.name)}</td>
        <td>${statusBadgeJob(x.status)}</td>
        <td class="small-muted">${fmtAge(x.creationTimestamp)}</td>
      </tr>`).join("");

  // ---- CRONJOBS ----
  } else if (r === "cronjobs") {
    UI.head().innerHTML = `<tr>
      <th onclick="sortTable('name')" class="sortable">Name${renderSortIcon('name')}</th>
      <th>Status</th>
      <th onclick="sortTable('schedule')" class="sortable">Schedule${renderSortIcon('schedule')}</th>
      <th onclick="sortTable('age')" class="sortable">Age${renderSortIcon('age')}</th>
    </tr>`;
    UI.body().innerHTML = items.map(x => `
      <tr class="resource-row" data-name="${escapeHtml(x.name)}" data-type="cronjobs">
        <td class="fw-bold">${escapeHtml(x.name)}</td>
        <td>${statusBadgeCronJob(x.status)}</td>
        <td class="small-muted mono">${escapeHtml(x.status?.schedule || "-")}</td>
        <td class="small-muted">${fmtAge(x.creationTimestamp)}</td>
      </tr>`).join("");

  // ---- WORKLOADS with SCALE ----
  } else {
    const hasScale = ["deployments","replicasets","statefulsets"].includes(r);
    UI.head().innerHTML = `<tr>
      <th onclick="sortTable('name')" class="sortable">Name${renderSortIcon('name')}</th>
      <th onclick="sortTable('ready')" class="sortable">Ready${renderSortIcon('ready')}</th>
      ${hasScale ? `<th onclick="sortTable('replicas')" class="sortable">Scale${renderSortIcon('replicas')}</th>` : ""}
      <th onclick="sortTable('age')" class="sortable">Age${renderSortIcon('age')}</th>
    </tr>`;
    UI.body().innerHTML = items.map(x => {
      const replicas = x.status?.replicas ?? 0;
      let scaleCell = "";
      if (hasScale) {
        if (r === "replicasets" && x.status?.ownerKind) {
          scaleCell = `<td><span class="pod-scale-managed" title="Managed by ${escapeHtml(x.status.ownerKind)} — scale the parent Deployment">—</span></td>`;
        } else {
          scaleCell = `<td>${buildScaleControl(x.name, r, replicas)}</td>`;
        }
      }
      return `<tr class="resource-row" data-name="${escapeHtml(x.name)}" data-type="${r}">
        <td class="fw-bold">${escapeHtml(x.name)}</td>
        <td>${statusBadgeWorkload(x.status)}</td>
        ${scaleCell}
        <td class="small-muted">${fmtAge(x.creationTimestamp)}</td>
      </tr>`;
    }).join("");
  }

  document.querySelectorAll(".resource-row").forEach(tr => {
    tr.onclick = () => openResource(tr.getAttribute("data-name"), tr.getAttribute("data-type"));
  });
}

// =============================================
// RESOURCE DRAWER
// =============================================

async function openResource(name, type) {
  state.selectedResource = { name, type };
  state.activeTab = "overview";

  document.querySelectorAll(".drawer-tab").forEach(x => x.classList.remove("active"));
  document.querySelector(`.drawer-tab[data-tab="overview"]`).classList.add("active");

  const logsTab = document.querySelector(`.drawer-tab[data-tab="logs"]`);
  const eventsTab = document.querySelector(`.drawer-tab[data-tab="events"]`);
  const metricsTab = document.querySelector(`.drawer-tab[data-tab="metrics"]`);
  const keysTab = document.querySelector(`.drawer-tab[data-tab="keys"]`);
  const yamlTab = document.querySelector(`.drawer-tab[data-tab="yaml"]`);
  const resourcesTab = document.querySelector(`.drawer-tab[data-tab="resources"]`);

  const hasPodTabs = type === "pod";
  const hasNodeMetrics = type === "node";
  const hasYaml = ["pod","deployments","statefulsets","daemonsets","services","replicasets","hpa"].includes(type);
  const hasKeys = type === "configmaps";
  const hasResources = ["pod","deployments","statefulsets","daemonsets"].includes(type);

  logsTab.style.display = hasPodTabs ? "block" : "none";
  eventsTab.style.display = hasPodTabs ? "block" : "none";
  metricsTab.style.display = (hasPodTabs || hasNodeMetrics) ? "block" : "none";
  if (keysTab) keysTab.style.display = hasKeys ? "block" : "none";
  if (yamlTab) yamlTab.style.display = hasYaml ? "block" : "none";
  if (resourcesTab) resourcesTab.style.display = hasResources ? "block" : "none";

  if (type === "pod") state.selectedPod = name;

  UI.drawerTitle().textContent = `${capitalize(type)} Details: ${name}`;
  UI.drawerSubtitle().textContent = type === "node" ? "Cluster Node" : `Namespace: ${state.namespace}`;
  openDrawer();

  await renderResourceDrawer();
}

async function renderResourceDrawer() {
  const { name, type } = state.selectedResource;
  if (!name || !type) return;

  if (state.sse) { state.sse.close(); state.sse = null; }

  const tab = state.activeTab;

  const contentEl = UI.tabContent();
  if (tab === "yaml") {
    contentEl.classList.add("yaml-mode");
  } else {
    contentEl.classList.remove("yaml-mode");
  }

  if (tab === "overview") {
    if (type === "pod") await renderPodOverview(name);
    else if (type === "node") await renderNodeOverview(name);
    else if (type === "services") await renderServiceOverview(name);
    else if (type === "configmaps") await renderConfigMapOverview(name);
    else if (type === "hpa") await renderHPAOverview(name);
    else await renderGenericOverview(name, type);
  } else if (tab === "events" && type === "pod") {
    await renderPodEvents(name);
  } else if (tab === "metrics") {
    if (type === "pod") await renderPodMetrics(name);
    else if (type === "node") await renderNodeMetrics(name);
  } else if (tab === "keys" && type === "configmaps") {
    await renderConfigMapKeys(name);
  } else if (tab === "yaml") {
    await renderYAMLTab(name, type);
  } else if (tab === "resources") {
    await renderResourcesTab(name, type);
  }
}

// =============================================
// POD OVERVIEW
// =============================================

async function renderPodOverview(pod) {
  const ns = state.namespace;
  const d = await apiGet(`/api/pod?namespace=${encodeURIComponent(ns)}&pod=${encodeURIComponent(pod)}`);
  UI.tabContent().innerHTML = `
    <div class="kv-grid">
      <div class="kv-key">Node</div><div class="kv-val">${escapeHtml(d.node)}</div>
      <div class="kv-key">Status</div><div class="kv-val">${escapeHtml(d.phase)} ${d.reason ? "(" + escapeHtml(d.reason) + ")" : ""}</div>
      <div class="kv-key">IP</div><div class="kv-val">${escapeHtml(d.podIP || "-")}</div>
      <div class="kv-key">Ready</div><div class="kv-val">${escapeHtml(d.ready || "-")}</div>
      <div class="kv-key">Restarts</div><div class="kv-val">${escapeHtml(d.restarts || 0)}</div>
      <div class="kv-key">Started</div><div class="kv-val">${escapeHtml(d.startTime || "-")}</div>
    </div>
    <hr/>
    <div class="section-label">Containers</div>
    <ul class="container-list">
      ${(d.containers||[]).map(c => `
        <li>
          <div class="fw-bold">${escapeHtml(c.name)}</div>
          <div class="small-muted mono">${escapeHtml(c.image)}</div>
        </li>`).join("")}
    </ul>
`;
}

// =============================================
// NODE OVERVIEW
// =============================================

async function renderNodeOverview(nodeName) {
  const d = await apiGet(`/api/node?node=${encodeURIComponent(nodeName)}`);
  const statusBadge = d.status === "Ready" ? `<span class="badge-run">Ready</span>` : `<span class="badge-bad">NotReady</span>`;
  UI.tabContent().innerHTML = `
    <div class="kv-grid">
      <div class="kv-key">Status</div><div class="kv-val">${statusBadge}</div>
      <div class="kv-key">Pods Running</div><div class="kv-val">${escapeHtml(d.podCount || 0)}</div>
    </div>
    <hr/>
    <div class="section-label">Pods on this Node (${d.podCount})</div>
    ${d.pods && d.pods.length > 0 ? `
      <div style="max-height:300px;overflow-y:auto;">
        <table class="table">
          <thead class="table-head"><tr><th>Pod</th><th>Namespace</th><th>Status</th></tr></thead>
          <tbody>
            ${d.pods.map(p => `<tr>
              <td class="fw-bold">${escapeHtml(p.name)}</td>
              <td class="small-muted">${escapeHtml(p.namespace)}</td>
              <td>${statusBadgePodPhase(p.status)}</td>
            </tr>`).join("")}
          </tbody>
        </table>
      </div>` : '<div class="small-muted">No pods running on this node</div>'}`;
}

// =============================================
// SERVICE OVERVIEW
// =============================================

async function renderServiceOverview(svcName) {
  const ns = state.namespace;
  const d = await apiGet(`/api/service?namespace=${encodeURIComponent(ns)}&service=${encodeURIComponent(svcName)}`);

  let portsHtml = '<div class="small-muted">No ports</div>';
  if (d.ports && d.ports.length > 0) {
    portsHtml = `<div class="tag-group">` + d.ports.map(p => {
      const portStr = p.nodePort
        ? `${p.port}:${p.nodePort}/${p.protocol}`
        : `${p.port}/${p.protocol}`;
      return `<span class="tag-badge">${escapeHtml(p.name || "")} ${escapeHtml(portStr)} → ${escapeHtml(String(p.targetPort || ""))}</span>`;
    }).join("") + `</div>`;
  }

  UI.tabContent().innerHTML = `
    <div class="kv-grid">
      <div class="kv-key">Type</div><div class="kv-val">${escapeHtml(d.type)}</div>
      <div class="kv-key">Cluster IP</div><div class="kv-val">${escapeHtml(d.clusterIP)}</div>
    </div>
    <hr/>
    <div class="section-label">Ports</div>
    ${portsHtml}
    <hr/>
    <div class="section-label">Endpoints (${d.endpoints?.length || 0})</div>
    ${d.endpoints && d.endpoints.length > 0 ? `
      <ul class="endpoint-list">
        ${d.endpoints.map(ep => `<li class="mono">${escapeHtml(ep)}</li>`).join("")}
      </ul>` : '<div class="small-muted">No endpoints</div>'}
    <hr/>
    <div class="section-label">Selector</div>
    ${d.selector && Object.keys(d.selector).length > 0 ? `
      <div class="tag-group">
        ${Object.entries(d.selector).map(([k,v]) => `<span class="tag-badge">${escapeHtml(k)}: ${escapeHtml(v)}</span>`).join("")}
      </div>` : '<div class="small-muted">No selector</div>'}`;
}

// =============================================
// CONFIGMAP OVERVIEW & KEYS
// =============================================

async function renderConfigMapOverview(cmName) {
  const ns = state.namespace;
  const d = await apiGet(`/api/configmap?namespace=${encodeURIComponent(ns)}&configmap=${encodeURIComponent(cmName)}`);
  UI.tabContent().innerHTML = `
    <div class="kv-grid">
      <div class="kv-key">Name</div><div class="kv-val">${escapeHtml(d.name)}</div>
      <div class="kv-key">Namespace</div><div class="kv-val">${escapeHtml(d.namespace)}</div>
      <div class="kv-key">Keys</div><div class="kv-val">${escapeHtml(d.keyCount || 0)}</div>
    </div>
    <hr/>
    ${(d.keys && d.keys.length > 0) ? `
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;">
      <div class="section-label" style="margin-bottom:0;">Data Keys</div>
      <button class="btn-icon btn-primary" onclick="renderConfigMapEditor('${escapeHtml(cmName)}')">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
        Edit Data
      </button>
    </div>
    <ul class="key-list" style="margin-bottom:0;">
      ${(d.keys||[]).map(k => `<li class="mono">${escapeHtml(k)}</li>`).join('')}
    </ul>` : '<div class="small-muted">No data keys</div>'}`;
}

async function renderConfigMapKeys(cmName) {
  const ns = state.namespace;
  UI.tabContent().innerHTML = `<div class="loading-spinner">Loading data…</div>`;
  try {
    const d = await apiGet(`/api/configmap/data?namespace=${encodeURIComponent(ns)}&configmap=${encodeURIComponent(cmName)}`);
    await renderConfigMapEditorInternal(cmName, d);
  } catch(e) {
    UI.tabContent().innerHTML = `<div class="alert-error">Failed to load data: ${escapeHtml(e.message)}</div>`;
  }
}

async function renderConfigMapEditor(cmName) {
  const ns = state.namespace;
  // Switch to Keys tab visually
  document.querySelectorAll(".drawer-tab").forEach(x => x.classList.remove("active"));
  const keysTab = document.querySelector('.drawer-tab[data-tab="keys"]');
  if (keysTab) { keysTab.classList.add("active"); keysTab.style.display = "block"; }
  state.activeTab = "keys";
  UI.tabContent().innerHTML = `<div class="loading-spinner">Loading data…</div>`;
  try {
    const d = await apiGet(`/api/configmap/data?namespace=${encodeURIComponent(ns)}&configmap=${encodeURIComponent(cmName)}`);
    await renderConfigMapEditorInternal(cmName, d);
  } catch(e) {
    UI.tabContent().innerHTML = `<div class="alert-error">Failed to load data: ${escapeHtml(e.message)}</div>`;
  }
}

async function renderConfigMapEditorInternal(cmName, d) {
  const entries = d.entries || [];
  const ns = state.namespace;

  if (entries.length === 0) {
    UI.tabContent().innerHTML = `<div class="small-muted" style="padding:20px;">No data keys found.</div>`;
    return;
  }

  // Sort entries by key for consistent display
  entries.sort((a, b) => a.key.localeCompare(b.key));

  window._cmEditorState = {
    original: JSON.parse(JSON.stringify(entries)),
    working:  JSON.parse(JSON.stringify(entries)),
    name: cmName,
    ns,
    dirty: false,
  };

  function buildEditorHTML(ws) {
    return `
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;flex-wrap:wrap;gap:8px;">
        <div class="section-label" style="margin-bottom:0;">Data Keys (${ws.working.length})</div>
        <div style="display:flex;gap:8px;" id="cmEditorActions">
          <button class="btn-icon btn-primary" id="cmSaveBtn" style="display:none;">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>
            Save Changes
          </button>
          <button class="btn-icon btn-danger" id="cmResetBtn" style="display:none;">✕ Reset</button>
        </div>
      </div>
      <div class="cm-editor-list" id="cmEditorList">
        ${ws.working.map((entry, idx) => `
          <div class="cm-entry-card" data-idx="${idx}">
            <div class="cm-entry-key">
              <span class="mono" style="font-size:12px;font-weight:700;color:#1565c0;word-break:break-all;">${escapeHtml(entry.key)}</span>
            </div>
            <textarea class="cm-entry-textarea" data-idx="${idx}"
              rows="${Math.min(12, Math.max(2, (entry.value || '').split('\n').length + 1))}"
              placeholder="(empty value)"
              spellcheck="false">${escapeHtml(entry.value || '')}</textarea>
          </div>
        `).join('')}
      </div>`;
  }

  UI.tabContent().innerHTML = buildEditorHTML(window._cmEditorState);

  function markDirty() {
    const ws = window._cmEditorState;
    ws.dirty = true;
    const saveBtn = document.getElementById('cmSaveBtn');
    const resetBtn = document.getElementById('cmResetBtn');
    if (saveBtn) saveBtn.style.display = 'inline-flex';
    if (resetBtn) resetBtn.style.display = 'inline-flex';
  }

  document.getElementById('cmEditorList').addEventListener('input', (e) => {
    const el = e.target;
    if (!el.classList.contains('cm-entry-textarea')) return;
    const idx = parseInt(el.dataset.idx);
    window._cmEditorState.working[idx].value = el.value;
    markDirty();
  });

  const saveBtn = document.getElementById('cmSaveBtn');
  if (saveBtn) {
    saveBtn.onclick = async () => {
      const ws = window._cmEditorState;
      saveBtn.disabled = true;
      saveBtn.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg> Saving…';
      try {
        const dataMap = {};
        ws.working.forEach(e => { dataMap[e.key] = e.value; });
        await apiPost(
          `/api/configmap/update?namespace=${encodeURIComponent(ns)}&configmap=${encodeURIComponent(cmName)}`,
          { data: dataMap }
        );
        ws.original = JSON.parse(JSON.stringify(ws.working));
        ws.dirty = false;
        document.getElementById('cmSaveBtn').style.display = 'none';
        document.getElementById('cmResetBtn').style.display = 'none';
        showToast('✔ ConfigMap updated successfully', 'success');
        await refreshAll();
      } catch(e) {
        let msg = e.message || 'Unknown error';
        try { const m = msg.match(/\{.*\}/s); if (m) { const p = JSON.parse(m[0]); msg = p.error || p.message || msg; } } catch(_) {}
        showToast('✖ Save failed: ' + msg, 'error');
      } finally {
        saveBtn.disabled = false;
        saveBtn.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg> Save Changes';
      }
    };
  }

  const resetBtn = document.getElementById('cmResetBtn');
  if (resetBtn) {
    resetBtn.onclick = () => {
      const ws = window._cmEditorState;
      ws.working = JSON.parse(JSON.stringify(ws.original));
      ws.dirty = false;
      UI.tabContent().innerHTML = buildEditorHTML(ws);
      renderConfigMapEditorInternal(cmName, { entries: ws.working });
    };
  }
}

// =============================================
// GENERIC OVERVIEW
// =============================================

async function renderGenericOverview(name, type) {
  const resource = state.resources.find(r => r.name === name);
  if (!resource) {
    UI.tabContent().innerHTML = `<div class="small-muted">Resource details not found.</div>`;
    return;
  }
  const status = resource.status || {};
  const labels = resource.labels || {};
  UI.tabContent().innerHTML = `
    <div class="kv-grid">
      <div class="kv-key">Name</div><div class="kv-val">${escapeHtml(resource.name)}</div>
      <div class="kv-key">Namespace</div><div class="kv-val">${escapeHtml(resource.namespace || state.namespace)}</div>
      <div class="kv-key">Created</div><div class="kv-val">${fmtAge(resource.creationTimestamp)}</div>
      ${Object.entries(status).map(([k,v]) => `
        <div class="kv-key">${escapeHtml(capitalize(k))}</div>
        <div class="kv-val">${typeof v === 'object' ? JSON.stringify(v) : escapeHtml(String(v))}</div>`).join("")}
    </div>
    <hr/>
    <div class="section-label">Labels</div>
    <div class="tag-group">
      ${Object.entries(labels).slice(0,10).map(([k,v]) => `<span class="tag-badge">${escapeHtml(k)}: ${escapeHtml(v)}</span>`).join("")}
      ${Object.keys(labels).length > 10 ? `<span class="small-muted">+${Object.keys(labels).length - 10} more</span>` : ""}
    </div>`;
}

// =============================================
// HPA OVERVIEW
// =============================================

async function renderHPAOverview(name) {
  const resource = state.resources.find(r => r.name === name);
  if (!resource) {
    UI.tabContent().innerHTML = `<div class="small-muted">HPA details not found.</div>`;
    return;
  }
  const st = resource.status || {};
  const cpuBar = st.cpuPercent != null ? `
    <div class="metric-bar" style="margin-top:6px;">
      <div class="metric-bar-fill ${st.cpuPercent > 80 ? 'bar-danger' : st.cpuPercent > 60 ? 'bar-warn' : 'bar-ok'}"
           style="width:${Math.min(100,st.cpuPercent)}%"></div>
    </div>
    <div class="metric-pct">${st.cpuPercent}% of target</div>` : "";
  UI.tabContent().innerHTML = `
    <div class="kv-grid">
      <div class="kv-key">Target</div><div class="kv-val">${escapeHtml(st.targetRef || "—")}</div>
      <div class="kv-key">Min / Max</div><div class="kv-val">${st.minReplicas ?? "—"} / ${st.maxReplicas ?? "—"}</div>
      <div class="kv-key">Current</div><div class="kv-val"><span class="${st.currentReplicas >= st.maxReplicas ? 'badge-warn' : 'badge-run'}">${st.currentReplicas ?? "—"}</span></div>
      <div class="kv-key">CPU %</div><div class="kv-val">${st.cpuPercent != null ? st.cpuPercent + "%" : "—"}</div>
      ${st.memPercent != null ? `<div class="kv-key">Memory %</div><div class="kv-val">${st.memPercent}%</div>` : ""}
      <div class="kv-key">Condition</div><div class="kv-val">${escapeHtml(st.condition || "—")}</div>
    </div>
    ${cpuBar}`;
}

// =============================================
// POD EVENTS
// =============================================

async function renderPodEvents(pod) {
  const ns = state.namespace;
  const events = await apiGet(`/api/pod/events?namespace=${encodeURIComponent(ns)}&pod=${encodeURIComponent(pod)}`);
  if (!events || events.length === 0) {
    UI.tabContent().innerHTML = `<div class="small-muted">No events found.</div>`;
    return;
  }
  UI.tabContent().innerHTML = `
    <div class="section-label">Events</div>
    <div style="overflow-x:auto;">
      <table class="table">
        <thead class="table-head">
          <tr><th>Type</th><th>Reason</th><th>Message</th><th>Time</th></tr>
        </thead>
        <tbody>
          ${events.map(x => `<tr>
            <td>${escapeHtml(x.type||"")}</td>
            <td class="fw-bold">${escapeHtml(x.reason||"")}</td>
            <td>${escapeHtml(x.message||"")}</td>
            <td class="small-muted">${escapeHtml(x.lastTimestamp||x.eventTime||x.firstTimestamp||"")}</td>
          </tr>`).join("")}
        </tbody>
      </table>
    </div>`;
}

// =============================================
// POD METRICS (with limits)
// =============================================

async function renderPodMetrics(pod) {
  const ns = state.namespace;

  const [m, limitsData] = await Promise.all([
    apiGet(`/api/pod/metrics?namespace=${encodeURIComponent(ns)}&pod=${encodeURIComponent(pod)}`),
    apiGet(`/api/pod/limits?namespace=${encodeURIComponent(ns)}&pod=${encodeURIComponent(pod)}`).catch(() => null),
  ]);

  if (m.available === false) {
    UI.tabContent().innerHTML = `
      <div class="alert-warn">
        <strong>Metrics not available</strong><br/>
        ${escapeHtml(m.message || "")}
      </div>`;
    return;
  }

  const limitMap = {};
  if (limitsData && limitsData.containers) {
    limitsData.containers.forEach(c => { limitMap[c.name] = c; });
  }

  let totalCPUNano = 0, totalMemBytes = 0;
  let totalCPULimitNano = 0, totalMemLimitBytes = 0;
  let hasLimit = false;

  (m.containers || []).forEach(c => {
    const cpuUsage = parseCPUToNano(c.usage?.cpu);
    const memUsage = parseMemToBytes(c.usage?.memory);
    totalCPUNano += cpuUsage;
    totalMemBytes += memUsage;

    const limits = limitMap[c.name];
    if (limits && limits.cpuLimit) {
      totalCPULimitNano += parseCPUToNano(limits.cpuLimit);
      hasLimit = true;
    }
    if (limits && limits.memLimit) {
      totalMemLimitBytes += parseMemToBytes(limits.memLimit);
    }
  });

  const cpuUsageStr = formatCPU(totalCPUNano);
  const memUsageStr = formatMem(totalMemBytes);
  const cpuLimitStr = hasLimit && totalCPULimitNano > 0 ? formatCPU(totalCPULimitNano) : "No Limit";
  const memLimitStr = hasLimit && totalMemLimitBytes > 0 ? formatMem(totalMemLimitBytes) : "No Limit";

  const cpuPct = (hasLimit && totalCPULimitNano > 0) ? Math.min(100, Math.round((totalCPUNano / totalCPULimitNano) * 100)) : null;
  const memPct = (hasLimit && totalMemLimitBytes > 0) ? Math.min(100, Math.round((totalMemBytes / totalMemLimitBytes) * 100)) : null;

  UI.tabContent().innerHTML = `
    <div class="metrics-grid">
      <div class="metric-card">
        <div class="metric-label">CPU Usage</div>
        <div class="metric-value">${cpuUsageStr} <span class="metric-limit">/ ${cpuLimitStr}</span></div>
        ${cpuPct !== null ? `<div class="metric-bar"><div class="metric-bar-fill ${cpuPct > 80 ? 'bar-danger' : cpuPct > 60 ? 'bar-warn' : 'bar-ok'}" style="width:${cpuPct}%"></div></div><div class="metric-pct">${cpuPct}%</div>` : ""}
      </div>
      <div class="metric-card">
        <div class="metric-label">Memory Usage</div>
        <div class="metric-value">${memUsageStr} <span class="metric-limit">/ ${memLimitStr}</span></div>
        ${memPct !== null ? `<div class="metric-bar"><div class="metric-bar-fill ${memPct > 80 ? 'bar-danger' : memPct > 60 ? 'bar-warn' : 'bar-ok'}" style="width:${memPct}%"></div></div><div class="metric-pct">${memPct}%</div>` : ""}
      </div>
    </div>
    ${(m.containers||[]).length > 1 ? `
      <hr/>
      <div class="section-label">Per Container</div>
      ${(m.containers||[]).map(c => {
        const cl = limitMap[c.name];
        const cpuU = formatCPU(parseCPUToNano(c.usage?.cpu));
        const memU = formatMem(parseMemToBytes(c.usage?.memory));
        const cpuL = cl?.cpuLimit ? formatCPU(parseCPUToNano(cl.cpuLimit)) : "No Limit";
        const memL = cl?.memLimit ? formatMem(parseMemToBytes(cl.memLimit)) : "No Limit";
        return `<div class="container-metric">
          <div class="fw-bold" style="margin-bottom:8px;">${escapeHtml(c.name)}</div>
          <div class="kv-grid" style="grid-template-columns:80px 1fr;">
            <div class="kv-key">CPU</div><div class="kv-val">${cpuU} / ${cpuL}</div>
            <div class="kv-key">Memory</div><div class="kv-val">${memU} / ${memL}</div>
          </div>
        </div>`;
      }).join("")}` : ""}
    <div class="small-muted" style="margin-top:16px;">Source: metrics.k8s.io/v1beta1</div>`;
}

// =============================================
// NODE METRICS
// =============================================

async function renderNodeMetrics(nodeName) {
  const [m, cap] = await Promise.all([
    apiGet(`/api/node/metrics?node=${encodeURIComponent(nodeName)}`),
    apiGet(`/api/node/capacity?node=${encodeURIComponent(nodeName)}`).catch(() => null),
  ]);

  if (m.available === false) {
    UI.tabContent().innerHTML = `
      <div class="alert-warn">
        <strong>Metrics not available</strong><br/>
        ${escapeHtml(m.message || "")}
      </div>`;
    return;
  }

  const cpuRaw = m.usage?.cpu || "0n";
  const memRaw = m.usage?.memory || "0Ki";

  const cpuNano = parseCPUToNano(cpuRaw);
  const memBytes = parseMemToBytes(memRaw);

  let capCPUNano = 0, capMemBytes = 0;
  if (cap) {
    capCPUNano = parseCPUToNano(cap.allocatableCPU || cap.capacityCPU || "0");
    capMemBytes = parseMemToBytes(cap.allocatableMemory || cap.capacityMemory || "0Ki");
  }

  const cpuPct = capCPUNano > 0 ? Math.min(100, Math.round((cpuNano / capCPUNano) * 100)) : null;
  const memPct = capMemBytes > 0 ? Math.min(100, Math.round((memBytes / capMemBytes) * 100)) : null;

  const cpuUsageStr = formatCPUSmart(cpuNano);
  const cpuCapStr = capCPUNano > 0 ? formatCPUSmart(capCPUNano) : "Unknown";
  const memUsageStr = formatMemSmart(memBytes);
  const memCapStr = capMemBytes > 0 ? formatMemSmart(capMemBytes) : "Unknown";

  UI.tabContent().innerHTML = `
    <div class="metrics-grid">
      <div class="metric-card">
        <div class="metric-label">CPU Usage</div>
        <div class="metric-value">${cpuUsageStr} <span class="metric-limit">/ ${cpuCapStr}</span></div>
        ${cpuPct !== null ? `<div class="metric-bar"><div class="metric-bar-fill ${cpuPct > 80 ? 'bar-danger' : cpuPct > 60 ? 'bar-warn' : 'bar-ok'}" style="width:${cpuPct}%"></div></div><div class="metric-pct">${cpuPct}%</div>` : ""}
      </div>
      <div class="metric-card">
        <div class="metric-label">Memory Usage</div>
        <div class="metric-value">${memUsageStr} <span class="metric-limit">/ ${memCapStr}</span></div>
        ${memPct !== null ? `<div class="metric-bar"><div class="metric-bar-fill ${memPct > 80 ? 'bar-danger' : memPct > 60 ? 'bar-warn' : 'bar-ok'}" style="width:${memPct}%"></div></div><div class="metric-pct">${memPct}%</div>` : ""}
      </div>
    </div>
    <div class="small-muted" style="margin-top:16px;">Source: metrics.k8s.io/v1beta1</div>`;
}

// =============================================
// YAML TAB
// =============================================

async function renderYAMLTab(name, type) {
  UI.tabContent().innerHTML = `<div class="loading-spinner">Loading YAML...</div>`;

  const ns = state.namespace;
  const resourceType = type === "pod" ? "pod" : type;

  try {
    const data = await apiGet(`/api/resource/yaml?namespace=${encodeURIComponent(ns)}&name=${encodeURIComponent(name)}&type=${encodeURIComponent(resourceType)}`);
    const yamlText = data.yaml || "";

    UI.tabContent().innerHTML = buildYAMLPanel(yamlText, name, resourceType, ns, false);
    initYAMLPanel(UI.tabContent(), yamlText, name, resourceType, ns, false);
  } catch(e) {
    UI.tabContent().innerHTML = `<div class="alert-error">Failed to load YAML: ${escapeHtml(e.message)}</div>`;
  }
}

// =============================================
// SERVICE YAML SANITIZER
// =============================================

function sanitizeServiceYAML(yaml) {
  const lines = yaml.split("\n");
  const out = [];

  let skipIndent = -1;

  const SCALAR_DROPS = new Set([
    "resourceVersion","uid","creationTimestamp","clusterIP","clusterIPs",
    "ipFamilies","ipFamilyPolicy","internalTrafficPolicy",
    "allocateLoadBalancerNodePorts","nodePort",
  ]);

  const BLOCK_DROPS = new Set([
    "managedFields","sessionAffinityConfig","status",
  ]);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trimStart();
    const indent  = line.length - trimmed.length;

    if (skipIndent >= 0) {
      if (trimmed === "" || indent > skipIndent) {
        continue;
      } else {
        skipIndent = -1;
      }
    }

    const colonIdx = trimmed.indexOf(":");
    if (colonIdx > 0) {
      const key = trimmed.substring(0, colonIdx).trim();

      if (BLOCK_DROPS.has(key)) {
        skipIndent = indent;
        continue;
      }

      if (SCALAR_DROPS.has(key)) {
        continue;
      }
    }

    out.push(line);
  }

  return out.join("\n");
}

function buildYAMLPanel(yamlText, name, resourceType, ns, isPopup) {
  const lines = yamlText.split("\n");
  const lineNums = lines.map((_, i) => i + 1).join("\n");

  const toolbar = `
    <div class="yaml-toolbar">
      <div class="yaml-toolbar-left">
        <span class="yaml-badge">YAML</span>
        <div class="yaml-search-wrap">
          <input class="yaml-search-input" id="${isPopup ? 'yamlPopupSearch' : 'yamlSearch'}" placeholder="Search…" type="text" autocomplete="off" />
          <span class="yaml-search-count" id="${isPopup ? 'yamlPopupCount' : 'yamlCount'}"></span>
          <button class="yaml-nav-btn" id="${isPopup ? 'yamlPopupNavUp' : 'yamlNavUp'}" title="Previous" disabled>↑</button>
          <button class="yaml-nav-btn" id="${isPopup ? 'yamlPopupNavDown' : 'yamlNavDown'}" title="Next" disabled>↓</button>
        </div>
      </div>
      <div class="yaml-toolbar-right">
        <button class="btn-icon" id="${isPopup ? 'yamlPopupCopyBtn' : 'copyYamlBtn'}" title="Copy YAML">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
          Copy
        </button>
        <button class="btn-icon" id="${isPopup ? 'yamlPopupEditBtn' : 'editYamlBtn'}" title="Edit YAML">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
          Edit
        </button>
        <button class="btn-icon btn-primary hidden" id="${isPopup ? 'yamlPopupApplyBtn' : 'applyYamlBtn'}" title="Apply">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"></polyline></svg>
          Apply
        </button>
        <button class="btn-icon btn-danger hidden" id="${isPopup ? 'yamlPopupCancelBtn' : 'cancelYamlBtn'}" title="Cancel">✕ Cancel</button>
        ${!isPopup ? `
        <button class="btn-icon btn-icon-square" id="maximizeYamlBtn" title="Maximize">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"></path></svg>
        </button>` : `<button class="btn-icon btn-danger" id="yamlPopupCloseBtn" title="Close">✕ Close</button>`}
      </div>
    </div>`;

  const body = `
    <div class="yaml-editor-wrap">
      <div class="yaml-line-numbers" id="${isPopup ? 'yamlPopupLineNums' : 'yamlLineNums'}">${lineNums}</div>
      <textarea class="yaml-editor" id="${isPopup ? 'yamlPopupEditor' : 'yamlEditor'}" readonly spellcheck="false">${escapeHtml(yamlText)}</textarea>
    </div>`;

  return toolbar + body;
}

function initYAMLPanel(container, yamlText, name, resourceType, ns, isPopup) {
  const editorId     = isPopup ? "yamlPopupEditor"  : "yamlEditor";
  const lineNumId    = isPopup ? "yamlPopupLineNums" : "yamlLineNums";
  const searchId     = isPopup ? "yamlPopupSearch"   : "yamlSearch";
  const countId      = isPopup ? "yamlPopupCount"    : "yamlCount";
  const navUpId      = isPopup ? "yamlPopupNavUp"    : "yamlNavUp";
  const navDownId    = isPopup ? "yamlPopupNavDown"  : "yamlNavDown";
  const copyBtnId    = isPopup ? "yamlPopupCopyBtn"  : "copyYamlBtn";
  const editBtnId    = isPopup ? "yamlPopupEditBtn"  : "editYamlBtn";
  const applyBtnId   = isPopup ? "yamlPopupApplyBtn" : "applyYamlBtn";
  const cancelBtnId  = isPopup ? "yamlPopupCancelBtn": "cancelYamlBtn";

  const editor      = document.getElementById(editorId);
  const lineNums    = document.getElementById(lineNumId);
  const searchInput = document.getElementById(searchId);
  const countEl     = document.getElementById(countId);
  const navUp       = document.getElementById(navUpId);
  const navDown     = document.getElementById(navDownId);
  const copyBtn     = document.getElementById(copyBtnId);
  const editBtn     = document.getElementById(editBtnId);
  const applyBtn    = document.getElementById(applyBtnId);
  const cancelBtn   = document.getElementById(cancelBtnId);

  let matches = [];
  let currentMatch = -1;
  let originalYaml = yamlText;
  let searchQuery = "";

  if (editor && lineNums) {
    editor.addEventListener("scroll", () => {
      lineNums.scrollTop = editor.scrollTop;
    });
    editor.addEventListener("input", () => {
      const lines = editor.value.split("\n");
      lineNums.textContent = lines.map((_, i) => i + 1).join("\n");
    });
  }

  function performSearch(query, navigate) {
    searchQuery = query;
    matches = [];
    currentMatch = -1;
    if (!query || !editor) {
      if (countEl) countEl.textContent = "";
      if (navUp)   navUp.disabled  = true;
      if (navDown) navDown.disabled = true;
      return;
    }

    const text = editor.value;
    const lc = query.toLowerCase();
    let idx = 0;
    while (idx < text.length) {
      const found = text.toLowerCase().indexOf(lc, idx);
      if (found === -1) break;
      matches.push(found);
      idx = found + 1;
    }

    if (countEl) countEl.textContent = matches.length > 0 ? `1/${matches.length}` : "0/0";
    if (navUp)   navUp.disabled  = matches.length === 0;
    if (navDown) navDown.disabled = matches.length === 0;

    if (matches.length > 0) {
      currentMatch = 0;
      scrollToMatch(currentMatch);
      if (navigate) focusEditor(currentMatch);
    }
  }

  function scrollToMatch(idx) {
    if (!editor || matches.length === 0 || !searchQuery) return;
    const pos = matches[idx];
    if (document.activeElement === editor) {
      editor.setSelectionRange(pos, pos + searchQuery.length);
    }
    const lines = editor.value.substring(0, pos).split("\n");
    const lineHeight = parseFloat(getComputedStyle(editor).lineHeight) || 19.2;
    const scrollPos = Math.max(0, (lines.length - 3) * lineHeight);
    editor.scrollTop = scrollPos;
    if (lineNums) lineNums.scrollTop = editor.scrollTop;
    if (countEl) countEl.textContent = `${idx + 1}/${matches.length}`;
  }

  function focusEditor(idx) {
    if (!editor || matches.length === 0 || !searchQuery) return;
    const pos = matches[idx];
    editor.focus();
    editor.setSelectionRange(pos, pos + searchQuery.length);
    const lines = editor.value.substring(0, pos).split("\n");
    const lineHeight = parseFloat(getComputedStyle(editor).lineHeight) || 19.2;
    editor.scrollTop = Math.max(0, (lines.length - 3) * lineHeight);
    if (lineNums) lineNums.scrollTop = editor.scrollTop;
    if (countEl) countEl.textContent = `${idx + 1}/${matches.length}`;
  }

  if (searchInput) {
    const newSearch = searchInput.cloneNode(true);
    searchInput.parentNode.replaceChild(newSearch, searchInput);
    const si = document.getElementById(searchId);

    si.addEventListener("input", function() {
      const val = this.value;
      if (val) {
        performSearch(val, false);
      } else {
        matches = [];
        searchQuery = "";
        currentMatch = -1;
        if (countEl) countEl.textContent = "";
        if (navUp)   navUp.disabled  = true;
        if (navDown) navDown.disabled = true;
      }
    });

    si.addEventListener("keydown", function(e) {
      if (matches.length === 0) return;
      if (e.key === "ArrowDown" || (e.key === "Enter" && !e.shiftKey)) {
        e.preventDefault();
        currentMatch = (currentMatch + 1) % matches.length;
        focusEditor(currentMatch);
      } else if (e.key === "ArrowUp" || (e.key === "Enter" && e.shiftKey)) {
        e.preventDefault();
        currentMatch = (currentMatch - 1 + matches.length) % matches.length;
        focusEditor(currentMatch);
      }
    });
  }

  if (navUp) navUp.onclick = () => {
    if (matches.length === 0) return;
    currentMatch = (currentMatch - 1 + matches.length) % matches.length;
    focusEditor(currentMatch);
  };

  if (navDown) navDown.onclick = () => {
    if (matches.length === 0) return;
    currentMatch = (currentMatch + 1) % matches.length;
    focusEditor(currentMatch);
  };

  if (copyBtn) {
    copyBtn.onclick = async (e) => {
      e.stopPropagation();
      const textToCopy = editor.value;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(textToCopy);
        } else {
          const ta = document.createElement("textarea");
          ta.value = textToCopy;
          ta.style.cssText = "position:fixed;top:-9999px;left:-9999px;opacity:0;";
          document.body.appendChild(ta);
          ta.focus();
          ta.select();
          const ok = document.execCommand("copy");
          document.body.removeChild(ta);
          if (!ok) throw new Error("execCommand copy failed");
        }
        copyBtn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"></polyline></svg> Copied!`;
        copyBtn.classList.add("btn-success");
        setTimeout(() => {
          copyBtn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg> Copy`;
          copyBtn.classList.remove("btn-success");
        }, 2000);
      } catch(err) {
        showToast("Copy failed: " + err.message, "error");
      }
    };
  }

  if (editBtn) {
    editBtn.onclick = () => {
      editor.removeAttribute("readonly");
      editor.classList.add("editable");
      editBtn.classList.add("hidden");
      if (applyBtn) applyBtn.classList.remove("hidden");
      if (cancelBtn) cancelBtn.classList.remove("hidden");
      editor.focus();
    };
  }

  if (cancelBtn) {
    cancelBtn.onclick = () => {
      editor.value = originalYaml;
      editor.setAttribute("readonly", "true");
      editor.classList.remove("editable");
      if (editBtn) editBtn.classList.remove("hidden");
      if (applyBtn) applyBtn.classList.add("hidden");
      cancelBtn.classList.add("hidden");
      const lines = editor.value.split("\n");
      if (lineNums) lineNums.textContent = lines.map((_, i) => i + 1).join("\n");
    };
  }

  if (applyBtn) {
    applyBtn.onclick = async () => {
      applyBtn.disabled = true;
      applyBtn.textContent = "Applying...";
      try {
        let yamlToSend = editor.value;
        if (resourceType === "services" || resourceType === "service") {
          yamlToSend = sanitizeServiceYAML(yamlToSend);
        }

        await apiPost(`/api/resource/yaml?namespace=${encodeURIComponent(ns)}&name=${encodeURIComponent(name)}&type=${encodeURIComponent(resourceType)}`, {
          yaml: yamlToSend
        });
        showToast("✓ Applied successfully!", "success");
        editor.setAttribute("readonly", "true");
        editor.classList.remove("editable");
        if (editBtn) editBtn.classList.remove("hidden");
        applyBtn.classList.add("hidden");
        if (cancelBtn) cancelBtn.classList.add("hidden");
        originalYaml = editor.value;
        if (isPopup) closeYAMLPopup();
      } catch(e) {
        let msg = e.message || "Unknown error";
        try {
          const m = msg.match(/\{.*\}/s);
          if (m) {
            const parsed = JSON.parse(m[0]);
            msg = parsed.error || parsed.message || parsed.msg || msg;
          }
        } catch(_) {}
        if (msg.length > 120) msg = msg.substring(0, 120) + "…";
        showToast("✗ Apply failed: " + msg, "error");
      } finally {
        applyBtn.disabled = false;
        applyBtn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"></polyline></svg> Apply`;
      }
    };
  }

  if (!isPopup) {
    const maximizeBtn = document.getElementById("maximizeYamlBtn");
    if (maximizeBtn) {
      maximizeBtn.onclick = () => openYAMLPopup(editor.value, name, resourceType, ns);
    }
  }

  if (isPopup) {
    const closePopupBtn = document.getElementById("yamlPopupCloseBtn");
    if (closePopupBtn) closePopupBtn.onclick = () => closeYAMLPopup();
  }
}

function openYAMLPopup(yamlText, name, resourceType, ns) {
  closeYAMLPopup();

  const overlay = document.createElement("div");
  overlay.className = "yaml-popup-overlay";
  overlay.id = "yamlPopupOverlay";

  overlay.onclick = (e) => {
    if (e.target === overlay) closeYAMLPopup();
  };

  const lines = yamlText.split("\n");
  const lineNumsText = lines.map((_, i) => i + 1).join("\n");

  overlay.innerHTML = `
    <div class="yaml-popup" id="yamlPopupWindow">
      <div class="yaml-popup-header">
        <span class="yaml-popup-title">YAML — ${escapeHtml(name)}</span>
        <div class="yaml-popup-controls">
          <div class="yaml-search-wrap">
            <input class="yaml-search-input" id="yamlPopupSearch" placeholder="Search…" style="width:150px" autocomplete="off"/>
            <span class="yaml-search-count" id="yamlPopupCount"></span>
            <button class="yaml-nav-btn" id="yamlPopupNavUp" disabled>↑</button>
            <button class="yaml-nav-btn" id="yamlPopupNavDown" disabled>↓</button>
          </div>
          <button class="btn-icon" id="yamlPopupCopyBtn">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
            Copy
          </button>
          <button class="btn-icon" id="yamlPopupEditBtn">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
            Edit
          </button>
          <button class="btn-icon btn-primary hidden" id="yamlPopupApplyBtn">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"></polyline></svg>
            Apply
          </button>
          <button class="btn-icon btn-danger hidden" id="yamlPopupCancelBtn">✕ Cancel</button>
          <button class="btn-icon btn-danger" id="yamlPopupCloseBtn">✕ Close</button>
        </div>
      </div>
      <div class="yaml-popup-body">
        <div class="yaml-popup-line-numbers" id="yamlPopupLineNums">${lineNumsText}</div>
        <textarea class="yaml-popup-editor" id="yamlPopupEditor" readonly spellcheck="false">${escapeHtml(yamlText)}</textarea>
      </div>
    </div>`;

  document.body.appendChild(overlay);

  const popupEditor = document.getElementById("yamlPopupEditor");
  const popupLineNums = document.getElementById("yamlPopupLineNums");
  if (popupEditor && popupLineNums) {
    popupEditor.addEventListener("scroll", () => {
      popupLineNums.scrollTop = popupEditor.scrollTop;
    });
    popupEditor.addEventListener("input", () => {
      const lines = popupEditor.value.split("\n");
      popupLineNums.textContent = lines.map((_, i) => i + 1).join("\n");
    });
  }

  initYAMLPanel(overlay, yamlText, name, resourceType, ns, true);
}

function closeYAMLPopup() {
  const overlay = document.getElementById("yamlPopupOverlay");
  if (overlay) overlay.remove();
}

// =============================================
// METRIC UTILITIES
// =============================================

function parseCPUToNano(s) {
  if (!s) return 0;
  if (s.endsWith("n")) return Number(s.slice(0, -1));
  if (s.endsWith("u")) return Number(s.slice(0, -1)) * 1000;
  if (s.endsWith("m")) return Number(s.slice(0, -1)) * 1000000;
  return Number(s) * 1000000000;
}

function parseMemToBytes(s) {
  if (!s) return 0;
  const num = parseFloat(s);
  if (s.endsWith("Ki")) return num * 1024;
  if (s.endsWith("Mi")) return num * 1024 * 1024;
  if (s.endsWith("Gi")) return num * 1024 * 1024 * 1024;
  if (s.endsWith("Ti")) return num * 1024 * 1024 * 1024 * 1024;
  if (s.endsWith("K") || s.endsWith("k")) return num * 1000;
  if (s.endsWith("M")) return num * 1000 * 1000;
  if (s.endsWith("G")) return num * 1000 * 1000 * 1000;
  return num;
}

function formatCPU(nano) {
  const millicores = nano / 1000000;
  return `${millicores.toFixed(0)}m`;
}

function formatCPUSmart(nano) {
  const millicores = nano / 1000000;
  if (millicores >= 1000) {
    const cores = millicores / 1000;
    return `${cores % 1 === 0 ? cores.toFixed(0) : cores.toFixed(1)} cores`;
  }
  return `${millicores.toFixed(0)}m`;
}

function formatMem(bytes) {
  const mib = bytes / (1024 * 1024);
  return `${mib.toFixed(0)}Mi`;
}

function formatMemSmart(bytes) {
  const mib = bytes / (1024 * 1024);
  if (mib >= 1024) {
    const gib = mib / 1024;
    return `${gib % 1 === 0 ? gib.toFixed(0) : gib.toFixed(1)}Gi`;
  }
  return `${mib.toFixed(0)}Mi`;
}

function capitalize(s) {
  if (!s) return s;
  return s.charAt(0).toUpperCase() + s.slice(1);
}


// =============================================
// RESOURCES TAB — Limits & Probes Editor
// =============================================

async function renderResourcesTab(name, type) {
  const ns = state.namespace;
  UI.tabContent().innerHTML = `<div class="loading-spinner">Loading resource config…</div>`;

  let data;
  try {
    data = await apiGet(`/api/resource/limits?namespace=${encodeURIComponent(ns)}&name=${encodeURIComponent(name)}&type=${encodeURIComponent(type)}`);
  } catch(e) {
    UI.tabContent().innerHTML = `<div class="alert-error">Failed to load resource config: ${escapeHtml(e.message)}</div>`;
    return;
  }

  const containers = data.containers || [];
  const readOnly   = data.readOnly || type === "pod";

  if (containers.length === 0) {
    UI.tabContent().innerHTML = `<div class="small-muted" style="padding:20px;">No containers found.</div>`;
    return;
  }

  // Store working copies for editing
  // dirtySections: per-container, tracks which sections have changes
  // so Apply only sends changed sections (cpu, memory, probes are independent)
  const dirtySections = containers.map(() => ({ cpu: false, memory: false, probes: false }));
  window._resEditorState = {
    original: JSON.parse(JSON.stringify(containers)),
    working:  JSON.parse(JSON.stringify(containers)),
    name, type, ns,
    dirty: false,
    dirtySections,
  };

  UI.tabContent().innerHTML = buildResourcesPanel(containers, readOnly, false);
  initResourcesPanel(readOnly, false);
}

// ── Build the full panel HTML ──────────────────────────────────────────────

function buildResourcesPanel(containers, readOnly, isPopup) {
  const ro = readOnly;
  const maximizeBtnHtml = (!ro && !isPopup)
    ? `<button class="btn-icon btn-icon-square" id="maximizeResBtn" title="Maximize Resources">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"></path></svg>
      </button>`
    : (isPopup ? `<button class="btn-icon btn-danger" id="resPopupCloseBtn" title="Close">✕ Close</button>` : "");

  const header = ro
    ? `<div class="res-panel-header">
        <span class="res-panel-title">Resource Limits &amp; Probes</span>
        <span class="res-panel-badge res-badge-readonly">Read-only — edit the parent controller</span>
       </div>`
    : `<div class="res-panel-header">
        <span class="res-panel-title">Resource Limits &amp; Probes</span>
        <div style="display:flex;align-items:center;gap:8px;">
          <div class="res-panel-actions" id="${isPopup ? 'resPanelActionsPopup' : 'resPanelActions'}" style="display:none;">
            <button class="btn-icon btn-primary" id="${isPopup ? 'resApplyBtnPopup' : 'resApplyBtn'}">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>
              Apply Changes
            </button>
            <button class="btn-icon btn-danger" id="${isPopup ? 'resResetBtnPopup' : 'resResetBtn'}">✕ Reset</button>
          </div>
          ${maximizeBtnHtml}
        </div>
       </div>`;

  const idPrefix = isPopup ? "popup-ct-" : "ct-";
  const containersHtml = containers.map((ct, idx) =>
    buildContainerSection(ct, idx, ro, idPrefix)
  ).join("");

  return `<div class="res-panel">${header}<div class="res-containers">${containersHtml}</div></div>`;
}

// ── Single container accordion ─────────────────────────────────────────────

function buildContainerSection(ct, idx, ro, idPrefix) {
  idPrefix = idPrefix || "ct-";
  const id = `${idPrefix}${idx}`;
  return `
  <div class="res-container-card" data-idx="${idx}">
    <div class="res-container-header" onclick="toggleResSection('${id}')">
      <span class="res-container-icon">⬡</span>
      <span class="res-container-name">${escapeHtml(ct.name)}</span>
      <span class="res-container-summary" id="${id}-summary">${buildContainerSummary(ct)}</span>
      <span class="res-chevron" id="${id}-chevron">▾</span>
    </div>
    <div class="res-container-body" id="${id}-body">
      ${buildLimitsSection(ct, idx, ro, idPrefix)}
      <div class="res-divider"></div>
      ${buildProbesSection(ct, idx, ro, idPrefix)}
    </div>
  </div>`;
}

function buildContainerSummary(ct) {
  const parts = [];
  if (ct.cpuLimit)  parts.push(`CPU: ${ct.cpuLimit}`);
  else if (ct.cpuRequest) parts.push(`CPU req: ${ct.cpuRequest}`);
  else parts.push(`<span class="res-no-limit">CPU: No limit</span>`);

  if (ct.memLimit)  parts.push(`Mem: ${ct.memLimit}`);
  else if (ct.memRequest) parts.push(`Mem req: ${ct.memRequest}`);
  else parts.push(`<span class="res-no-limit">Mem: No limit</span>`);

  const probeCount = [ct.liveness, ct.readiness, ct.startup].filter(p => p?.enabled).length;
  if (probeCount > 0) parts.push(`${probeCount} probe${probeCount > 1 ? "s" : ""}`);

  return parts.join(" &nbsp;·&nbsp; ");
}

function toggleResSection(id) {
  const body    = document.getElementById(`${id}-body`);
  const chevron = document.getElementById(`${id}-chevron`);
  if (!body) return;
  const open = body.style.display !== "none";
  body.style.display = open ? "none" : "block";
  chevron.textContent = open ? "▸" : "▾";
}

// ── Limits section ─────────────────────────────────────────────────────────

function buildLimitsSection(ct, idx, ro, idPrefix) {
  idPrefix = idPrefix || "ct-";
  const placeholder = ro ? "" : "e.g. 500m";
  const phMem = ro ? "" : "e.g. 256Mi";
  const roAttr = ro ? "readonly" : "";
  const inputClass = `res-input${ro ? " res-input-ro" : ""}`;

  const cpuReqDisplay  = ct.cpuRequest  || "";
  const cpuLimDisplay  = ct.cpuLimit    || "";
  const memReqDisplay  = ct.memRequest  || "";
  const memLimDisplay  = ct.memLimit    || "";

  const cpuLimBadge = ct.cpuLimit  ? "" : `<span class="res-no-limit-badge">No limit set</span>`;
  const memLimBadge = ct.memLimit  ? "" : `<span class="res-no-limit-badge">No limit set</span>`;
  const cpuReqBadge = ct.cpuRequest? "" : `<span class="res-no-limit-badge">Not set</span>`;
  const memReqBadge = ct.memRequest? "" : `<span class="res-no-limit-badge">Not set</span>`;

  return `
  <div class="res-section">
    <div class="res-section-title">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>
      Resource Limits
    </div>
    <div class="res-limits-grid">
      <div class="res-limits-col">
        <div class="res-limits-colhead">CPU</div>
        <div class="res-field-row">
          <label class="res-field-label">Request</label>
          <div class="res-field-wrap">
            <input class="${inputClass}" type="text" placeholder="${placeholder}"
              value="${escapeHtml(cpuReqDisplay)}" ${roAttr}
              data-idx="${idx}" data-field="cpuRequest"
              title="Guaranteed CPU (e.g. 100m = 0.1 cores)" />
            ${cpuReqBadge}
          </div>
          <span class="res-field-hint">cores / millicores</span>
        </div>
        <div class="res-field-row">
          <label class="res-field-label">Limit</label>
          <div class="res-field-wrap">
            <input class="${inputClass}" type="text" placeholder="${placeholder}"
              value="${escapeHtml(cpuLimDisplay)}" ${roAttr}
              data-idx="${idx}" data-field="cpuLimit"
              title="Maximum CPU (e.g. 2 = 2 cores)" />
            ${cpuLimBadge}
          </div>
          <span class="res-field-hint">cores / millicores</span>
        </div>
      </div>
      <div class="res-limits-col">
        <div class="res-limits-colhead">Memory</div>
        <div class="res-field-row">
          <label class="res-field-label">Request</label>
          <div class="res-field-wrap">
            <input class="${inputClass}" type="text" placeholder="${phMem}"
              value="${escapeHtml(memReqDisplay)}" ${roAttr}
              data-idx="${idx}" data-field="memRequest"
              title="Guaranteed memory (e.g. 128Mi, 1Gi)" />
            ${memReqBadge}
          </div>
          <span class="res-field-hint">Mi / Gi</span>
        </div>
        <div class="res-field-row">
          <label class="res-field-label">Limit</label>
          <div class="res-field-wrap">
            <input class="${inputClass}" type="text" placeholder="${phMem}"
              value="${escapeHtml(memLimDisplay)}" ${roAttr}
              data-idx="${idx}" data-field="memLimit"
              title="Maximum memory (e.g. 512Mi, 2Gi)" />
            ${memLimBadge}
          </div>
          <span class="res-field-hint">Mi / Gi</span>
        </div>
      </div>
    </div>
  </div>`;
}

// ── Probes section ─────────────────────────────────────────────────────────

function buildProbesSection(ct, idx, ro, idPrefix) {
  idPrefix = idPrefix || "ct-";
  const probeHtml = [
    buildProbeEditor("Liveness Probe",  ct.liveness,  idx, "liveness",  ro,
      "Kills + restarts the container if it fails", idPrefix),
    buildProbeEditor("Readiness Probe", ct.readiness, idx, "readiness", ro,
      "Removes from Service endpoints while it fails — pod stays running", idPrefix),
    buildProbeEditor("Startup Probe",   ct.startup,   idx, "startup",   ro,
      "Delays liveness/readiness checks until app has started", idPrefix),
  ].join("");

  return `
  <div class="res-section">
    <div class="res-section-title">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
      Health Probes
    </div>
    ${probeHtml}
  </div>`;
}

function buildProbeEditor(title, probe, ctIdx, probeKey, ro, description, idPrefix) {
  idPrefix = idPrefix || "ct-";
  const enabled = probe?.enabled || false;
  const pType   = probe?.type || "http";

  const toggleId  = `${idPrefix}probe-${ctIdx}-${probeKey}-toggle`;
  const sectionId = `${idPrefix}probe-${ctIdx}-${probeKey}-body`;
  const cardId    = `${idPrefix}probe-${ctIdx}-${probeKey}-card`;

  const enabledAttr = enabled ? "checked" : "";
  const roAttr      = ro ? "disabled" : "";

  const dot = enabled
    ? `<span class="probe-dot probe-dot-on"></span>`
    : `<span class="probe-dot probe-dot-off"></span>`;

  const toggleHtml = ro
    ? dot
    : `<label class="probe-toggle-wrap" title="${enabled ? "Disable probe" : "Enable probe"}">
        <input type="checkbox" class="probe-enable-chk" id="${toggleId}"
          data-ctidx="${ctIdx}" data-probekey="${probeKey}" data-idprefix="${idPrefix}" ${enabledAttr} />
        <span class="probe-toggle-slider"></span>
       </label>`;

  const bodyStyle = enabled ? "" : `style="display:none"`;

  return `
  <div class="probe-card" id="${cardId}">
    <div class="probe-header">
      ${toggleHtml}
      <span class="probe-title">${title}</span>
      ${enabled ? `<span class="probe-status-badge probe-on">Active</span>` : `<span class="probe-status-badge probe-off">Disabled</span>`}
      <span class="probe-desc">${escapeHtml(description)}</span>
    </div>
    <div class="probe-body" id="${sectionId}" ${bodyStyle}>
      ${buildProbeFields(probe, ctIdx, probeKey, ro, idPrefix)}
    </div>
  </div>`;
}

function buildProbeFields(probe, ctIdx, probeKey, ro, idPrefix) {
  idPrefix = idPrefix || "ct-";
  const p    = probe || {};
  const type = p.type || "http";
  const ro_  = ro ? "readonly" : "";
  const iClass = `res-input${ro ? " res-input-ro" : ""}`;

  const typeSelect = ro
    ? `<span class="res-badge-type">${type.toUpperCase()}</span>`
    : `<select class="res-select probe-type-sel"
         data-ctidx="${ctIdx}" data-probekey="${probeKey}" data-idprefix="${idPrefix}">
        <option value="http"  ${type === "http"  ? "selected" : ""}>HTTP GET</option>
        <option value="tcp"   ${type === "tcp"   ? "selected" : ""}>TCP Socket</option>
        <option value="exec"  ${type === "exec"  ? "selected" : ""}>Exec Command</option>
       </select>`;

  const httpFields = `
    <div class="probe-type-fields" data-for="http" ${type !== "http" ? 'style="display:none"' : ''}>
      <div class="res-field-row">
        <label class="res-field-label">Path</label>
        <input class="${iClass} probe-path" type="text" placeholder="/healthz"
          value="${escapeHtml(p.path || "")}" ${ro_}
          data-ctidx="${ctIdx}" data-probekey="${probeKey}" data-field="path" />
      </div>
      <div class="res-field-row">
        <label class="res-field-label">Port</label>
        <input class="${iClass} probe-port" type="text" placeholder="8080"
          value="${escapeHtml(p.port || "")}" ${ro_}
          data-ctidx="${ctIdx}" data-probekey="${probeKey}" data-field="port" />
      </div>
    </div>`;

  const tcpFields = `
    <div class="probe-type-fields" data-for="tcp" ${type !== "tcp" ? 'style="display:none"' : ''}>
      <div class="res-field-row">
        <label class="res-field-label">Port</label>
        <input class="${iClass} probe-port" type="text" placeholder="8080"
          value="${escapeHtml(p.port || "")}" ${ro_}
          data-ctidx="${ctIdx}" data-probekey="${probeKey}" data-field="port" />
      </div>
    </div>`;

  const execFields = `
    <div class="probe-type-fields" data-for="exec" ${type !== "exec" ? 'style="display:none"' : ''}>
      <div class="res-field-row">
        <label class="res-field-label">Command</label>
        <input class="${iClass} probe-command" type="text" placeholder="cat /tmp/healthy"
          value="${escapeHtml(p.command || "")}" ${ro_}
          data-ctidx="${ctIdx}" data-probekey="${probeKey}" data-field="command" />
      </div>
    </div>`;

  const timingFields = `
    <div class="probe-timing-grid">
      <div class="probe-timing-field">
        <label class="res-field-label">Initial Delay</label>
        <div class="probe-timing-wrap">
          <input class="${iClass} probe-num" type="number" min="0"
            value="${p.initialDelaySeconds || 0}" ${ro_}
            data-ctidx="${ctIdx}" data-probekey="${probeKey}" data-field="initialDelaySeconds" />
          <span class="probe-timing-unit">s</span>
        </div>
      </div>
      <div class="probe-timing-field">
        <label class="res-field-label">Period</label>
        <div class="probe-timing-wrap">
          <input class="${iClass} probe-num" type="number" min="1"
            value="${p.periodSeconds || 10}" ${ro_}
            data-ctidx="${ctIdx}" data-probekey="${probeKey}" data-field="periodSeconds" />
          <span class="probe-timing-unit">s</span>
        </div>
      </div>
      <div class="probe-timing-field">
        <label class="res-field-label">Timeout</label>
        <div class="probe-timing-wrap">
          <input class="${iClass} probe-num" type="number" min="1"
            value="${p.timeoutSeconds || 1}" ${ro_}
            data-ctidx="${ctIdx}" data-probekey="${probeKey}" data-field="timeoutSeconds" />
          <span class="probe-timing-unit">s</span>
        </div>
      </div>
      <div class="probe-timing-field">
        <label class="res-field-label">Fail Threshold</label>
        <div class="probe-timing-wrap">
          <input class="${iClass} probe-num" type="number" min="1"
            value="${p.failureThreshold || 3}" ${ro_}
            data-ctidx="${ctIdx}" data-probekey="${probeKey}" data-field="failureThreshold" />
          <span class="probe-timing-unit">×</span>
        </div>
      </div>
      <div class="probe-timing-field">
        <label class="res-field-label">Success Threshold</label>
        <div class="probe-timing-wrap">
          <input class="${iClass} probe-num" type="number" min="1"
            value="${p.successThreshold || 1}" ${ro_}
            data-ctidx="${ctIdx}" data-probekey="${probeKey}" data-field="successThreshold" />
          <span class="probe-timing-unit">×</span>
        </div>
      </div>
    </div>`;

  return `
    <div class="probe-fields-wrap">
      <div class="res-field-row" style="margin-bottom:10px;">
        <label class="res-field-label">Type</label>
        ${typeSelect}
      </div>
      ${httpFields}${tcpFields}${execFields}
      ${timingFields}
    </div>`;
}

// ── Init event listeners ───────────────────────────────────────────────────

function initResourcesPanel(readOnly, isPopup) {
  if (readOnly) return;

  const panelId = isPopup ? "resPopupContent" : null;
  const panel = panelId ? document.getElementById(panelId) : UI.tabContent();
  if (!panel) return;

  const applyBtnId = isPopup ? "resApplyBtnPopup" : "resApplyBtn";
  const resetBtnId = isPopup ? "resResetBtnPopup" : "resResetBtn";
  const actionsId  = isPopup ? "resPanelActionsPopup" : "resPanelActions";

  // Listen to all input changes — mark dirty
  panel.addEventListener("input", (e) => {
    const el = e.target;
    const idx   = parseInt(el.dataset.idx ?? el.dataset.ctidx);
    const field = el.dataset.field;
    const probeKey = el.dataset.probekey;

    if (!isNaN(idx)) {
      const ws = window._resEditorState;
      if (!ws) return;

      if (probeKey && field) {
        if (!ws.working[idx][probeKey]) ws.working[idx][probeKey] = {};
        const val = el.type === "number" ? parseInt(el.value) || 0 : el.value;
        ws.working[idx][probeKey][field] = val;
        if (ws.dirtySections && ws.dirtySections[idx]) ws.dirtySections[idx].probes = true;
      } else if (field) {
        ws.working[idx][field] = el.value;
        if (ws.dirtySections && ws.dirtySections[idx]) {
          if (field === "cpuRequest" || field === "cpuLimit") ws.dirtySections[idx].cpu = true;
          else if (field === "memRequest" || field === "memLimit") ws.dirtySections[idx].memory = true;
        }
      }

      ws.dirty = true;
      showResPanelActions(actionsId);
      updateContainerSummary(idx, isPopup ? "popup-ct-" : "ct-");
    }
  });

  // Probe type selector change
  panel.addEventListener("change", (e) => {
    const el = e.target;
    const idPrefix = el.dataset.idprefix || (isPopup ? "popup-ct-" : "ct-");

    if (el.classList.contains("probe-enable-chk")) {
      const ctIdx    = parseInt(el.dataset.ctidx);
      const probeKey = el.dataset.probekey;
      const enabled  = el.checked;
      const ws = window._resEditorState;
      if (!ws) return;

      if (!ws.working[ctIdx][probeKey]) ws.working[ctIdx][probeKey] = { type: "http" };
      ws.working[ctIdx][probeKey].enabled = enabled;
      if (ws.dirtySections && ws.dirtySections[ctIdx]) ws.dirtySections[ctIdx].probes = true;

      const bodyId = `${idPrefix}probe-${ctIdx}-${probeKey}-body`;
      const body   = document.getElementById(bodyId);
      if (body) body.style.display = enabled ? "block" : "none";

      const cardId = `${idPrefix}probe-${ctIdx}-${probeKey}-card`;
      const card = document.getElementById(cardId);
      if (card) {
        const badge = card.querySelector(".probe-status-badge");
        if (badge) {
          badge.className = enabled ? "probe-status-badge probe-on" : "probe-status-badge probe-off";
          badge.textContent = enabled ? "Active" : "Disabled";
        }
      }

      ws.dirty = true;
      showResPanelActions(actionsId);
      updateContainerSummary(ctIdx, idPrefix);
      return;
    }

    if (el.classList.contains("probe-type-sel")) {
      const ctIdx    = parseInt(el.dataset.ctidx);
      const probeKey = el.dataset.probekey;
      const newType  = el.value;
      const ws = window._resEditorState;
      if (!ws) return;

      if (!ws.working[ctIdx][probeKey]) ws.working[ctIdx][probeKey] = {};
      ws.working[ctIdx][probeKey].type = newType;
      if (ws.dirtySections && ws.dirtySections[ctIdx]) ws.dirtySections[ctIdx].probes = true;

      const bodyId = `${idPrefix}probe-${ctIdx}-${probeKey}-body`;
      const body   = document.getElementById(bodyId);
      if (body) {
        body.querySelectorAll(".probe-type-fields").forEach(div => {
          div.style.display = div.dataset.for === newType ? "block" : "none";
        });
      }

      ws.dirty = true;
      showResPanelActions(actionsId);
    }
  });

  // ── APPLY — sends ONLY changed/enabled data; converts numeric ports to int ──
  const applyBtn = document.getElementById(applyBtnId);
  if (applyBtn) {
    applyBtn.onclick = async () => {
      const ws = window._resEditorState;
      if (!ws) return;
      applyBtn.disabled = true;
      applyBtn.textContent = "Applying…";
      try {
        // INDEPENDENT SECTION APPLY:
        // Only include CPU fields if CPU was changed.
        // Only include Memory fields if Memory was changed.
        // Only include Probe fields if Probes were changed.
        // This prevents probe validation errors when only CPU/memory is edited,
        // and prevents accidental removal of existing probes.
		const probeValidationWarnings = [];
        const sanitizedContainers = ws.working.map((ct, idx) => {
          const dirty = (ws.dirtySections && ws.dirtySections[idx]) || { cpu: true, memory: true, probes: true };
          // If no section-level tracking (e.g. reset/reload), send everything
          const sendAll = !ws.dirtySections;

          const out = { name: ct.name };

          // CPU — only include if CPU section changed
          if (sendAll || dirty.cpu) {
            out.cpuRequest = ct.cpuRequest || "";
            out.cpuLimit   = ct.cpuLimit   || "";
          } else {
            // Use original values so backend doesn't clear them
            const orig = ws.original[idx] || {};
            out.cpuRequest = orig.cpuRequest || "";
            out.cpuLimit   = orig.cpuLimit   || "";
          }

          // Memory — only include if Memory section changed
          if (sendAll || dirty.memory) {
            out.memRequest = ct.memRequest || "";
            out.memLimit   = ct.memLimit   || "";
          } else {
            const orig = ws.original[idx] || {};
            out.memRequest = orig.memRequest || "";
            out.memLimit   = orig.memLimit   || "";
          }

          // Probes — only include if Probes section changed
          const probeSource = (sendAll || dirty.probes) ? ct : (ws.original[idx] || ct);
          ["liveness", "readiness", "startup"].forEach(probeKey => {
            const probe = probeSource[probeKey];

            if (!probe || !probe.enabled) {
              // If probes were not changed, keep original state (don't explicitly null)
              if (!sendAll && !dirty.probes) {
                const origProbe = (ws.original[idx] || {})[probeKey];
                out[probeKey] = origProbe || { enabled: false };
              } else {
                out[probeKey] = { enabled: false };
              }
              return;
            }

            // Deep copy probe and ensure port is always a string
            const sanitizedProbe = Object.assign({}, probe);
		    
            // Backend Go struct expects port as string (ProbeInfo.port is type string).
            // Always coerce port to string regardless of input type.
            if (sanitizedProbe.port !== undefined && sanitizedProbe.port !== null) {
              sanitizedProbe.port = String(sanitizedProbe.port).trim();
            }
		    
            // Validate: http/tcp probes require a non-empty port;
            // exec probes require a non-empty command.
            // If invalid → disable the probe to prevent k8s "must specify a handler type" error.
            const pType = (sanitizedProbe.type || '').toLowerCase();
            if ((pType === 'http' || pType === 'tcp') && !sanitizedProbe.port) {
              console.warn(`${probeKey} probe on ${ct.name} has no port — disabling`);
              out[probeKey] = { enabled: false };
              probeValidationWarnings.push(`${ct.name}: ${probeKey} probe requires a port`);
              return;
            }
            if (pType === 'exec' && !sanitizedProbe.command) {
              console.warn(`${probeKey} probe on ${ct.name} has no command — disabling`);
              out[probeKey] = { enabled: false };
              probeValidationWarnings.push(`${ct.name}: ${probeKey} exec probe requires a command`);
              return;
            }
            if (!pType) {
              console.warn(`${probeKey} probe on ${ct.name} has no type — disabling`);
              out[probeKey] = { enabled: false };
              probeValidationWarnings.push(`${ct.name}: ${probeKey} probe requires a type (http/tcp/exec)`);
              return;
            }
		    
            out[probeKey] = sanitizedProbe;
          });

          return out;
        });

        await apiPost(
          `/api/resource/limits?namespace=${encodeURIComponent(ws.ns)}&name=${encodeURIComponent(ws.name)}&type=${encodeURIComponent(ws.type)}`,
          { containers: sanitizedContainers }
        );
		
		// Show probe validation warnings if any (probes were disabled, not sent)
        if (probeValidationWarnings.length > 0) {
          showToast('⚠ ' + probeValidationWarnings.join('; ') + ' — fill in required probe fields', 'error');
        }

        // Build a human-readable summary of what was applied
        const changedSections = [];
        if (ws.dirtySections) {
          ws.dirtySections.forEach(d => {
            if (d.cpu && !changedSections.includes("CPU")) changedSections.push("CPU");
            if (d.memory && !changedSections.includes("Memory")) changedSections.push("Memory");
            if (d.probes && !changedSections.includes("Probes")) changedSections.push("Probes");
          });
        }
        const whatChanged = changedSections.length > 0 ? changedSections.join(", ") : "resources";
        showToast(`✔ Applied: ${whatChanged} updated`, "success");

        ws.original = JSON.parse(JSON.stringify(ws.working));
        ws.dirty = false;
        if (ws.dirtySections) ws.dirtySections = ws.working.map(() => ({ cpu: false, memory: false, probes: false }));
        hideResPanelActions(actionsId);
        if (isPopup) closeResourcesPopup();
      } catch(e) {
        let msg = e.message || "Unknown error";
        try { const m = msg.match(/\{.*\}/s); if (m) { const p = JSON.parse(m[0]); msg = p.error || p.message || msg; } } catch(_) {}
        showToast("✖ Update failed: " + msg, "error");
      } finally {
        applyBtn.disabled = false;
        applyBtn.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg> Apply Changes`;
      }
    };
  }

  // Reset button
  const resetBtn = document.getElementById(resetBtnId);
  if (resetBtn) {
    resetBtn.onclick = () => {
      const ws = window._resEditorState;
      if (!ws) return;
      ws.working = JSON.parse(JSON.stringify(ws.original));
      ws.dirty   = false;
      if (ws.dirtySections) ws.dirtySections = ws.original.map(() => ({ cpu: false, memory: false, probes: false }));
      if (isPopup) {
        // Re-render popup content
        const popupContent = document.getElementById("resPopupContent");
        if (popupContent) {
          popupContent.innerHTML = buildResourcesPanel(ws.working, false, true);
          initResourcesPanel(false, true);
        }
      } else {
        renderResourcesTab(ws.name, ws.type);
      }
    };
  }

  // Maximize button (drawer only)
  if (!isPopup) {
    const maximizeBtn = document.getElementById("maximizeResBtn");
    if (maximizeBtn) {
      maximizeBtn.onclick = () => openResourcesPopup();
    }
  }

  // Close popup button
  if (isPopup) {
    const closeBtn = document.getElementById("resPopupCloseBtn");
    if (closeBtn) closeBtn.onclick = () => closeResourcesPopup();
  }
}

function showResPanelActions(actionsId) {
  const el = document.getElementById(actionsId || "resPanelActions");
  if (el) el.style.display = "flex";
}

function hideResPanelActions(actionsId) {
  const el = document.getElementById(actionsId || "resPanelActions");
  if (el) el.style.display = "none";
}

function updateContainerSummary(idx, idPrefix) {
  idPrefix = idPrefix || "ct-";
  const ws = window._resEditorState;
  if (!ws) return;
  const summaryEl = document.getElementById(`${idPrefix}${idx}-summary`);
  if (summaryEl) summaryEl.innerHTML = buildContainerSummary(ws.working[idx]);
}

// =============================================
// RESOURCES POPUP — full-screen maximize
// =============================================

function openResourcesPopup() {
  closeResourcesPopup();

  const ws = window._resEditorState;
  if (!ws) return;

  const overlay = document.createElement("div");
  overlay.className = "yaml-popup-overlay";
  overlay.id = "resPopupOverlay";

  overlay.onclick = (e) => {
    if (e.target === overlay) closeResourcesPopup();
  };

  overlay.innerHTML = `
    <div class="yaml-popup" id="resPopupWindow" style="overflow:hidden;display:flex;flex-direction:column;">
      <div class="yaml-popup-header">
        <span class="yaml-popup-title">Resource Limits &amp; Probes — ${escapeHtml(ws.name)}</span>
        <div class="yaml-popup-controls">
          <div id="resPanelActionsPopup" style="display:none;align-items:center;gap:8px;">
            <button class="btn-icon btn-primary" id="resApplyBtnPopup">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>
              Apply Changes
            </button>
            <button class="btn-icon btn-danger" id="resResetBtnPopup">✕ Reset</button>
          </div>
          <button class="btn-icon btn-danger" id="resPopupCloseBtn">✕ Close</button>
        </div>
      </div>
      <div id="resPopupContent" style="flex:1;overflow:auto;padding:20px;">
        ${buildResourcesPanel(ws.working, false, true)}
      </div>
    </div>`;

  document.body.appendChild(overlay);

  // Wire up the inner panel — but the header is already built above,
  // so we only need to init the event listeners (not rebuild header).
  initResourcesPanel(false, true);
}

function closeResourcesPopup() {
  const overlay = document.getElementById("resPopupOverlay");
  if (overlay) overlay.remove();
}

init();